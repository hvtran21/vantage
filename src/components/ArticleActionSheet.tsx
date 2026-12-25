import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    type ReactNode,
} from 'react';
import {
    View,
    Text,
    StyleSheet,
    Pressable,
    BackHandler,
    Platform,
    useWindowDimensions,
    type LayoutChangeEvent,
} from 'react-native';
import Animated, {
    Extrapolation,
    interpolate,
    runOnJS,
    useAnimatedStyle,
    useSharedValue,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FontAwesomeIcon } from '@fortawesome/react-native-fontawesome';
import type { IconProp } from '@fortawesome/fontawesome-svg-core';
import {
    faUpRightFromSquare,
    faBan,
    faFlag,
    faBookmark as faBookmarkSolid,
    faEnvelopeOpen,
    faEnvelope,
} from '@fortawesome/free-solid-svg-icons';
import { faBookmark as faBookmarkOutline } from '@fortawesome/free-regular-svg-icons';
import { useAuth } from '@clerk/expo';
import Article from '@/lib/constants';
import { domainForArticle } from '@/lib/domain';
import { blockSource, reportSource } from '@/lib/sources';
import { markArticleRead, markArticleUnread } from '@/lib/readState';
import { shareArticle, shareIcon } from '@/lib/share';
import { FONT, useTheme, type Theme } from '@/components/Theme';
import { useMotion } from '@/components/Motion';
import { useHaptics } from '@/components/Haptics';
import { scaleMs, scaleSpring } from '@/lib/motion';

const POPOVER_WIDTH = 232;
const GAP = 8;
const MARGIN = 12;
const POP = { damping: 20, stiffness: 300, mass: 0.5 };

export type AnchorRect = { x: number; y: number; width: number; height: number };

export type ActionSheetRequest = {
    article: Article;
    saved: boolean;
    anchor: AnchorRect;
    onToggleSave: (next: boolean) => void;
    onOpenInBrowser: () => void;
    onBlocked?: (domain: string) => void;
    onReadChange?: (id: string, readAt: string | null) => void;
};

type ActionSheetApi = {
    open: (request: ActionSheetRequest) => void;
    close: () => void;
};

const ActionSheetContext = createContext<ActionSheetApi | null>(null);

export function useActionSheet(): ActionSheetApi {
    const api = useContext(ActionSheetContext);
    if (!api) throw new Error('useActionSheet must be used inside ActionSheetProvider');
    return api;
}

interface ActionRowProps {
    icon: IconProp;
    label: string;
    onPress: () => void;
    tone?: 'default' | 'danger';
}

function ActionRow({ icon, label, onPress, tone = 'default' }: ActionRowProps) {
    const theme = useTheme();
    const styles = useMemo(() => makeStyles(theme), [theme]);
    const color = tone === 'danger' ? theme.danger : theme.ink;
    return (
        <Pressable
            style={(state) => [styles.row, state.pressed && styles.row_pressed]}
            onPress={onPress}
            accessibilityRole="menuitem"
        >
            <FontAwesomeIcon icon={icon} size={16} color={color} />
            <Text style={[styles.row_label, { color }]}>{label}</Text>
        </Pressable>
    );
}

type Position = { top: number; left: number };

const TAB_BAR_ZONE = 56;

function computePosition(
    anchor: AnchorRect,
    menuHeight: number,
    insets: { top: number; bottom: number },
    screenWidth: number,
    screenHeight: number,
): Position {
    const anchorTop = anchor.y + (Platform.OS === 'android' ? insets.top : 0);

    let left = anchor.x + anchor.width - POPOVER_WIDTH;
    left = Math.min(Math.max(left, MARGIN), screenWidth - POPOVER_WIDTH - MARGIN);

    const bottomObstruction = insets.bottom + TAB_BAR_ZONE + MARGIN;
    const spaceBelow = screenHeight - bottomObstruction - (anchorTop + anchor.height + GAP);
    const opensUpward = spaceBelow < menuHeight;
    const top = opensUpward ? anchorTop - GAP - menuHeight : anchorTop + anchor.height + GAP;

    const minTop = insets.top + MARGIN;
    const maxTop = Math.max(screenHeight - bottomObstruction - menuHeight, minTop);
    return { top: Math.min(Math.max(top, minTop), maxTop), left };
}

export function ActionSheetProvider({ children }: { children: ReactNode }) {
    const [request, setRequest] = useState<ActionSheetRequest | null>(null);
    const [saved, setSaved] = useState(false);
    const [read, setRead] = useState(false);
    const [position, setPosition] = useState<Position | null>(null);
    const insets = useSafeAreaInsets();
    const { width: screenWidth, height: screenHeight } = useWindowDimensions();
    const { scale } = useMotion();
    const haptics = useHaptics();
    const { isSignedIn, getToken } = useAuth();
    const theme = useTheme();
    const styles = useMemo(() => makeStyles(theme), [theme]);

    const progress = useSharedValue(0);
    const closing = useRef(false);

    const clear = useCallback(() => {
        closing.current = false;
        setRequest(null);
        setPosition(null);
    }, []);

    const close = useCallback(() => {
        if (closing.current) return;
        closing.current = true;
        progress.value = withTiming(0, { duration: scaleMs(scale, 200) }, (finished) => {
            if (finished) runOnJS(clear)();
        });
    }, [clear, progress, scale]);

    const open = useCallback(
        (next: ActionSheetRequest) => {
            closing.current = false;
            setSaved(next.saved);
            setRead(Boolean(next.article.read_at));
            setRequest(next);
            setPosition(null);
            progress.value = 0;
        },
        [progress],
    );

    const api = useMemo<ActionSheetApi>(() => ({ open, close }), [open, close]);

    useEffect(() => {
        if (!request) return;
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            close();
            return true;
        });
        return () => sub.remove();
    }, [request, close]);

    const onMeasured = useCallback(
        (event: LayoutChangeEvent) => {
            if (!request) return;
            setPosition(
                computePosition(
                    request.anchor,
                    event.nativeEvent.layout.height,
                    insets,
                    screenWidth,
                    screenHeight,
                ),
            );
            progress.value = scale === 0 ? 1 : withSpring(1, scaleSpring(scale, POP));
        },
        [request, insets, scale, progress, screenWidth, screenHeight],
    );

    const animatedStyle = useAnimatedStyle(() => ({
        opacity: progress.value,
        transform: [{ scale: interpolate(progress.value, [0, 1], [0.92, 1], Extrapolation.CLAMP) }],
    }));

    const article = request?.article;
    const domain = article ? domainForArticle(article) : null;

    const handleBlock = useCallback(
        (target: string) => {
            const notify = request?.onBlocked;
            (async () => {
                const token = isSignedIn ? await getToken() : null;
                await blockSource(target, token);
                notify?.(target);
            })().catch((error) => console.warn('[sheet] block failed:', error));
        },
        [request, isSignedIn, getToken],
    );

    const handleToggleRead = useCallback(
        (target: Article, next: boolean) => {
            const notify = request?.onReadChange;
            setRead(next);
            (async () => {
                if (next) {
                    const readAt = await markArticleRead(target.id);
                    notify?.(target.id, readAt);
                } else {
                    await markArticleUnread(target.id);
                    notify?.(target.id, null);
                }
            })().catch((error) => console.warn('[sheet] read toggle failed:', error));
        },
        [request],
    );

    const handleReport = useCallback(
        (target: string) => {
            const notify = request?.onBlocked;
            (async () => {
                const token = await getToken();
                if (!token) return;
                await reportSource(target, token, article?.id);
                notify?.(target);
            })().catch((error) => console.warn('[sheet] report failed:', error));
        },
        [request, getToken, article],
    );

    const menuBody = request && (
        <>
            <View style={styles.group}>
                <ActionRow
                    icon={saved ? faBookmarkSolid : faBookmarkOutline}
                    label={saved ? 'Unsave' : 'Save'}
                    onPress={() => {
                        haptics.medium();
                        const next = !saved;
                        setSaved(next);
                        request.onToggleSave(next);
                        close();
                    }}
                />
                <ActionRow
                    icon={faUpRightFromSquare}
                    label="Open in browser"
                    onPress={() => {
                        haptics.light();
                        if (!read) handleToggleRead(request.article, true);
                        request.onOpenInBrowser();
                        close();
                    }}
                />
                <ActionRow
                    icon={shareIcon}
                    label="Share"
                    onPress={() => {
                        haptics.light();
                        shareArticle(request.article);
                        close();
                    }}
                />
                <ActionRow
                    icon={read ? faEnvelope : faEnvelopeOpen}
                    label={read ? 'Mark as unread' : 'Mark as read'}
                    onPress={() => {
                        haptics.selection();
                        handleToggleRead(request.article, !read);
                        close();
                    }}
                />
                {domain && (
                    <ActionRow
                        icon={faBan}
                        label={`Block ${domain}`}
                        onPress={() => {
                            haptics.warning();
                            handleBlock(domain);
                            close();
                        }}
                    />
                )}
            </View>

            {domain && isSignedIn && (
                <>
                    <View style={styles.divider} />
                    <View style={styles.group}>
                        <ActionRow
                            icon={faFlag}
                            label={`Report ${domain}`}
                            tone="danger"
                            onPress={() => {
                                haptics.warning();
                                handleReport(domain);
                                close();
                            }}
                        />
                    </View>
                </>
            )}
        </>
    );

    return (
        <ActionSheetContext.Provider value={api}>
            <View style={styles.root}>
                {children}

                {request && !position && (
                    <View
                        style={[styles.popover, styles.measuring, { width: POPOVER_WIDTH }]}
                        onLayout={onMeasured}
                        pointerEvents="none"
                    >
                        {menuBody}
                    </View>
                )}

                {request && position && (
                    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
                        <Pressable style={StyleSheet.absoluteFill} onPress={close} />
                        <Animated.View
                            style={[
                                styles.popover,
                                { top: position.top, left: position.left, width: POPOVER_WIDTH },
                                animatedStyle,
                            ]}
                        >
                            {menuBody}
                        </Animated.View>
                    </View>
                )}
            </View>
        </ActionSheetContext.Provider>
    );
}

const makeStyles = (theme: Theme) =>
    StyleSheet.create({
        root: {
            flex: 1,
        },
        popover: {
            position: 'absolute',
            backgroundColor: theme.dark ? theme.fill : theme.panel,
            borderRadius: 22,
            paddingVertical: 6,
            shadowColor: '#000000',
            shadowOffset: { width: 0, height: 8 },
            shadowOpacity: theme.menu_shadow,
            shadowRadius: 24,
            elevation: 10,
        },
        measuring: {
            top: 0,
            left: -9999,
            opacity: 0,
        },
        divider: {
            height: StyleSheet.hairlineWidth,
            marginHorizontal: 18,
            backgroundColor: theme.ink2,
            opacity: 0.4,
        },
        group: {
            paddingVertical: 2,
        },
        row: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 14,
            minHeight: 46,
            paddingHorizontal: 18,
        },
        row_pressed: {
            opacity: 0.6,
        },
        row_label: {
            fontFamily: FONT.medium,
            fontSize: 16,
            flexShrink: 1,
        },
    });

export default ActionSheetProvider;
