import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { coveredFeed, everythingFeed, followingFeed, type Feed } from '@/lib/feeds';
import { SYNC_LIMIT, SYNC_LIMIT_ALL } from '@/lib/services';
import { todayTopics } from '@/lib/today';
import { useHaptics } from '@/components/Haptics';
import { StoryList } from '@/components/StoryList';
import { useTheme } from '@/components/Theme';
import { useToken } from '@/components/useToken';
import { CircleButton, ScreenTitle } from '@/components/ui';

const KINDS = {
    following: { title: 'Your topics', subtitle: 'newest first' },
    everything: { title: 'Everything', subtitle: 'newest first' },
    covered: { title: 'Most covered', subtitle: 'in the last 48 hours' },
};
type Kind = keyof typeof KINDS;

export default function FeedScreen() {
    const { kind } = useLocalSearchParams<{ kind: string }>();
    return kind in KINDS ? <FeedStories kind={kind as Kind} /> : <Redirect href="/(tabs)" />;
}

function FeedStories({ kind }: { kind: Kind }) {
    const theme = useTheme();
    const haptics = useHaptics();
    const getToken = useToken();

    const createFeed = useCallback(
        (refresh: boolean): Feed => {
            if (kind === 'covered') return coveredFeed(getToken);
            if (kind === 'everything') return everythingFeed(getToken);
            let feed: Feed | undefined;
            return {
                next: async () => {
                    if (!feed) {
                        const { topics, following } = await todayTopics();
                        const limit = following ? SYNC_LIMIT : SYNC_LIMIT_ALL;
                        feed = followingFeed(topics, getToken, refresh, limit);
                    }
                    return feed.next();
                },
            };
        },
        [kind, getToken],
    );

    return (
        <SafeAreaView
            style={[styles.screen, { backgroundColor: theme.wall }]}
            edges={['top', 'left', 'right']}
        >
            <StoryList
                createFeed={createFeed}
                showTopic
                header={
                    <>
                        <View style={styles.bar}>
                            <CircleButton
                                icon="back"
                                label="Go back"
                                tone="panel"
                                onPress={() => {
                                    haptics.light();
                                    router.back();
                                }}
                            />
                        </View>
                        <ScreenTitle {...KINDS[kind]} />
                    </>
                }
                empty={{ title: 'Nothing here yet', body: 'Pull down to check again.' }}
            />
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    screen: {
        flex: 1,
    },
    bar: {
        flexDirection: 'row',
        paddingHorizontal: 8,
        paddingTop: 6,
    },
});
