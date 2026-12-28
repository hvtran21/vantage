import { useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Keyboard,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GestureDetector, ScrollView as GestureScrollView } from 'react-native-gesture-handler';
import { router, useFocusEffect } from 'expo-router';
import type Article from '@/lib/constants';
import { domainForArticle } from '@/lib/domain';
import { addInterest, getInterests, onInterestsChanged, removeInterest } from '@/lib/interests';
import { searchArticles, withCachedStates } from '@/lib/services';
import { withoutPublisher } from '@/lib/stories';
import { newByTopic } from '@/lib/today';
import { tokenForReading } from '@/lib/token';
import { TOPICS, isTopic, topicStyle, type Topic } from '@/lib/topics';
import { currentVisit } from '@/lib/visitStore';
import { useHaptics } from '@/components/Haptics';
import { Icon } from '@/components/Icon';
import { StoryRow, type StoryPatch } from '@/components/StoryRow';
import { useSwipeTabGesture } from '@/components/SwipeTabs';
import { FONT, useTheme } from '@/components/Theme';
import { useOpenStory } from '@/components/useOpenStory';
import { useToken } from '@/components/useToken';
import { GUTTER, Notice, PanelSlice, ScreenTitle, SectionTitle, Swatch } from '@/components/ui';

const SEARCH_DELAY_MS = 300;
const MIN_QUERY = 2;

type Found = { term: string; stories: Article[] };

export default function BrowseScreen() {
    const theme = useTheme();
    const getToken = useToken();
    const swipeGesture = useSwipeTabGesture('browse');
    const [query, setQuery] = useState('');
    const [found, setFound] = useState<Found | null>(null);
    const [only, setOnly] = useState<Topic | null>(null);
    const inputRef = useRef<TextInput>(null);
    const { openId, snapId, toggle, close, beside, listRef, onScroll } = useOpenStory<FlatList>();

    const term = query.trim();
    const searching = term.length >= MIN_QUERY;

    const changeQuery = (text: string) => {
        setQuery(text);
        setOnly(null);
        close();
        if (text.trim().length < MIN_QUERY) setFound(null);
    };

    const filterBy = (topic: Topic | null) => {
        setOnly(topic);
        close();
    };

    useEffect(() => {
        if (!searching) return;
        let cancelled = false;
        const timer = setTimeout(async () => {
            try {
                const stories = await searchArticles(term, await tokenForReading(getToken));
                if (!cancelled) setFound({ term, stories });
            } catch (error) {
                console.error('[browse] search failed:', error);
                if (!cancelled) setFound({ term, stories: [] });
            }
        }, SEARCH_DELAY_MS);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [term, searching, getToken]);

    const latest = useRef(found);
    latest.current = found;
    useFocusEffect(
        useCallback(() => {
            const before = latest.current;
            if (!before) return;
            withCachedStates(before.stories)
                .then((stories) =>
                    setFound((now) => (now === before ? { ...before, stories } : now)),
                )
                .catch((error) => console.warn('[browse] could not refresh states:', error));
        }, []),
    );

    const updateStories = useCallback((change: (stories: Article[]) => Article[]) => {
        setFound((prev) => prev && { ...prev, stories: change(prev.stories) });
    }, []);

    const onPatch = useCallback(
        (id: string, patch: StoryPatch) =>
            updateStories((stories) =>
                stories.map((story) => (story.id === id ? { ...story, ...patch } : story)),
            ),
        [updateStories],
    );

    const onBlocked = useCallback(
        (domain: string) =>
            updateStories((stories) =>
                stories
                    .filter((story) => domainForArticle(story) !== domain)
                    .map((story) => withoutPublisher(story, domain)),
            ),
        [updateStories],
    );

    const results = searching ? (found?.stories ?? []) : [];
    const shown = results.filter((story) => !only || story.genre === only);
    const settled = found?.term === term;

    return (
        <GestureDetector gesture={swipeGesture}>
            <SafeAreaView
                style={[styles.screen, { backgroundColor: theme.wall }]}
                edges={['top', 'left', 'right']}
            >
                <FlatList
                    ref={listRef}
                    onScroll={onScroll}
                    data={shown}
                    keyExtractor={(story) => story.id}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    keyboardDismissMode="on-drag"
                    contentContainerStyle={styles.content}
                    ListHeaderComponent={
                        <>
                            <ScreenTitle title="Browse" />
                            <View style={[styles.search, { backgroundColor: theme.panel }]}>
                                <Icon name="browse" color={theme.ink2} size={21} />
                                <TextInput
                                    ref={inputRef}
                                    value={query}
                                    onChangeText={changeQuery}
                                    placeholder="Search stories"
                                    placeholderTextColor={theme.ink2}
                                    accessibilityLabel="Search stories"
                                    returnKeyType="search"
                                    keyboardAppearance={theme.dark ? 'dark' : 'light'}
                                    selectionColor={theme.ink}
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    onSubmitEditing={() => Keyboard.dismiss()}
                                    style={[styles.search_input, { color: theme.ink }]}
                                />
                                {query.length > 0 && (
                                    <Pressable
                                        onPress={() => {
                                            changeQuery('');
                                            inputRef.current?.focus();
                                        }}
                                        hitSlop={12}
                                        accessibilityRole="button"
                                        accessibilityLabel="Clear search"
                                    >
                                        <Icon name="close" color={theme.ink} size={20} />
                                    </Pressable>
                                )}
                            </View>
                            {searching ? (
                                <TopicFilter
                                    results={results}
                                    selected={only}
                                    onSelect={filterBy}
                                />
                            ) : (
                                <Directory />
                            )}
                        </>
                    }
                    renderItem={({ item, index }) => (
                        <PanelSlice
                            first={index === 0}
                            last={index === shown.length - 1}
                            hideDivider={beside(item.id, shown[index - 1]?.id)}
                        >
                            <StoryRow
                                article={item}
                                showTopic
                                open={openId === item.id}
                                snap={snapId === item.id}
                                onToggle={toggle}
                                onPatch={onPatch}
                                onBlocked={onBlocked}
                            />
                        </PanelSlice>
                    )}
                    ListEmptyComponent={
                        !searching ? null : !settled ? (
                            <ActivityIndicator style={styles.waiting} color={theme.ink2} />
                        ) : (
                            <Notice
                                title={`No stories match “${term}”`}
                                body="Try a shorter word, or the name of a company or product."
                            />
                        )
                    }
                />
            </SafeAreaView>
        </GestureDetector>
    );
}

function TopicFilter({
    results,
    selected,
    onSelect,
}: {
    results: Article[];
    selected: Topic | null;
    onSelect: (next: Topic | null) => void;
}) {
    const theme = useTheme();
    const haptics = useHaptics();
    const counts = new Map<Topic, number>();
    for (const { genre } of results) {
        if (isTopic(genre)) counts.set(genre, (counts.get(genre) ?? 0) + 1);
    }
    if (counts.size < 2) return null;

    const options: [Topic | null, number][] = [
        [null, results.length],
        ...[...counts].sort((a, b) => b[1] - a[1]),
    ];

    return (
        <GestureScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.filters}
        >
            {options.map(([topic, count]) => {
                const on = topic === selected;
                return (
                    <Pressable
                        key={topic ?? 'all'}
                        onPress={() => {
                            haptics.selection();
                            onSelect(topic);
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                        style={[styles.filter, { backgroundColor: on ? theme.ink : theme.panel }]}
                    >
                        <Swatch topic={topic} size={16} />
                        <Text style={[styles.filter_text, { color: on ? theme.panel : theme.ink }]}>
                            {`${topicStyle(topic)?.short ?? 'All'} ${count}`}
                        </Text>
                    </Pressable>
                );
            })}
        </GestureScrollView>
    );
}

function Directory() {
    const getToken = useToken();
    const haptics = useHaptics();
    const [following, setFollowing] = useState<Topic[]>([]);
    const [counts, setCounts] = useState<Partial<Record<Topic, number>>>({});

    const refresh = useCallback(async () => {
        const [interests, visit] = await Promise.all([getInterests(), currentVisit()]);
        setFollowing(interests);
        const entries: [Topic, number][] = [];
        for (const [topic, stories] of await newByTopic(interests, visit)) {
            entries.push([topic, stories.length]);
        }
        setCounts(Object.fromEntries(entries));
    }, []);

    const run = useCallback(() => {
        refresh().catch((error) => console.warn('[browse] could not load topics:', error));
    }, [refresh]);

    useFocusEffect(run);
    useEffect(() => onInterestsChanged(run), [run]);

    const toggle = async (topic: Topic) => {
        haptics.selection();
        const next = !following.includes(topic);
        setFollowing((prev) =>
            next
                ? TOPICS.filter((t) => t === topic || prev.includes(t))
                : prev.filter((t) => t !== topic),
        );
        if (next) await addInterest(topic, getToken);
        else await removeInterest(topic, getToken);
    };

    const rest = TOPICS.filter((topic) => !following.includes(topic));
    const tiles = (topics: readonly Topic[], followed: boolean) => (
        <View style={styles.grid}>
            {topics.map((topic) => (
                <TopicTile
                    key={topic}
                    topic={topic}
                    followed={followed}
                    count={counts[topic]}
                    onToggle={() => toggle(topic)}
                />
            ))}
        </View>
    );

    return (
        <>
            <View style={styles.links}>
                <ListLink title="Most covered" detail="Last 48 hours" kind="covered" />
                <ListLink title="Everything" detail="Newest first" kind="everything" />
            </View>
            {following.length > 0 && (
                <>
                    <SectionTitle>Following</SectionTitle>
                    {tiles(following, true)}
                </>
            )}
            {rest.length > 0 && (
                <>
                    <SectionTitle>{following.length > 0 ? 'More topics' : 'Topics'}</SectionTitle>
                    {tiles(rest, false)}
                </>
            )}
        </>
    );
}

function ListLink({ title, detail, kind }: { title: string; detail: string; kind: string }) {
    const theme = useTheme();
    const haptics = useHaptics();
    return (
        <Pressable
            onPress={() => {
                haptics.light();
                router.push({ pathname: '/feed/[kind]', params: { kind } });
            }}
            accessibilityRole="button"
            style={(state) => [
                styles.link,
                { backgroundColor: theme.panel },
                state.pressed && styles.pressed,
            ]}
        >
            <Text style={[styles.link_title, { color: theme.ink }]}>{title}</Text>
            <Text style={[styles.detail, { color: theme.ink2 }]}>{detail}</Text>
        </Pressable>
    );
}

function TopicTile({
    topic,
    followed,
    count,
    onToggle,
}: {
    topic: Topic;
    followed: boolean;
    count: number | undefined;
    onToggle: () => void;
}) {
    const theme = useTheme();
    const haptics = useHaptics();
    const detail =
        !followed || count === undefined ? null : count > 0 ? `${count} new` : 'Nothing new';
    return (
        <View style={[styles.tile, { backgroundColor: theme.panel }]}>
            <Pressable
                onPress={() => {
                    haptics.light();
                    router.push({ pathname: '/topic/[name]', params: { name: topic } });
                }}
                accessibilityRole="button"
                accessibilityLabel={detail ? `${topic}, ${detail}` : topic}
                style={(state) => [styles.tile_open, state.pressed && styles.pressed]}
            >
                <Swatch topic={topic} size={34} />
                <View>
                    <Text
                        style={[styles.tile_name, { color: theme.ink }]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                    >
                        {topic}
                    </Text>
                    {detail && <Text style={[styles.detail, { color: theme.ink2 }]}>{detail}</Text>}
                </View>
            </Pressable>
            <Pressable
                onPress={onToggle}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={followed ? `Unfollow ${topic}` : `Follow ${topic}`}
                style={[styles.tile_toggle, { backgroundColor: followed ? theme.ink : theme.fill }]}
            >
                <Icon
                    name={followed ? 'check' : 'plus'}
                    color={followed ? theme.panel : theme.ink}
                    size={18}
                    weight={2.4}
                />
            </Pressable>
        </View>
    );
}

const styles = StyleSheet.create({
    screen: {
        flex: 1,
    },
    content: {
        paddingBottom: 28,
    },
    pressed: {
        opacity: 0.6,
    },
    waiting: {
        marginTop: 60,
    },
    search: {
        marginHorizontal: GUTTER,
        marginBottom: 10,
        minHeight: 52,
        borderRadius: 26,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 11,
        paddingHorizontal: 17,
    },
    search_input: {
        flex: 1,
        fontFamily: FONT.medium,
        fontSize: 17,
        paddingVertical: 12,
    },
    filters: {
        gap: 6,
        paddingHorizontal: GUTTER,
        paddingBottom: 10,
    },
    filter: {
        minHeight: 44,
        borderRadius: 22,
        paddingHorizontal: 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
    },
    filter_text: {
        fontFamily: FONT.headline,
        fontSize: 16,
    },
    links: {
        flexDirection: 'row',
        gap: 8,
        paddingHorizontal: GUTTER,
    },
    link: {
        flex: 1,
        borderRadius: 22,
        paddingHorizontal: 16,
        paddingVertical: 16,
        gap: 3,
    },
    link_title: {
        fontFamily: FONT.display,
        fontSize: 20,
    },
    detail: {
        fontFamily: FONT.medium,
        fontSize: 14,
        lineHeight: 18,
    },
    grid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        paddingHorizontal: GUTTER,
    },
    tile: {
        flexGrow: 1,
        flexBasis: '45%',
        maxWidth: '49%',
        minHeight: 116,
        borderRadius: 22,
    },
    tile_open: {
        flex: 1,
        justifyContent: 'space-between',
        gap: 12,
        paddingTop: 12,
        paddingBottom: 13,
        paddingHorizontal: 14,
    },
    tile_name: {
        fontFamily: FONT.display,
        fontSize: 19,
    },
    tile_toggle: {
        position: 'absolute',
        top: 12,
        right: 12,
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
