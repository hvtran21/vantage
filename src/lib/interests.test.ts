/// <reference types="node" />
import test from 'node:test';
import assert from 'node:assert/strict';
import { held, serve, settle } from './testing/device.ts';

const { addInterest, clearLocalInterests, getInterests, removeInterest, syncInterests } =
    await import('./interests.ts');

function server(topics: string[], slow: Record<string, Promise<unknown>> = {}) {
    const has = new Set(topics);
    serve(async (path, method, sent) => {
        const topic = path.split('/interests/')[1];
        const body = { interests: [...has].map((genre) => ({ genre })) };
        await slow[method];
        if (method === 'DELETE') has.delete(topic);
        if (method === 'POST') has.add(sent.body.genre);
        return { body };
    });
    return has;
}

async function follow(...topics: string[]) {
    await clearLocalInterests();
    server(topics);
    await syncInterests();
    assert.deepEqual(await getInterests(), topics);
}

test('an unfollow survives a sync that was answered first', async () => {
    await follow('Apple', 'Google');
    const remove = held();
    const has = server(['Apple', 'Google'], { DELETE: remove.reply });

    const removing = removeInterest('Google');
    await settle();
    await syncInterests();
    assert.deepEqual(await getInterests(), ['Apple']);
    remove.release();

    assert.equal(await removing, true);
    assert.deepEqual([...has], ['Apple']);
    assert.deepEqual(await getInterests(), ['Apple']);
});

test('an unfollow survives a sync answered first but applied after', async () => {
    await follow('Apple', 'Google');
    const [remove, list] = [held(), held()];
    server(['Apple', 'Google'], { DELETE: remove.reply, GET: list.reply });

    const removing = removeInterest('Google');
    await settle();
    const syncing = syncInterests();
    await settle();
    remove.release();
    await removing;
    list.release();
    await syncing;
    assert.deepEqual(await getInterests(), ['Apple']);
});

test('a follow survives a sync answered before it landed', async () => {
    await follow('Apple');
    const list = held();
    server(['Apple'], { GET: list.reply });

    const syncing = syncInterests();
    await settle();
    await addInterest('Robotics');
    list.release();
    await syncing;
    assert.deepEqual(await getInterests(), ['Apple', 'Robotics']);
});

test('a follow made offline is kept, then sent', async () => {
    await follow('Apple');
    serve(() => {
        throw new Error('offline');
    });
    await addInterest('Robotics');
    assert.equal(await syncInterests(), false);
    assert.deepEqual(await getInterests(), ['Apple', 'Robotics']);

    const has = server(['Apple']);
    await syncInterests();
    assert.deepEqual([...has], ['Apple', 'Robotics']);
    assert.deepEqual(await getInterests(), ['Apple', 'Robotics']);
});

test('an unfollow on another device arrives here', async () => {
    await follow('Apple', 'Google');
    server(['Apple']);
    await syncInterests();
    assert.deepEqual(await getInterests(), ['Apple']);
});

test('an unfollow the server refuses is put back, without undoing anything since', async () => {
    await follow('Apple', 'Google');
    const remove = held();
    server(['Apple', 'Google']);
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: { method?: string }) => {
        if (init?.method === 'DELETE') {
            await remove.reply;
            return { ok: false, status: 500 };
        }
        return real(url, init as never);
    }) as typeof fetch;

    const removing = removeInterest('Google');
    await settle();
    await addInterest('Robotics');
    remove.release();
    assert.equal(await removing, false);
    assert.deepEqual(await getInterests(), ['Apple', 'Google', 'Robotics']);
});
