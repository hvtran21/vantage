import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
    type ReactNode,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ExpoHaptics from 'expo-haptics';

const STORAGE_KEY = 'hapticsEnabled';

type HapticsApi = {
    enabled: boolean;
    setEnabled: (next: boolean) => void;
    light: () => void;
    medium: () => void;
    selection: () => void;
    warning: () => void;
};

const HapticsContext = createContext<HapticsApi | null>(null);

export function useHaptics(): HapticsApi {
    const api = useContext(HapticsContext);
    if (!api) throw new Error('useHaptics must be used inside HapticsProvider');
    return api;
}

export function HapticsProvider({ children }: { children: ReactNode }) {
    const [enabled, setEnabledState] = useState(true);

    useEffect(() => {
        AsyncStorage.getItem(STORAGE_KEY)
            .then((stored) => {
                if (stored === 'false') setEnabledState(false);
            })
            .catch(() => {});
    }, []);

    const setEnabled = useCallback((next: boolean) => {
        setEnabledState(next);
        AsyncStorage.setItem(STORAGE_KEY, String(next)).catch(() => {});
    }, []);

    const fire = useCallback(
        (run: () => Promise<void>) => {
            if (!enabled) return;
            run().catch(() => {});
        },
        [enabled],
    );

    const api = useMemo<HapticsApi>(
        () => ({
            enabled,
            setEnabled,
            light: () => fire(() => ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light)),
            medium: () =>
                fire(() => ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Medium)),
            selection: () => fire(() => ExpoHaptics.selectionAsync()),
            warning: () =>
                fire(() =>
                    ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Warning),
                ),
        }),
        [enabled, setEnabled, fire],
    );

    return <HapticsContext.Provider value={api}>{children}</HapticsContext.Provider>;
}

export default HapticsProvider;
