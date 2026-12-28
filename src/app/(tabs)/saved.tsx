import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GestureDetector } from 'react-native-gesture-handler';
import { useFocusEffect } from 'expo-router';
import type Article from '@/lib/constants';
import { isPrincipalSettled } from '@/lib/principal';
import { syncSavedArticles } from '@/lib/savedArticles';
import { getSavedArticles } from '@/lib/services';
import { withoutPublisher } from '@/lib/stories';
import { StoryRow, type StoryPatch } from '@/components/StoryRow';
import { useSwipeTabGesture } from '@/components/SwipeTabs';
import { useTheme } from '@/components/Theme';
import { useOpenStory } from '@/components/useOpenStory';
import { useToken } from '@/components/useToken';
import { Notice, PanelSlice, ScreenTitle } from '@/components/ui';

export default function SavedScreen() {
    const theme = useTheme();
    const getToken = useToken();
    const swipeGesture = useSwipeTabGesture('saved');
    const [stories, setStories] = useState<Article[] | null>(null);
    const { openId, snapId, toggle, beside, listRef, onScroll } = useOpenStory<FlatList>();

    useFocusEffect(
        useCallback(() => {
            let cancelled = false;
            (async () => {
                const local = await getSavedArticles();
                if (cancelled) return;
                setStories(local);
                const token = await getToken();
                if (!isPrincipalSettled()) return;
                await syncSavedArticles(token);
                const merged = await getSavedArticles();
                if (cancelled) return;
                setStories((prev) => {
                    const ids = new Set(merged.map((story) => story.id));
                    const undoable = (prev ?? []).filter((s) => s.saved !== 1 && !ids.has(s.id));
                    return [...merged, ...undoable].sort((a, b) =>
                        (b.published_at ?? '').localeCompare(a.published_at ?? ''),
                    );
                });
            })().catch((error) => console.warn('[saved] could not load saved articles:', error));
            return () => {
                cancelled = true;
            };
        }, [getToken]),
    );

    const onPatch = useCallback((id: string, patch: StoryPatch) => {
        setStories(
            (prev) =>
                prev?.map((story) => (story.id === id ? { ...story, ...patch } : story)) ?? null,
        );
    }, []);

    const onBlocked = useCallback((domain: string) => {
        setStories((prev) => prev?.map((story) => withoutPublisher(story, domain)) ?? null);
    }, []);

    const count = stories?.filter((story) => story.saved === 1).length ?? 0;

    return (
        <GestureDetector gesture={swipeGesture}>
            <SafeAreaView
                style={[styles.screen, { backgroundColor: theme.wall }]}
                edges={['top', 'left', 'right']}
            >
                <FlatList
                    ref={listRef}
                    onScroll={onScroll}
                    data={stories ?? []}
                    keyExtractor={(story) => story.id}
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.content}
                    ListHeaderComponent={
                        <ScreenTitle title={count > 0 ? `${count} saved` : 'Saved'} />
                    }
                    renderItem={({ item, index }) => (
                        <PanelSlice
                            first={index === 0}
                            last={index === (stories?.length ?? 0) - 1}
                            hideDivider={beside(item.id, stories?.[index - 1]?.id)}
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
                        stories === null ? (
                            <ActivityIndicator style={styles.waiting} color={theme.ink2} />
                        ) : (
                            <Notice
                                title="Nothing saved yet"
                                body="Open a story and tap the bookmark to keep it here."
                            />
                        )
                    }
                />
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
    waiting: {
        marginTop: 60,
    },
});
