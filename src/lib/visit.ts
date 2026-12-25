const SAME_VISIT_MS = 30 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_AWAY_MS = 4 * DAY_MS;

const LATE_MS = 3 * 60 * 60 * 1000;

export type Visit = {
    since: string;
    known: string | null;
    lastActive: string;
    first: boolean;
    synced: { asked: string; done: string } | null;
};

const iso = (ms: number) => new Date(ms).toISOString();

export function nextVisit(stored: Visit | null, now: number): Visit {
    const lastActive = Date.parse(stored?.lastActive ?? '');
    const since = Date.parse(stored?.since ?? '');
    if (!stored || isNaN(lastActive) || isNaN(since) || since > now || lastActive > now) {
        return {
            since: iso(now - DAY_MS),
            known: null,
            lastActive: iso(now),
            first: true,
            synced: null,
        };
    }
    if (now - lastActive < SAME_VISIT_MS) return { ...stored, lastActive: iso(now) };

    const asked = Date.parse(stored.synced?.asked ?? '');
    const caughtUp = !isNaN(asked);
    const from = caughtUp ? Math.min(asked, now) : since;
    return {
        since: iso(Math.max(from, now - MAX_AWAY_MS)),
        known: caughtUp ? (stored.synced?.done ?? null) : (stored.known ?? null),
        lastActive: iso(now),
        first: stored.first && !caughtUp,
        synced: null,
    };
}

/** The oldest publish time that can still count as new. */
export const newCutoff = (visit: Visit) => iso(Date.parse(visit.since) - LATE_MS);

export function isNew(
    story: { published_at: string; cached_at?: string | null },
    visit: Visit,
): boolean {
    if (story.published_at > visit.since) return true;
    if (!visit.known || !story.cached_at) return false;
    return story.cached_at > visit.known && story.published_at > newCutoff(visit);
}

const partOfDay = (hour: number) => (hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening');

function clock(date: Date): string {
    const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return time.replace(/\s?[ap]\.?m\.?$/i, '');
}

const daysApart = (a: Date, b: Date) =>
    Math.round((new Date(b).setHours(0, 0, 0, 0) - new Date(a).setHours(0, 0, 0, 0)) / DAY_MS);

export function sinceLabel(visit: Visit, brief = false, now = Date.now()): string {
    if (visit.first) return 'in the last day';
    const since = new Date(visit.since);
    const days = daysApart(since, new Date(now));
    const part = partOfDay(since.getHours());
    if (days <= 0) return `since ${clock(since)}${brief ? '' : ` this ${part}`}`;
    if (days === 1) return `since yesterday ${part}`;
    return `since ${since.toLocaleDateString([], { weekday: 'long' })}`;
}

/** Adds "ago" to an age in minutes, hours or days. */
export const agoPhrase = (age: string) => (/^\d+ (min|hr|days?)$/.test(age) ? `${age} ago` : age);

/** A publish time as a short age, or a date once it's old. */
export function ago(published: string | null | undefined, now = Date.now()): string {
    const then = Date.parse(published ?? '');
    if (isNaN(then)) return '';
    const minutes = Math.floor((now - then) / 60000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} hr`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days} day${days === 1 ? '' : 's'}`;
    return new Date(then).toLocaleDateString([], { month: 'short', day: 'numeric' });
}
