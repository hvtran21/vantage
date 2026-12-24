/// <reference types="node" />
import { registerHooks } from 'node:module';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

type Params = SQLInputValue[] | Record<string, SQLInputValue>;

const storage = new Map<string, string>();

class Database {
    private db = new DatabaseSync(':memory:');

    private bind<T>(run: (...params: SQLInputValue[]) => T, params?: Params): T {
        if (Array.isArray(params)) return run(...params);
        return params ? run(params as never) : run();
    }
    async execAsync(sql: string) {
        this.db.exec(sql);
    }
    async runAsync(sql: string, params?: Params) {
        const statement = this.db.prepare(sql);
        const { changes } = this.bind(statement.run.bind(statement), params);
        return { changes: Number(changes) };
    }
    async getAllAsync(sql: string, params?: Params) {
        const statement = this.db.prepare(sql);
        return this.bind(statement.all.bind(statement), params).map((row) => ({ ...row }));
    }
    async getFirstAsync(sql: string, params?: Params) {
        return (await this.getAllAsync(sql, params))[0] ?? null;
    }
    async prepareAsync(sql: string) {
        return {
            executeAsync: (params?: Params) => this.runAsync(sql, params),
            finalizeAsync: async () => {},
        };
    }
    async withTransactionAsync(run: () => Promise<void>) {
        this.db.exec('BEGIN');
        try {
            await run();
            this.db.exec('COMMIT');
        } catch (error) {
            this.db.exec('ROLLBACK');
            throw error;
        }
    }
}

const NATIVE: Record<string, object> = {
    'expo-sqlite': { openDatabaseAsync: async () => new Database() },
    'expo-crypto': { getRandomBytes: (size: number) => new Uint8Array(size) },
    'expo-secure-store': { getItemAsync: async () => 'anon', setItemAsync: async () => {} },
    '@react-native-async-storage/async-storage': {
        default: {
            getItem: async (key: string) => storage.get(key) ?? null,
            setItem: async (key: string, value: string) => void storage.set(key, value),
            removeItem: async (key: string) => void storage.delete(key),
        },
    },
};

Object.assign(globalThis, { __DEV__: true, __native: NATIVE });
console.log = () => {};
console.warn = () => {};

const appRoot = new URL('../../', import.meta.url);

registerHooks({
    resolve(specifier, context, next) {
        if (specifier in NATIVE) return { url: `native:${specifier}`, shortCircuit: true };
        if (specifier.startsWith('@/')) {
            return next(new URL(`${specifier.slice(2)}.ts`, appRoot).href, context);
        }
        return next(specifier, context);
    },
    load(url, context, next) {
        if (!url.startsWith('native:')) return next(url, context);
        const name = url.slice('native:'.length);
        const from = `globalThis.__native[${JSON.stringify(name)}]`;
        const source = Object.keys(NATIVE[name])
            .map((key) =>
                key === 'default'
                    ? `export default ${from}.default;`
                    : `export const ${key} = ${from}.${key};`,
            )
            .join('\n');
        return { format: 'module', source, shortCircuit: true };
    },
});

export type Reply = { status?: number; body?: unknown };
export type Sent = { token?: string; body: Record<string, string> };
type Handler = (path: string, method: string, sent: Sent) => Reply | Promise<Reply>;

/** Answers every request the app makes. Throw to be offline. */
export function serve(handler: Handler): void {
    type Init = { method?: string; headers?: Record<string, string>; body?: string };
    globalThis.fetch = (async (input: string, init?: Init) => {
        const { pathname, search } = new URL(input);
        const { status = 200, body = {} } = await handler(
            decodeURIComponent(pathname + search),
            init?.method ?? 'GET',
            {
                token: init?.headers?.Authorization?.replace('Bearer ', ''),
                body: JSON.parse(init?.body ?? '{}') as Record<string, string>,
            },
        );
        return { ok: status < 400, status, json: async () => body };
    }) as unknown as typeof fetch;
}

/** A reply the test releases when it chooses. */
export function held(): { reply: Promise<Reply>; release: (reply?: Reply) => void } {
    let release!: (reply?: Reply) => void;
    const reply = new Promise<Reply>((resolve) => {
        release = (value = {}) => resolve(value);
    });
    return { reply, release };
}

/** Lets pending work run. */
export const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 20));

export function article(id: string, genre: string | null, published_at: string, extra = {}) {
    return {
        id,
        genre,
        category: 'Technology',
        source: `Outlet ${id}`,
        author: null,
        title: `Story ${id}`,
        description: '',
        url: `https://${id}.test/story`,
        url_to_image: 'https://img.test/a.jpg',
        published_at,
        saved: 0,
        source_domain: `${id}.test`,
        cluster_id: null,
        source_count: 1,
        story_sources: [],
        ...extra,
    };
}
