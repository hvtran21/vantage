import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { topicFeed } from '@/lib/feeds';
import { addInterest, getInterests, removeInterest } from '@/lib/interests';
import { newByTopic } from '@/lib/today';
import { isTopic, type Topic } from '@/lib/topics';
import { sinceLabel, type Visit } from '@/lib/visit';
import { currentVisit } from '@/lib/visitStore';
import { useHaptics } from '@/components/Haptics';
import { StoryList } from '@/components/StoryList';
import { FONT, useTheme } from '@/components/Theme';
import { useToken } from '@/components/useToken';
import { CircleButton, PillButton, Swatch } from '@/components/ui';

export default function TopicScreen() {
    const { name } = useLocalSearchParams<{ name: string }>();
    return isTopic(name) ? <TopicStories key={name} topic={name} /> : <Redirect href="/(tabs)" />;
}

function TopicStories({ topic }: { topic: Topic }) {
    const theme = useTheme();
    const haptics = useHaptics();
    const getToken = useToken();
    const [following, setFollowing] = useState<boolean | null>(null);
    const [visit, setVisit] = useState<Visit | null>(null);
    const [count, setCount] = useState(0);

    const createFeed = useCallback(() => topicFeed(topic, getToken), [topic, getToken]);

    useEffect(() => {
        (async () => {
            const [interests, current] = await Promise.all([getInterests(), currentVisit()]);
            const followed = interests.includes(topic);
            setFollowing(followed);
            setVisit(current);
            if (followed) {
                const found = await newByTopic(interests, current);
                setCount(found.get(topic)?.length ?? 0);
            }
        })().catch((error) => console.warn('[topic] could not load header:', error));
    }, [topic]);

    const toggleFollow = async () => {
        haptics.selection();
        const next = !following;
        setFollowing(next);
        if (next) {
            await addInterest(topic, getToken);
        } else if (!(await removeInterest(topic, getToken))) {
            setFollowing(true);
        }
    };

    const header = (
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
                {following !== null && (
                    <PillButton
                        label={following ? 'Following' : 'Follow'}
                        icon={following ? 'check' : 'plus'}
                        tone={following ? 'panel' : 'ink'}
                        onPress={toggleFollow}
                    />
                )}
            </View>
            <View style={styles.heading}>
                <Swatch topic={topic} size={68} />
                <View style={styles.heading_text}>
                    <Text
                        accessibilityRole="header"
                        style={[styles.name, { color: theme.ink }]}
                        adjustsFontSizeToFit
                        numberOfLines={2}
                    >
                        {topic}
                    </Text>
                    {count > 0 && visit && (
                        <Text style={[styles.count, { color: theme.ink2 }]}>
                            {`${count} new ${sinceLabel(visit, true)}`}
                        </Text>
                    )}
                </View>
            </View>
        </>
    );

    return (
        <SafeAreaView
            style={[styles.screen, { backgroundColor: theme.wall }]}
            edges={['top', 'left', 'right']}
        >
            <StoryList
                createFeed={createFeed}
                header={header}
                visit={visit}
                leads
                empty={{
                    title: 'Nothing here yet',
                    body: `No recent stories about ${topic}. Pull down to check again.`,
                }}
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
        justifyContent: 'space-between',
        paddingHorizontal: 8,
        paddingTop: 6,
    },
    heading: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 15,
        paddingHorizontal: 16,
        paddingTop: 18,
        paddingBottom: 18,
    },
    heading_text: {
        flex: 1,
        gap: 4,
    },
    name: {
        fontFamily: FONT.display,
        fontSize: 32,
        lineHeight: 35,
        letterSpacing: -0.4,
    },
    count: {
        fontFamily: FONT.medium,
        fontSize: 16,
    },
});
