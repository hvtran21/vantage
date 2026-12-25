/// <reference types="node" />
import test from 'node:test';
import assert from 'node:assert/strict';
import { ago, agoPhrase, isNew, nextVisit, sinceLabel, type Visit } from './visit.ts';

const at = (text: string) => new Date(text).getTime();
const visit = (
    since: string,
    lastActive: string,
    synced: string | null = lastActive,
    first = false,
): Visit => ({
    since: new Date(since).toISOString(),
    known: null,
    lastActive: new Date(lastActive).toISOString(),
    synced: synced
        ? { asked: new Date(synced).toISOString(), done: new Date(at(synced) + 1000).toISOString() }
        : null,
    first,
});

test('a first visit covers the last day', () => {
    const now = at('2026-12-21T15:30:00');
    const next = nextVisit(null, now);
    assert.equal(at(next.since), at('2026-12-20T15:30:00'));
    assert.equal(sinceLabel(next, false, now), 'in the last day');
});

test('a short break keeps the same starting point', () => {
    const next = nextVisit(
        visit('2026-12-21T09:12:00', '2026-12-21T15:10:00'),
        at('2026-12-21T15:30:00'),
    );
    assert.equal(at(next.since), at('2026-12-21T09:12:00'));
});

test('a longer one starts from the last sync, not from when the reader left', () => {
    const next = nextVisit(
        visit('2026-12-20T20:00:00', '2026-12-21T09:40:00', '2026-12-21T09:12:00', true),
        at('2026-12-21T15:30:00'),
    );
    assert.equal(at(next.since), at('2026-12-21T09:12:00'));
    assert.equal(next.first, false);
    assert.equal(next.synced, null);
});

test('a visit spent offline moves nothing, so its stories are still new next time', () => {
    const offline = nextVisit(
        visit('2026-12-20T09:00:00', '2026-12-20T18:00:00'),
        at('2026-12-21T09:00:00'),
    );
    const online = nextVisit(offline, at('2026-12-21T10:00:00'));
    assert.equal(at(online.since), at('2026-12-20T18:00:00'));
});

test('new is what was published since, or listed late and never stored before', () => {
    const last = visit('2026-12-20T09:00:00', '2026-12-21T09:20:00', '2026-12-21T09:12:00');
    const now = nextVisit(last, at('2026-12-21T15:30:00'));
    const story = (published: string, cached: string) => ({
        published_at: new Date(published).toISOString(),
        cached_at: new Date(cached).toISOString(),
    });
    assert.equal(isNew(story('2026-12-21T10:00:00', '2026-12-21T15:30:05'), now), true);
    assert.equal(isNew(story('2026-12-21T09:00:00', '2026-12-21T09:12:00.500'), now), false);
    assert.equal(isNew(story('2026-12-21T09:00:00', '2026-12-21T15:30:05'), now), true);
    assert.equal(isNew(story('2026-12-20T09:00:00', '2026-12-21T15:30:05'), now), false);
    assert.equal(
        isNew({ published_at: new Date('2026-12-21T09:00:00').toISOString() }, now),
        false,
    );
});

test('a first visit that never synced is still a first visit', () => {
    const next = nextVisit(
        visit('2026-12-20T09:00:00', '2026-12-21T09:00:00', null, true),
        at('2026-12-21T10:00:00'),
    );
    assert.equal(next.first, true);
});

test('weeks away are capped at what the cache holds', () => {
    const now = at('2026-12-21T15:30:00');
    const next = nextVisit(visit('2026-11-01T09:00:00', '2026-11-01T09:30:00'), now);
    assert.equal(at(next.since), now - 4 * 24 * 60 * 60 * 1000);
});

test('a clock set back or a corrupt record starts over', () => {
    const now = at('2026-12-21T15:30:00');
    assert.equal(nextVisit(visit('2026-12-25T09:00:00', '2026-12-25T09:30:00'), now).first, true);
    assert.equal(
        nextVisit({ since: 'x', known: null, lastActive: 'y', first: false, synced: null }, now)
            .first,
        true,
    );
});

test('the label names the time, then the day', () => {
    const now = at('2026-12-21T15:30:00');
    const label = (since: string, brief?: boolean) => sinceLabel(visit(since, since), brief, now);
    assert.equal(label('2026-12-21T09:12:00'), 'since 9:12 this morning');
    assert.equal(label('2026-12-21T09:12:00', true), 'since 9:12');
    assert.equal(label('2026-12-20T19:40:00'), 'since yesterday evening');
    assert.equal(label('2026-12-18T13:00:00'), 'since Friday');
});

test('ages step from minutes to a date', () => {
    const now = at('2026-12-21T15:30:00');
    assert.equal(ago('2026-12-21T15:29:40', now), 'just now');
    assert.equal(ago('2026-12-21T15:15:00', now), '15 min');
    assert.equal(ago('2026-12-21T10:00:00', now), '5 hr');
    assert.equal(ago('2026-12-20T10:00:00', now), '1 day');
    assert.equal(ago('2026-12-01T10:00:00', now), 'Dec 1');
    assert.equal(ago(null, now), '');
    assert.deepEqual(['15 min', '1 day', 'just now', 'Dec 1'].map(agoPhrase), [
        '15 min ago',
        '1 day ago',
        'just now',
        'Dec 1',
    ]);
});
