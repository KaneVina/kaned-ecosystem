import test from 'node:test';
import assert from 'node:assert/strict';
import { exactPattern, fold } from '../src/lib/exactSearch.ts';
import {
  advancedCount,
  panelCount,
  difficultyKey,
  groupCounts,
  inDifficulty,
  inTerms,
  NO_ADVANCED,
  termKey,
  textMatcher,
  toggleIn,
  type AdvancedFilters,
  type FilterableSubject,
} from '../src/features/subjects/subjectFilter.ts';

const S = (code: string, nameVi: string, extra: Partial<FilterableSubject> = {}): FilterableSubject => ({ code, name: nameVi, nameVi, ...extra });
const PRF = S('PRF192', 'Lập trình cơ bản với C', { difficulty: 3, termNo: 1 });
const JPD = S('JPD113', 'Tiếng Nhật sơ cấp 1', { difficulty: null, termNo: 2 });
const SWP = S('SWP391', 'Dự án phát triển phần mềm', { difficulty: 5, termNo: 5 });
const ELE = S('ELE100', 'Môn tự chọn: Java nâng cao', { difficulty: 2, termNo: null });
const OUT = S('VOV114', 'Vovinam 1', { difficulty: 1, termNo: 1, outside: true });
const ALL = [PRF, JPD, SWP, ELE, OUT];
const names = (f: (s: FilterableSubject) => boolean) => ALL.filter(f).map((s) => s.code);

test('both off: case and accent insensitive substring over code + names (today)', () => {
  assert.deepEqual(names(textMatcher('lap trinh', false, false)), ['PRF192']);
  assert.deepEqual(names(textMatcher('prf', false, false)), ['PRF192']);
  assert.deepEqual(names(textMatcher('TIẾNG nhat', false, false)), ['JPD113']);
  assert.deepEqual(names(textMatcher('java', false, false)), ['ELE100']);
});

test('empty query matches everything in every mode', () => {
  for (const [cs, ww] of [[false, false], [true, false], [false, true], [true, true]] as const) assert.equal(names(textMatcher('', cs, ww)).length, ALL.length);
  assert.equal(names(textMatcher('   ', true, false)).length, ALL.length);
});

test('match case: PRF matches, prf does not', () => {
  assert.deepEqual(names(textMatcher('PRF', true, false)), ['PRF192']);
  assert.deepEqual(names(textMatcher('prf', true, false)), []);
  // Accents count once an option is on, as in Decks.
  assert.deepEqual(names(textMatcher('Lap trinh', true, false)), []);
  assert.deepEqual(names(textMatcher('Lập trình', true, false)), ['PRF192']);
});

test('whole word: "phát" matches, "phá" does not; Unicode letters are word characters', () => {
  assert.deepEqual(names(textMatcher('phát triển', false, true)), ['SWP391']);
  assert.deepEqual(names(textMatcher('phá', false, true)), []);
  assert.deepEqual(names(textMatcher('PRF', false, true)), [], 'PRF is inside the word PRF192');
  assert.deepEqual(names(textMatcher('prf192', false, true)), ['PRF192']);
  assert.deepEqual(names(textMatcher('nhật   sơ', false, true)), ['JPD113'], 'spaces match any run of spaces');
});

test('both on together', () => {
  assert.deepEqual(names(textMatcher('Java', true, true)), ['ELE100']);
  assert.deepEqual(names(textMatcher('java', true, true)), []);
  assert.deepEqual(names(textMatcher('Jav', true, true)), []);
});

test('regex characters in the query are literal', () => {
  const odd = S('ABC(1)', 'C++ [nâng cao] a.b*', { termNo: 3 });
  for (const q of ['C++', '[nâng cao]', 'a.b*', 'ABC(1)']) {
    assert.ok(textMatcher(q, true, false)(odd), q);
    assert.ok(textMatcher(q, false, false)(odd), q);
  }
  assert.ok(!textMatcher('a.b*', true, false)(S('X', 'axbbb')));
  assert.ok(!textMatcher('(', false, true)(S('X', 'no paren')));
  assert.doesNotThrow(() => textMatcher('(((', true, true));
});

test('difficulty: OR inside the group, null is "Chưa đánh giá" (0)', () => {
  assert.equal(difficultyKey(JPD), 0);
  assert.equal(difficultyKey(SWP), 5);
  const a: AdvancedFilters = { ...NO_ADVANCED, difficulty: [5, 0] };
  assert.deepEqual(names((s) => inDifficulty(s, a)), ['JPD113', 'SWP391']);
  assert.equal(names((s) => inDifficulty(s, NO_ADVANCED)).length, ALL.length);
});

test('terms: same key as the list grouping, including 0 (Tự chọn) and -1 (Ngoài chương trình)', () => {
  assert.equal(termKey(ELE), 0);
  assert.equal(termKey(OUT), -1);
  assert.equal(termKey(PRF), 1);
  assert.deepEqual(names((s) => inTerms(s, { ...NO_ADVANCED, terms: [0] })), ['ELE100']);
  assert.deepEqual(names((s) => inTerms(s, { ...NO_ADVANCED, terms: [-1] })), ['VOV114']);
  assert.deepEqual(names((s) => inTerms(s, { ...NO_ADVANCED, terms: [1] })), ['PRF192'], 'outside subjects are not in term 1');
  assert.deepEqual(names((s) => inTerms(s, { ...NO_ADVANCED, terms: [1, 2] })), ['PRF192', 'JPD113']);
});

test('AND across groups; counts respect the other filters', () => {
  const a: AdvancedFilters = { ...NO_ADVANCED, difficulty: [1, 2, 3], terms: [1] };
  assert.deepEqual(names((s) => inDifficulty(s, a) && inTerms(s, a)), ['PRF192']);
  const base = textMatcher('', false, false);
  const diff = groupCounts(ALL, a, base, 'difficulty');
  // Only term 1 (non-outside) subjects are counted for the difficulty chips.
  assert.deepEqual([...diff.entries()], [[3, 1]]);
  const terms = groupCounts(ALL, a, base, 'terms');
  // Difficulty 1–3 counted per term key: PRF (1), ELE (0), VOV (-1).
  assert.deepEqual(Object.fromEntries(terms), { 1: 1, 0: 1, '-1': 1 });
  // The search box narrows the counts too.
  const javaOnly = groupCounts(ALL, NO_ADVANCED, textMatcher('java', false, false), 'terms');
  assert.deepEqual(Object.fromEntries(javaOnly), { 0: 1 });
});

test('badge count and toggling', () => {
  assert.equal(advancedCount(NO_ADVANCED), 0);
  assert.equal(advancedCount({ cs: true, ww: true, difficulty: [1, 0], terms: [-1] }), 5);
  // Aa and ab show on the search bar, so the panel badge counts only difficulty and terms.
  assert.equal(panelCount({ cs: true, ww: true, difficulty: [1, 0], terms: [-1] }), 3);
  assert.deepEqual(toggleIn([1, 2], 2), [1]);
  assert.deepEqual(toggleIn([1], 0), [1, 0]);
});

test('exactPattern and fold still behave as Decks expects after the move', () => {
  assert.equal(exactPattern('', true, true), null);
  assert.equal(exactPattern('PM', true, false)!.flags, 'gu');
  assert.equal(exactPattern('pm', false, false)!.flags, 'giu');
  assert.ok(!new RegExp(exactPattern('pm', false, true)!.source, 'iu').test('npm'));
  assert.equal(fold('Cấu trúc Đề'), 'cau truc de');
});
