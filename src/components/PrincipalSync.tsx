import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@clerk/expo';
import { setPrincipalSettled } from '@/lib/principal';
import { mirrorPrincipal } from '@/lib/principalSync';

const RETRY_MS = 60 * 1000;

export function PrincipalSync() {
    const { isSignedIn, userId, getToken } = useAuth();
    const activePrincipal = useRef<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const getTokenRef = useRef(getToken);
    getTokenRef.current = getToken;

    useEffect(() => {
        const principal = isSignedIn && userId ? `clerk:${userId}` : 'anon';
        if (activePrincipal.current === principal) return;

        let calledOff = false;
        let retry: ReturnType<typeof setTimeout> | undefined;
        activePrincipal.current = null;
        setPrincipalSettled(false);

        mirrorPrincipal(
            principal,
            async () => (isSignedIn ? getTokenRef.current() : null),
            () => calledOff,
        )
            .then((done) => {
                if (!done || calledOff) return;
                activePrincipal.current = principal;
                setPrincipalSettled(true);
            })
            .catch((error) => {
                console.warn('[principal] sync failed:', error);
                if (!calledOff) retry = setTimeout(() => setAttempt((n) => n + 1), RETRY_MS);
            });

        return () => {
            calledOff = true;
            clearTimeout(retry);
        };
    }, [isSignedIn, userId, attempt]);

    return null;
}

export default PrincipalSync;
