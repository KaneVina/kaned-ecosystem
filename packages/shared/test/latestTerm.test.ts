import test from 'node:test';
import assert from 'node:assert/strict';
import { latestTerm } from '../src/askedTags.js';
import { deckLatestTerm, type DeckQuestion } from '../src/deck.js';

const q = (text: string): DeckQuestion => ({ id: '1', text, options: ['a', 'b'], answers: [0], chapter: 1, tips: [], similar: [] });

test('orders by year, then SP < SU < FA', () => {
  assert.equal(latestTerm(['[SP26_B10] a', '[FA25_B10] b', '[SU26_B5] c']), 'SU26');
  assert.equal(latestTerm(['[SP26] a', '[FA26] b', '[SU26] c']), 'FA26');
  assert.equal(latestTerm(['[FA25] a', '[SP26] b']), 'SP26');
});

test('suffixes are ignored and only the term is returned', () => {
  assert.equal(latestTerm(['[FA26_B10, SU26_B10_RE, SP25_B10_C2] q']), 'FA26');
  assert.equal(latestTerm(['[SU26_TE2] q', '[SU26_B10_RE] r']), 'SU26');
});

test('a deck without tags has no latest term', () => {
  assert.equal(latestTerm(['Plain question', '[Note] not a tag']), null);
  assert.equal(latestTerm([]), null);
  assert.equal(deckLatestTerm({ questions: [q('No tags here')], papers: [] }), null);
});

test('PE papers count as well as questions', () => {
  const content = {
    questions: [q('[SU25_B10] Old question')],
    papers: [{ n: 1, title: 'Đề 1', body: '[FA25_B5] Write a program…', chapter: 2 }],
  };
  assert.equal(deckLatestTerm(content), 'FA25');
});
