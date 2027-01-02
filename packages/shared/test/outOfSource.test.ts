import test from 'node:test';
import assert from 'node:assert/strict';
import { outOfSource, outOfSourceByTerm, oosQuestionsOf, examTypeOf, type OosQuestion, outOfSourceByExam, oosColumnOf, oosCellCode } from '../src/outOfSource.js';
import type { DeckContent } from '../src/deck.js';

const fe = (id: string, ...terms: string[]): OosQuestion => ({ id, type: 'FE', terms });

test('SU26: 4 of 50 questions are new = 8%', () => {
  const qs: OosQuestion[] = [];
  for (let i = 0; i < 46; i++) qs.push(fe(`o${i}`, 'SU26', 'SP26'));
  for (let i = 0; i < 4; i++) qs.push(fe(`n${i}`, 'SU26'));
  const su = outOfSourceByTerm(qs, 'FE').find((t) => t.term === 'SU26')!;
  assert.equal(su.total, 50);
  assert.equal(su.out, 4);
  assert.equal(su.rate, 0.08);
});

test('terms order SP < SU < FA, then year; only earlier terms count as a source', () => {
  const qs = [fe('a', 'FA25'), fe('b', 'SP26', 'FA25'), fe('c', 'SP26'), fe('d', 'SU26', 'FA26')];
  const rows = outOfSourceByTerm(qs, 'FE');
  assert.deepEqual(rows.map((r) => r.term), ['FA26', 'SU26', 'SP26', 'FA25']);
  // FA26's only question was also asked in SU26, which is earlier: 0 new.
  assert.equal(rows[0].out, 0);
  // SU26's question had not been asked before SU26: new.
  assert.equal(rows[1].out, 1);
  // SP26: b was asked in FA25 (earlier), c is new.
  assert.deepEqual([rows[2].total, rows[2].out], [2, 1]);
});

test('big donut is the mean of the latest three terms; fewer terms use what exists; none is null', () => {
  const qs = [fe('a', 'FA25'), fe('b', 'SP26', 'FA25'), fe('c', 'SP26'), fe('d', 'SU26'), fe('e', 'FA26', 'SU26')];
  const s = outOfSource(qs, 'FE');
  assert.deepEqual(s.terms.map((t) => t.term), ['FA26', 'SU26', 'SP26']);
  assert.equal(s.mean, (0 + 1 + 0.5) / 3);
  const one = outOfSource([fe('a', 'SU26')], 'FE');
  assert.equal(one.terms.length, 1);
  assert.equal(one.mean, 1);
  assert.equal(outOfSource([fe('a', 'SU26')], 'PE').mean, null);
  assert.equal(outOfSource([], 'FE').mean, null);
});

test('FE and PE are counted apart, exam suffixes collapse into the term, repeated ids count once', () => {
  const content: DeckContent = {
    chapters: [{ n: 1, name: 'A' }, { n: 2, name: 'PE', pe: true }],
    tips: [],
    papers: [{ n: 1, title: 'Đề 1', body: '[SU26_B10_RE] Viết…', chapter: 2 }],
    questions: [
      { id: '1', text: '[SU26_B5, SU26_B10_RE] q', options: ['a', 'b'], answers: [0], chapter: 1, tips: [], similar: [] },
      { id: '2', text: '[SU26_B10][SP25_B10_C2] q', options: ['a', 'b'], answers: [0], chapter: 1, tips: [], similar: [] },
      { id: '3', text: 'Write it', options: [], answers: [], chapter: 2, tips: [], similar: [], paper: 1 },
    ],
  };
  const qs = oosQuestionsOf(content);
  assert.deepEqual(qs.map((q) => q.type), ['FE', 'FE', 'PE']);
  const feRows = outOfSourceByTerm(qs, 'FE');
  assert.deepEqual(feRows.map((r) => [r.term, r.total, r.out]), [['SU26', 2, 1], ['SP25', 1, 1]]);
  const peRows = outOfSourceByTerm(qs, 'PE');
  assert.deepEqual(peRows.map((r) => [r.term, r.total, r.out]), [['SU26', 1, 1]]);
  assert.equal(outOfSourceByTerm([fe('x', 'SU26'), fe('x', 'SP26')], 'FE').find((r) => r.term === 'SU26')!.out, 0);
  assert.equal(examTypeOf({ paper: undefined, options: ['a'], chapter: 1 }, new Set()), 'PE');
});

test('outOfSourceByExam: columns, empty cells, earlier-term rule and mean', () => {
  const content: DeckContent = {
    chapters: [{ n: 1, name: 'A' }],
    tips: [],
    questions: [
      { id: '1', text: '[SP26_B10] q', options: ['a', 'b'], answers: [0], chapter: 1, tips: [], similar: [] },
      { id: '2', text: '[SP26_B5_RE][FA25] q', options: ['a', 'b'], answers: [0], chapter: 1, tips: [], similar: [] },
      { id: '3', text: '[SP26_RE, SP26_C2] q', options: ['a', 'b'], answers: [0], chapter: 1, tips: [], similar: [] },
      { id: '4', text: '[SU26_B5][SP26_B5] q', options: ['a', 'b'], answers: [0], chapter: 1, tips: [], similar: [] },
      { id: '5', text: '[SU24] q', options: ['a', 'b'], answers: [0], chapter: 1, tips: [], similar: [] },
    ],
  };
  const board = outOfSourceByExam(oosQuestionsOf(content), 'FE');
  // The three newest terms, oldest first.
  assert.deepEqual(board.rows.map((r) => r.term), ['FA25', 'SP26', 'SU26']);
  const sp = board.rows[1].cells;
  // Columns: STD (SP26_B10 and SP26_C2 fold in), RE, B5, B5_RE.
  assert.deepEqual(sp.map((c) => c && [c.code, c.total, c.out]), [
    ['SP26', 2, 2],
    ['SP26_RE', 1, 0], // question 3 was also asked in SP26 (STD): the retake already knows it
    ['SP26_B5', 1, 1],
    ['SP26B5_RE', 1, 0],
  ]);
  // SU26_B5: question 4 was also asked in SP26, an earlier term.
  const su = board.rows[2].cells;
  assert.equal(su[0], null);
  assert.deepEqual(su[2] && [su[2].total, su[2].out], [1, 0]);
  // FA25 only has the standard exam.
  assert.deepEqual(board.rows[0].cells.map((c) => (c ? c.code : null)), ['FA25', null, null, null]);
  // FA25 1, SP26: 1, 0, 1, 0, SU26_B5 0.
  const rates = [1, 1, 0, 1, 0, 0];
  assert.equal(board.mean, rates.reduce((a, b) => a + b, 0) / rates.length);
  assert.equal(outOfSourceByExam([], 'FE').mean, null);
  assert.deepEqual(outOfSourceByExam([], 'FE').rows, []);
  assert.equal(oosColumnOf({ block: 10, retake: true }), 'RE');
  assert.equal(oosCellCode('SP26', 'B5_RE'), 'SP26B5_RE');
});

test('outOfSourceByExam: the oldest term of the deck is the base, not part of the mean', () => {
  const mk = (id: string, text: string) => ({ id, text, options: ['a', 'b'], answers: [0], chapter: 1, tips: [], similar: [] });
  const of = (...texts: string[]) => oosQuestionsOf({ chapters: [{ n: 1, name: 'A' }], tips: [], questions: texts.map((t, i) => mk(String(i), t)) } as DeckContent);
  // SP26 has nothing before it: 100% and 0% there say nothing about new questions.
  const two = outOfSourceByExam(of('[SP26_B10] q', '[SP26_B10][SU26_B10] q', '[SP26_B10_RE][SP26_B10] q', '[SU26_B10] q', '[SU26_B10] q', '[SU26_B10] q'), 'FE');
  assert.deepEqual(two.rows.map((r) => [r.term, r.base]), [['SP26', true], ['SU26', false]]);
  assert.equal(two.rows[0]!.cells[0]!.rate, 1);
  assert.equal(two.mean, 3 / 4);
  // One term only: nothing to compare, so no mean at all.
  const one = outOfSourceByExam(of('[SU26_B10] q', '[SU26_B5] q'), 'FE');
  assert.equal(one.rows[0]!.base, true);
  assert.equal(one.mean, null);
});

test('outOfSourceByExam: the mean is the same whether three terms or all of them are shown', () => {
  const mk = (id: string, text: string) => ({ id, text, options: ['a', 'b'], answers: [0], chapter: 1, tips: [], similar: [] });
  const qs = oosQuestionsOf({ chapters: [{ n: 1, name: 'A' }], tips: [], questions: ['[SU25] q', '[FA25] q', '[SP26] q', '[SU26][SP26] q', '[FA26] q', '[FA26][FA25] q'].map((t, i) => mk(String(i), t)) } as DeckContent);
  const [few, all] = [outOfSourceByExam(qs, 'FE'), outOfSourceByExam(qs, 'FE', 999)];
  assert.equal(few.rows.length, 3);
  assert.equal(all.rows.length, 5);
  assert.equal(few.mean, all.mean);
  // The base is the oldest of the deck, also when it is not among the rows shown.
  assert.ok(few.rows.every((r) => !r.base));
  assert.equal(all.rows[0]!.base, true);
});

test('outOfSourceByExam: sittings chain inside a term, and a new term counts every sitting of the earlier one', () => {
  const mk = (id: string, text: string) => ({ id, text, options: ['a', 'b'], answers: [0], chapter: 1, tips: [], similar: [] });
  const content: DeckContent = {
    chapters: [{ n: 1, name: 'A' }],
    tips: [],
    questions: [
      mk('1', '[FA26_B10] q'),
      mk('2', '[FA26_B10_RE][FA26_B10] q'), // RE knows B10
      mk('3', '[FA26_B5][FA26_B10_RE] q'), // B5 knows B10 and B10_RE
      mk('4', '[FA26_B5_RE][FA26_B5] q'), // B5_RE knows B5
      mk('5', '[FA26_B5_RE][FA26_B10] q'), // B5_RE knows B10 as well
      mk('6', '[FA26_B5_RE] q'), // known nowhere
      mk('7', '[SP27_B10][SP26_B5_RE] q'), // SP27 counts every SP26 sitting
      mk('8', '[SP27_B10] q'),
      mk('9', '[SP27_B10_RE][SP27_B10] q'),
    ],
  };
  const board = outOfSourceByExam(oosQuestionsOf(content), 'FE');
  const cells = (term: string) => board.rows.find((r) => r.term === term)!.cells.map((c) => c && [c.total, c.out]);
  assert.deepEqual(cells('FA26'), [[3, 3], [2, 1], [2, 1], [3, 1]]);
  assert.deepEqual(cells('SP27'), [[3, 2], [1, 0], null, null]);
  assert.deepEqual(cells('SP26'), [null, null, null, [1, 1]]);
});
