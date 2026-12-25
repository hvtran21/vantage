/** Tracks the reader's changes, so an older server list can't undo them. */
export function changeLog() {
    const sending = new Map<string, number>();
    const at = new Map<string, number>();
    const add = (id: string, by: number) => sending.set(id, (sending.get(id) ?? 0) + by);

    return {
        started: (id: string) => void add(id, 1),
        finished: (id: string, reached: boolean) => {
            add(id, -1);
            if (reached) at.set(id, Date.now());
        },
        outranks: (id: string, asked: number) =>
            (sending.get(id) ?? 0) > 0 || (at.get(id) ?? 0) >= asked,
    };
}
