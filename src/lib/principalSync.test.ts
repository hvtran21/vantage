/// <reference types="node" />
import test, { beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { article, held, serve, settle } from './testing/device.ts';

const { getDb } = await import('./database.ts');
const { cacheArticles, getSavedArticles } = await import('./services.ts');
const { saveArticle, unsaveArticle } = await import('./savedArticles.ts');
const { blockSource, listBlocked, unblockSource } = await import('./sources.ts');
const { addInterest, clearLocalInterests, getInterests } = await import('./interests.ts');
const { mirrorPrincipal } = await import('./principalSync.ts');
const { default: AsyncStorage } = await import('@react-native-async-storage/async-storage');

const signedOut = async () => undefined;
const asAnna = async () => 'anna';
const never = () => false;

type Account = { saves: Set<string>; blocks: Set<string>; topics: Set<string> };
const account = (saves: string[] = [], blocks: string[] = [], topics: string[] = []): Account => ({
    saves: new Set(saves),
    blocks: new Set(blocks),
    topics: new Set(topics),
});

const story = (id: string) => article(id, 'Apple', new Date().toISOString());
const offline = () =>
    serve(() => {
        throw new Error('offline');
    });

function online(
    accounts: Record<string, Account>,
    before: (path: string, method: string) => unknown = () => {},
) {
    serve(async (path, method, { token, body }) => {
        const mine = accounts[token ?? 'anon'];
        const [, kind, id] = path.split('/api/me/')[1].match(/^([^/]+)\/?(.*)$/)!;
        const lists = {
            interests: { interests: [...mine.topics].map((genre) => ({ genre })) },
            'saved-articles': { articles: [...mine.saves].map(story) },
            'blocked-sources': {
                sources: [...mine.blocks].map((source_domain) => ({
                    source_domain,
                    created_at: 'then',
                })),
            },
        };
        const reply = await before(path, method);
        if (reply) return reply as never;
        if (kind === 'link-anon') {
            for (const key of ['saves', 'blocks', 'topics'] as const) {
                for (const item of accounts.anon[key]) mine[key].add(item);
                accounts.anon[key].clear();
            }
        }
        const set = { interests: mine.topics, 'saved-articles': mine.saves }[kind] ?? mine.blocks;
        if (method === 'POST' && kind !== 'link-anon') {
            set.add(body.genre ?? body.articleId ?? body.domain);
        }
        if (method === 'DELETE') set.delete(id);
        return { body: lists[kind as keyof typeof lists] ?? {} };
    });
}

const device = async () => ({
    saves: (await getSavedArticles()).map((saved) => saved.id).sort(),
    blocks: (await listBlocked()).map((source) => source.source_domain).sort(),
    topics: await getInterests(),
});

beforeEach(async () => {
    await settle();
    const db = await getDb();
    await db.execAsync('DELETE FROM articles; DELETE FROM blocked_sources;');
    await clearLocalInterests();
    await AsyncStorage.removeItem('principal');
    await cacheArticles(['a', 'b', 'c'].map(story) as never);
});

test('what was done offline survives reconnecting, and reaches the server', async () => {
    offline();
    await assert.rejects(mirrorPrincipal('anon', signedOut, never));
    await saveArticle('a', signedOut);
    await blockSource('spam.test');
    await addInterest('Robotics');
    await assert.rejects(mirrorPrincipal('anon', signedOut, never));

    const anon = account(['b'], [], ['Apple']);
    online({ anon });
    await mirrorPrincipal('anon', signedOut, never);
    const both = { saves: ['a', 'b'], blocks: ['spam.test'], topics: ['Apple', 'Robotics'] };
    assert.deepEqual(await device(), both);
    assert.deepEqual([[...anon.saves].sort(), [...anon.blocks]], [['a', 'b'], ['spam.test']]);
});

test('what was undone on another device is undone here', async () => {
    const anon = account(['a', 'b'], ['spam.test'], ['Apple']);
    online({ anon });
    await mirrorPrincipal('anon', signedOut, never);
    anon.saves.delete('a');
    anon.blocks.clear();
    await mirrorPrincipal('anon', signedOut, never);
    assert.deepEqual(await device(), { saves: ['b'], blocks: [], topics: ['Apple'] });
});

test('signing in brings along what was done signed out, sent or not', async () => {
    const accounts = { anon: account([], [], ['Apple']), anna: account(['b'], [], ['Google']) };
    online(accounts);
    await mirrorPrincipal('anon', signedOut, never);
    offline();
    await saveArticle('a', signedOut);
    online(accounts);
    await mirrorPrincipal('clerk:anna', asAnna, never);
    const all = { saves: ['a', 'b'], blocks: [], topics: ['Apple', 'Google'] };
    assert.deepEqual(await device(), all);
    assert.deepEqual([...accounts.anna.saves].sort(), ['a', 'b']);
});

test('signing out leaves nothing of the account behind, sent or not', async () => {
    const accounts = { anon: account(), anna: account(['b'], ['spam.test'], ['Google']) };
    online(accounts);
    await mirrorPrincipal('clerk:anna', asAnna, never);
    offline();
    await saveArticle('a', asAnna);
    await blockSource('junk.test', 'anna');
    await addInterest('Robotics', asAnna);
    await assert.rejects(mirrorPrincipal('anon', signedOut, never));
    online(accounts);
    await mirrorPrincipal('anon', signedOut, never);
    assert.deepEqual(await device(), { saves: [], blocks: [], topics: [] });
    assert.deepEqual(accounts.anon, account());
});

test('picks made signed out are not replaced until they have been linked', async () => {
    const accounts = { anon: account([], [], ['Apple']), anna: account() };
    online(accounts);
    await mirrorPrincipal('anon', signedOut, never);
    online(accounts, (path) => path.endsWith('link-anon') && { status: 503 });
    await assert.rejects(mirrorPrincipal('clerk:anna', asAnna, never));
    assert.deepEqual((await device()).topics, ['Apple']);

    online(accounts);
    await mirrorPrincipal('clerk:anna', asAnna, never);
    assert.deepEqual((await device()).topics, ['Apple']);
});

test('a link the server will never accept does not block everything else', async () => {
    const accounts = { anon: account(), anna: account(['b']) };
    online(accounts, (path) => path.endsWith('link-anon') && { status: 400 });
    await mirrorPrincipal('clerk:anna', asAnna, never);
    assert.deepEqual((await device()).saves, ['b']);
});

test('an account with no token to be had is left alone', async () => {
    online({ anon: account(['a']), anna: account(['b']) });
    await mirrorPrincipal('clerk:anna', asAnna, never);
    await assert.rejects(mirrorPrincipal('clerk:anna', async () => null, never));
    assert.deepEqual((await device()).saves, ['a', 'b']);
});

test('what the server refuses for now is kept, and not taken for removed', async () => {
    offline();
    await saveArticle('a', signedOut);
    await blockSource('spam.test');
    online({ anon: account(['b']) }, (_path, method) => method === 'POST' && { status: 503 });
    await mirrorPrincipal('anon', signedOut, never);
    assert.deepEqual(await device(), { saves: ['a', 'b'], blocks: ['spam.test'], topics: [] });
});

for (const slow of ['saved-articles', 'blocked-sources']) {
    test(`changes made while ${slow} is on its way are kept`, async () => {
        const anon = account(['b'], ['spam.test']);
        online({ anon });
        await mirrorPrincipal('anon', signedOut, never);

        const list = held();
        online({ anon }, (path, method) =>
            method === 'GET' && path.endsWith(slow) ? list.reply.then(() => undefined) : undefined,
        );
        const mirroring = mirrorPrincipal('anon', signedOut, never);
        await settle();
        await saveArticle('a', signedOut);
        await unsaveArticle('b', signedOut);
        await blockSource('junk.test');
        await unblockSource('spam.test');
        list.release();
        await mirroring;
        assert.deepEqual(await device(), { saves: ['a'], blocks: ['junk.test'], topics: [] });
    });
}

test('signing out while the account is still loading leaves none of it behind', async () => {
    const list = held();
    online({ anon: account(), anna: account(['a'], ['spam.test'], ['Google']) }, (path, method) =>
        method === 'GET' && path.endsWith('saved-articles')
            ? list.reply.then(() => undefined)
            : undefined,
    );
    let signedOutNow = false;
    const annas = mirrorPrincipal('clerk:anna', asAnna, () => signedOutNow);
    await settle();
    signedOutNow = true;
    const anons = mirrorPrincipal('anon', signedOut, never);
    await settle();
    list.release();
    assert.deepEqual([await annas, await anons], [false, true]);
    assert.deepEqual(await device(), { saves: [], blocks: [], topics: [] });
});

test('an attempt that was called off changes nothing more', async () => {
    online({ anon: account(['b']), anna: account(['c']) });
    await mirrorPrincipal('anon', signedOut, never);
    let calledOff = false;
    const mirroring = mirrorPrincipal(
        'clerk:anna',
        async () => {
            calledOff = true;
            return 'anna';
        },
        () => calledOff,
    );
    assert.equal(await mirroring, false);
    assert.deepEqual((await device()).saves, ['b']);
    assert.equal(await AsyncStorage.getItem('principal'), 'anon');
});

test('a run that never gets an answer does not hold up the next one', async () => {
    const accounts = { anon: account(), anna: account(['b'], ['spam.test'], ['Google']) };
    online(accounts);
    await mirrorPrincipal('clerk:anna', asAnna, never);

    const stuck = held();
    let waiting = true;
    online(accounts, () => (waiting ? stuck.reply.then(() => undefined) : undefined));
    mock.timers.enable({ apis: ['setTimeout'] });
    const annas = assert.rejects(mirrorPrincipal('clerk:anna', asAnna, never));
    for (let i = 0; i < 50; i++) await Promise.resolve();
    mock.timers.tick(30_000);
    mock.timers.reset();
    await annas;

    waiting = false;
    await mirrorPrincipal('anon', signedOut, never);
    stuck.release();
    await settle();
    assert.deepEqual(await device(), { saves: [], blocks: [], topics: [] });
});

test('a follow made while signing out does not keep the topics of the account', async () => {
    const accounts = { anon: account(), anna: account([], [], ['Google']) };
    online(accounts);
    await mirrorPrincipal('clerk:anna', asAnna, never);

    const list = held();
    online(accounts, (path, method) =>
        method === 'GET' && path.endsWith('interests')
            ? list.reply.then(() => undefined)
            : undefined,
    );
    const mirroring = assert.rejects(mirrorPrincipal('anon', signedOut, never));
    await settle();
    await addInterest('Robotics', signedOut);
    list.release();
    await mirroring;

    await mirrorPrincipal('anon', signedOut, never);
    assert.deepEqual((await device()).topics, ['Robotics']);
});

test('a save that was never sent can be undone offline', async () => {
    offline();
    await saveArticle('a', signedOut);
    assert.equal(await unsaveArticle('a', signedOut), true);
    assert.deepEqual((await device()).saves, []);
});

test('a save the server has is put back when undoing it fails', async () => {
    online({ anon: account() });
    await saveArticle('a', signedOut);
    offline();
    assert.equal(await unsaveArticle('a', signedOut), false);
    assert.deepEqual((await device()).saves, ['a']);
});
