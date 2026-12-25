import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { extractDomain } from '@/lib/domain';
import { FORMER_TOPICS, canonicalTopic } from '@/lib/topics';

const DB_NAME = 'newsapp';

let dbPromise: Promise<SQLiteDatabase> | null = null;

export function getDb(): Promise<SQLiteDatabase> {
    if (!dbPromise) {
        dbPromise = openDatabaseAsync(DB_NAME).then(async (db) => {
            await db.execAsync('PRAGMA busy_timeout = 3000;');
            await migrate(db);
            return db;
        });
    }
    return dbPromise;
}

type Migration = { version: number; run: (db: SQLiteDatabase) => Promise<void> };

async function addColumn(db: SQLiteDatabase, table: string, column: string, type: string) {
    const columns = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
    if (columns.some((c) => c.name === column)) return;
    await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
}

const MIGRATIONS: Migration[] = [
    {
        version: 1,
        run: (db) =>
            db.execAsync(`
                CREATE TABLE IF NOT EXISTS articles (
                    id TEXT PRIMARY KEY,
                    genre TEXT,
                    category TEXT,
                    source TEXT,
                    author TEXT,
                    title TEXT,
                    description TEXT,
                    url TEXT,
                    url_to_image TEXT,
                    published_at TEXT,
                    content TEXT,
                    saved INTEGER CHECK (saved IN (0, 1)) DEFAULT 0
                );
                CREATE TABLE IF NOT EXISTS metadata (
                    latest_article_query TEXT
                );
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    display_name TEXT,
                    email TEXT,
                    avatar_uri TEXT,
                    created_at TEXT DEFAULT (datetime('now'))
                );
            `),
    },
    {
        version: 2,
        run: async (db) => {
            await addColumn(db, 'articles', 'source_domain', 'TEXT');
            await db.execAsync(`
                CREATE INDEX IF NOT EXISTS idx_articles_source_domain
                    ON articles(source_domain);
                CREATE TABLE IF NOT EXISTS blocked_sources (
                    source_domain TEXT PRIMARY KEY NOT NULL,
                    created_at TEXT NOT NULL DEFAULT (datetime('now')),
                    synced INTEGER NOT NULL DEFAULT 0 CHECK (synced IN (0, 1))
                );
            `);

            const rows = await db.getAllAsync<{ id: string; url: string | null }>(
                'SELECT id, url FROM articles WHERE source_domain IS NULL',
            );
            for (const row of rows) {
                const domain = extractDomain(row.url);
                if (domain) {
                    await db.runAsync('UPDATE articles SET source_domain = ? WHERE id = ?', [
                        domain,
                        row.id,
                    ]);
                }
            }
            console.log(`[db] backfilled source_domain for ${rows.length} article(s)`);
        },
    },
    {
        version: 3,
        run: async (db) => {
            await addColumn(db, 'articles', 'save_synced', 'INTEGER NOT NULL DEFAULT 1');
            await db.execAsync('UPDATE articles SET save_synced = 0 WHERE saved = 1');
        },
    },
    {
        version: 4,
        run: async (db) => {
            await addColumn(db, 'articles', 'read_at', 'TEXT');
            await db.execAsync(
                'CREATE INDEX IF NOT EXISTS idx_articles_read_at ON articles(read_at);',
            );
        },
    },
    {
        version: 5,
        run: async (db) => {
            await addColumn(db, 'articles', 'cluster_id', 'TEXT');
            await addColumn(db, 'articles', 'source_count', 'INTEGER');
            await db.execAsync(
                'CREATE INDEX IF NOT EXISTS idx_articles_cluster_id ON articles(cluster_id);',
            );
        },
    },
    {
        version: 6,
        run: (db) => addColumn(db, 'articles', 'story_sources', 'TEXT'),
    },
    {
        version: 7,
        run: async (db) => {
            for (const former of FORMER_TOPICS) {
                await db.runAsync('UPDATE articles SET genre = ? WHERE genre = ?', [
                    canonicalTopic(former),
                    former,
                ]);
            }
        },
    },
    {
        version: 8,
        run: async (db) => {
            await db.execAsync(`
                CREATE TABLE IF NOT EXISTS article_topics (
                    topic TEXT NOT NULL,
                    article_id TEXT NOT NULL,
                    PRIMARY KEY (topic, article_id)
                ) WITHOUT ROWID;
                CREATE INDEX IF NOT EXISTS idx_article_topics_article
                    ON article_topics(article_id);
                CREATE TRIGGER IF NOT EXISTS article_topics_cleanup
                    AFTER DELETE ON articles
                    BEGIN DELETE FROM article_topics WHERE article_id = OLD.id; END;
                INSERT OR IGNORE INTO article_topics (topic, article_id)
                    SELECT genre, id FROM articles WHERE genre IS NOT NULL;
            `);
            await addColumn(db, 'articles', 'cached_at', 'TEXT');
        },
    },
];

async function getUserVersion(db: SQLiteDatabase): Promise<number> {
    const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    return row?.user_version ?? 0;
}

async function migrate(db: SQLiteDatabase) {
    await db.execAsync('PRAGMA journal_mode = WAL;');

    const currentVersion = await getUserVersion(db);
    const pending = MIGRATIONS.filter((m) => m.version > currentVersion).sort(
        (a, b) => a.version - b.version,
    );

    for (const migration of pending) {
        await db.withTransactionAsync(async () => {
            await migration.run(db);
            await db.execAsync(`PRAGMA user_version = ${migration.version}`);
        });
        console.log(`[db] applied migration ${migration.version}`);
    }
}

/** Opens the database and migrates it, once. */
export function initializeDatabase(): Promise<SQLiteDatabase> {
    return getDb();
}

export async function getUser() {
    const db = await getDb();
    const user = await db.getFirstAsync('SELECT * FROM users LIMIT 1');
    return user as {
        id: number;
        display_name: string | null;
        email: string | null;
        avatar_uri: string | null;
        created_at: string;
    } | null;
}

export async function upsertUser(displayName: string, email?: string) {
    const db = await getDb();
    const existing = await db.getFirstAsync('SELECT id FROM users LIMIT 1');
    if (existing) {
        await db.runAsync('UPDATE users SET display_name = ?, email = ? WHERE id = ?', [
            displayName,
            email ?? null,
            (existing as { id: number }).id,
        ]);
    } else {
        await db.runAsync('INSERT INTO users (display_name, email) VALUES (?, ?)', [
            displayName,
            email ?? null,
        ]);
    }
}
