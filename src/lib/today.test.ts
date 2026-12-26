/// <reference types="node" />
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { article, held, serve, settle } from './testing/device.ts';
import { nextVisit, type Visit } from './visit.ts';

const { getDb } = await import('./database.ts');
const services = await import('./services.ts');
const { saveArticle, syncSavedArticles, unsaveArticle } = await import('./savedArticles.ts');
const { newByTopic, quietLabel } = await import('./today.ts');

const HOUR = 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString();
const signedOut = async () => undefined;

const counts = async (topics: string[], visit: Visit) =>
    Object.fromEntries(
        [...(await newByTopic(topics as never, visit))].map(([topic, stories]) => [
            topic,
            stories.map((story) => story.id).sort(),
        ]),
    );

beforeEach(async () => {
    await (await getDb()).execAsync('DELETE FROM articles');
});

test('what one visit showed is not new to the next, but a late arrival is', async () => {
    const start = Date.now() - 4 * HOUR;
    const feed = [0.5, 1, 2, 20].map((hours) =>
        article(`a${hours}`, 'Apple', iso(start - hours * HOUR)),
    );
    serve(() => ({ body: { articles: feed, nextCursor: null } }));

    const first = nextVisit(null, start);
    const asked = iso(start);
    await services.syncTopics(['Apple'], 100);
    const db = await getDb();
    await db.runAsync('UPDATE articles SET cached_at = ?', [iso(start + 1000)]);
    assert.equal((await counts(['Apple'], first)).Apple.length, 4);

    const left: Visit = { ...first, synced: { asked, done: iso(start + 2000) } };
    const second = nextVisit(left, start + 4 * HOUR);
    assert.deepEqual(await counts(['Apple'], second), { Apple: [] });

    feed.push(article('late', 'Apple', iso(start - 0.2 * HOUR)));
    feed.push(article('fresh', 'Apple', iso(start + HOUR)));
    await services.syncTopics(['Apple'], 100);
    assert.deepEqual(await counts(['Apple'], second), { Apple: ['fresh', 'late'] });
});

test('a topic counts the same however its stories were first cached', async () => {
    const at = (minutes: number) => iso(Date.now() - minutes * 60000);
    const visit = nextVisit(null, Date.now());
    serve(() => ({
        body: { articles: [article('x', 'Amazon', at(5)), article('y', 'Google', at(6))] },
    }));
    await services.fetchAndCacheArticles(undefined, 'Technology');
    serve(() => ({
        body: { articles: [article('x', 'Google', at(5)), article('y', 'Google', at(6))] },
    }));
    await services.syncTopics(['Google'], 100);

    assert.deepEqual(await counts(['Google'], visit), { Google: ['x', 'y'] });
    assert.deepEqual(await counts(['Amazon', 'Google'], visit), { Amazon: ['x'], Google: ['y'] });
});

test('one quiet topic is named, and several are counted', () => {
    assert.equal(quietLabel(['Google']), 'Nothing new in Google');
    assert.equal(quietLabel(['Google', 'Robotics']), 'Nothing new in 2 topics');
});

test('deleting a story takes its topics with it', async () => {
    serve(() => ({ body: { articles: [article('x', 'Google', iso(Date.now()))] } }));
    await services.syncTopics(['Google'], 100);
    const db = await getDb();
    await db.runAsync('DELETE FROM articles');
    assert.deepEqual(await db.getAllAsync('SELECT * FROM article_topics'), []);
});

test('an unsave survives a sync that overlaps it', async () => {
    const story = article('x', 'Google', iso(Date.now()));
    serve(() => ({ body: { articles: [story] } }));
    await services.syncTopics(['Google'], 100);
    await saveArticle('x', signedOut);

    const remove = held();
    serve(async (_path, method) => {
        if (method === 'DELETE') await remove.reply;
        return { body: { articles: [story] } };
    });
    const unsaving = unsaveArticle('x', signedOut);
    await settle();
    await syncSavedArticles();
    remove.release();
    assert.equal(await unsaving, true);
    assert.deepEqual(await services.getSavedArticles(), []);
});

test('an unsave survives the save it undoes landing late', async () => {
    const story = article('x', 'Google', iso(Date.now()));
    serve(() => ({ body: { articles: [story] } }));
    await services.syncTopics(['Google'], 100);

    const [save, remove] = [held(), held()];
    serve(async (_path, method) => {
        if (method === 'POST') await save.reply;
        if (method === 'DELETE') await remove.reply;
        return { body: { articles: [story] } };
    });
    const saving = saveArticle('x', signedOut);
    await settle();
    const unsaving = unsaveArticle('x', signedOut);
    await settle();
    save.release();
    await saving;
    await settle();
    await syncSavedArticles();
    remove.release();
    assert.equal(await unsaving, true);
    assert.deepEqual(await services.getSavedArticles(), []);
});

test('with no token to be had, a save waits and an unsave is put back', async () => {
    serve(() => ({ body: { articles: [article('x', 'Google', iso(Date.now()))] } }));
    await services.syncTopics(['Google'], 100);
    const noToken = async () => {
        throw new Error('offline');
    };
    await saveArticle('x', noToken);
    assert.equal((await services.getSavedArticles()).length, 1);
    await saveArticle('x', async () => undefined);
    assert.equal(await unsaveArticle('x', noToken), false);
    assert.equal((await services.getSavedArticles()).length, 1);
});
