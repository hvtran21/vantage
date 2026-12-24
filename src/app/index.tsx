import { useEffect, useMemo } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { useFonts } from 'expo-font';
import { router } from 'expo-router';
import { useAuth } from '@clerk/expo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { initializeDatabase } from '@/lib/database';
import { FONT, useTheme, type Theme } from '@/components/Theme';

const checkFirstLaunch = async () => {
    try {
        const val = await AsyncStorage.getItem('firstLaunch');
        if (val !== null) {
            return false;
        } else {
            await AsyncStorage.setItem('firstLaunch', 'false');
            return true;
        }
    } catch (error) {
        throw new Error(`Error occurred: ${error}`);
    }
};

export default function Main() {
    const theme = useTheme();
    const styles = useMemo(() => makeStyles(theme), [theme]);
    const [fontsLoaded] = useFonts({
        [FONT.display]: require('../assets/fonts/Barlow/BarlowSemiCondensed-Bold.ttf'),
        [FONT.headline]: require('../assets/fonts/Barlow/BarlowSemiCondensed-SemiBold.ttf'),
        [FONT.body]: require('../assets/fonts/Barlow/Barlow-Regular.ttf'),
        [FONT.medium]: require('../assets/fonts/Barlow/Barlow-Medium.ttf'),
        [FONT.semibold]: require('../assets/fonts/Barlow/Barlow-SemiBold.ttf'),
    });
    const { isLoaded: authLoaded, isSignedIn } = useAuth();

    useEffect(() => {
        const init = async () => {
            if (!fontsLoaded || !authLoaded) return;

            await initializeDatabase();

            const firstLaunch = await checkFirstLaunch();
            const skippedAuth = await AsyncStorage.getItem('skippedAuth');
            if (firstLaunch) {
                router.replace('/welcome');
            } else if (!isSignedIn && skippedAuth !== 'true') {
                router.replace('/sign-in');
            } else {
                router.replace('/(tabs)');
            }
        };
        init();
    }, [fontsLoaded, authLoaded, isSignedIn]);

    return (
        <View style={styles.container}>
            <ActivityIndicator size="small" color={theme.ink2} />
        </View>
    );
}

const makeStyles = (theme: Theme) =>
    StyleSheet.create({
        container: {
            flex: 1,
            backgroundColor: theme.wall,
            justifyContent: 'center',
            alignItems: 'center',
        },
    });
