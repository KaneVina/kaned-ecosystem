import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyDeckProgress, mergeDeckProgress, review, summarizeDeckProgress, type DeckProgress } from '../src/index.ts';

const T = Date.UTC(2026, 11, 20, 3);
const answer = (s: DeckProgress, id: string, ok: boolean, at: number): DeckProgress => ({ ...s, st: { ...s.st, [id]: review(s.st[id], ok, 3, at) } });
const base = () => answer(answer({ ...emptyDeckProgress(), mk: { q2: 1 }, best: 4, streak: 2, pr: { ch: 1, id: 'q2' } as DeckProgress['pr'] }, 'q1', true, T), 'q2', false, T + 1);

test('only one side studied: its version stands, whichever side it was', () => {
  const b = base();
  const more = answer(b, 'q3', true, T + 1000);
  assert.deepEqual(mergeDeckProgress(b, more, b), more);
  assert.deepEqual(mergeDeckProgress(b, b, more), more);
  assert.deepEqual(mergeDeckProgress(b, more, more), more);
  assert.deepEqual(mergeDeckProgress(null, more, null), more);
});

test('both studied: different questions are all kept, the same question counts every answer once', () => {
  const b = base();
  const phone = { ...answer(answer(b, 'q3', true, T + 5000), 'q1', false, T + 6000), best: 7 };
  const laptop = { ...answer(answer(b, 'q4', false, T + 7000), 'q1', true, T + 8000), best: 5 };
  const m = mergeDeckProgress(b, phone, laptop);
  assert.deepEqual(Object.keys(m.st).sort(), ['q1', 'q2', 'q3', 'q4']);
  assert.deepEqual([m.st.q1!.c, m.st.q1!.w, m.st.q1!.l, m.st.q1!.t], [2, 1, 1, T + 8000], 'one right before, one wrong offline, one right online; the later answer decides');
  assert.equal(m.best, 7);
  // Sending the result again changes nothing.
  assert.deepEqual(mergeDeckProgress(laptop, m, m), m);
});

test('marks, tips and exams: additions from both sides, removals respected', () => {
  const exam = (d: number, score: number) => ({ d, n: 50, ok: 40, score, dur: 60, ch: 0 });
  const b: DeckProgress = { ...base(), exams: [exam(T, 8)] };
  const mine: DeckProgress = { ...b, mk: { q9: 1 }, tl: { 3: 1 }, exams: [exam(T + 2, 9), exam(T, 8)] };
  const theirs: DeckProgress = { ...b, mk: { q2: 1, q5: 1 }, exams: [exam(T + 3, 6), exam(T, 8)] };
  const m = mergeDeckProgress(b, mine, theirs);
  assert.deepEqual(m.mk, { q5: 1, q9: 1 }, 'q2 was unmarked offline');
  assert.deepEqual(m.tl, { 3: 1 });
  assert.deepEqual(m.exams.map((e) => e.d), [T + 3, T + 2, T]);
});

test('a reset made offline stays a reset, but does not erase what was studied elsewhere since', () => {
  const b = base();
  assert.deepEqual(mergeDeckProgress(b, emptyDeckProgress(), b), emptyDeckProgress());
  const elsewhere = answer(b, 'q7', true, T + 9000);
  assert.deepEqual(Object.keys(mergeDeckProgress(b, emptyDeckProgress(), elsewhere).st), ['q7']);
});

test('the summary counts what the card shows', () => {
  const s = summarizeDeckProgress({ ...base(), exams: [{ d: Date.now(), n: 10, ok: 9, score: 9, dur: 5, ch: 0 }] }, 'x');
  assert.deepEqual([s.seen, s.ok, s.bad, s.marked, s.bestScore, s.exams], [2, 1, 1, 1, 9, 1]);
});
