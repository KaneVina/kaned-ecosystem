import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestPathway, nextNvqsCall, nvqsCallsFor, nvqsLeaveTerm, nvqsTermFor, type PathwayGrade, type PathwaySubject } from '../src/pathway.js';
import { evaluatePlan } from '../src/planner.js';

/*
 * A small programme: kỳ 1–2 classes, kỳ 3 is OJT (kỳ 1–2 may owe at most one subject),
 * kỳ 4 has two classes after OJT, one of which also needs A101 ≥ 4.
 */
const S = (code: string, termNo: number, requirements: PathwaySubject['requirements'] = []): PathwaySubject => ({
  id: code,
  code,
  name: code,
  credits: 3,
  termNo,
  requirements,
});
const subjects: PathwaySubject[] = [
  S('A101', 1),
  S('B101', 1),
  S('A201', 2, [{ kind: 'subject', codes: ['A101'], min: 4 }]),
  S('B201', 2),
  S('C201', 2),
  S('OJT301', 3, [{ kind: 'maxDebt', terms: [1, 2], maxSubjects: 1 }]),
  S('C401', 4, [{ kind: 'subject', codes: ['OJT301'], min: 'pass' }]),
  S('C402', 4, [
    { kind: 'subject', codes: ['OJT301'], min: 'pass' },
    { kind: 'subject', codes: ['A101'], min: 4 },
  ]),
  S('C403', 4, [{ kind: 'subject', codes: ['OJT301'], min: 'pass' }]),
];
const G = (code: string, score: number | null, termNo: number, inProgress = false): PathwayGrade => ({ subjectId: code, score10: score, termNo, inProgress });
const plan = (grades: PathwayGrade[], pace: 'balanced' | 'fast' = 'balanced') =>
  bestPathway({ subjects, grades, startTerm: 'SP27', currentTerm: 'FA26', deadlineTerm: 'SU30' }, pace);
const where = (r: ReturnType<typeof plan>, code: string) => {
  for (const t of r.terms) for (const x of [...t.block10, ...t.block3]) if (x.code === code) return { term: t.term, mainKy: t.mainKy, kind: x.kind };
  return null;
};

test('nvqs: K18 from FA26, K19 FA27, K20 FA28; none before K18', () => {
  assert.equal(nvqsTermFor(18), 'FA26');
  assert.equal(nvqsTermFor(19), 'FA27');
  assert.equal(nvqsTermFor(20), 'FA28');
  assert.equal(nvqsTermFor(17), null);
});

test('nvqs calls: every FA from the first one until 27 years old; selected in FA, leave the next SP', () => {
  assert.deepEqual(nvqsCallsFor(18), { first: 'FA26', last: 'FA31' });
  assert.deepEqual(nvqsCallsFor(19), { first: 'FA27', last: 'FA32' });
  // K18 starting SP27: FA26 is past, the next call is FA27.
  assert.equal(nextNvqsCall(18, 'SP27'), 'FA27');
  assert.equal(nextNvqsCall(18, 'FA27'), 'FA27');
  assert.equal(nextNvqsCall(19, 'SP26'), 'FA27');
  assert.equal(nextNvqsCall(18, 'SP32'), null);
  assert.equal(nvqsLeaveTerm('FA27'), 'SP28');
});

test('in debt: a failed subject is học lại, an untaken one of a passed term is chậm kỳ', () => {
  // Kỳ 1–2 taken except A201; A101 failed.
  const r = plan([G('A101', 3, 1), G('B101', 7, 1), G('B201', 7, 2), G('C201', 7, 2)]);
  assert.deepEqual(r.debt?.retake, ['A101']);
  assert.deepEqual(r.debt?.late, ['A201']);
  assert.equal(where(r, 'A101')?.kind, 'retake');
  assert.equal(where(r, 'A201')?.kind, 'late');
});

test('OJT not allowed yet: that term only clears debt, OJT and the later terms wait whole', () => {
  const r = plan([G('A101', 3, 1), G('B101', 7, 1), G('B201', 7, 2), G('C201', 7, 2)]);
  const first = r.terms[0]!;
  assert.equal(first.term, 'SP27');
  assert.equal(first.mainKy, null, 'SP27 is a catch-up term');
  assert.ok(first.notes.some((n) => n.includes('OJT301') && n.includes('dời sang kỳ sau')));
  assert.deepEqual(where(r, 'OJT301'), { term: 'SU27', mainKy: 3, kind: 'ojt' });
  // Kỳ 4 is studied whole, in one term, after OJT.
  const k4 = ['C401', 'C402', 'C403'].map((c) => where(r, c));
  assert.ok(k4.every((w) => w?.term === 'FA27' && w.mainKy === 4 && w.kind === 'new'), JSON.stringify(k4));
});

test('a curriculum term keeps its own subjects; its subject whose prerequisite is still owed becomes chậm kỳ', () => {
  // Through OJT; only A101 is owed (failed), and C402 needs A101 ≥ 4.
  const grades = [G('A101', 3, 1), G('B101', 7, 1), G('A201', 7, 2), G('B201', 7, 2), G('C201', 7, 2), G('OJT301', 8, 3)];
  for (const pace of ['balanced', 'fast'] as const) {
    const r = plan(grades, pace);
    const sp27 = r.terms.find((t) => t.term === 'SP27')!;
    assert.equal(sp27.mainKy, 4);
    assert.deepEqual(sp27.block10.filter((x) => x.kind === 'new').map((x) => x.code).sort(), ['C401', 'C403'], 'nothing of kỳ 4 moves elsewhere but C402');
    assert.equal(where(r, 'A101')?.term, 'SP27', 'the retake goes beside the curriculum term');
    assert.equal(where(r, 'C402')?.kind, 'late');
    assert.ok(sp27.notes.some((n) => n.includes('chuyển thành chậm kỳ: C402')), sp27.notes.join(' | '));
    // A101 retaken in Block 10 opens C402 for Block 3 of the same term.
    assert.ok(sp27.block10.some((x) => x.code === 'A101'));
    assert.ok(sp27.block3.some((x) => x.code === 'C402'));
    assert.equal(r.finishTerm, 'SP27');
  }
});

test('nothing owed: one curriculum term after another, never later than a student who failed a subject', () => {
  const clean = [G('A101', 7, 1), G('B101', 7, 1), G('A201', 7, 2), G('B201', 7, 2), G('C201', 7, 2)];
  const failed = clean.map((g) => (g.subjectId === 'B201' ? { ...g, score10: 2 } : g));
  for (const pace of ['balanced', 'fast'] as const) {
    const r = plan(clean, pace);
    assert.deepEqual(r.terms.map((t) => [t.term, t.mainKy]), [['SP27', 3], ['SU27', 4]]);
    assert.deepEqual([r.debt.retake, r.debt.late], [[], []]);
    assert.ok(r.finishTerm === 'SU27' && plan(failed, pace).finishTerm! >= 'SU27');
  }
});

test('nothing owed, this term under way: what is being studied counts as passed after it, so the plan goes on', () => {
  const grades = [G('A101', 7, 1), G('B101', 7, 1), G('A201', null, 2, true), G('B201', null, 2, true), G('C201', null, 2, true)];
  const r = bestPathway({ subjects, grades, startTerm: 'FA26', currentTerm: 'FA26', deadlineTerm: 'SU30' });
  assert.deepEqual(r.stuck, []);
  assert.deepEqual(r.terms.map((t) => [t.term, t.mainKy, t.block10.length]), [['FA26', 2, 3], ['SP27', 3, 1], ['SU27', 4, 3]]);
  assert.ok(r.terms.every((t) => !t.issues.length));
});

test('a brand-new student gets every curriculum term in order', () => {
  assert.deepEqual(plan([]).terms.map((t) => t.mainKy), [1, 2, 3, 4]);
});

test('chậm kỳ means the same as on the Môn học page: one score in a later term is enough', () => {
  // Kỳ 2 has a single score; A101 and B101 (kỳ 1) were never taken, A201 is locked behind A101.
  const grades = [G('B201', 6, 2)];
  const page = evaluatePlan(subjects, grades, { passMark: 5 }).results.filter((r) => r.late).map((r) => r.code);
  assert.deepEqual(page, ['A101', 'B101', 'A201']);
  const { late } = plan(grades).debt;
  assert.ok(page.every((c) => late.includes(c)), late.join());
});

test('OJT failed: taken again in a term whose Block 10 is its own, before the next curriculum term', () => {
  const grades = [...['A101', 'B101'].map((c) => G(c, 7, 1)), ...['A201', 'B201', 'C201'].map((c) => G(c, 7, 2)), G('OJT301', 3, 3)];
  const r = plan(grades);
  assert.deepEqual(r.terms[0]!.block10.map((x) => x.code), ['OJT301']);
  assert.equal(r.terms[1]!.mainKy, 4);
  assert.ok(r.terms.every((t) => !t.issues.length && [...t.block10, ...t.block3].every((x) => !x.issues.length)));
});

test('past the last curriculum term: only catch-up terms', () => {
  const all = subjects.filter((s) => s.code !== 'C403').map((s) => G(s.code, 7, s.termNo!));
  const r = plan([...all, G('C403', 2, 4)], 'fast');
  assert.deepEqual(r.terms.map((t) => [t.term, t.mainKy]), [['SP27', null]]);
  assert.equal(where(r, 'C403')?.kind, 'retake');
});

test('chậm kỳ goes into the first term it is open: the 5 subjects of kỳ 8 and 2 late ones share Block 10, done in 2 terms', () => {
  // Like SE: kỳ 7 partly done; SDN302 and MMA301 (no Block 3 classes) were not taken; WDP301 (kỳ 8)
  // needs SDN302; the thesis (kỳ 9) needs SDN302 and MMA301.
  const R = (code: string, termNo: number, req: string[] = [], rare = false): PathwaySubject => ({
    ...S(code, termNo, req.map((c) => ({ kind: 'subject' as const, codes: [c], min: 4 }))),
    block3Rare: rare,
  });
  const se: PathwaySubject[] = [
    R('EXE101', 7), R('PMG201c', 7), R('SWD392', 7), R('SDN302', 7, [], true), R('MMA301', 7, [], true),
    R('EXE201', 8), R('ITE302c', 8), R('MLN111', 8), R('MLN122', 8), R('PRM393', 8, [], true), R('WDP301', 8, ['SDN302'], true),
    R('HCM202', 9), R('MLN131', 9), R('VNR202', 9), R('GRA490', 9, ['SDN302', 'MMA301']),
  ];
  const grades = ['EXE101', 'PMG201c', 'SWD392'].map((c) => G(c, 7, 7));
  for (const pace of ['balanced', 'fast'] as const) {
    const r = bestPathway({ subjects: se, grades, startTerm: 'SP27', currentTerm: 'FA26', deadlineTerm: 'SU30' }, pace);
    const [sp27, su27] = r.terms;
    assert.equal(r.terms.length, 2, r.terms.map((t) => t.term).join());
    assert.equal(sp27!.mainKy, 8);
    assert.deepEqual(sp27!.block10.map((x) => x.code).sort(), ['EXE201', 'ITE302c', 'MLN111', 'MLN122', 'MMA301', 'PRM393', 'SDN302']);
    assert.equal(su27!.mainKy, 9);
    assert.deepEqual(su27!.block10.map((x) => x.code).sort(), ['GRA490', 'HCM202', 'MLN131', 'VNR202', 'WDP301']);
    assert.equal(where({ ...r, terms: [su27!] } as ReturnType<typeof plan>, 'WDP301')?.kind, 'late');
    assert.equal(r.finishTerm, 'SU27');
  }
});

test('Block 3 suggestions never offer a subject marked ít/không có lớp Block 3, with or without debt', () => {
  const R = (code: string, termNo: number, rare = false): PathwaySubject => ({ ...S(code, termNo), block3Rare: rare });
  const prog = [R('P101', 1), R('P102', 1), R('Q201', 2, true), R('Q202', 2), R('Q203', 2, true), R('Q301', 3), R('Q302', 3, true), R('Q303', 3)];
  const runs = [
    // Nothing owed.
    bestPathway({ subjects: prog, grades: [G('P101', 7, 1), G('P102', 7, 1)], startTerm: 'SP27', currentTerm: 'FA26', deadlineTerm: 'SU30' }),
    // Kỳ 2 partly taken, Q203 (rare) late.
    bestPathway({ subjects: prog, grades: [G('P101', 7, 1), G('P102', 7, 1), G('Q201', 7, 2), G('Q202', 7, 2)], startTerm: 'SP27', currentTerm: 'FA26', deadlineTerm: 'SU30' }),
  ];
  for (const r of runs) {
    for (const t of r.terms) {
      assert.ok(!(t.options3 ?? []).some((o) => o.block3Rare), `${t.term}: ${(t.options3 ?? []).map((o) => o.code)}`);
      assert.ok(!t.block3.some((x) => x.block3Rare && !x.pinned), `${t.term} Block 3`);
    }
  }
});

test('Block 10 holds 7 including Coursera re-exams (one more exam may be an 8th), and the load is evened out', () => {
  // Kỳ 1–3 taken; five Coursera courses and five classes failed: far more than one term holds.
  const C = (code: string, termNo: number): PathwaySubject => S(code, termNo);
  const prog = [
    ...['K11c', 'K12c', 'K13c', 'K14c', 'K15c'].map((c) => C(c, 1)),
    ...['K21', 'K22', 'K23', 'K24', 'K25'].map((c) => C(c, 2)),
    ...['K31', 'K32', 'K33'].map((c) => C(c, 3)),
    ...['K41', 'K42'].map((c) => C(c, 4)),
    ...['K51', 'K52'].map((c) => C(c, 5)),
  ];
  const failed = new Set(['K11c', 'K12c', 'K13c', 'K14c', 'K15c', 'K21', 'K22', 'K23', 'K24', 'K25']);
  const grades = prog.filter((x) => x.termNo! <= 3).map((x) => G(x.code, failed.has(x.code) ? 3 : 7, x.termNo!));
  const r = bestPathway({ subjects: prog, grades, startTerm: 'SP27', currentTerm: 'FA26', deadlineTerm: 'SU30' });
  for (const t of r.terms) {
    const b10 = t.block10.filter((x) => x.kind !== 'in_progress' && x.kind !== 'ojt');
    const exams = b10.filter((x) => x.kind === 'coursera_exam').length;
    assert.ok(b10.length <= 7 + (exams ? 1 : 0), `${t.term}: ${b10.map((x) => x.code)}`);
    assert.ok(t.issues.length === 0, `${t.term}: ${t.issues}`);
  }
  // Kỳ 4 and 5 stay whole, each in its own term.
  assert.deepEqual(r.terms.find((t) => t.mainKy === 4)!.block10.filter((x) => x.kind === 'new').map((x) => x.code).sort(), ['K41', 'K42']);
  assert.deepEqual(r.terms.find((t) => t.mainKy === 5)!.block10.filter((x) => x.kind === 'new').map((x) => x.code).sort(), ['K51', 'K52']);
  // Evened out: no term carries 3 or more subjects more than another.
  const loads = r.terms.map((t) => t.block10.length + t.block3.length);
  assert.ok(Math.max(...loads) - Math.min(...loads) <= 2, loads.join(','));
});

test('học vượt only when the goal needs it, and only subjects with Block 3 classes whose prerequisites are passed', () => {
  // After OJT: kỳ 4 (C401–C403), kỳ 5 (D501, D502; D504 needs C401), kỳ 6 (E601 marked ít/không B3; E602 needs D501).
  const after = (code: string, termNo: number, need = 'OJT301', rare = false): PathwaySubject => ({
    ...S(code, termNo, [{ kind: 'subject', codes: [need], min: need === 'OJT301' ? 'pass' : 4 }]),
    block3Rare: rare,
  });
  const prog: PathwaySubject[] = [...subjects, after('D501', 5), after('D502', 5), after('D504', 5, 'C401'), after('E601', 6, 'OJT301', true), after('E602', 6, 'D501')];
  const grades = [G('A101', 3, 1), G('B101', 7, 1), G('A201', 7, 2), G('B201', 7, 2), G('C201', 7, 2), G('OJT301', 8, 3)];
  const run = (deadlineTerm: string) => bestPathway({ subjects: prog, grades, startTerm: 'SP27', currentTerm: 'FA26', deadlineTerm, hardDeadlineTerm: 'SU30' });
  const placed = (r: ReturnType<typeof run>) => r.terms.flatMap((t) => [...t.block10.map((x) => ({ ...x, term: t.term, block: 'b10' })), ...t.block3.map((x) => ({ ...x, term: t.term, block: 'b3' }))]);

  // Time enough: kỳ 4, 5, 6 one after another, nobody goes ahead.
  const easy = run('SU30');
  assert.equal(easy.finishTerm, 'FA27');
  assert.equal(easy.ahead, undefined);

  // Goal SU27: kỳ 5 is pulled into SP27; E601 (no Block 3 classes) stays in its own term.
  const tight = run('SU27');
  assert.equal(tight.finishTerm, 'SU27');
  assert.ok(tight.onTime);
  const all = placed(tight);
  const at = (c: string) => all.find((x) => x.code === c)!;
  assert.ok(['D501', 'D502', 'D504'].every((c) => at(c).term === 'SP27' && at(c).ahead), JSON.stringify(all.map((x) => [x.code, x.term, x.block, x.ahead])));
  assert.equal(at('E601').term, 'SU27');
  assert.ok(!at('E601').ahead, 'never a subject without Block 3 classes');
  assert.equal(at('D504').block, 'b3', 'D504 only after C401 is passed in Block 10');
  assert.ok(tight.warnings.some((w) => w.startsWith('Học vượt')));
});

test('Block 3 never takes a hard subject, keeps a seat to retake a hard Block 10 subject, and a term has at most 2 Coursera', () => {
  const H = (code: string, termNo: number, difficulty = 2, req: string[] = []): PathwaySubject => ({
    ...S(code, termNo, req.map((c) => ({ kind: 'subject' as const, codes: [c], min: 4 }))),
    difficulty,
  });
  const prog = [
    H('A11c', 1), H('A12c', 1), H('A13c', 1), H('A14', 1, 4), H('A15', 1), H('A16', 1),
    H('B21', 2, 5, ['A14']), H('B22', 2), H('B23', 2), H('B24', 2),
    H('C31', 3), H('C32', 3),
  ];
  // Kỳ 1–2 taken: three Coursera and A14 (hard) failed, B21 (very hard, needs A14) never taken.
  const failed = new Set(['A11c', 'A12c', 'A13c', 'A14']);
  const grades = prog.filter((x) => x.termNo! <= 2 && x.code !== 'B21').map((x) => G(x.code, failed.has(x.code) ? 3 : 7, x.termNo!));
  const r = bestPathway({ subjects: prog, grades, startTerm: 'SP27', currentTerm: 'FA26', deadlineTerm: 'SU30' });
  for (const t of r.terms) {
    assert.ok(t.block10.filter((x) => x.coursera).length <= 2, `${t.term}: ${t.block10.map((x) => x.code)}`);
    assert.ok(!t.block3.some((x) => (x.difficulty ?? 0) >= 4), `${t.term} Block 3: ${t.block3.map((x) => x.code)}`);
    const hardIn10 = t.block10.some((x) => (x.difficulty ?? 0) >= 4 && !x.coursera && x.kind !== 'in_progress');
    if (hardIn10) assert.ok(t.block3.length <= 2, `${t.term} keeps a Block 3 seat`);
  }
  // A14 (it opens B21) is retaken first; B21 after it, in Block 10.
  const where2 = (c: string) => r.terms.findIndex((t) => [...t.block10, ...t.block3].some((x) => x.code === c));
  assert.ok(where2('A14') < where2('B21'));
  assert.ok(r.terms[where2('B21')]!.block10.some((x) => x.code === 'B21'));
});

test('in debt, the fastest pace learns ahead when that finishes sooner, and never finishes later than balanced', () => {
  const grades = [G('A101', 3, 1), G('B101', 7, 1), G('B201', 7, 2), G('C201', 7, 2)];
  const idx = (t: string | null) => (t ? Number(t.slice(2)) * 3 + ['SP', 'SU', 'FA'].indexOf(t.slice(0, 2)) : Infinity);
  const calm = plan(grades, 'balanced');
  const fast = plan(grades, 'fast');
  assert.ok(idx(fast.finishTerm) <= idx(calm.finishTerm));
  if (idx(fast.finishTerm) < idx(calm.finishTerm)) assert.ok(fast.ahead?.length, 'finishing sooner comes from learning ahead');
});

test('a prerequisite put by hand in Block 3 does not open what needs it in that same Block 3', () => {
  const r = bestPathway({ subjects, grades: [], startTerm: 'SP27', currentTerm: 'FA26', deadlineTerm: 'SU30', pins: { A101: { term: 'SP28', block: 'b3' } } });
  for (const t of r.terms) for (const x of [...t.block10, ...t.block3]) if (!x.pinned) assert.deepEqual(x.issues, [], `${x.code} ${t.term}`);
  assert.equal(where(r, 'A101')!.term, 'SP28');
});
