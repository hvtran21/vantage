import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
    type ReactNode,
} from 'react';
import { Appearance } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemeMode = 'light' | 'dark' | 'system';
type ResolvedScheme = 'light' | 'dark';

function toResolvedScheme(scheme: ReturnType<typeof Appearance.getColorScheme>): ResolvedScheme {
    return scheme === 'light' ? 'light' : 'dark';
}

const STORAGE_KEY = 'themeMode';

export const FONT = {
    display: 'BarlowSemiCondensed-Bold',
    headline: 'BarlowSemiCondensed-SemiBold',
    body: 'Barlow-Regular',
    medium: 'Barlow-Medium',
    semibold: 'Barlow-SemiBold',
} as const;

const lightTheme = {
    dark: false,
    wall: '#D0D4D2',
    panel: '#EDEFEE',
    fill: '#DADEDC',
    line: '#BABFBC',
    divider: '#BABFBC',
    ink: '#101211',
    ink2: '#434846',
    danger: '#A3121F',
    menu_shadow: 0.18,
};

export type Theme = typeof lightTheme;

const darkTheme: Theme = {
    dark: true,
    wall: '#191B1A',
    panel: '#282B2A',
    fill: '#393E3C',
    line: '#343836',
    divider: '#393E3C',
    ink: '#F2F3F1',
    ink2: '#B3B9B6',
    danger: '#FF9A93',
    menu_shadow: 0.5,
};

const THEMES: Record<ResolvedScheme, Theme> = { light: lightTheme, dark: darkTheme };

type ThemeApi = {
    mode: ThemeMode;
    theme: Theme;
    setMode: (next: ThemeMode) => void;
};

const ThemeContext = createContext<ThemeApi | null>(null);

export function useTheme(): Theme {
    const api = useContext(ThemeContext);
    if (!api) throw new Error('useTheme must be used inside ThemeProvider');
    return api.theme;
}

export function useThemeMode(): { mode: ThemeMode; setMode: (next: ThemeMode) => void } {
    const api = useContext(ThemeContext);
    if (!api) throw new Error('useThemeMode must be used inside ThemeProvider');
    return { mode: api.mode, setMode: api.setMode };
}

export function ThemeProvider({ children }: { children: ReactNode }) {
    const [mode, setModeState] = useState<ThemeMode>('dark');
    const [systemScheme, setSystemScheme] = useState<ResolvedScheme>(() =>
        toResolvedScheme(Appearance.getColorScheme()),
    );

    useEffect(() => {
        AsyncStorage.getItem(STORAGE_KEY)
            .then((stored) => {
                if (stored === 'light' || stored === 'dark' || stored === 'system') {
                    setModeState(stored);
                }
            })
            .catch(() => {});
    }, []);

    useEffect(() => {
        const sub = Appearance.addChangeListener(({ colorScheme }) => {
            setSystemScheme(toResolvedScheme(colorScheme));
        });
        return () => sub.remove();
    }, []);

    const setMode = useCallback((next: ThemeMode) => {
        setModeState(next);
        AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
    }, []);

    const theme = THEMES[mode === 'system' ? systemScheme : mode];
    const api = useMemo<ThemeApi>(() => ({ mode, theme, setMode }), [mode, theme, setMode]);

    return <ThemeContext.Provider value={api}>{children}</ThemeContext.Provider>;
}
