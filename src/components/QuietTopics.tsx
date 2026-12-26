import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { quietLabel } from '@/lib/today';
import type { Topic } from '@/lib/topics';
import { useHaptics } from '@/components/Haptics';
import { Icon } from '@/components/Icon';
import { FONT, useTheme } from '@/components/Theme';
import { Fold, Swatch, useProgress } from '@/components/ui';

const SWATCH = 26;
const RING = 3;
const STACKED = 5;

type OpenTopic = (topic: Topic) => void;

/** One line for the topics with nothing new, which opens to list them. */
export function QuietTopics({ topics, onOpenTopic }: { topics: Topic[]; onOpenTopic: OpenTopic }) {
    const theme = useTheme();
    const haptics = useHaptics();
    const [open, setOpen] = useState(false);
    const progress = useProgress(open, 220);
    const turn = useAnimatedStyle(() => ({
        transform: [{ rotate: `${progress.value * 180}deg` }],
    }));
    const label = quietLabel(topics);

    if (topics.length === 1) {
        return (
            <TopicLine
                topic={topics[0]}
                label={label}
                color={theme.ink2}
                onOpenTopic={onOpenTopic}
            />
        );
    }

    return (
        <View>
            <Pressable
                onPress={() => {
                    haptics.light();
                    setOpen((was) => !was);
                }}
                accessibilityRole="button"
                accessibilityLabel={`${label}: ${topics.join(', ')}`}
                accessibilityState={{ expanded: open }}
                style={(state) => [styles.row, state.pressed && styles.pressed]}
            >
                {!open && (
                    <View style={styles.stack}>
                        {topics.slice(0, STACKED).map((topic) => (
                            <View
                                key={topic}
                                style={[styles.ring, { backgroundColor: theme.wall }]}
                            >
                                <Swatch topic={topic} size={SWATCH} />
                            </View>
                        ))}
                    </View>
                )}
                <Text style={[styles.text, { color: theme.ink2 }]}>{label}</Text>
                <Animated.View style={turn}>
                    <Icon name="down" color={theme.ink2} size={22} weight={2.2} />
                </Animated.View>
            </Pressable>
            <Fold open={open} progress={progress}>
                {topics.map((topic) => (
                    <TopicLine
                        key={topic}
                        topic={topic}
                        label={topic}
                        color={theme.ink}
                        onOpenTopic={onOpenTopic}
                    />
                ))}
            </Fold>
        </View>
    );
}

function TopicLine({
    topic,
    label,
    color,
    onOpenTopic,
}: {
    topic: Topic;
    label: string;
    color: string;
    onOpenTopic: OpenTopic;
}) {
    const theme = useTheme();
    return (
        <Pressable
            onPress={() => onOpenTopic(topic)}
            accessibilityRole="button"
            style={(state) => [styles.row, state.pressed && styles.pressed]}
        >
            <Swatch topic={topic} size={SWATCH} />
            <Text style={[styles.text, { color }]}>{label}</Text>
            <Icon name="next" color={theme.ink2} size={22} weight={2.2} />
        </Pressable>
    );
}

const styles = StyleSheet.create({
    pressed: {
        opacity: 0.6,
    },
    row: {
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 13,
        paddingLeft: 16,
        paddingRight: 12,
        paddingVertical: 6,
    },
    stack: {
        flexDirection: 'row',
        marginLeft: -RING,
        marginRight: -RING,
        paddingLeft: 15,
    },
    ring: {
        padding: RING,
        marginLeft: -15,
        borderRadius: SWATCH * 0.31 + RING,
    },
    text: {
        flex: 1,
        fontFamily: FONT.headline,
        fontSize: 20,
        lineHeight: 24,
    },
});
