import AsyncStorage from '@react-native-async-storage/async-storage';
import { nextVisit, type Visit } from '@/lib/visit';

const STORAGE_KEY = 'visit';

let current: Visit | null = null;

async function store(visit: Visit): Promise<void> {
    current = visit;
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(visit)).catch(() => {});
}

export async function beginVisit(): Promise<Visit> {
    let stored = current;
    if (!stored) {
        try {
            stored = JSON.parse((await AsyncStorage.getItem(STORAGE_KEY)) ?? 'null') as Visit;
        } catch {
            stored = null;
        }
    }
    const visit = nextVisit(stored, Date.now());
    await store(visit);
    return visit;
}

export async function endVisit(): Promise<void> {
    if (current) await store({ ...current, lastActive: new Date().toISOString() });
}

export async function markSynced(asked: string): Promise<void> {
    if (current) await store({ ...current, synced: { asked, done: new Date().toISOString() } });
}

export async function currentVisit(): Promise<Visit> {
    return current ?? beginVisit();
}
