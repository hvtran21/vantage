import { getDb } from '@/lib/database';
import { BASE_URL } from '@/lib/services';
import { principalHeaders } from '@/lib/principal';
import { forgetPublishers } from '@/lib/stories';
import { changeLog } from '@/lib/changeLog';

const changes = changeLog();

export interface BlockedSource {
    source_domain: string;
    created_at: string;
    synced: number;
}

export async function listBlocked(): Promise<BlockedSource[]> {
    const db = await getDb();
    return db.getAllAsync<BlockedSource>(
        'SELECT source_domain, created_at, synced FROM blocked_sources ORDER BY created_at DESC',
    );
}

export async function blockSource(domain: string, token?: string | null): Promise<void> {
    const db = await getDb();
    changes.started(domain);

    await db.runAsync(
        `INSERT INTO blocked_sources (source_domain, synced) VALUES (?, 0)
         ON CONFLICT(source_domain) DO NOTHING`,
        [domain],
    );

    await db.runAsync('DELETE FROM articles WHERE source_domain = ? AND saved = 0', [domain]);
    await forgetPublishers([domain]);

    changes.finished(domain, await pushBlock(domain, token));
}

/** Unblocks. False if the request failed and the block was restored. */
export async function unblockSource(domain: string, token?: string | null): Promise<boolean> {
    const db = await getDb();
    const previous = await db.getFirstAsync<BlockedSource>(
        'SELECT source_domain, created_at, synced FROM blocked_sources WHERE source_domain = ?',
        [domain],
    );

    changes.started(domain);
    await db.runAsync('DELETE FROM blocked_sources WHERE source_domain = ?', [domain]);

    try {
        const response = await fetch(
            `${BASE_URL}/api/me/blocked-sources/${encodeURIComponent(domain)}`,
            { method: 'DELETE', headers: await principalHeaders(token) },
        );
        if (!response.ok && response.status !== 404) {
            throw new Error(`server returned ${response.status}`);
        }
        changes.finished(domain, true);
        return true;
    } catch (error) {
        console.warn('[sources] unblock did not reach the server:', error);
        changes.finished(domain, false);
        if (previous) {
            await db.runAsync(
                'INSERT OR REPLACE INTO blocked_sources (source_domain, created_at, synced) VALUES (?, ?, ?)',
                [previous.source_domain, previous.created_at, previous.synced],
            );
        }
        return false;
    }
}

export async function reportSource(
    domain: string,
    token: string,
    articleId?: string,
    reason?: 'misleading' | 'spam' | 'offensive' | 'other',
): Promise<boolean> {
    await blockSource(domain, token);

    try {
        const response = await fetch(`${BASE_URL}/api/me/reports`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ domain, articleId, reason }),
        });
        return response.ok;
    } catch (error) {
        console.warn('[sources] report failed:', error);
        return false;
    }
}

async function pushBlock(domain: string, token?: string | null): Promise<boolean> {
    try {
        const response = await fetch(`${BASE_URL}/api/me/blocked-sources`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(await principalHeaders(token)) },
            body: JSON.stringify({ domain }),
        });
        if (!response.ok) return false;

        const db = await getDb();
        await db.runAsync('UPDATE blocked_sources SET synced = 1 WHERE source_domain = ?', [
            domain,
        ]);
        return true;
    } catch (error) {
        console.warn('[sources] block did not reach the server:', error);
        return false;
    }
}

async function pushUnsentBlocks(token?: string | null): Promise<void> {
    const db = await getDb();
    const unsent = await db.getAllAsync<{ source_domain: string }>(
        'SELECT source_domain FROM blocked_sources WHERE synced = 0',
    );
    for (const row of unsent) {
        changes.started(row.source_domain);
        changes.finished(row.source_domain, await pushBlock(row.source_domain, token));
    }
}

/** Merges the blocklist both ways, losing none. */
export async function syncBlockedSources(token?: string | null): Promise<void> {
    const db = await getDb();

    try {
        await pushUnsentBlocks(token);

        const asked = Date.now();
        const response = await fetch(`${BASE_URL}/api/me/blocked-sources`, {
            headers: await principalHeaders(token),
        });
        if (!response.ok) return;

        const { sources } = (await response.json()) as {
            sources: { source_domain: string; created_at: string }[];
        };

        const domains: string[] = [];
        for (const source of sources) {
            if (!source.source_domain || changes.outranks(source.source_domain, asked)) continue;
            await db.runAsync(
                `INSERT INTO blocked_sources (source_domain, created_at, synced) VALUES (?, ?, 1)
                 ON CONFLICT(source_domain) DO UPDATE SET synced = 1`,
                [source.source_domain, source.created_at],
            );
            await db.runAsync('DELETE FROM articles WHERE source_domain = ? AND saved = 0', [
                source.source_domain,
            ]);
            domains.push(source.source_domain);
        }
        await forgetPublishers(domains);
    } catch (error) {
        console.warn('[sources] sync failed:', error);
    }
}

export async function listReportedDomains(token: string): Promise<string[]> {
    try {
        const response = await fetch(`${BASE_URL}/api/me/reports`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) return [];
        const { reports } = (await response.json()) as { reports: { source_domain: string }[] };
        return reports.map((report) => report.source_domain);
    } catch (error) {
        console.warn('[sources] could not load reports:', error);
        return [];
    }
}

/** Replaces the device's blocklist with the server's, keeping unsent blocks. */
export async function mirrorBlocklist(
    token?: string | null,
    calledOff = () => false,
): Promise<boolean> {
    const db = await getDb();

    try {
        await pushUnsentBlocks(token);

        const asked = Date.now();
        const response = await fetch(`${BASE_URL}/api/me/blocked-sources`, {
            headers: await principalHeaders(token),
        });
        if (!response.ok) return false;

        const { sources } = (await response.json()) as {
            sources: { source_domain: string; created_at: string }[];
        };
        if (calledOff()) return false;
        const usable = sources.filter(
            ({ source_domain }) => source_domain && !changes.outranks(source_domain, asked),
        );
        const theirs = new Set(sources.map((source) => source.source_domain));

        await db.withTransactionAsync(async () => {
            const ours = await db.getAllAsync<{ source_domain: string }>(
                'SELECT source_domain FROM blocked_sources WHERE synced = 1',
            );
            for (const { source_domain } of ours) {
                if (theirs.has(source_domain) || changes.outranks(source_domain, asked)) continue;
                await db.runAsync('DELETE FROM blocked_sources WHERE source_domain = ?', [
                    source_domain,
                ]);
            }
            for (const source of usable) {
                await db.runAsync(
                    'INSERT OR REPLACE INTO blocked_sources (source_domain, created_at, synced) VALUES (?, ?, 1)',
                    [source.source_domain, source.created_at],
                );
            }
        });

        for (const source of usable) {
            await db.runAsync('DELETE FROM articles WHERE source_domain = ? AND saved = 0', [
                source.source_domain,
            ]);
        }
        await forgetPublishers(usable.map((source) => source.source_domain));
        return true;
    } catch (error) {
        console.warn('[sources] could not mirror the blocklist:', error);
        return false;
    }
}

export async function dropUnsentBlocks(): Promise<void> {
    const db = await getDb();
    await db.runAsync('DELETE FROM blocked_sources WHERE synced = 0');
}

export async function clearLocalBlocklist(): Promise<void> {
    const db = await getDb();
    await db.runAsync('DELETE FROM blocked_sources');
}
