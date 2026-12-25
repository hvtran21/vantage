import AsyncStorage from '@react-native-async-storage/async-storage';
import { BASE_URL } from '@/lib/services';
import { principalHeaders } from '@/lib/principal';
import type { GetToken } from '@/lib/token';
import { canonicalTopics, type Topic } from '@/lib/topics';

const STORAGE_KEY = 'genreSelection';
const PENDING_KEY = 'genreSelectionPending';

type State = { topics: Topic[]; pending: Topic[] };

const signedOut: GetToken = async () => undefined;

const listeners = new Set<() => void>();

export function onInterestsChanged(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

async function readList(key: string): Promise<Topic[]> {
    const stored = await AsyncStorage.getItem(key);
    return stored ? canonicalTopics(stored.split(',')) : [];
}

async function writeList(key: string, topics: Topic[]): Promise<void> {
    if (topics.length > 0) await AsyncStorage.setItem(key, topics.join(','));
    else await AsyncStorage.removeItem(key);
}

let queue: Promise<unknown> = Promise.resolve();

function update(change: (state: State) => State): Promise<void> {
    const run = async () => {
        const before = {
            topics: await readList(STORAGE_KEY),
            pending: await readList(PENDING_KEY),
        };
        const after = change(before);
        const topics = canonicalTopics(after.topics);
        await writeList(STORAGE_KEY, topics);
        await writeList(PENDING_KEY, canonicalTopics(after.pending));
        if (topics.join() !== before.topics.join()) listeners.forEach((listener) => listener());
    };
    const result = queue.then(run);
    queue = result.catch(() => {});
    return result;
}

const without = (topics: Topic[], gone: string) => topics.filter((topic) => topic !== gone);

export async function getInterests(): Promise<Topic[]> {
    return readList(STORAGE_KEY);
}

let sending = 0;
let changes = 0;

async function asChange<T>(send: () => Promise<T>): Promise<T> {
    sending++;
    changes++;
    try {
        return await send();
    } finally {
        sending--;
        changes++;
    }
}

export function addInterest(topic: Topic, getToken = signedOut): Promise<void> {
    return asChange(async () => {
        await update(({ topics, pending }) => ({
            topics: [...topics, topic],
            pending: [...pending, topic],
        }));
        if (await pushInterest(topic, getToken)) {
            await update(({ topics, pending }) => ({ topics, pending: without(pending, topic) }));
        }
    });
}

/** Unfollows. False if the request failed and the topic was restored. */
export function removeInterest(topic: Topic, getToken = signedOut): Promise<boolean> {
    return asChange(() => remove(topic, getToken));
}

async function remove(topic: Topic, getToken: GetToken): Promise<boolean> {
    const wasPending = (await readList(PENDING_KEY)).includes(topic);
    await update(({ topics, pending }) => ({
        topics: without(topics, topic),
        pending: without(pending, topic),
    }));

    try {
        const response = await fetch(`${BASE_URL}/api/me/interests/${encodeURIComponent(topic)}`, {
            method: 'DELETE',
            headers: await principalHeaders(await getToken()),
        });
        if (response.ok || response.status === 404) return true;
        throw new Error(`server returned ${response.status}`);
    } catch (error) {
        console.warn('[interests] remove did not reach the server:', error);
        if (wasPending) return true;
        await update(({ topics, pending }) => ({ topics: [...topics, topic], pending }));
        return false;
    }
}

async function pushInterest(topic: Topic, getToken: GetToken): Promise<boolean> {
    try {
        const response = await fetch(`${BASE_URL}/api/me/interests`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(await principalHeaders(await getToken())),
            },
            body: JSON.stringify({ genre: topic }),
        });
        return response.ok;
    } catch (error) {
        console.warn('[interests] add did not reach the server:', error);
        return false;
    }
}

/** Takes the server's topics, keeping unsent follows. False if they couldn't be applied. */
export async function syncInterests(
    getToken = signedOut,
    calledOff = () => false,
): Promise<boolean> {
    const started = changes;
    try {
        const response = await fetch(`${BASE_URL}/api/me/interests`, {
            headers: await principalHeaders(await getToken()),
        });
        if (!response.ok) return false;
        const { interests } = (await response.json()) as { interests: { genre: string }[] };
        const remote = canonicalTopics(interests.map((interest) => interest.genre));

        const landed: Topic[] = [];
        for (const topic of await readList(PENDING_KEY)) {
            if (remote.includes(topic) || (await pushInterest(topic, getToken))) landed.push(topic);
        }

        if (calledOff() || sending > 0 || started !== changes) return false;
        await update(({ pending }) => {
            const waiting = pending.filter((topic) => !landed.includes(topic));
            return { topics: [...remote, ...landed, ...waiting], pending: waiting };
        });
        return true;
    } catch (error) {
        console.warn('[interests] sync failed:', error);
        return false;
    }
}

export async function dropPendingInterests(): Promise<void> {
    await update(({ topics }) => ({ topics, pending: [] }));
}

export async function clearLocalInterests(): Promise<void> {
    changes++;
    await update(() => ({ topics: [], pending: [] }));
}
