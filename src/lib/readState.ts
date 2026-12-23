import AsyncStorage from '@react-native-async-storage/async-storage';
import { getDb } from '@/lib/database';

const HIDE_READ_KEY = 'hideReadArticles';

export async function markArticleRead(id: string): Promise<string> {
    const readAt = new Date().toISOString();
    const db = await getDb();
    await db.runAsync('UPDATE articles SET read_at = ? WHERE id = ? AND read_at IS NULL', [
        readAt,
        id,
    ]);
    const row = await db.getFirstAsync<{ read_at: string | null }>(
        'SELECT read_at FROM articles WHERE id = ?',
        [id],
    );
    return row?.read_at ?? readAt;
}

export async function markArticleUnread(id: string): Promise<void> {
    const db = await getDb();
    await db.runAsync('UPDATE articles SET read_at = NULL WHERE id = ?', [id]);
}

export async function countReadArticles(): Promise<number> {
    const db = await getDb();
    const row = await db.getFirstAsync<{ total: number }>(
        'SELECT COUNT(*) AS total FROM articles WHERE read_at IS NOT NULL',
    );
    return row?.total ?? 0;
}

export async function clearReadHistory(): Promise<number> {
    const db = await getDb();
    const result = await db.runAsync(
        'UPDATE articles SET read_at = NULL WHERE read_at IS NOT NULL',
    );
    return result.changes;
}

export async function getHideRead(): Promise<boolean> {
    try {
        return (await AsyncStorage.getItem(HIDE_READ_KEY)) === 'true';
    } catch {
        return false;
    }
}

export async function setHideRead(next: boolean): Promise<void> {
    await AsyncStorage.setItem(HIDE_READ_KEY, next ? 'true' : 'false');
}
