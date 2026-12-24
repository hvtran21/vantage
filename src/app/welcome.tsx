import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Animated, { interpolateColor, useAnimatedStyle } from 'react-native-reanimated';
import { initializeDatabase } from '@/lib/database';
import { addInterest } from '@/lib/interests';
import { TOPICS, topicStyle, type Topic } from '@/lib/topics';
import { useHaptics } from '@/components/Haptics';
import { Icon } from '@/components/Icon';
import { FONT, useTheme } from '@/components/Theme';
import { GUTTER, PillButton, ScreenTitle, useProgress } from '@/components/ui';

export default function WelcomePage() {
    const theme = useTheme();
    const haptics = useHaptics();
    const [picked, setPicked] = useState<Topic[]>([]);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        initializeDatabase();
    }, []);

    const toggle = (topic: Topic) => {
        haptics.selection();
        setPicked((prev) =>
            prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic],
        );
    };

    const submit = async () => {
        haptics.light();
        setSubmitting(true);
        for (const topic of picked) {
            await addInterest(topic);
        }
        router.replace('/sign-in');
    };

    return (
        <SafeAreaView style={[styles.screen, { backgroundColor: theme.wall }]}>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
                <ScreenTitle title={'What do you want\nto keep up with?'} />
                <View style={styles.grid}>
                    {TOPICS.map((topic) => (
                        <TopicPick
                            key={topic}
                            topic={topic}
                            picked={picked.includes(topic)}
                            onPress={() => toggle(topic)}
                        />
                    ))}
                </View>
            </ScrollView>
            <PillButton
                label={
                    picked.length === 0
                        ? 'Show me everything'
                        : `Follow ${picked.length} topic${picked.length === 1 ? '' : 's'}`
                }
                tone="ink"
                disabled={submitting}
                onPress={submit}
                style={styles.submit}
            />
        </SafeAreaView>
    );
}

const BLOCK = 22;
const FILL = 40;

function TopicPick({
    topic,
    picked,
    onPress,
}: {
    topic: Topic;
    picked: boolean;
    onPress: () => void;
}) {
    const theme = useTheme();
    const progress = useProgress(picked, 280);
    const { ink } = theme;
    const { color, on } = topicStyle(topic)!;

    const block = useAnimatedStyle(() => ({
        transform: [{ scale: 1 + progress.value * (FILL - 1) }],
    }));
    const label = useAnimatedStyle(() => ({
        color: interpolateColor(progress.value, [0, 0.5], [ink, on]),
    }));
    const tick = useAnimatedStyle(() => ({ opacity: progress.value }));

    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: picked }}
            accessibilityLabel={topic}
            style={[styles.pick, { backgroundColor: theme.panel }]}
        >
            <View style={styles.block_slot}>
                <Animated.View style={[styles.block, { backgroundColor: color }, block]} />
                <Animated.View style={[styles.tick, tick]}>
                    <Icon name="check" color={on} size={BLOCK} weight={2.6} />
                </Animated.View>
            </View>
            <Animated.Text style={[styles.pick_name, label]}>{topic}</Animated.Text>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    screen: {
        flex: 1,
    },
    content: {
        paddingTop: 10,
        paddingBottom: 20,
    },
    grid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        paddingHorizontal: GUTTER,
    },
    pick: {
        flexGrow: 1,
        flexBasis: '45%',
        minHeight: 82,
        borderRadius: 20,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 11,
        paddingHorizontal: 14,
        overflow: 'hidden',
    },
    block_slot: {
        width: BLOCK,
        height: BLOCK,
    },
    block: {
        width: BLOCK,
        height: BLOCK,
        borderRadius: 7,
    },
    tick: {
        position: 'absolute',
    },
    pick_name: {
        flex: 1,
        fontFamily: FONT.display,
        fontSize: 19,
        lineHeight: 21,
    },
    submit: {
        minHeight: 56,
        borderRadius: 28,
        marginHorizontal: GUTTER,
        marginBottom: 10,
    },
});
