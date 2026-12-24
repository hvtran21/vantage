/// <reference types="node" />
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickLead, withoutRepeats } from './arrange.ts';

const story = (
    id: string,
    title: string,
    source_count = 1,
    url_to_image = 'https://x.test/a.jpg',
) => ({
    id,
    title,
    source_count,
    url_to_image,
    cluster_id: null as string | null,
});

test('the most covered story leads, whatever its age', () => {
    const lead = pickLead([
        story('a', 'New'),
        story('b', 'Two outlets', 2),
        story('c', 'Three', 3),
    ]);
    assert.equal(lead?.id, 'c');
});

test('otherwise the newest with a photo leads, and never a shopping post', () => {
    const lead = pickLead([
        story('a', 'The best gifts for gamers'),
        story('b', 'No photo', 1, ''),
        story('c', 'Real news'),
    ]);
    assert.equal(lead?.id, 'c');
});

test('a topic with nothing but shopping posts still gets a lead', () => {
    assert.equal(pickLead([story('a', 'Laptop deals')])?.id, 'a');
    assert.equal(pickLead([]), undefined);
});

test('a story shown once is not repeated by another outlet or topic', () => {
    const seen = new Set<string>();
    const a = { id: 'a', cluster_id: '7' };
    const b = { id: 'b', cluster_id: '7' };
    const c = { id: 'c', cluster_id: null };
    assert.deepEqual(withoutRepeats([a, b, c], seen), [a, c]);
    assert.deepEqual(withoutRepeats([b, c], seen), []);
});
