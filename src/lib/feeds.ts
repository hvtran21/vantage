import type Article from '@/lib/constants';
import { withoutRepeats } from '@/lib/arrange';
import { getHideRead } from '@/lib/readState';
import { fetchStories } from '@/lib/stories';
import {
    cursorAfter,
    fetchAndCacheArticles,
    getAllArticles,
    getCachedArticles,
    getCoveredArticles,
    getTopicArticles,
    syncTopics,
    type FeedFilters,
    type LocalCursor,
} from '@/lib/services';
import { tokenForReading, type GetToken } from '@/lib/token';

const PAGE_SIZE = 20;
const COVERED_HOURS = 48;
const PAGE_TRIES = 8;

export type FeedPage = {
    stories: Article[];
    more: boolean;
    stalled: boolean;
    offline: boolean;
};
export type Feed = { next: () => Promise<FeedPage> };

type ServerPage = { ids: string[]; nextCursor: string | null } | undefined;
type LocalPage = (
    limit: number,
    cursor: LocalCursor | undefined,
    filters: FeedFilters,
) => Promise<Article[]>;

function localFeed(page: LocalPage, seen: Set<string>, offline: boolean): Feed {
    let cursor: LocalCursor | undefined;
    return {
        next: async () => {
            const hideRead = await getHideRead();
            for (;;) {
                const rows = await page(PAGE_SIZE, cursor, { hideRead });
                cursor = cursorAfter(rows) ?? cursor;
                const more = rows.length >= PAGE_SIZE;
                const stories = withoutRepeats(rows, seen);
                if (stories.length > 0 || !more) return { stories, more, stalled: false, offline };
            }
        },
    };
}

function serverFeed(
    fetchPage: (cursor?: string) => Promise<ServerPage>,
    fallback: (seen: Set<string>) => Feed,
): Feed {
    const seen = new Set<string>();
    let local: Feed | undefined;
    let cursor: string | undefined;
    let started = false;

    return {
        next: async () => {
            if (local) return local.next();
            const hideRead = await getHideRead();
            for (let tries = 0; tries < PAGE_TRIES; tries++) {
                const page = await fetchPage(cursor);
                if (!page) {
                    if (started) return { stories: [], more: true, stalled: true, offline: false };
                    local = fallback(seen);
                    return local.next();
                }
                started = true;
                cursor = page.nextCursor ?? undefined;
                const rows = await getCachedArticles(page.ids, { hideRead });
                const stories = withoutRepeats(rows, seen);
                if (stories.length > 0 || !cursor) {
                    return { stories, more: Boolean(cursor), stalled: false, offline: false };
                }
            }
            return { stories: [], more: true, stalled: true, offline: false };
        },
    };
}

export function topicFeed(topic: string, getToken: GetToken): Feed {
    return serverFeed(
        async (cursor) =>
            fetchAndCacheArticles(
                topic,
                undefined,
                PAGE_SIZE,
                cursor,
                await tokenForReading(getToken),
            ),
        (seen) =>
            localFeed(
                (limit, cursor, filters) => getTopicArticles([topic], limit, cursor, filters),
                seen,
                true,
            ),
    );
}

export function everythingFeed(getToken: GetToken): Feed {
    return serverFeed(
        async (cursor) =>
            fetchAndCacheArticles(
                undefined,
                'Technology',
                PAGE_SIZE,
                cursor,
                await tokenForReading(getToken),
            ),
        (seen) => localFeed(getAllArticles, seen, true),
    );
}

export function coveredFeed(getToken: GetToken): Feed {
    return serverFeed(
        async (cursor) => {
            const page = await fetchStories({
                hours: COVERED_HOURS,
                limit: PAGE_SIZE,
                cursor,
                token: await tokenForReading(getToken),
            });
            return (
                page && { ids: page.stories.map((s) => s.article.id), nextCursor: page.nextCursor }
            );
        },
        (seen) => ({
            next: async () => {
                const since = new Date(Date.now() - COVERED_HOURS * 60 * 60 * 1000).toISOString();
                const rows = await getCoveredArticles(since, { hideRead: await getHideRead() });
                return {
                    stories: withoutRepeats(rows, seen),
                    more: false,
                    stalled: false,
                    offline: true,
                };
            },
        }),
    );
}

/** Followed topics' stories from the cache. `refresh` fetches them first. */
export function followingFeed(
    topics: readonly string[],
    getToken: GetToken,
    refresh: boolean,
    limit: number,
): Feed {
    let feed: Feed | undefined;
    return {
        next: async () => {
            if (!feed) {
                const reached =
                    !refresh ||
                    (await syncTopics([...topics], limit, await tokenForReading(getToken)));
                feed = localFeed(
                    (size, cursor, filters) => getTopicArticles([...topics], size, cursor, filters),
                    new Set(),
                    !reached,
                );
            }
            return feed.next();
        },
    };
}
