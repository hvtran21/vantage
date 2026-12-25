export const DEV_FALLBACK_URL = 'http://localhost:8081';

/** Returns the API URL, refusing anything but https in a release build. */
export function resolveBaseUrl(configured: string | undefined, isDev: boolean): string {
    const url = configured?.trim();
    if (isDev) return url || DEV_FALLBACK_URL;
    if (url && /^https:\/\/\S+$/i.test(url)) return url;
    // Never include the value: it can carry credentials.
    throw new Error(
        'EXPO_PUBLIC_BASE_URL must be set to an https:// URL in a release build ' +
            (url ? 'but is not one.' : 'but is not set.'),
    );
}
