/// <reference types="node" />
import test from 'node:test';
import assert from 'node:assert/strict';
import { TOPICS, canonicalTopic, canonicalTopics, topicStyle } from './topics.ts';

const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5]
        .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
};

test('former names resolve to the current topic, or to nothing once retired', () => {
    assert.equal(canonicalTopic('Space Tech'), 'Space');
    assert.equal(canonicalTopic('Startups'), null);
    assert.equal(canonicalTopic('Game development'), null);
    assert.equal(canonicalTopic('Apple'), 'Apple');
    assert.equal(canonicalTopic(null), null);
});

test('stored picks from an older build come back renamed, deduplicated and in app order', () => {
    assert.deepEqual(canonicalTopics(['Startups', 'Space Tech', 'Apple', 'Space', 'Unknown']), [
        'Apple',
        'Space',
    ]);
    assert.deepEqual(canonicalTopics(['Startups']), []);
});

test('every topic has a color its label is readable on', () => {
    for (const topic of TOPICS) {
        const style = topicStyle(topic);
        assert.ok(style, topic);
        assert.ok(contrast(style.color, style.on) >= 4.5, `${topic} label contrast`);
    }
});
