import { memo, useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { interpolateColor, useAnimatedStyle } from 'react-native-reanimated';
import type Article from '@/lib/constants';
import { openArticleBrowser } from '@/lib/browser';
import { domainForArticle } from '@/lib/domain';
import { safeImageUri } from '@/lib/imageUri';
import { scaleMs } from '@/lib/motion';
import { getPublisherLabel } from '@/lib/publishers';
import { markArticleRead } from '@/lib/readState';
import { saveArticle, unsaveArticle } from '@/lib/savedArticles';
import { shareArticle } from '@/lib/share';
import { fetchArticleStory, otherOutlets, otherPublishers } from '@/lib/stories';
import { tidySummary } from '@/lib/summary';
import { topicStyle } from '@/lib/topics';
import { stripHtml } from '@/lib/utilities';
import { tokenForReading } from '@/lib/token';
import { ago } from '@/lib/visit';
import { useActionSheet } from '@/components/ArticleActionSheet';
import { useHaptics } from '@/components/Haptics';
import { useMotion } from '@/components/Motion';
import { FONT, useTheme } from '@/components/Theme';
import { useToken } from '@/components/useToken';
import { CircleButton, Fold, PillButton, Swatch, useProgress } from '@/components/ui';

const READ_DWELL_MS = 2000;

export type StoryPatch = Partial<Pick<Article, 'saved' | 'read_at'>>;

type StoryRowProps = {
    article: Article;
    lead?: boolean;
    showTopic?: boolean;
    open: boolean;
    snap: boolean;
    onToggle: (id: string, row: RefObject<View | null>) => void;
    onPatch: (id: string, patch: StoryPatch) => void;
    onBlocked: (domain: string) => void;
};

function StoryRowView({
    article,
    lead = false,
    showTopic = false,
    open,
    snap,
    onToggle,
    onPatch,
    onBlocked,
}: StoryRowProps) {
    const theme = useTheme();
    const haptics = useHaptics();
    const { scale } = useMotion();
    const getToken = useToken();
    const actionSheet = useActionSheet();
    const rowRef = useRef<View>(null);
    const [imageFailed, setImageFailed] = useState(false);
    const [others, setOthers] = useState<Article[]>([]);
    const progress = useProgress(open, snap ? 0 : 220);

    const { id } = article;
    const saved = article.saved === 1;
    const read = Boolean(article.read_at);
    const publishers = otherPublishers(article);
    const otherCount = publishers.length;
    const listed = others.filter((other) => publishers.some((p) => p.source === other.source));

    const markRead = useCallback(() => {
        markArticleRead(id)
            .then((readAt) => onPatch(id, { read_at: readAt }))
            .catch((error) => console.warn('[read] could not mark article read:', error));
    }, [id, onPatch]);

    const readRef = useRef(read);
    readRef.current = read;
    useEffect(() => {
        if (!open || readRef.current) return;
        const timer = setTimeout(markRead, READ_DWELL_MS);
        return () => clearTimeout(timer);
    }, [open, markRead]);

    useEffect(() => {
        if (!open || otherCount === 0 || others.length > 0) return;
        let cancelled = false;
        (async () => {
            const story = await fetchArticleStory(id, await tokenForReading(getToken));
            if (story && !cancelled) setOthers(otherOutlets(story.sources, article));
        })().catch((error) => console.warn('[story] could not load other outlets:', error));
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, otherCount, id, getToken]);

    const toggleSave = useCallback(
        async (next: boolean) => {
            onPatch(id, { saved: next ? 1 : 0 });
            if (next) {
                await saveArticle(id, getToken);
            } else if (!(await unsaveArticle(id, getToken))) {
                onPatch(id, { saved: 1 });
            }
        },
        [id, onPatch, getToken],
    );

    const readOn = (target: Article) => {
        haptics.light();
        markRead();
        openArticleBrowser(target.url, theme);
    };

    const openMenu = (from: Pick<View, 'measureInWindow'> | null, corner: boolean) => {
        haptics.light();
        Keyboard.dismiss();
        from?.measureInWindow((x, y, width, height) => {
            actionSheet.open({
                article,
                saved,
                anchor: corner
                    ? { x: x + width - 40, y: y + 8, width: 24, height: 24 }
                    : { x, y, width, height },
                onToggleSave: toggleSave,
                onOpenInBrowser: () => openArticleBrowser(article.url, theme),
                onBlocked,
                onReadChange: (changed, readAt) => onPatch(changed, { read_at: readAt }),
            });
        });
    };

    const { panel, fill } = theme;
    const inset = useAnimatedStyle(() => ({
        backgroundColor: lead ? panel : interpolateColor(progress.value, [0, 1], [panel, fill]),
    }));

    const imageUri = safeImageUri(article.url_to_image);
    const dim = read && !open;
    const photo = imageUri && !imageFailed && (
        <Image
            source={{ uri: imageUri }}
            style={[lead ? styles.lead_photo : styles.thumb, dim && styles.dim]}
            contentFit="cover"
            transition={scaleMs(scale, 200)}
            onError={() => setImageFailed(true)}
            accessibilityIgnoresInvertColors
        />
    );

    const source = outletName(article);
    const more = otherCount > 0 ? ` and ${otherCount} more` : '';
    const topic = showTopic ? topicStyle(article.genre) : null;
    const age = ago(article.published_at);

    const heading = (
        <View style={lead ? styles.lead_text : styles.row_text}>
            <Text
                style={[
                    lead ? styles.lead_title : styles.row_title,
                    { color: dim ? theme.ink2 : theme.ink },
                ]}
                numberOfLines={open ? undefined : lead ? 4 : 3}
            >
                {article.title}
            </Text>
            <View style={styles.meta}>
                {topic && (
                    <View style={styles.meta_swatch}>
                        <Swatch topic={article.genre} size={14} />
                    </View>
                )}
                <Text style={[styles.meta_text, { color: theme.ink2 }]}>
                    {topic && `${topic.short}   `}
                    <Text style={[styles.meta_source, { color: theme.ink }]}>{source}</Text>
                    {more}
                    {age ? `, ${age}` : ''}
                </Text>
            </View>
        </View>
    );

    const summary = tidySummary(stripHtml(article.description || article.content || ''));
    const buttonTone = lead ? 'fill' : 'panel';

    return (
        <Animated.View
            ref={rowRef}
            collapsable={false}
            style={[lead ? styles.lead : styles.row, inset]}
        >
            <Pressable
                onPress={() => {
                    haptics.light();
                    Keyboard.dismiss();
                    onToggle(id, rowRef);
                }}
                onLongPress={() => openMenu(rowRef.current, true)}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                accessibilityLabel={[
                    article.title,
                    topic?.short,
                    `${source}${more}`,
                    age,
                    saved && 'saved',
                    read && 'read',
                ]
                    .filter(Boolean)
                    .join(', ')}
                accessibilityHint={open ? 'Closes the summary' : 'Shows the summary'}
            >
                {lead ? (
                    <>
                        {photo}
                        {heading}
                    </>
                ) : (
                    <View style={styles.row_top}>
                        {heading}
                        {photo}
                    </View>
                )}
            </Pressable>

            <Fold open={open} progress={progress}>
                <View style={styles.detail}>
                    {summary.length > 0 && (
                        <Text
                            style={[
                                styles.summary,
                                lead && styles.lead_inset,
                                { color: theme.ink },
                            ]}
                        >
                            {summary}
                        </Text>
                    )}
                    {listed.map((other) => (
                        <Pressable
                            key={other.id}
                            onPress={() => readOn(other)}
                            accessibilityRole="link"
                            style={(state) => [
                                styles.other,
                                lead && styles.lead_inset,
                                state.pressed && styles.pressed,
                            ]}
                        >
                            <Text style={[styles.other_text, { color: theme.ink2 }]}>
                                <Text style={[styles.meta_source, { color: theme.ink }]}>
                                    {outletName(other)}
                                </Text>
                                {`  ${other.title}`}
                            </Text>
                        </Pressable>
                    ))}
                    <View style={styles.actions}>
                        <PillButton
                            label={`Read on ${source}`}
                            tone="ink"
                            onPress={() => readOn(article)}
                            style={styles.read_button}
                        />
                        <CircleButton
                            icon="saved"
                            label={saved ? 'Remove from saved' : 'Save'}
                            filled={saved}
                            tone={buttonTone}
                            onPress={() => {
                                haptics.medium();
                                toggleSave(!saved);
                            }}
                        />
                        <CircleButton
                            icon="share"
                            label="Share"
                            tone={buttonTone}
                            onPress={() => {
                                haptics.light();
                                shareArticle(article);
                            }}
                        />
                        <CircleButton
                            icon="more"
                            label="More options"
                            tone={buttonTone}
                            onPress={(event) => openMenu(event.currentTarget, false)}
                        />
                    </View>
                </View>
            </Fold>
        </Animated.View>
    );
}

export const StoryRow = memo(StoryRowView);

function outletName(article: Pick<Article, 'source' | 'source_domain' | 'url'>): string {
    return (
        getPublisherLabel(domainForArticle(article), article.source)?.name ?? article.source ?? ''
    );
}

const styles = StyleSheet.create({
    pressed: {
        opacity: 0.6,
    },
    dim: {
        opacity: 0.45,
    },
    lead: {
        marginHorizontal: 8,
        marginBottom: 8,
    },
    lead_photo: {
        width: '100%',
        aspectRatio: 1.87,
        borderRadius: 18,
    },
    lead_text: {
        paddingHorizontal: 8,
        paddingTop: 13,
        paddingBottom: 8,
        gap: 7,
    },
    lead_title: {
        fontFamily: FONT.display,
        fontSize: 26,
        lineHeight: 29,
        letterSpacing: -0.3,
    },
    row: {
        marginHorizontal: 8,
        paddingHorizontal: 8,
        borderRadius: 18,
    },
    row_top: {
        flexDirection: 'row',
        gap: 14,
        paddingVertical: 14,
    },
    row_text: {
        flex: 1,
        gap: 6,
    },
    row_title: {
        fontFamily: FONT.headline,
        fontSize: 20,
        lineHeight: 23.5,
    },
    thumb: {
        width: 108,
        height: 76,
        borderRadius: 13,
    },
    meta: {
        flexDirection: 'row',
        gap: 7,
    },
    meta_swatch: {
        paddingTop: 2,
    },
    meta_text: {
        flexShrink: 1,
        fontFamily: FONT.medium,
        fontSize: 14,
        lineHeight: 18,
    },
    meta_source: {
        fontFamily: FONT.semibold,
    },
    detail: {
        paddingTop: 2,
        paddingBottom: 8,
        gap: 12,
    },
    summary: {
        fontFamily: FONT.body,
        fontSize: 17,
        lineHeight: 24,
    },
    lead_inset: {
        paddingHorizontal: 8,
    },
    other: {
        paddingVertical: 4,
    },
    other_text: {
        fontFamily: FONT.medium,
        fontSize: 15,
        lineHeight: 20,
    },
    actions: {
        flexDirection: 'row',
        gap: 8,
    },
    read_button: {
        flex: 1,
        paddingHorizontal: 14,
    },
});
