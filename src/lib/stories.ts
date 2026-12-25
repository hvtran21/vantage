import type Article from '@/lib/constants';
import type { StoryPublisher } from '@/lib/constants';
import { BASE_URL, cacheArticles } from '@/lib/services';
import { getDb } from '@/lib/database';
import { principalHeaders } from '@/lib/principal';

export type StorySource = {
    id: string;
    source: string | null;
    source_domain: string | null;
    title: string;
    url: string;
    url_to_image: string | null;
    published_at: string;
};

export type Story = {
    cluster_id: string;
    source_count: number;
    article_count: number;
    first_published_at: string;
    last_published_at: string;
    article: Article;
    sources: StorySource[];
};

export type ArticleStory = {
    cluster_id: string | null;
    source_count: number;
    article_count: number;
    sources: Article[];
};

/** Stories ranked by publisher count, caching each lead article. */
export async function fetchStories(options: {
    category?: string;
    hours?: number;
    limit?: number;
    cursor?: string;
    token?: string;
}): Promise<{ stories: Story[]; nextCursor: string | null } | undefined> {
    try {
        const params = new URLSearchParams();
        if (options.category) params.set('category', options.category);
        if (options.hours) params.set('hours', String(options.hours));
        if (options.limit) params.set('limit', String(options.limit));
        if (options.cursor) params.set('cursor', options.cursor);

        const response = await fetch(`${BASE_URL}/api/stories?${params}`, {
            headers: { Accept: 'application/json', ...(await principalHeaders(options.token)) },
        });
        if (!response.ok) {
            console.error(`[api] Stories request failed with status ${response.status}`);
            return;
        }
        const data = (await response.json()) as { stories: Story[]; nextCursor: string | null };
        await cacheArticles(data.stories.map((story) => story.article));
        return data;
    } catch (error) {
        console.error('[api] fetchStories failed:', error);
    }
}

export async function fetchArticleStory(
    articleId: string,
    token?: string,
): Promise<ArticleStory | undefined> {
    try {
        const response = await fetch(
            `${BASE_URL}/api/articles/${encodeURIComponent(articleId)}/story`,
            { headers: { Accept: 'application/json', ...(await principalHeaders(token)) } },
        );
        if (!response.ok) {
            console.error(`[api] Story request failed with status ${response.status}`);
            return;
        }
        const story = (await response.json()) as ArticleStory;
        await cacheArticles(story.sources);
        return story;
    } catch (error) {
        console.error('[api] fetchArticleStory failed:', error);
    }
}

function parsePublishers(value: Article['story_sources']): StoryPublisher[] {
    if (!value) return [];
    if (Array.isArray(value)) return value;
    try {
        const parsed: unknown = JSON.parse(value);
        return Array.isArray(parsed) ? (parsed as StoryPublisher[]) : [];
    } catch {
        return [];
    }
}

/** The story's other publishers, read from the article itself. */
export function otherPublishers(
    article: Pick<Article, 'source' | 'source_domain' | 'story_sources'>,
): StoryPublisher[] {
    return parsePublishers(article.story_sources).filter(
        (p) =>
            p.source !== article.source &&
            !(article.source_domain && p.source_domain === article.source_domain),
    );
}

/** Each other outlet's first report in a fetched story, oldest first. */
export function otherOutlets(sources: Article[], own: Article): Article[] {
    const byOutlet = new Map<string, Article>();
    for (const article of sources) {
        const outlet = article.source ?? article.source_domain ?? article.id;
        if (outlet === own.source) continue;
        const seen = byOutlet.get(outlet);
        if (!seen || Date.parse(article.published_at) < Date.parse(seen.published_at)) {
            byOutlet.set(outlet, article);
        }
    }
    return [...byOutlet.values()].sort(
        (a, b) => Date.parse(a.published_at) - Date.parse(b.published_at),
    );
}

export function withoutPublisher<T extends Article>(article: T, domain: string): T {
    const publishers = parsePublishers(article.story_sources);
    const kept = publishers.filter((p) => p.source_domain !== domain);
    if (kept.length === publishers.length) return article;
    return { ...article, story_sources: kept, source_count: kept.length || null };
}

/** Removes these publishers from every cached story. */
export async function forgetPublishers(domains: string[]): Promise<void> {
    if (domains.length === 0) return;
    const db = await getDb();
    const rows = await db.getAllAsync<Article>(
        `SELECT * FROM articles WHERE ${domains.map(() => 'story_sources LIKE ?').join(' OR ')}`,
        domains.map((domain) => `%${JSON.stringify(domain)}%`),
    );
    for (const row of rows) {
        const next = domains.reduce((article, domain) => withoutPublisher(article, domain), row);
        if (next === row) continue;
        await db.runAsync('UPDATE articles SET story_sources = ?, source_count = ? WHERE id = ?', [
            JSON.stringify(next.story_sources),
            next.source_count ?? null,
            row.id,
        ]);
    }
}
