import { useCallback, useRef } from 'react';
import { useAuth } from '@clerk/expo';
import type { GetToken } from '@/lib/token';

const TIMEOUT_MS = 5000;

/** Clerk's getToken with a stable identity and a timeout. */
export function useToken(): GetToken {
    const { getToken } = useAuth();
    const latest = useRef(getToken);
    latest.current = getToken;

    return useCallback(async () => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('Timed out getting a token')), TIMEOUT_MS);
        });
        try {
            return (await Promise.race([latest.current(), timeout])) ?? undefined;
        } finally {
            clearTimeout(timer);
        }
    }, []);
}
