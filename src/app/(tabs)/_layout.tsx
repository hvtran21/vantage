import type { ComponentProps } from 'react';
import { Tabs } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONT, useTheme } from '@/components/Theme';
import { Icon, type IconName } from '@/components/Icon';
import { useHaptics } from '@/components/Haptics';
import { useMotion } from '@/components/Motion';
import { scaleMs } from '@/lib/motion';

const ICONS: Record<string, IconName> = {
    index: 'today',
    browse: 'browse',
    saved: 'saved',
    settings: 'settings',
};
const FILLS = new Set(['index', 'saved']);

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

function TabBar({ state, descriptors, navigation }: TabBarProps) {
    const theme = useTheme();
    const haptics = useHaptics();
    const insets = useSafeAreaInsets();

    return (
        <View
            accessibilityRole="tablist"
            style={[
                styles.bar,
                {
                    backgroundColor: theme.wall,
                    borderTopColor: theme.line,
                    paddingBottom: Math.max(insets.bottom - 8, 8),
                },
            ]}
        >
            {state.routes.map((route, index) => {
                const focused = state.index === index;
                const color = focused ? theme.ink : theme.ink2;
                const label = descriptors[route.key].options.title ?? route.name;

                const onPress = () => {
                    const event = navigation.emit({
                        type: 'tabPress',
                        target: route.key,
                        canPreventDefault: true,
                    });
                    if (!focused && !event.defaultPrevented) {
                        haptics.selection();
                        navigation.navigate(route.name);
                    }
                };

                return (
                    <Pressable
                        key={route.key}
                        onPress={onPress}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: focused }}
                        accessibilityLabel={label}
                        style={(press) => [styles.item, press.pressed && styles.pressed]}
                    >
                        <Icon
                            name={ICONS[route.name] ?? 'today'}
                            color={color}
                            filled={focused && FILLS.has(route.name)}
                            weight={focused ? 2.1 : 1.8}
                        />
                        <Text
                            maxFontSizeMultiplier={1.3}
                            style={[styles.label, { color }, focused && styles.label_focused]}
                        >
                            {label}
                        </Text>
                    </Pressable>
                );
            })}
        </View>
    );
}

export default function TabLayout() {
    const { scale } = useMotion();
    const theme = useTheme();

    return (
        <Tabs
            tabBar={(props) => <TabBar {...props} />}
            screenOptions={{
                headerShown: false,
                sceneStyle: { backgroundColor: theme.wall },
                animation: 'shift',
                transitionSpec: {
                    animation: 'timing',
                    config: { duration: scaleMs(scale, 180) },
                },
            }}
        >
            <Tabs.Screen name="index" options={{ title: 'Today' }} />
            <Tabs.Screen name="browse" options={{ title: 'Browse' }} />
            <Tabs.Screen name="saved" options={{ title: 'Saved' }} />
            <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
        </Tabs>
    );
}

const styles = StyleSheet.create({
    bar: {
        flexDirection: 'row',
        paddingTop: 7,
        borderTopWidth: StyleSheet.hairlineWidth,
    },
    item: {
        flex: 1,
        minHeight: 48,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 3,
    },
    pressed: {
        opacity: 0.6,
    },
    label: {
        fontFamily: FONT.medium,
        fontSize: 12,
    },
    label_focused: {
        fontFamily: FONT.semibold,
    },
});
