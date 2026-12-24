import type Article from '@/lib/constants';

const FILLER =
    /how to watch|\bgifts?\b|\bdeals?\b|% off|\$\d+ off|coupon|promo code|wordle|\bhints\b|lowest price|\bon sale\b|holiday sale/i;

export const isFiller = (title: string | null | undefined) => FILLER.test(title ?? '');

/** Picks the story that opens a topic. Expects newest first. */
export function pickLead<T extends Pick<Article, 'title' | 'url_to_image' | 'source_count'>>(
    stories: T[],
): T | undefined {
    const pictured = stories.filter((story) => story.url_to_image && !isFiller(story.title));
    const covered = pictured.reduce<T | undefined>((best, story) => {
        const count = story.source_count ?? 0;
        return count > 1 && count > (best?.source_count ?? 1) ? story : best;
    }, undefined);
    return covered ?? pictured[0] ?? stories.find((story) => !isFiller(story.title)) ?? stories[0];
}

/** Drops stories already in `seen`, and adds the rest to it. */
export function withoutRepeats<T extends Pick<Article, 'id' | 'cluster_id'>>(
    stories: T[],
    seen: Set<string>,
): T[] {
    return stories.filter((story) => {
        const key = story.cluster_id ? `c${story.cluster_id}` : story.id;
        if (seen.has(key) || seen.has(story.id)) return false;
        seen.add(key).add(story.id);
        return true;
    });
}
