import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text } from 'react-native';
import { useFocusEffect } from 'expo-router';
import type Article from '@/lib/constants';
import { domainForArticle } from '@/lib/domain';
import type { Feed } from '@/lib/feeds';
import { withCachedStates } from '@/lib/services';
import { withoutPublisher } from '@/lib/stories';
import { isNew, type Visit } from '@/lib/visit';
import { StoryRow, type StoryPatch } from '@/components/StoryRow';
import { FONT, useTheme } from '@/components/Theme';
import { useOpenStory } from '@/components/useOpenStory';
import { GUTTER, Notice, PanelSlice, PillButton, SectionTitle } from '@/components/ui';

type Item =
    | { type: 'heading'; key: string; text: string }
    | {
          type: 'story';
          key: string;
          story: Article;
          lead: boolean;
          first: boolean;
          last: boolean;
          above?: string;
      };

type StoryListProps = {
    createFeed: (refresh: boolean) => Feed;
    header: ReactElement;
    empty: { title: string; body: string };
    visit?: Visit | null;
    leads?: boolean;
    showTopic?: boolean;
};

export function StoryList({
    createFeed,
    header,
    empty,
    visit = null,
    leads = false,
    showTopic = false,
}: StoryListProps) {
    const theme = useTheme();
    const [stories, setStories] = useState<Article[]>([]);
    const [status, setStatus] = useState<'loading' | 'ready'>('loading');
    const [refreshing, setRefreshing] = useState(false);
    const [offline, setOffline] = useState(false);
    const [more, setMore] = useState(true);
    const [stalled, setStalled] = useState(false);
    const feed = useRef<Feed | null>(null);
    const busy = useRef(false);
    const { openId, snapId, toggle, beside, listRef, onScroll } = useOpenStory<FlatList>();

    const loadNext = useCallback(async (from: Feed, reset: boolean) => {
        busy.current = true;
        setStalled(false);
        try {
            const page = await from.next();
            if (feed.current !== from) return;
            setStories((prev) => (reset ? page.stories : [...prev, ...page.stories]));
            setMore(page.more);
            setStalled(page.stalled);
            setOffline(page.offline);
        } catch (error) {
            console.error('[list] could not load stories:', error);
            if (feed.current === from) setStalled(true);
        } finally {
            if (feed.current === from) {
                busy.current = false;
                setStatus('ready');
            }
        }
    }, []);

    const restart = useCallback(
        (refresh: boolean) => {
            const next = createFeed(refresh);
            feed.current = next;
            return loadNext(next, true);
        },
        [createFeed, loadNext],
    );

    useEffect(() => {
        (async () => {
            await restart(false);
        })();
        return () => {
            feed.current = null;
        };
    }, [restart]);

    const latest = useRef(stories);
    latest.current = stories;
    useFocusEffect(
        useCallback(() => {
            const before = latest.current;
            withCachedStates(before)
                .then((after) => setStories((now) => (now === before ? after : now)))
                .catch((error) => console.warn('[list] could not refresh states:', error));
        }, []),
    );

    const onPatch = useCallback((id: string, patch: StoryPatch) => {
        setStories((prev) =>
            prev.map((story) => (story.id === id ? { ...story, ...patch } : story)),
        );
    }, []);

    const onBlocked = useCallback((domain: string) => {
        setStories((prev) =>
            prev
                .filter((story) => domainForArticle(story) !== domain)
                .map((story) => withoutPublisher(story, domain)),
        );
    }, []);

    const loading = status === 'loading';
    const loadMore = () => {
        if (more && !busy.current && feed.current) loadNext(feed.current, false);
    };

    return (
        <FlatList
            ref={listRef}
            onScroll={onScroll}
            data={toItems(stories, visit, leads)}
            keyExtractor={(item) => item.key}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
            ListHeaderComponent={
                <>
                    {header}
                    {offline && stories.length > 0 && (
                        <Text style={[styles.offline, { color: theme.ink2 }]}>
                            Can’t reach Vantage. Showing what’s on this device.
                        </Text>
                    )}
                </>
            }
            renderItem={({ item }) =>
                item.type === 'heading' ? (
                    <SectionTitle>{item.text}</SectionTitle>
                ) : (
                    <PanelSlice
                        first={item.first}
                        last={item.last}
                        hideDivider={beside(item.key, item.above)}
                    >
                        <StoryRow
                            article={item.story}
                            lead={item.lead}
                            showTopic={showTopic}
                            open={openId === item.key}
                            snap={snapId === item.key}
                            onToggle={toggle}
                            onPatch={onPatch}
                            onBlocked={onBlocked}
                        />
                    </PanelSlice>
                )
            }
            ListEmptyComponent={
                loading ? (
                    <ActivityIndicator style={styles.waiting} color={theme.ink2} size="large" />
                ) : offline ? (
                    <Notice
                        title="Can’t reach Vantage"
                        body="Check your connection, then pull down to try again."
                    />
                ) : stalled ? (
                    <Notice
                        title="Nothing unread so far"
                        body="You’ve read the newest of these. There may be more further back."
                    />
                ) : (
                    <Notice {...empty} />
                )
            }
            ListFooterComponent={
                stalled ? (
                    <PillButton
                        label="Load more"
                        tone="panel"
                        onPress={loadMore}
                        style={styles.load_more}
                    />
                ) : more && stories.length > 0 ? (
                    <ActivityIndicator style={styles.footer} color={theme.ink2} />
                ) : null
            }
            onEndReached={() => {
                if (!stalled) loadMore();
            }}
            onEndReachedThreshold={0.6}
            refreshControl={
                <RefreshControl
                    refreshing={refreshing}
                    onRefresh={async () => {
                        setRefreshing(true);
                        await restart(true);
                        setRefreshing(false);
                    }}
                    tintColor={theme.ink2}
                />
            }
        />
    );
}

function toItems(stories: Article[], visit: Visit | null, leads: boolean): Item[] {
    const fresh = visit ? stories.filter((story) => isNew(story, visit)) : [];
    const rest = stories.filter((story) => !fresh.includes(story));
    const groups = [fresh, rest].filter((group) => group.length > 0);
    return groups.flatMap((group, groupIndex) => {
        const hasLead = leads && groupIndex === 0 && Boolean(group[0].url_to_image);
        return [
            ...(groupIndex > 0
                ? [{ type: 'heading' as const, key: 'earlier', text: 'Earlier' }]
                : []),
            ...group.map((story, index) => ({
                type: 'story' as const,
                key: story.id,
                story,
                lead: hasLead && index === 0,
                first: index === 0,
                last: index === group.length - 1,
                above: hasLead && index === 1 ? undefined : group[index - 1]?.id,
            })),
        ];
    });
}

const styles = StyleSheet.create({
    content: {
        paddingBottom: 40,
    },
    waiting: {
        marginTop: 80,
    },
    footer: {
        paddingVertical: 20,
    },
    load_more: {
        marginHorizontal: GUTTER,
    },
    offline: {
        fontFamily: FONT.medium,
        fontSize: 15,
        paddingHorizontal: 16,
        paddingBottom: 14,
    },
});
