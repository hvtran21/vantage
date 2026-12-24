import { useEffect } from 'react';
import { Stack } from 'expo-router';
import * as SystemUI from 'expo-system-ui';
import { StatusBar } from 'expo-status-bar';
import { ClerkProvider, ClerkLoaded } from '@clerk/expo';
import { tokenCache } from '@clerk/expo/token-cache';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ActionSheetProvider } from '@/components/ArticleActionSheet';
import { PrincipalSync } from '@/components/PrincipalSync';
import { MotionProvider, useMotion } from '@/components/Motion';
import { HapticsProvider } from '@/components/Haptics';
import { ThemeProvider, useTheme } from '@/components/Theme';
import { scaleMs } from '@/lib/motion';

const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY!;

function AppNavigator() {
    const { scale } = useMotion();
    const theme = useTheme();

    const screenAnimation = scale === 0 ? 'none' : 'fade';
    const pushAnimation = scale === 0 ? 'none' : 'slide_from_right';

    useEffect(() => {
        SystemUI.setBackgroundColorAsync(theme.wall).catch((error) => {
            console.warn('[system-ui] could not set window background:', error);
        });
    }, [theme]);

    return (
        <>
            <StatusBar style={theme.dark ? 'light' : 'dark'} />
            <Stack
                screenOptions={{
                    headerShown: false,
                    contentStyle: { backgroundColor: theme.wall },
                    animation: screenAnimation,
                    animationDuration: scaleMs(scale, 300),
                }}
            >
                <Stack.Screen name="index" />
                <Stack.Screen name="welcome" />
                <Stack.Screen name="sign-in" />
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="topic/[name]" options={{ animation: pushAnimation }} />
                <Stack.Screen name="feed/[kind]" options={{ animation: pushAnimation }} />
            </Stack>
        </>
    );
}

export default function RootLayout() {
    return (
        <GestureHandlerRootView style={{ flex: 1 }}>
            <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
                <ClerkLoaded>
                    <PrincipalSync />
                    <SafeAreaProvider>
                        <ThemeProvider>
                            <MotionProvider>
                                <HapticsProvider>
                                    <ActionSheetProvider>
                                        <AppNavigator />
                                    </ActionSheetProvider>
                                </HapticsProvider>
                            </MotionProvider>
                        </ThemeProvider>
                    </SafeAreaProvider>
                </ClerkLoaded>
            </ClerkProvider>
        </GestureHandlerRootView>
    );
}
