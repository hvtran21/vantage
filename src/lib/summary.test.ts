/// <reference types="node" />
import test from 'node:test';
import assert from 'node:assert/strict';
import { tidySummary } from './summary.ts';

test('drops the ways feeds sign off a cut summary', () => {
    assert.equal(tidySummary('It stole customer data. […]'), 'It stole customer data.');
    assert.equal(tidySummary('Both free for dinner. more…'), 'Both free for dinner.');
    assert.equal(
        tidySummary('It fired its chief. […] This story continues at The Next Web'),
        'It fired its chief.',
    );
});

test('keeps the same words inside a sentence', () => {
    for (const text of [
        'You can read more about it in the docs. The company declined to comment.',
        'The goal is to get children to read more',
        'He said there is more to come.',
    ]) {
        assert.equal(tidySummary(text), text);
    }
});

test('cuts a long summary at a word', () => {
    const tidy = tidySummary('word '.repeat(100));
    assert.ok(tidy.length <= 321 && tidy.endsWith('word…'));
    assert.ok(tidySummary('x'.repeat(500)).length === 321);
});
