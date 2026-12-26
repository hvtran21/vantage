import type Article from '@/lib/constants';
import { withoutRepeats } from '@/lib/arrange';
import { getInterests } from '@/lib/interests';
import { getHideRead } from '@/lib/readState';
import { getNewInTopic } from '@/lib/services';
import { TOPICS, type Topic } from '@/lib/topics';
import type { Visit } from '@/lib/visit';

/** The followed topics, or all of them until some are picked. */
export async function todayTopics(): Promise<{ topics: readonly Topic[]; following: boolean }> {
    const interests = await getInterests();
    const following = interests.length > 0;
    return { topics: following ? interests : TOPICS, following };
}

export const quietLabel = (topics: readonly Topic[]) =>
    `Nothing new in ${topics.length === 1 ? topics[0] : `${topics.length} topics`}`;

/** What's new in each topic, counting each story once. */
export async function newByTopic(
    topics: readonly Topic[],
    visit: Visit,
): Promise<Map<Topic, Article[]>> {
    const hideRead = await getHideRead();
    const seen = new Set<string>();
    const found = new Map<Topic, Article[]>();
    for (const topic of topics) {
        found.set(topic, withoutRepeats(await getNewInTopic(topic, visit, { hideRead }), seen));
    }
    return found;
}
