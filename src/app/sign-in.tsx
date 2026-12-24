import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    View,
    Text,
    TextInput,
    Pressable,
    TouchableWithoutFeedback,
    Keyboard,
    StyleSheet,
    KeyboardAvoidingView,
    Platform,
} from 'react-native';
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useSignIn, useSignUp } from '@clerk/expo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FONT, useTheme, type Theme } from '@/components/Theme';
import { useHaptics } from '@/components/Haptics';
import { PillButton } from '@/components/ui';

type Mode = 'sign-in' | 'sign-up';

const CODE_LENGTH = 6;

export default function SignInPage() {
    const theme = useTheme();
    const haptics = useHaptics();
    const styles = useMemo(() => makeStyles(theme), [theme]);
    const [mode, setMode] = useState<Mode>('sign-in');
    const [emailAddress, setEmailAddress] = useState('');
    const [code, setCode] = useState('');
    const [pendingVerification, setPendingVerification] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    const { signIn } = useSignIn();
    const { signUp } = useSignUp();

    useEffect(() => {
        if (signIn.status === 'complete') {
            signIn.finalize().then(() => router.replace('/(tabs)'));
        }
    }, [signIn, signIn.status]);

    useEffect(() => {
        if (signUp.status === 'complete') {
            signUp.finalize().then(() => router.replace('/(tabs)'));
        }
    }, [signUp, signUp.status]);

    const switchMode = (next: Mode) => {
        setMode(next);
        setErrorMessage(null);
        setCode('');
        setPendingVerification(false);
    };

    const handleSendCode = async () => {
        setErrorMessage(null);
        setSubmitting(true);

        if (mode === 'sign-in') {
            const { error } = await signIn.emailCode.sendCode({ emailAddress });
            setSubmitting(false);
            if (error) {
                setErrorMessage(error.message ?? 'Could not send code');
                return;
            }
        } else {
            const { error } = await signUp.create({ emailAddress });
            if (error) {
                setSubmitting(false);
                setErrorMessage(error.message ?? 'Sign-up failed');
                return;
            }
            const { error: sendError } = await signUp.verifications.sendEmailCode();
            setSubmitting(false);
            if (sendError) {
                setErrorMessage(sendError.message ?? 'Could not send verification code');
                return;
            }
        }
        setPendingVerification(true);
    };

    const handleVerifyCode = useCallback(async () => {
        setErrorMessage(null);
        setSubmitting(true);
        const { error } =
            mode === 'sign-in'
                ? await signIn.emailCode.verifyCode({ code })
                : await signUp.verifications.verifyEmailCode({ code });
        setSubmitting(false);
        if (error) setErrorMessage(error.message ?? 'Invalid code');
    }, [mode, code, signIn, signUp]);

    const autoSubmittedCode = useRef<string | null>(null);
    useEffect(() => {
        if (
            pendingVerification &&
            code.length === CODE_LENGTH &&
            autoSubmittedCode.current !== code
        ) {
            autoSubmittedCode.current = code;
            handleVerifyCode();
        }
    }, [code, pendingVerification, handleVerifyCode]);

    const handleSkip = async () => {
        haptics.light();
        await AsyncStorage.setItem('skippedAuth', 'true');
        router.replace('/(tabs)');
    };

    return (
        <SafeAreaProvider>
            <SafeAreaView style={styles.theme} edges={['top', 'left', 'right', 'bottom']}>
                <KeyboardAvoidingView
                    style={styles.flex}
                    behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                >
                    <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
                        <View style={styles.container}>
                            <Text style={styles.title}>
                                {pendingVerification
                                    ? 'Check your email'
                                    : mode === 'sign-in'
                                      ? 'Sign in to sync'
                                      : 'Create your account'}
                            </Text>

                            {pendingVerification ? (
                                <>
                                    <Text style={styles.subtitle}>
                                        Enter the code we sent to {emailAddress}
                                    </Text>
                                    <TextInput
                                        style={styles.input}
                                        placeholder="Verification code"
                                        placeholderTextColor={theme.ink2}
                                        keyboardAppearance={theme.dark ? 'dark' : 'light'}
                                        selectionColor={theme.ink}
                                        value={code}
                                        onChangeText={setCode}
                                        keyboardType="number-pad"
                                        maxLength={CODE_LENGTH}
                                        autoFocus
                                    />
                                </>
                            ) : (
                                <TextInput
                                    style={styles.input}
                                    placeholder="Email"
                                    placeholderTextColor={theme.ink2}
                                    keyboardAppearance={theme.dark ? 'dark' : 'light'}
                                    selectionColor={theme.ink}
                                    value={emailAddress}
                                    onChangeText={setEmailAddress}
                                    autoCapitalize="none"
                                    keyboardType="email-address"
                                    autoComplete="email"
                                />
                            )}

                            {errorMessage && <Text style={styles.error}>{errorMessage}</Text>}

                            <PillButton
                                label={
                                    submitting
                                        ? 'One moment…'
                                        : pendingVerification
                                          ? 'Verify'
                                          : 'Continue'
                                }
                                tone="ink"
                                disabled={submitting}
                                onPress={() => {
                                    haptics.light();
                                    (pendingVerification ? handleVerifyCode : handleSendCode)();
                                }}
                                style={styles.submit}
                            />

                            {!pendingVerification && (
                                <PillButton
                                    label={
                                        mode === 'sign-in'
                                            ? 'Create an account instead'
                                            : 'I already have an account'
                                    }
                                    tone="panel"
                                    onPress={() => {
                                        haptics.selection();
                                        switchMode(mode === 'sign-in' ? 'sign-up' : 'sign-in');
                                    }}
                                />
                            )}

                            <Pressable
                                onPress={handleSkip}
                                accessibilityRole="button"
                                style={styles.skip}
                            >
                                <Text style={styles.skip_text}>Skip for now</Text>
                            </Pressable>
                        </View>
                    </TouchableWithoutFeedback>
                </KeyboardAvoidingView>
            </SafeAreaView>
        </SafeAreaProvider>
    );
}

const makeStyles = (theme: Theme) =>
    StyleSheet.create({
        theme: {
            flex: 1,
            backgroundColor: theme.wall,
        },
        flex: {
            flex: 1,
        },
        container: {
            flex: 1,
            justifyContent: 'center',
            paddingHorizontal: 16,
            gap: 10,
        },
        title: {
            fontFamily: FONT.display,
            color: theme.ink,
            fontSize: 37,
            lineHeight: 40,
            letterSpacing: -0.4,
            marginBottom: 10,
        },
        subtitle: {
            fontFamily: FONT.body,
            fontSize: 17,
            lineHeight: 24,
            color: theme.ink2,
            marginBottom: 6,
        },
        input: {
            backgroundColor: theme.panel,
            borderRadius: 27,
            minHeight: 54,
            paddingHorizontal: 20,
            fontFamily: FONT.medium,
            fontSize: 17,
            color: theme.ink,
        },
        error: {
            fontFamily: FONT.medium,
            fontSize: 15,
            color: theme.danger,
            paddingHorizontal: 20,
        },
        submit: {
            minHeight: 54,
            borderRadius: 27,
        },
        skip: {
            minHeight: 48,
            alignItems: 'center',
            justifyContent: 'center',
        },
        skip_text: {
            fontFamily: FONT.medium,
            fontSize: 16,
            color: theme.ink2,
        },
    });
