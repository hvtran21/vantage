import Article from '@/lib/constants';
import { getDb } from '@/lib/database';
import { updateArticleQueryTime } from '@/lib/utilities';
import { principalHeaders } from '@/lib/principal';
import { extractDomain } from '@/lib/domain';
import { resolveBaseUrl } from '@/lib/baseUrl';
import { canonicalTopic } from '@/lib/topics';
import { isNew, newCutoff, type Visit } from '@/lib/visit';

export const BASE_URL = resolveBaseUrl(process.env.EXPO_PUBLIC_BASE_URL, __DEV__);

// Keeps articles that have no domain.
const notBlocked = (table: string) =>
    `NOT EXISTS (SELECT 1 FROM blocked_sources b WHERE b.source_domain = ${table}.source_domain)`;
const NOT_BLOCKED = notBlocked('articles');

export type LocalCursor = { publishedAt: string; id: string };

const ORDER_KEY = "COALESCE(published_at, '')";
const ORDER_BY = `ORDER BY ${ORDER_KEY} DESC, id DESC`;
const AFTER_CURSOR = `(${ORDER_KEY} < ? OR (${ORDER_KEY} = ? AND id < ?))`;

const UNREAD_ONLY = `read_at IS NULL AND (cluster_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM articles seen
    WHERE seen.cluster_id = articles.cluster_id AND seen.read_at IS NOT NULL))`;

const newestInStory = (filter: string) => `(cluster_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM articles newer
    WHERE newer.cluster_id = articles.cluster_id AND ${filter}
      AND (COALESCE(newer.published_at, '') > COALESCE(articles.published_at, '')
           OR (COALESCE(newer.published_at, '') = COALESCE(articles.published_at, '')
               AND newer.id > articles.id))))`;

export type FeedFilters = { hideRead?: boolean };

const readClause = (filters?: FeedFilters) => (filters?.hideRead ? `AND ${UNREAD_ONLY}` : '');

const cursorClause = (cursor?: LocalCursor) => (cursor ? `AND ${AFTER_CURSOR}` : '');
const cursorParams = (cursor?: LocalCursor) =>
    cursor ? [cursor.publishedAt, cursor.publishedAt, cursor.id] : [];

export function cursorAfter(articles: Article[]): LocalCursor | undefined {
    const last = articles[articles.length - 1];
    return last ? { publishedAt: last.published_at ?? '', id: last.id } : undefined;
}

export const SYNC_LIMIT = 100;
export const SYNC_LIMIT_ALL = 40;

/** Fetches each topic's newest stories. False if the request failed. */
export async function syncTopics(
    topics: string[],
    limit: number,
    token?: string,
): Promise<boolean> {
    const outcome = await fetchAndCacheArticles(
        topics.join(','),
        undefined,
        limit,
        undefined,
        token,
    );
    if (!outcome) return false;
    await updateArticleQueryTime();
    return true;
}

const inTopics = (table: string, count: number) =>
    `EXISTS (SELECT 1 FROM article_topics t WHERE t.article_id = ${table}.id
             AND t.topic IN (${Array(count).fill('?').join(', ')}))`;

export async function getNewInTopic(
    topic: string,
    visit: Visit,
    filters?: FeedFilters,
): Promise<Article[]> {
    const db = await getDb();
    const rows = await db.getAllAsync<Article>(
        `SELECT * FROM articles
         WHERE ${inTopics('articles', 1)} AND published_at > ?
         AND ${NOT_BLOCKED} ${readClause(filters)}
         AND ${newestInStory(`${inTopics('newer', 1)} AND ${notBlocked('newer')}`)}
         ${ORDER_BY}`,
        [topic, newCutoff(visit), topic],
    );
    return rows.filter((story) => isNew(story, visit));
}

export async function getTopicArticles(
    topics: string[],
    limit: number,
    cursor?: LocalCursor,
    filters?: FeedFilters,
): Promise<Article[]> {
    if (topics.length === 0) return [];
    const db = await getDb();
    return db.getAllAsync<Article>(
        `SELECT * FROM articles
         WHERE ${inTopics('articles', topics.length)} AND ${NOT_BLOCKED} ${readClause(filters)}
         AND ${newestInStory(`${inTopics('newer', topics.length)} AND ${notBlocked('newer')}`)}
         ${cursorClause(cursor)}
         ${ORDER_BY} LIMIT ?`,
        [...topics, ...topics, ...cursorParams(cursor), limit],
    );
}

/** Cached stories from several outlets, published after `since`, most covered first. */
export async function getCoveredArticles(since: string, filters?: FeedFilters): Promise<Article[]> {
    const db = await getDb();
    return db.getAllAsync<Article>(
        `SELECT * FROM articles
         WHERE source_count > 1 AND published_at > ? AND ${NOT_BLOCKED} ${readClause(filters)}
         AND ${newestInStory(notBlocked('newer'))}
         ORDER BY source_count DESC, ${ORDER_KEY} DESC, id DESC`,
        [since],
    );
}

/** Cached articles in the order of `ids`, filtered like a feed. */
export async function getCachedArticles(ids: string[], filters?: FeedFilters): Promise<Article[]> {
    if (ids.length === 0) return [];
    const db = await getDb();
    const rows = await db.getAllAsync<Article>(
        `SELECT * FROM articles
         WHERE id IN (${ids.map(() => '?').join(', ')}) AND ${NOT_BLOCKED} ${readClause(filters)}`,
        ids,
    );
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ids.flatMap((id) => byId.get(id) ?? []);
}

type CachedArticleState = Pick<Article, 'saved' | 'read_at' | 'source_count' | 'story_sources'>;

async function getCachedArticleStates(): Promise<Map<string, CachedArticleState>> {
    const db = await getDb();
    const rows = await db.getAllAsync<CachedArticleState & { id: string }>(
        'SELECT id, saved, read_at, source_count, story_sources FROM articles',
    );
    return new Map(rows.map(({ id, ...state }) => [id, state]));
}

/** Refreshes saved, read and story state from the cache, dropping articles no longer in it. */
export async function withCachedStates(articles: Article[]): Promise<Article[]> {
    const states = await getCachedArticleStates();
    return articles.flatMap((article) => {
        const state = states.get(article.id);
        return state ? [{ ...article, ...state }] : [];
    });
}

export async function getSavedArticles(): Promise<Article[]> {
    const db = await getDb();
    const results = await db.getAllAsync(`SELECT * FROM articles WHERE saved = 1 ${ORDER_BY}`);
    return (results as Article[]) ?? [];
}

export async function getAllArticles(
    limit: number = 100,
    cursor?: LocalCursor,
    filters?: FeedFilters,
): Promise<Article[]> {
    const db = await getDb();
    const results = await db.getAllAsync(
        `SELECT * FROM articles
         WHERE ${NOT_BLOCKED} ${readClause(filters)} AND ${newestInStory(notBlocked('newer'))}
         ${cursorClause(cursor)}
         ${ORDER_BY} LIMIT ?`,
        [...cursorParams(cursor), limit],
    );
    return (results as Article[]) ?? [];
}

const SEARCH_LIMIT = 50;

async function queryLocalArticles(query: string): Promise<Article[]> {
    const db = await getDb();
    const searchTerm = `%${query}%`;
    const results = await db.getAllAsync(
        `SELECT * FROM articles WHERE (title LIKE ? OR description LIKE ?) AND ${NOT_BLOCKED}
         ${ORDER_BY} LIMIT ?`,
        [searchTerm, searchTerm, SEARCH_LIMIT],
    );
    return (results as Article[]) ?? [];
}

export async function searchArticles(query: string, token?: string): Promise<Article[]> {
    const local = await queryLocalArticles(query);
    if (local.length >= SEARCH_LIMIT) return local;

    const outcome = await searchArticlesRemote(query, token);
    return outcome ? queryLocalArticles(query) : local;
}

async function searchArticlesRemote(query: string, token?: string) {
    try {
        const params = new URLSearchParams({ q: query, limit: String(SEARCH_LIMIT) });
        const url = `${BASE_URL}/api/articles/search?${params}`;

        const response = await fetch(url, {
            method: 'GET',
            headers: {
                Accept: 'application/json',
                ...(await principalHeaders(token)),
            },
        });

        if (!response.ok) {
            console.error(`[api] Search request failed with status ${response.status}`);
            return;
        }

        const data = await response.json();
        const insertedCount = await cacheArticles(data.articles as Article[]);
        return { insertedCount };
    } catch (error) {
        console.error('[api] searchArticlesRemote failed:', error);
    }
}

const serializePublishers = (value: Article['story_sources']) =>
    value == null ? null : typeof value === 'string' ? value : JSON.stringify(value);

export async function cacheArticles(articles: Article[]): Promise<number> {
    const db = await getDb();
    const statement = await db.prepareAsync(
        'INSERT OR IGNORE INTO articles(id, genre, category, source, author, title, description, url, url_to_image, published_at, content, saved, source_domain, cluster_id, source_count, story_sources, cached_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    const refreshStory = await db.prepareAsync(
        'UPDATE articles SET cluster_id = ?, source_count = ?, story_sources = ? WHERE id = ? AND (cluster_id IS NOT ? OR source_count IS NOT ? OR story_sources IS NOT ?)',
    );

    const addTopic = await db.prepareAsync(
        'INSERT OR IGNORE INTO article_topics (topic, article_id) VALUES (?, ?)',
    );

    const cachedAt = new Date().toISOString();
    let insertedCount = 0;
    try {
        for (const article of articles) {
            const clusterId = article.cluster_id ?? null;
            const sourceCount = article.source_count ?? null;
            const storySources = serializePublishers(article.story_sources);
            const result = await statement.executeAsync([
                article.id,
                canonicalTopic(article.genre),
                article.category ?? null,
                article.source ?? null,
                article.author ?? null,
                article.title ?? null,
                article.description ?? null,
                article.url?.toString() ?? null,
                article.url_to_image?.toString() ?? null,
                article.published_at ?? null,
                article.content ?? null,
                0,
                article.source_domain ?? extractDomain(article.url) ?? null,
                clusterId,
                sourceCount,
                storySources,
                cachedAt,
            ]);
            const topic = canonicalTopic(article.genre);
            if (topic) await addTopic.executeAsync([topic, article.id]);
            if (result.changes > 0) insertedCount++;
            else if (article.cluster_id !== undefined) {
                await refreshStory.executeAsync([
                    clusterId,
                    sourceCount,
                    storySources,
                    article.id,
                    clusterId,
                    sourceCount,
                    storySources,
                ]);
            }
        }
    } finally {
        await statement.finalizeAsync();
        await refreshStory.finalizeAsync();
        await addTopic.finalizeAsync();
    }
    return insertedCount;
}

export async function fetchAndCacheArticles(
    genre?: string,
    category?: string,
    limit: number = 100,
    cursor?: string,
    token?: string,
) {
    try {
        const params = new URLSearchParams();
        if (genre) params.set('genre', genre);
        if (category) params.set('category', category);
        params.set('limit', String(limit));
        if (cursor) params.set('cursor', cursor);
        const url = `${BASE_URL}/api/articles?${params}`;

        const response = await fetch(url, {
            method: 'GET',
            headers: {
                Accept: 'application/json',
                ...(await principalHeaders(token)),
            },
        });

        if (response.status === 500) {
            console.error('[api] Server returned 500. Is the backend running?');
            return;
        }

        if (!response.ok) {
            console.error(`[api] Request failed with status ${response.status}`);
            return;
        }

        const data = await response.json();
        const nextCursor = (data.nextCursor as string | null | undefined) ?? null;
        const articles = data.articles as Article[];
        const insertedCount = await cacheArticles(articles);

        return { insertedCount, nextCursor, ids: articles.map((article) => article.id) };
    } catch (error) {
        console.error('[api] fetchAndCacheArticles failed:', error);
    }
}
