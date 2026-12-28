import { Fragment, useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import {
    ActivityIndicator,
    AppState,
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GestureDetector, ScrollView as GestureScrollView } from 'react-native-gesture-handler';
import { router, useFocusEffect } from 'expo-router';
import type Article from '@/lib/constants';
import { pickLead } from '@/lib/arrange';
import { domainForArticle } from '@/lib/domain';
import { onInterestsChanged, syncInterests } from '@/lib/interests';
import { isPrincipalSettled } from '@/lib/principal';
import { SYNC_LIMIT, SYNC_LIMIT_ALL, syncTopics } from '@/lib/services';
import { withoutPublisher } from '@/lib/stories';
import { newByTopic, todayTopics } from '@/lib/today';
import { tokenForReading } from '@/lib/token';
import { topicStyle, type Topic } from '@/lib/topics';
import { canRefreshArticles, deleteArticlesByAge, getLastQueryTime } from '@/lib/utilities';
import { ago, agoPhrase, sinceLabel, type Visit } from '@/lib/visit';
import { beginVisit, currentVisit, endVisit, markSynced } from '@/lib/visitStore';
import { useHaptics } from '@/components/Haptics';
import { useMotion } from '@/components/Motion';
import { QuietTopics } from '@/components/QuietTopics';
import { StoryRow, type StoryPatch } from '@/components/StoryRow';
import { useSwipeTabGesture } from '@/components/SwipeTabs';
import { FONT, useTheme } from '@/components/Theme';
import { useOpenStory } from '@/components/useOpenStory';
import { useToken } from '@/components/useToken';
import {
    Divider,
    GUTTER,
    Notice,
    PANEL_RADIUS,
    Panel,
    PillButton,
    ScreenTitle,
    SectionTitle,
    Swatch,
} from '@/components/ui';

const ROWS = 3;
const STALE_MS = 5 * 60 * 1000;

type Section = { topic: Topic; count: number; stories: Article[] };
type Leads = { since: string; ids: Partial<Record<Topic, string>> };

async function loadSections(
    topics: readonly Topic[],
    visit: Visit,
    leads: Leads,
): Promise<Section[]> {
    const found = await newByTopic(topics, visit);
    const sections: Section[] = [];
    for (const [topic, stories] of found) {
        const lead =
            stories.find((story) => story.id === leads.ids[topic]) ??
            pickLead(stories.filter((story) => !story.read_at)) ??
            pickLead(stories);
        leads.ids[topic] = lead?.id;
        const rows = stories.filter((story) => story !== lead).slice(0, ROWS);
        sections.push({ topic, count: stories.length, stories: lead ? [lead, ...rows] : [] });
    }
    return sections;
}

export default function TodayScreen() {
    const theme = useTheme();
    const haptics = useHaptics();
    const { scale } = useMotion();
    const getToken = useToken();
    const swipeGesture = useSwipeTabGesture('index');

    const [visit, setVisit] = useState<Visit | null>(null);
    const [sections, setSections] = useState<Section[]>([]);
    const [following, setFollowing] = useState(true);
    const [syncing, setSyncing] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [offline, setOffline] = useState<string | null>(null);

    const loadId = useRef(0);
    const synced = useRef({ topics: '', at: 0 });
    const leads = useRef<Leads>({ since: '', ids: {} });

    const { openId, snapId, toggle, beside, listRef, onScroll } = useOpenStory<ScrollView>();
    const sectionY = useRef<Partial<Record<Topic, number>>>({});

    const load = useCallback(
        async (force = false) => {
            const id = ++loadId.current;
            const { topics, following: picked } = await todayTopics();
            const current = await currentVisit();
            if (force || leads.current.since !== current.since) {
                leads.current = { since: current.since, ids: {} };
            }
            const cached = await loadSections(topics, current, leads.current);
            if (id !== loadId.current) return;

            setVisit(current);
            setFollowing(picked);
            setSections(cached);

            const key = topics.join();
            const fresh = Date.now() - synced.current.at < STALE_MS;
            if (!force && fresh && synced.current.topics === key) {
                setSyncing(false);
                return;
            }

            setSyncing(true);
            if (isPrincipalSettled()) syncInterests(getToken);

            const asked = new Date().toISOString();
            const reached = await syncTopics(
                [...topics],
                picked ? SYNC_LIMIT : SYNC_LIMIT_ALL,
                await tokenForReading(getToken),
            );
            const updated = await getLastQueryTime();
            const next = reached ? await loadSections(topics, current, leads.current) : null;
            if (id !== loadId.current) return;

            if (next) {
                synced.current = { topics: key, at: Date.now() };
                setSections(next);
                await markSynced(asked);
            }
            setOffline(reached ? null : updated ? ago(updated) : '');
            setSyncing(false);
        },
        [getToken],
    );

    const run = useCallback(
        (force?: boolean) =>
            load(force).catch((error) => {
                console.error('[today] load failed:', error);
                setSyncing(false);
            }),
        [load],
    );

    useFocusEffect(
        useCallback(() => {
            run();
        }, [run]),
    );

    useEffect(() => onInterestsChanged(() => run()), [run]);

    useEffect(() => {
        const sub = AppState.addEventListener('change', (state) => {
            if (state === 'active') beginVisit().then(() => run());
            else endVisit();
        });
        return () => sub.remove();
    }, [run]);

    const onRefresh = async () => {
        setRefreshing(true);
        try {
            if (await canRefreshArticles()) {
                await deleteArticlesByAge();
                await run(true);
            }
        } finally {
            setRefreshing(false);
        }
    };

    const updateStories = useCallback((change: (stories: Article[]) => Article[]) => {
        setSections((prev) =>
            prev.map((section) => {
                const stories = change(section.stories);
                const dropped = section.stories.length - stories.length;
                return { ...section, stories, count: section.count - dropped };
            }),
        );
    }, []);

    const onPatch = useCallback(
        (id: string, patch: StoryPatch) =>
            updateStories((stories) =>
                stories.map((story) => (story.id === id ? { ...story, ...patch } : story)),
            ),
        [updateStories],
    );

    const onBlocked = useCallback(
        (domain: string) => {
            updateStories((stories) =>
                stories
                    .filter((story) => domainForArticle(story) !== domain)
                    .map((story) => withoutPublisher(story, domain)),
            );
            run();
        },
        [updateStories, run],
    );

    const openTopic = (topic: Topic) => {
        haptics.light();
        router.push({ pathname: '/topic/[name]', params: { name: topic } });
    };

    const jumpTo = (topic: Topic) => {
        haptics.selection();
        listRef.current?.scrollTo({ y: sectionY.current[topic] ?? 0, animated: scale !== 0 });
    };

    const total = sections.reduce((sum, section) => sum + section.count, 0);
    const active = sections.filter((section) => section.count > 0);
    const quiet = sections.filter((section) => section.count === 0);
    const waiting = !visit || (syncing && total === 0);
    const stranded = !waiting && offline !== null && total === 0;
    const label = visit ? sinceLabel(visit) : '';

    const title =
        waiting || stranded
            ? 'Today'
            : total === 0
              ? 'You’re up to date'
              : `${total} new ${total === 1 ? 'story' : 'stories'}`;
    const subtitle = waiting || stranded ? undefined : total === 0 ? `Nothing new ${label}` : label;

    const children: ReactElement[] = [
        <View key="top">
            <ScreenTitle title={title} subtitle={subtitle} />
            {offline !== null && !syncing && total > 0 && (
                <Text style={[styles.offline, { color: theme.ink2 }]}>
                    {`Can’t reach Vantage.${offline && ` Last updated ${agoPhrase(offline)}.`}`}
                </Text>
            )}
            {active.length > 1 && <CountStrip sections={active} onPress={jumpTo} />}
        </View>,
    ];
    const sticky: number[] = [];

    if (waiting) {
        children.push(
            <ActivityIndicator key="wait" style={styles.waiting} color={theme.ink2} size="large" />,
        );
    } else if (stranded) {
        children.push(
            <Notice
                key="offline"
                title="Can’t reach Vantage"
                body="Check your connection, then pull down to try again."
            />,
        );
    } else {
        for (const { topic, count, stories } of active) {
            sticky.push(children.length);
            children.push(
                <View
                    key={`${topic}-header`}
                    onLayout={(event) => {
                        sectionY.current[topic] = event.nativeEvent.layout.y;
                    }}
                    style={{ backgroundColor: theme.wall }}
                >
                    <Pressable
                        onPress={() => openTopic(topic)}
                        accessibilityRole="button"
                        accessibilityLabel={`${topic}, ${count} new`}
                        style={styles.header}
                    >
                        <Swatch topic={topic} size={36} />
                        <Text
                            style={[styles.header_name, { color: theme.ink }]}
                            adjustsFontSizeToFit
                            numberOfLines={topic.includes(' ') ? 2 : 1}
                        >
                            {topic}
                        </Text>
                        <Text style={[styles.header_count, { color: theme.ink2 }]}>
                            {`${count} new`}
                        </Text>
                    </Pressable>
                    <PinnedCorners />
                </View>,
            );
            const left = count - stories.length;
            children.push(
                <Panel key={`${topic}-body`} style={styles.body}>
                    {stories.map((story, index) => (
                        <Fragment key={story.id}>
                            {index > 0 && (
                                <Divider
                                    hidden={beside(
                                        story.id,
                                        index > 1 ? stories[index - 1].id : undefined,
                                    )}
                                />
                            )}
                            <StoryRow
                                article={story}
                                lead={index === 0}
                                open={openId === story.id}
                                snap={snapId === story.id}
                                onToggle={toggle}
                                onPatch={onPatch}
                                onBlocked={onBlocked}
                            />
                        </Fragment>
                    ))}
                    {left > 0 && (
                        <PillButton
                            label={`${left} more in ${topicStyle(topic)?.short ?? topic}`}
                            onPress={() => openTopic(topic)}
                            style={styles.more}
                        />
                    )}
                </Panel>,
            );
        }
        if (following && active.length > 0 && quiet.length > 0) {
            children.push(
                <QuietTopics
                    key="quiet"
                    topics={quiet.map((section) => section.topic)}
                    onOpenTopic={openTopic}
                />,
            );
        }
    }
    if (!waiting) {
        children.push(
            <View key="end" style={styles.end}>
                <SectionTitle>
                    {total === 0
                        ? 'Read something earlier'
                        : `That’s everything ${sinceLabel(visit, true)}.`}
                </SectionTitle>
                <PillButton
                    label={following ? 'Show earlier stories' : 'Pick topics to follow'}
                    tone="panel"
                    onPress={() => {
                        haptics.light();
                        if (following) {
                            router.push({
                                pathname: '/feed/[kind]',
                                params: { kind: 'following' },
                            });
                        } else {
                            router.navigate('/browse');
                        }
                    }}
                    style={styles.end_button}
                />
            </View>,
        );
    }

    return (
        <GestureDetector gesture={swipeGesture}>
            <SafeAreaView
                style={[styles.screen, { backgroundColor: theme.wall }]}
                edges={['top', 'left', 'right']}
            >
                <ScrollView
                    ref={listRef}
                    onScroll={onScroll}
                    stickyHeaderIndices={sticky}
                    showsVerticalScrollIndicator={false}
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={onRefresh}
                            tintColor={theme.ink2}
                        />
                    }
                >
                    {children}
                </ScrollView>
            </SafeAreaView>
        </GestureDetector>
    );
}

/** Keeps the panel under a pinned header looking rounded as it scrolls away. */
function PinnedCorners() {
    const theme = useTheme();
    const corner = `M0 0H${PANEL_RADIUS}A${PANEL_RADIUS} ${PANEL_RADIUS} 0 0 0 0 ${PANEL_RADIUS}Z`;
    return (
        <View style={styles.corners} pointerEvents="none">
            <Svg width={PANEL_RADIUS} height={PANEL_RADIUS}>
                <Path d={corner} fill={theme.wall} />
            </Svg>
            <Svg width={PANEL_RADIUS} height={PANEL_RADIUS} style={styles.mirrored}>
                <Path d={corner} fill={theme.wall} />
            </Svg>
        </View>
    );
}

function CountStrip({
    sections,
    onPress,
}: {
    sections: Section[];
    onPress: (topic: Topic) => void;
}) {
    const theme = useTheme();
    const scrolls = sections.length > 4;
    const cells = sections.map(({ topic, count }) => (
        <Pressable
            key={topic}
            onPress={() => onPress(topic)}
            accessibilityRole="button"
            accessibilityLabel={`${topic}, ${count} new. Jump to it.`}
            style={(state) => [
                styles.cell,
                { backgroundColor: theme.panel },
                !scrolls && { flexGrow: count, flexBasis: 0 },
                state.pressed && styles.pressed,
            ]}
        >
            <View style={styles.cell_top}>
                <Text style={[styles.cell_count, { color: theme.ink }]}>{count}</Text>
                <Swatch topic={topic} size={22} />
            </View>
            <Text style={[styles.cell_name, { color: theme.ink }]} numberOfLines={1}>
                {topicStyle(topic)?.short}
            </Text>
        </Pressable>
    ));

    return scrolls ? (
        <GestureScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.strip}
        >
            {cells}
        </GestureScrollView>
    ) : (
        <View style={styles.strip}>{cells}</View>
    );
}

const styles = StyleSheet.create({
    screen: {
        flex: 1,
    },
    pressed: {
        opacity: 0.6,
    },
    offline: {
        fontFamily: FONT.medium,
        fontSize: 15,
        paddingHorizontal: 16,
        paddingBottom: 14,
    },
    waiting: {
        marginTop: 120,
    },
    strip: {
        flexDirection: 'row',
        gap: 6,
        paddingHorizontal: GUTTER,
        paddingBottom: 18,
    },
    cell: {
        minWidth: 84,
        minHeight: 78,
        borderRadius: 20,
        paddingTop: 9,
        paddingBottom: 11,
        paddingLeft: 14,
        paddingRight: 12,
        justifyContent: 'space-between',
    },
    cell_top: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 10,
    },
    cell_count: {
        fontFamily: FONT.display,
        fontSize: 27,
        lineHeight: 32,
    },
    cell_name: {
        fontFamily: FONT.headline,
        fontSize: 15,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 13,
        paddingHorizontal: 16,
        paddingTop: 8,
        paddingBottom: 12,
    },
    header_name: {
        flex: 1,
        fontFamily: FONT.display,
        fontSize: 30,
        letterSpacing: -0.3,
    },
    header_count: {
        fontFamily: FONT.headline,
        fontSize: 17,
    },
    corners: {
        position: 'absolute',
        top: '100%',
        left: GUTTER,
        right: GUTTER,
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
    mirrored: {
        transform: [{ scaleX: -1 }],
    },
    body: {
        marginBottom: 18,
        paddingVertical: GUTTER,
    },
    more: {
        marginHorizontal: GUTTER,
        marginTop: 4,
    },
    end: {
        paddingBottom: 28,
    },
    end_button: {
        marginHorizontal: GUTTER,
    },
});
