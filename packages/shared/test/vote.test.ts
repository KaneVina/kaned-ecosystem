import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateVote,
  checkAnswers,
  lockedEditProblem,
  rankMeetSlots,
  redactResults,
  resultsFor,
  voteCsv,
  voteInputSchema,
  voteChip,
  DEFAULT_VOTE_SETTINGS,
  OTHER,
  NOT_LISTED,
  type VoteQuestion,
  type VoteResponseRow,
} from '../src/index.js';

const parse = (questions: unknown[], extra: Record<string, unknown> = {}) => voteInputSchema.parse({ title: 'Đi chơi cuối kỳ', questions, ...extra });
const choices = (...l: string[]) => l.map((label, i) => ({ id: `c${i + 1}`, label }));
const base = parse([
  { id: 'q1', type: 'single', title: 'Đi đâu?', required: true, choices: choices('Biển', 'Núi'), allowOther: true },
  { id: 'q2', type: 'multiple', title: 'Mang gì?', choices: choices('Bánh', 'Nước', 'Trái cây'), maxPick: 2 },
  { id: 'q3', type: 'rating', title: 'Hào hứng?' },
  { id: 'q4', type: 'short', title: 'Ghi chú' },
  { id: 'q5', type: 'who', title: 'Bạn là ai', names: choices('An', 'Bình'), allowNotListed: true },
]);
const Q = base.questions as VoteQuestion[];

test('validation: input schema', () => {
  assert.throws(() => parse([{ id: 'a', type: 'single', title: 'x', choices: choices('one') }]), /ít nhất 2/);
  assert.throws(() => voteInputSchema.parse({ title: 'x'.repeat(201), questions: Q }), /200/);
  assert.throws(() => parse([{ id: 'a', type: 'who', title: 'x', names: choices('An', 'an') }]), /trùng/);
  assert.throws(() => parse([{ id: 'a', type: 'meet', title: 'Giờ họp' }]), /ngày/);
  assert.equal(base.settings.allowChange, true);
});

test('validation: answers', () => {
  const r = checkAnswers(Q, {
    q1: { choice: OTHER, other: ' Sông ' },
    q2: { choices: ['c1', 'c2', 'c3'] },
    q3: { value: 6 },
    q5: { name: NOT_LISTED },
    zz: { text: 'ignored' },
  });
  assert.deepEqual(r.answers.q1, { choice: OTHER, other: 'Sông' });
  assert.match(r.errors.q2!, /tối đa 2/);
  assert.match(r.errors.q3!, /1 đến 5/);
  assert.deepEqual(r.answers.q5, { name: NOT_LISTED });
  assert.equal('zz' in r.answers, false);
  const missing = checkAnswers(Q, {});
  assert.match(missing.errors.q1!, /bắt buộc/);
  assert.equal(missing.errors.q2, undefined);
});

const rows: VoteResponseRow[] = [
  { voterId: 'v1', name: 'An', at: 1, answers: { q1: { choice: 'c1' }, q2: { choices: ['c1', 'c2'] }, q3: { value: 5 }, q4: { text: 'zzz' } } },
  { voterId: 'v2', name: 'Bình', at: 2, answers: { q1: { choice: 'c1' }, q2: { choices: ['c2'] }, q3: { value: 3 }, q4: { text: 'aaa' } } },
  { voterId: 'v3', name: 'Chi', at: 3, answers: { q1: { choice: OTHER, other: 'Sông' } } },
];

test('aggregation: counts, shares, ratings, others', () => {
  const [q1, q2, q3, q4] = aggregateVote(Q, rows, { withNames: true });
  assert.equal(q1!.answered, 3);
  assert.deepEqual(q1!.choices!.map((c) => c.count), [2, 0, 1]);
  assert.equal(q1!.choices![0]!.share, 2 / 3);
  assert.deepEqual(q1!.choices![0]!.voters, ['An', 'Bình']);
  assert.deepEqual(q1!.others, ['Sông']);
  assert.deepEqual(q2!.choices!.map((c) => c.count), [1, 2, 0]);
  assert.equal(q3!.rating!.avg, 4);
  assert.deepEqual(q3!.rating!.counts, [0, 0, 1, 0, 1]);
  assert.equal(q4!.texts!.length, 2);
});

test('role filtering: members never see names or written answers; anonymous hides names from the creator too', () => {
  const full = aggregateVote(Q, rows, { withNames: true });
  const member = redactResults(full, 'member', DEFAULT_VOTE_SETTINGS);
  assert.equal(member[0]!.choices![0]!.voters, undefined);
  assert.equal(member[3]!.texts, undefined);
  assert.equal(member[0]!.others, undefined);
  const anon = { ...DEFAULT_VOTE_SETTINGS, anonymous: true };
  const leaderAnon = redactResults(full, 'leader', anon);
  assert.equal(leaderAnon[0]!.choices![0]!.voters, undefined);
  assert.deepEqual(leaderAnon[3]!.texts, [{ text: 'aaa' }, { text: 'zzz' }]);
  assert.deepEqual(resultsFor('member', { ...DEFAULT_VOTE_SETTINGS, hideResultsUntilVoted: true }, false), { results: false, names: false, texts: false });
  assert.equal(resultsFor('member', { ...DEFAULT_VOTE_SETTINGS, hideResultsUntilVoted: true }, true).results, true);
  assert.equal(resultsFor('member', { ...DEFAULT_VOTE_SETTINGS, showResults: false }, true).results, false);
  assert.equal(resultsFor('leader', { ...DEFAULT_VOTE_SETTINGS, showResults: false }, false).results, true);
});

test('CSV: anonymous has no identity column and is not in voting order', () => {
  const csv = voteCsv(Q, rows, true);
  assert.ok(!csv.includes('An,') && !csv.includes('Người bình chọn'));
  const open = voteCsv(Q, rows, false);
  assert.ok(open.includes('Người bình chọn') && open.includes('Bình'));
  assert.ok(voteCsv(Q, [{ ...rows[0]!, answers: { q4: { text: '=HYPERLINK("x")' } } }], false).includes(`"'=HYPERLINK(""x"")"`));
});

test('slot ranking: everyone able beats more sure; Có thể counts as able, Rảnh breaks ties', () => {
  const meet = { mode: 'WEEKLY' as const, days: [{ key: 'mon', start: 18 * 60, end: 22 * 60 }], slotMin: 30 as const, durationMin: 60, blocked: {}, blockedLabel: '', location: '' };
  const r = (a: number, b: number) => {
    const o: number[] = [];
    for (let m = a * 60; m < b * 60; m += 30) o.push(m);
    return o;
  };
  const people = [
    { id: 'a', free: { mon: r(18, 20) }, maybe: { mon: r(20, 21) }, busy: {} },
    { id: 'b', free: { mon: r(18, 21) }, maybe: {}, busy: {} },
    { id: 'c', free: {}, maybe: { mon: r(18, 19) }, busy: { mon: r(20, 22) } },
  ];
  const ranked = rankMeetSlots(meet, people);
  assert.equal(ranked[0]!.start, 18 * 60);
  assert.equal(ranked[0]!.free.length, 3);
  assert.deepEqual(ranked[0]!.maybeIds, ['c']);
  assert.equal(ranked[0]!.sure, 2);
  const tie = rankMeetSlots(meet, people.slice(0, 2));
  // 18:00–19:00 (both sure) ranks above 19:30–20:30 (one only maybe)
  assert.equal(tie[0]!.sure, 2);
});

test('edits after voting: text and new options only', () => {
  const before = { questions: Q, settings: DEFAULT_VOTE_SETTINGS };
  const textFix = Q.map((q) => (q.id === 'q1' ? { ...q, title: 'Đi đâu chơi?', choices: [...q.choices!, { id: 'c9', label: 'Phố cổ' }] } : q));
  assert.equal(lockedEditProblem(before, { questions: textFix, settings: DEFAULT_VOTE_SETTINGS }), null);
  assert.match(lockedEditProblem(before, { questions: Q.slice(1), settings: DEFAULT_VOTE_SETTINGS })!, /thêm hoặc xoá/);
  assert.match(lockedEditProblem(before, { questions: Q.map((q) => (q.id === 'q1' ? { ...q, type: 'multiple' as const } : q)), settings: DEFAULT_VOTE_SETTINGS })!, /đổi loại/);
  assert.match(lockedEditProblem(before, { questions: Q.map((q) => (q.id === 'q1' ? { ...q, choices: q.choices!.slice(1) } : q)), settings: DEFAULT_VOTE_SETTINGS })!, /xoá phương án/);
  assert.match(lockedEditProblem({ questions: Q, settings: { ...DEFAULT_VOTE_SETTINGS, anonymous: true } }, before)!, /ẩn danh/);
});

test('status chip', () => {
  const now = Date.parse('2026-12-14T00:00:00Z');
  assert.equal(voteChip({ status: 'open', deadline: '2026-12-14T10:00:00Z' }, now), 'soon');
  assert.equal(voteChip({ status: 'open', deadline: '2026-12-13T10:00:00Z' }, now), 'closed');
  assert.equal(voteChip({ status: 'open', deadline: null }, now), 'open');
});
