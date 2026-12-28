import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type {
    FlatList,
    NativeScrollEvent,
    NativeSyntheticEvent,
    ScrollView,
    View,
} from 'react-native';

type Row = RefObject<View | null>;
type Shown = { openId: string | null; snapId: string | null; lost: number };

const NONE: Shown = { openId: null, snapId: null, lost: 0 };

/** Keeps one story open per list, without moving the one that was tapped. */
export function useOpenStory<List extends ScrollView | FlatList>() {
    const [shown, setShown] = useState(NONE);
    const opened = useRef<{ id: string; row: Row; closedHeight: number } | null>(null);
    const listRef = useRef<List>(null);
    const offset = useRef(0);

    const close = useCallback(() => {
        opened.current = null;
        setShown(NONE);
    }, []);

    const toggle = useCallback(
        (id: string, row: Row) => {
            const last = opened.current;
            if (last?.id === id) return close();

            row.current?.measureInWindow((_x, top, _width, closedHeight) => {
                opened.current = { id, row, closedHeight };
                let lost = 0;
                last?.row.current?.measureInWindow((_lastX, lastTop, _lastWidth, height) => {
                    const extra = height - last.closedHeight;
                    // Too near the top there's no room to follow, so it folds instead.
                    if (lastTop < top && extra <= offset.current) lost = extra;
                });
                setShown({ openId: id, snapId: lost > 0 ? last!.id : null, lost });
            });
        },
        [close],
    );

    const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
        offset.current = event.nativeEvent.contentOffset.y;
    }, []);

    const beside = (...ids: (string | undefined)[]) =>
        shown.openId !== null && ids.includes(shown.openId);

    // The story above has just closed, so the page follows by the height it lost.
    useEffect(() => {
        if (shown.lost === 0) return;
        const y = offset.current - shown.lost;
        const list = listRef.current;
        if (list && 'scrollToOffset' in list) list.scrollToOffset({ offset: y, animated: false });
        else list?.scrollTo({ y, animated: false });
    }, [shown]);

    return { openId: shown.openId, snapId: shown.snapId, toggle, close, beside, listRef, onScroll };
}
