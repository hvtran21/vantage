import { Gesture } from 'react-native-gesture-handler';
import { useNavigation } from 'expo-router';
import { useHaptics } from '@/components/Haptics';

const TAB_ORDER = ['index', 'browse', 'saved', 'settings'] as const;
export type TabName = (typeof TAB_ORDER)[number];

const DISTANCE_THRESHOLD = 60;
const VELOCITY_THRESHOLD = 800;

export function useSwipeTabGesture(current: TabName) {
    const navigation = useNavigation();
    const haptics = useHaptics();
    const index = TAB_ORDER.indexOf(current);

    return (
        Gesture.Pan()
            .activeOffsetX([-20, 20])
            .failOffsetY([-15, 15])
            .runOnJS(true)
            .onEnd((event) => {
                const passedThreshold =
                    Math.abs(event.translationX) > DISTANCE_THRESHOLD ||
                    Math.abs(event.velocityX) > VELOCITY_THRESHOLD;
                if (!passedThreshold) return;

                const next = TAB_ORDER[event.translationX < 0 ? index + 1 : index - 1];
                if (!next) return;

                haptics.selection();
                navigation.navigate(next as never);
            })
    );
}
