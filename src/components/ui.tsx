import { useEffect, useState, type ReactNode } from 'react';
import {
    Pressable,
    StyleSheet,
    Text,
    View,
    type GestureResponderEvent,
    type LayoutChangeEvent,
    type StyleProp,
    type ViewStyle,
} from 'react-native';
import Animated, {
    interpolateColor,
    useAnimatedStyle,
    useSharedValue,
    withTiming,
    type SharedValue,
} from 'react-native-reanimated';
import { FONT, useTheme } from '@/components/Theme';
import { Icon, type IconName } from '@/components/Icon';
import { useMotion } from '@/components/Motion';
import { scaleMs } from '@/lib/motion';
import { topicStyle } from '@/lib/topics';

export const PANEL_RADIUS = 26;
export const GUTTER = 8;

const pressed = { opacity: 0.6 };

export function Swatch({ topic, size = 28 }: { topic: string | null; size?: number }) {
    const style = topicStyle(topic);
    if (!style) return null;
    return (
        <View
            style={{
                width: size,
                height: size,
                borderRadius: size * 0.31,
                backgroundColor: style.color,
            }}
        />
    );
}

export function ScreenTitle({ title, subtitle }: { title: string; subtitle?: string }) {
    const theme = useTheme();
    return (
        <View style={styles.title_block} accessible accessibilityRole="header">
            <Text style={[styles.title, { color: theme.ink }]}>{title}</Text>
            {subtitle && <Text style={[styles.title, { color: theme.ink2 }]}>{subtitle}</Text>}
        </View>
    );
}

export function SectionTitle({ children }: { children: string }) {
    const theme = useTheme();
    return (
        <Text accessibilityRole="header" style={[styles.section_title, { color: theme.ink }]}>
            {children}
        </Text>
    );
}

export function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
    const theme = useTheme();
    return <View style={[styles.panel, { backgroundColor: theme.panel }, style]}>{children}</View>;
}

/** The line between two stories. Keeps its space when hidden. */
export function Divider({ hidden = false }: { hidden?: boolean }) {
    const theme = useTheme();
    return <View style={[styles.divider, !hidden && { backgroundColor: theme.divider }]} />;
}

/** One row of a long list, drawn as a slice of a single panel. */
export function PanelSlice({
    first,
    last,
    hideDivider,
    children,
}: {
    first: boolean;
    last: boolean;
    hideDivider: boolean;
    children: ReactNode;
}) {
    const theme = useTheme();
    return (
        <View
            style={[
                styles.slice,
                { backgroundColor: theme.panel },
                first && styles.slice_first,
                last && styles.slice_last,
            ]}
        >
            {!first && <Divider hidden={hideDivider} />}
            {children}
        </View>
    );
}

export function PillButton({
    label,
    onPress,
    tone = 'fill',
    icon,
    danger = false,
    disabled = false,
    style,
}: {
    label: string;
    onPress: () => void;
    tone?: 'ink' | 'fill' | 'panel';
    icon?: IconName;
    danger?: boolean;
    disabled?: boolean;
    style?: StyleProp<ViewStyle>;
}) {
    const theme = useTheme();
    const color = tone === 'ink' ? theme.panel : danger ? theme.danger : theme.ink;
    return (
        <Pressable
            onPress={onPress}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityState={{ disabled }}
            style={(state) => [
                styles.pill,
                { backgroundColor: theme[tone] },
                (state.pressed || disabled) && pressed,
                style,
            ]}
        >
            {icon && <Icon name={icon} color={color} size={20} weight={2.4} />}
            <Text
                style={[styles.pill_text, { color }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
            >
                {label}
            </Text>
        </Pressable>
    );
}

export function CircleButton({
    icon,
    label,
    onPress,
    tone,
    filled,
}: {
    icon: IconName;
    label: string;
    onPress: (event: GestureResponderEvent) => void;
    tone: 'fill' | 'panel';
    filled?: boolean;
}) {
    const theme = useTheme();
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={(state) => [
                styles.circle,
                { backgroundColor: theme[tone] },
                state.pressed && pressed,
            ]}
        >
            <Icon name={icon} color={theme.ink} size={21} filled={filled} />
        </Pressable>
    );
}

/** A value that animates to 1 while `on`, following the motion setting. */
export function useProgress(on: boolean, ms: number): SharedValue<number> {
    const { scale } = useMotion();
    const progress = useSharedValue(on ? 1 : 0);
    useEffect(() => {
        progress.value = withTiming(on ? 1 : 0, { duration: scaleMs(scale, ms) });
    }, [on, ms, scale, progress]);
    return progress;
}

/** Content that unfolds as `progress` runs to 1. */
export function Fold({
    open,
    progress,
    children,
}: {
    open: boolean;
    progress: SharedValue<number>;
    children: ReactNode;
}) {
    const { scale } = useMotion();
    const height = useSharedValue(0);
    const [used, setUsed] = useState(open);
    if (open && !used) setUsed(true);

    const style = useAnimatedStyle(() => ({
        height: height.value * progress.value,
        opacity: progress.value,
    }));

    const onLayout = (event: LayoutChangeEvent) => {
        const next = event.nativeEvent.layout.height;
        height.value =
            height.value === 0 ? next : withTiming(next, { duration: scaleMs(scale, 180) });
    };

    return (
        <Animated.View
            style={[styles.fold, style]}
            pointerEvents={open ? 'auto' : 'none'}
            accessibilityElementsHidden={!open}
            importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
        >
            {used && (
                <View style={styles.fold_inner} onLayout={onLayout}>
                    {children}
                </View>
            )}
        </Animated.View>
    );
}

export function Toggle({
    value,
    onChange,
    label,
}: {
    value: boolean;
    onChange: (next: boolean) => void;
    label: string;
}) {
    const theme = useTheme();
    const progress = useProgress(value, 160);
    const { fill, ink, ink2, panel } = theme;
    const track = useAnimatedStyle(() => ({
        backgroundColor: interpolateColor(progress.value, [0, 1], [fill, ink]),
    }));
    const thumb = useAnimatedStyle(() => ({
        backgroundColor: interpolateColor(progress.value, [0, 1], [ink2, panel]),
        transform: [{ translateX: progress.value * 22 }],
    }));
    return (
        <Pressable
            onPress={() => onChange(!value)}
            hitSlop={8}
            accessibilityRole="switch"
            accessibilityLabel={label}
            accessibilityState={{ checked: value }}
        >
            <Animated.View style={[styles.track, track]}>
                <Animated.View style={[styles.thumb, thumb]} />
            </Animated.View>
        </Pressable>
    );
}

export function Segmented<T extends string>({
    options,
    value,
    onChange,
}: {
    options: { value: T; label: string }[];
    value: T;
    onChange: (next: T) => void;
}) {
    const theme = useTheme();
    return (
        <View style={[styles.segmented, { backgroundColor: theme.fill }]}>
            {options.map((option) => {
                const on = option.value === value;
                return (
                    <Pressable
                        key={option.value}
                        onPress={() => onChange(option.value)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        style={[styles.segment, on && { backgroundColor: theme.ink }]}
                    >
                        <Text
                            style={[styles.segment_text, { color: on ? theme.panel : theme.ink }]}
                        >
                            {option.label}
                        </Text>
                    </Pressable>
                );
            })}
        </View>
    );
}

export function Notice({
    title,
    body,
    action,
}: {
    title: string;
    body: string;
    action?: ReactNode;
}) {
    const theme = useTheme();
    return (
        <Panel style={styles.notice}>
            <Text style={[styles.notice_title, { color: theme.ink }]}>{title}</Text>
            <Text style={[styles.notice_body, { color: theme.ink2 }]}>{body}</Text>
            {action}
        </Panel>
    );
}

const styles = StyleSheet.create({
    title_block: {
        paddingHorizontal: 16,
        paddingTop: 14,
        paddingBottom: 16,
    },
    title: {
        fontFamily: FONT.display,
        fontSize: 37,
        lineHeight: 40,
        letterSpacing: -0.4,
    },
    section_title: {
        fontFamily: FONT.display,
        fontSize: 22,
        lineHeight: 26,
        paddingHorizontal: 16,
        paddingTop: 20,
        paddingBottom: 10,
    },
    panel: {
        borderRadius: PANEL_RADIUS,
        marginHorizontal: GUTTER,
        marginBottom: 10,
        overflow: 'hidden',
    },
    divider: {
        height: 1,
        marginHorizontal: 16,
    },
    slice: {
        marginHorizontal: GUTTER,
    },
    slice_first: {
        borderTopLeftRadius: PANEL_RADIUS,
        borderTopRightRadius: PANEL_RADIUS,
        paddingTop: GUTTER,
    },
    slice_last: {
        borderBottomLeftRadius: PANEL_RADIUS,
        borderBottomRightRadius: PANEL_RADIUS,
        paddingBottom: GUTTER,
        marginBottom: 10,
    },
    pill: {
        minHeight: 48,
        borderRadius: 24,
        paddingHorizontal: 18,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 7,
    },
    pill_text: {
        fontFamily: FONT.headline,
        fontSize: 17,
        flexShrink: 1,
    },
    circle: {
        width: 48,
        height: 48,
        borderRadius: 24,
        alignItems: 'center',
        justifyContent: 'center',
    },
    fold: {
        overflow: 'hidden',
    },
    fold_inner: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
    },
    track: {
        width: 54,
        height: 32,
        borderRadius: 16,
        padding: 3,
    },
    thumb: {
        width: 26,
        height: 26,
        borderRadius: 13,
    },
    segmented: {
        flexDirection: 'row',
        gap: 4,
        padding: 4,
        borderRadius: 26,
        marginHorizontal: GUTTER,
        marginBottom: GUTTER,
    },
    segment: {
        flex: 1,
        minHeight: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
    },
    segment_text: {
        fontFamily: FONT.headline,
        fontSize: 16,
    },
    notice: {
        padding: 18,
        gap: 6,
    },
    notice_title: {
        fontFamily: FONT.display,
        fontSize: 22,
        lineHeight: 26,
    },
    notice_body: {
        fontFamily: FONT.body,
        fontSize: 17,
        lineHeight: 24,
    },
});
