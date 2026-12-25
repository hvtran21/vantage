export type GetToken = () => Promise<string | undefined>;

/** The token for read-only requests. Writes must not use it: they would land as anonymous. */
export async function tokenForReading(getToken: GetToken): Promise<string | undefined> {
    return getToken().catch(() => undefined);
}
