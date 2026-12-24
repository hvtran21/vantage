import { getDb } from '@/lib/database';
import { BASE_URL, cacheArticles } from '@/lib/services';
import { principalHeaders } from '@/lib/principal';
import Article from '@/lib/constants';
import { changeLog } from '@/lib/changeLog';
import type { GetToken } from '@/lib/token';

const changes = changeLog();

export async function saveArticle(articleId: string, getToken: GetToken): Promise<void> {
    const db = await getDb();
    changes.started(articleId);
    await db.runAsync('UPDATE articles SET saved = 1, save_synced = 0 WHERE id = ?', [articleId]);
    try {
        changes.finished(articleId, await pushSave(articleId, await getToken()));
    } catch (error) {
        console.warn('[saved] save is waiting for a connection:', error);
        changes.finished(articleId, false);
    }
}

/** Unsaves. False if the server has the save and couldn't be told. */
export async function unsaveArticle(articleId: string, getToken: GetToken): Promise<boolean> {
    const db = await getDb();
    const before = await db.getFirstAsync<{ save_synced: number }>(
        'SELECT save_synced FROM articles WHERE id = ?',
        [articleId],
    );
    changes.started(articleId);
    await db.runAsync('UPDATE articles SET saved = 0 WHERE id = ?', [articleId]);

    try {
        const response = await fetch(
            `${BASE_URL}/api/me/saved-articles/${encodeURIComponent(articleId)}`,
            { method: 'DELETE', headers: await principalHeaders(await getToken()) },
        );
        if (!response.ok && response.status !== 404) {
            throw new Error(`server returned ${response.status}`);
        }
        changes.finished(articleId, true);
        return true;
    } catch (error) {
        console.warn('[saved] unsave did not reach the server:', error);
        changes.finished(articleId, false);
        if (before?.save_synced === 0) return true;
        await db.runAsync('UPDATE articles SET saved = 1 WHERE id = ?', [articleId]);
        return false;
    }
}

async function pushSave(articleId: string, token?: string | null): Promise<boolean> {
    try {
        const response = await fetch(`${BASE_URL}/api/me/saved-articles`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(await principalHeaders(token)) },
            body: JSON.stringify({ articleId }),
        });
        if (!response.ok) return false;

        const db = await getDb();
        await db.runAsync('UPDATE articles SET save_synced = 1 WHERE id = ?', [articleId]);
        return true;
    } catch (error) {
        console.warn('[saved] save did not reach the server:', error);
        return false;
    }
}

async function pushUnsentSaves(token?: string | null): Promise<void> {
    const db = await getDb();
    const unsent = await db.getAllAsync<{ id: string }>(
        'SELECT id FROM articles WHERE saved = 1 AND save_synced = 0',
    );
    for (const row of unsent) {
        changes.started(row.id);
        changes.finished(row.id, await pushSave(row.id, token));
    }
}

/** Merges saves both ways, losing none. */
export async function syncSavedArticles(token?: string | null): Promise<void> {
    const db = await getDb();

    try {
        await pushUnsentSaves(token);

        const asked = Date.now();
        const response = await fetch(`${BASE_URL}/api/me/saved-articles`, {
            headers: await principalHeaders(token),
        });
        if (!response.ok) return;

        const { articles } = (await response.json()) as { articles: Article[] };
        await cacheArticles(articles);
        for (const article of articles) {
            if (changes.outranks(article.id, asked)) continue;
            await db.runAsync('UPDATE articles SET saved = 1, save_synced = 1 WHERE id = ?', [
                article.id,
            ]);
        }
    } catch (error) {
        console.warn('[saved] sync failed:', error);
    }
}

/** Replaces the device's saves with the server's, keeping unsent ones. */
export async function mirrorSavedArticles(
    token?: string | null,
    calledOff = () => false,
): Promise<boolean> {
    const db = await getDb();

    try {
        await pushUnsentSaves(token);

        const asked = Date.now();
        const response = await fetch(`${BASE_URL}/api/me/saved-articles`, {
            headers: await principalHeaders(token),
        });
        if (!response.ok) return false;

        const { articles } = (await response.json()) as { articles: Article[] };
        if (calledOff()) return false;
        const theirs = new Set(articles.map((article) => article.id));

        await db.withTransactionAsync(async () => {
            const ours = await db.getAllAsync<{ id: string }>(
                'SELECT id FROM articles WHERE saved = 1 AND save_synced = 1',
            );
            for (const { id } of ours) {
                if (theirs.has(id) || changes.outranks(id, asked)) continue;
                await db.runAsync('UPDATE articles SET saved = 0 WHERE id = ?', [id]);
            }
            await cacheArticles(articles);
            for (const { id } of articles) {
                if (changes.outranks(id, asked)) continue;
                await db.runAsync('UPDATE articles SET saved = 1, save_synced = 1 WHERE id = ?', [
                    id,
                ]);
            }
        });
        return true;
    } catch (error) {
        console.warn('[saved] could not mirror saved articles:', error);
        return false;
    }
}

export async function dropUnsentSaves(): Promise<void> {
    const db = await getDb();
    await db.runAsync(
        'UPDATE articles SET saved = 0, save_synced = 1 WHERE saved = 1 AND save_synced = 0',
    );
}

export async function clearLocalSavedArticles(): Promise<void> {
    const db = await getDb();
    await db.runAsync('UPDATE articles SET saved = 0, save_synced = 1');
}
