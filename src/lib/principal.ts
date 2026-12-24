import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const KEY = 'vantage.anon-id';

let settled = false;

/** False until the device's preferences match whoever is signed in or out. */
export const isPrincipalSettled = () => settled;
export const setPrincipalSettled = (next: boolean) => {
    settled = next;
};

// Cache the promise so concurrent first calls share one id.
let anonIdPromise: Promise<string> | null = null;

/** The device's anonymous id. A bearer secret: never put it in a URL. */
export function getAnonId(): Promise<string> {
    if (!anonIdPromise) {
        anonIdPromise = (async () => {
            const stored = await SecureStore.getItemAsync(KEY);
            if (stored) return stored;

            // The id is the only credential, so keep it at 128 random bits.
            const bytes = Crypto.getRandomBytes(16);
            const id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

            await SecureStore.setItemAsync(KEY, id);
            return id;
        })().catch((error) => {
            anonIdPromise = null;
            throw error;
        });
    }
    return anonIdPromise;
}

/** Auth headers: the Clerk token if given, otherwise the device's anonymous id. */
export async function principalHeaders(token?: string | null): Promise<Record<string, string>> {
    if (token) return { Authorization: `Bearer ${token}` };
    return { 'X-Anon-Id': await getAnonId() };
}
