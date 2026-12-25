import AsyncStorage from '@react-native-async-storage/async-storage';
import { dropPendingInterests, syncInterests } from '@/lib/interests';
import { getAnonId } from '@/lib/principal';
import { dropUnsentSaves, mirrorSavedArticles } from '@/lib/savedArticles';
import { BASE_URL } from '@/lib/services';
import { dropUnsentBlocks, mirrorBlocklist } from '@/lib/sources';

const STORAGE_KEY = 'principal';
const TIMEOUT_MS = 30 * 1000;

// One at a time, so a slow account's lists can't be stored after sign-out.
let running: Promise<unknown> = Promise.resolve();

/** Moves the device's saves, blocks and topics to `principal`. False if called off. */
export function mirrorPrincipal(...attempt: Parameters<typeof mirror>): Promise<boolean> {
    const result = running.then(() => mirrorInTime(...attempt));
    running = result.catch(() => {});
    return result;
}

async function mirrorInTime(
    ...[principal, getToken, calledOff]: Parameters<typeof mirror>
): Promise<boolean> {
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
            timedOut = true;
            reject(new Error('Timed out mirroring'));
        }, TIMEOUT_MS);
    });
    try {
        return await Promise.race([
            mirror(principal, getToken, () => timedOut || calledOff()),
            timeout,
        ]);
    } finally {
        clearTimeout(timer);
    }
}

async function mirror(
    principal: string,
    getToken: () => Promise<string | null | undefined>,
    calledOff: () => boolean,
): Promise<boolean> {
    const token = (await getToken()) ?? undefined;
    if (calledOff()) return false;
    // Without a token the server would answer for the anonymous identity.
    if (principal.startsWith('clerk:') && !token) throw new Error('no token for the account');

    // Drop unsent changes before recording the switch, or the next user could send them.
    const previous = await AsyncStorage.getItem(STORAGE_KEY);
    if (previous?.startsWith('clerk:') && previous !== principal) {
        await dropUnsentBlocks();
        await dropUnsentSaves();
        await dropPendingInterests();
    }
    await AsyncStorage.setItem(STORAGE_KEY, principal);

    if (token) await linkAnonPrincipal(token);

    for (const step of [
        () => mirrorBlocklist(token, calledOff),
        () => mirrorSavedArticles(token, calledOff),
        () => syncInterests(async () => token, calledOff),
    ]) {
        if (calledOff()) return false;
        if (await step()) continue;
        if (calledOff()) return false;
        throw new Error('not everything could be mirrored');
    }
    return !calledOff();
}

async function linkAnonPrincipal(token: string): Promise<void> {
    const anonId = await getAnonId();
    const response = await fetch(`${BASE_URL}/api/me/link-anon`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ anonId }),
    });
    if (response.status >= 500) throw new Error(`link-anon failed with ${response.status}`);
    if (!response.ok) {
        console.warn(`[principal] link-anon refused with ${response.status}`);
        return;
    }

    const { linked, merged, mergedSaves, mergedInterests } = (await response.json()) as {
        linked: boolean;
        merged: number;
        mergedSaves: number;
        mergedInterests: number;
    };
    console.log(
        `[principal] linked=${linked} merged=${merged} block(s), ${mergedSaves} save(s), ${mergedInterests} interest(s)`,
    );
}
