import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GestureDetector } from 'react-native-gesture-handler';
import { router, useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth, useUser } from '@clerk/expo';
import * as ExpoHaptics from 'expo-haptics';
import {
    clearLocalBlocklist,
    listBlocked,
    listReportedDomains,
    syncBlockedSources,
    unblockSource,
    type BlockedSource,
} from '@/lib/sources';
import { deleteAccount } from '@/lib/account';
import { clearLocalInterests } from '@/lib/interests';
import type { MotionPreference } from '@/lib/motion';
import { isPrincipalSettled } from '@/lib/principal';
import { clearReadHistory, countReadArticles, getHideRead, setHideRead } from '@/lib/readState';
import { clearLocalSavedArticles } from '@/lib/savedArticles';
import { useHaptics } from '@/components/Haptics';
import { useMotion } from '@/components/Motion';
import { useSwipeTabGesture } from '@/components/SwipeTabs';
import { FONT, useTheme, useThemeMode, type ThemeMode } from '@/components/Theme';
import { GUTTER, Panel, PillButton, ScreenTitle, Segmented, Toggle } from '@/components/ui';

const APPEARANCE_OPTIONS: { value: ThemeMode; label: string }[] = [
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
    { value: 'system', label: 'System' },
];

const MOTION_OPTIONS: { value: MotionPreference; label: string }[] = [
    { value: 'snappy', label: 'Snappy' },
    { value: 'default', label: 'Default' },
    { value: 'off', label: 'Off' },
];

function Row({ label, detail, control }: { label: string; detail?: string; control?: ReactNode }) {
    const theme = useTheme();
    return (
        <View style={styles.row}>
            <View style={styles.row_text}>
                <Text style={[styles.label, { color: theme.ink }]}>{label}</Text>
                {detail && <Text style={[styles.detail, { color: theme.ink2 }]}>{detail}</Text>}
            </View>
            {control}
        </View>
    );
}

function Look() {
    const { mode, setMode } = useThemeMode();
    const { preference, setPreference } = useMotion();
    const { enabled, setEnabled, selection } = useHaptics();

    const toggleHaptics = (next: boolean) => {
        setEnabled(next);
        if (next) ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light).catch(() => {});
    };

    return (
        <Panel>
            <Row label="Appearance" />
            <Segmented
                options={APPEARANCE_OPTIONS}
                value={mode}
                onChange={(next) => {
                    selection();
                    setMode(next);
                }}
            />
            <Row label="Motion" detail="How fast things open, fade and slide." />
            <Segmented
                options={MOTION_OPTIONS}
                value={preference}
                onChange={(next) => {
                    selection();
                    setPreference(next);
                }}
            />
            <Row
                label="Haptics"
                detail="A light tap when you open, save or switch."
                control={<Toggle label="Haptics" value={enabled} onChange={toggleHaptics} />}
            />
        </Panel>
    );
}

function Reading() {
    const haptics = useHaptics();
    const [hideRead, setHideReadState] = useState(false);
    const [count, setCount] = useState<number | null>(null);

    useFocusEffect(
        useCallback(() => {
            let cancelled = false;
            Promise.all([getHideRead(), countReadArticles()])
                .then(([hidden, total]) => {
                    if (cancelled) return;
                    setHideReadState(hidden);
                    setCount(total);
                })
                .catch((error) => console.warn('[settings] could not load reading:', error));
            return () => {
                cancelled = true;
            };
        }, []),
    );

    const toggleHideRead = (next: boolean) => {
        haptics.selection();
        setHideReadState(next);
        setHideRead(next).catch((error) => {
            console.warn('[settings] could not store hide-read preference:', error);
            setHideReadState(!next);
        });
    };

    const clear = () => {
        haptics.warning();
        setCount(0);
        clearReadHistory().catch((error) => {
            console.warn('[settings] could not clear read history:', error);
            countReadArticles()
                .then(setCount)
                .catch(() => {});
        });
    };

    const total = count ?? 0;

    return (
        <Panel>
            <Row
                label="Hide read stories"
                detail={hideRead ? 'Gone from your lists.' : 'Dimmed, but still listed.'}
                control={
                    <Toggle label="Hide read stories" value={hideRead} onChange={toggleHideRead} />
                }
            />
            <Row
                label="Reading history"
                detail={
                    count === null
                        ? undefined
                        : total === 0
                          ? 'Nothing read yet. This stays on your device.'
                          : `${total} ${total === 1 ? 'story' : 'stories'}. This stays on your device.`
                }
                control={total > 0 && <PillButton label="Clear" onPress={clear} />}
            />
        </Panel>
    );
}

function BlockedOutlets() {
    const { isSignedIn, getToken } = useAuth();
    const haptics = useHaptics();
    const [sources, setSources] = useState<BlockedSource[]>([]);
    const [reported, setReported] = useState<string[]>([]);

    const load = useCallback(
        async (cancelled: () => boolean = () => false) => {
            const token = isSignedIn ? await getToken() : null;
            if (isPrincipalSettled()) await syncBlockedSources(token);
            if (cancelled()) return;
            const blocked = await listBlocked();
            if (cancelled()) return;
            setSources(blocked);
            setReported(token ? await listReportedDomains(token) : []);
        },
        [isSignedIn, getToken],
    );

    const loadRef = useRef(load);
    loadRef.current = load;

    useFocusEffect(
        useCallback(() => {
            let cancelled = false;
            loadRef
                .current(() => cancelled)
                .catch((error) => console.warn('[settings] could not load sources:', error));
            return () => {
                cancelled = true;
            };
        }, []),
    );

    const unblock = (domain: string) => {
        haptics.warning();
        setSources((prev) => prev.filter((item) => item.source_domain !== domain));
        (async () => {
            const token = isSignedIn ? await getToken() : null;
            if (!(await unblockSource(domain, token))) {
                setSources(await listBlocked());
            }
        })().catch((error) => console.warn('[settings] unblock failed:', error));
    };

    return (
        <Panel>
            <Row
                label="Blocked outlets"
                detail={
                    sources.length === 0
                        ? 'None. Open a story’s menu to block its outlet.'
                        : 'Their stories stay out of your lists.'
                }
            />
            {sources.map(({ source_domain }) => (
                <Row
                    key={source_domain}
                    label={source_domain}
                    detail={reported.includes(source_domain) ? 'Reported' : undefined}
                    control={<PillButton label="Unblock" onPress={() => unblock(source_domain)} />}
                />
            ))}
        </Panel>
    );
}

export default function SettingsScreen() {
    const theme = useTheme();
    const haptics = useHaptics();
    const { user } = useUser();
    const { signOut, getToken } = useAuth();
    const swipeGesture = useSwipeTabGesture('settings');
    const [deleting, setDeleting] = useState(false);
    const deletingRef = useRef(false);
    const [accountKey, setAccountKey] = useState(0);

    const handleSignOut = async () => {
        haptics.light();
        await signOut();
        await AsyncStorage.removeItem('skippedAuth');
        router.replace('/sign-in');
    };

    const handleConfirmDeleteAccount = async () => {
        if (deletingRef.current) return;
        deletingRef.current = true;
        haptics.warning();
        setDeleting(true);
        try {
            const token = await getToken().catch(() => null);
            const outcome = token ? await deleteAccount(token) : 'failed';
            if (outcome === 'deleted') {
                try {
                    await signOut();
                } catch (error) {
                    console.warn('[settings] sign-out after account deletion failed:', error);
                }
                await AsyncStorage.removeItem('skippedAuth');
                router.replace('/sign-in');
                return;
            }
            if (outcome === 'partial') {
                Alert.alert(
                    "Couldn't close account",
                    "Your data was removed, but your account couldn't be closed. Please try again.",
                );
                try {
                    await clearLocalInterests();
                    await clearLocalBlocklist();
                    await clearLocalSavedArticles();
                } catch (error) {
                    console.warn('[settings] local clear after partial deletion failed:', error);
                }
                setAccountKey((key) => key + 1);
                return;
            }
            Alert.alert(
                "Couldn't delete account",
                'Your account is still active. Please try again.',
            );
        } finally {
            deletingRef.current = false;
            setDeleting(false);
        }
    };

    const handleDeleteAccount = () => {
        haptics.light();
        Alert.alert(
            'Delete account?',
            "This permanently deletes your account and everything synced to it: saved articles, blocked sources, reports, and interests. It can't be undone. You can keep using the app signed out.",
            [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: handleConfirmDeleteAccount },
            ],
        );
    };

    const email = user?.primaryEmailAddress?.emailAddress ?? '';

    return (
        <GestureDetector gesture={swipeGesture}>
            <SafeAreaView
                style={[styles.screen, { backgroundColor: theme.wall }]}
                edges={['top', 'left', 'right']}
            >
                <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.content}
                >
                    <ScreenTitle title="Settings" />

                    {!user && (
                        <Panel>
                            <Row
                                label="Sign in to sync"
                                detail="Keep your topics and saved stories on every device."
                            />
                            <PillButton
                                label="Sign in"
                                tone="ink"
                                onPress={() => {
                                    haptics.light();
                                    router.push('/sign-in');
                                }}
                                style={styles.wide}
                            />
                        </Panel>
                    )}

                    <Look />
                    <Reading />
                    <BlockedOutlets key={accountKey} />

                    {user && (
                        <Panel>
                            <Row
                                label={user.fullName || email || 'Signed in'}
                                detail={user.fullName ? email : 'Your topics and saves are synced.'}
                            />
                            <View style={styles.account}>
                                <PillButton
                                    label="Sign out"
                                    onPress={handleSignOut}
                                    disabled={deleting}
                                    style={styles.account_button}
                                />
                                <PillButton
                                    label={deleting ? 'Deleting…' : 'Delete account'}
                                    danger
                                    onPress={handleDeleteAccount}
                                    disabled={deleting}
                                    style={styles.account_button}
                                />
                            </View>
                        </Panel>
                    )}
                </ScrollView>
            </SafeAreaView>
        </GestureDetector>
    );
}

const styles = StyleSheet.create({
    screen: {
        flex: 1,
    },
    content: {
        paddingBottom: 28,
    },
    row: {
        minHeight: 58,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        paddingHorizontal: 16,
        paddingVertical: 11,
    },
    row_text: {
        flex: 1,
        gap: 2,
    },
    label: {
        fontFamily: FONT.medium,
        fontSize: 18,
        lineHeight: 23,
    },
    detail: {
        fontFamily: FONT.body,
        fontSize: 15,
        lineHeight: 20,
    },
    wide: {
        marginHorizontal: GUTTER,
        marginBottom: GUTTER,
    },
    account: {
        flexDirection: 'row',
        gap: 8,
        paddingHorizontal: GUTTER,
        paddingBottom: GUTTER,
    },
    account_button: {
        flex: 1,
    },
});
