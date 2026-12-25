const WEB_URL = /^https?:\/\/\S+$/i;

/** Returns the URL if it's http(s), otherwise undefined. */
export function safeImageUri(url: unknown): string | undefined {
    if (typeof url !== 'string') return undefined;
    const trimmed = url.trim();
    return WEB_URL.test(trimmed) ? trimmed : undefined;
}
