import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePlan, type PlannerSubject } from '../src/planner';

const s = (code: string, termNo: number | null, more: Partial<PlannerSubject> = {}): PlannerSubject => ({ id: code, code, name: code, credits: 3, termNo, requirements: [], ...more }) as PlannerSubject;
const PLAN = [s('AAA101', 4), s('BBB101', 5), s('BBB102', 5), s('CCC101', 6), s('CCC102', 6), s('DDD101', 7), s('OUT101', 1, { outside: true }), s('ELE101', 5, { isRequired: false }), s('OPA101', 5, { choiceGroup: 'g' }), s('OPB101', 5, { choiceGroup: 'g' })];
const late = (grades: object[]) => evaluatePlan(PLAN, grades as never, { passMark: 5 }).results.filter((r) => r.late).map((r) => r.code);

test('nothing is late before a later term has a score', () => {
  assert.deepEqual(late([]), []);
  assert.deepEqual(late([{ subjectId: 'BBB101', code: 'BBB101', score10: 8 }]), ['AAA101']);
});

test('a score in term 6, passed or not, makes the unscored subjects of terms 1 to 5 late', () => {
  for (const score10 of [8, 2]) assert.deepEqual(late([{ subjectId: 'BBB101', code: 'BBB101', score10: 7 }, { subjectId: 'CCC101', code: 'CCC101', score10 }]), ['AAA101', 'BBB102', 'OPA101', 'OPB101']);
});

test('one scored option settles its group', () => {
  const l = late([{ subjectId: 'OPA101', code: 'OPA101', score10: 3 }, { subjectId: 'CCC101', code: 'CCC101', score10: 6 }]);
  assert.ok(!l.includes('OPB101') && !l.includes('OPA101') && l.includes('BBB101'));
});

test('within the term that has a score, a locked subject is late and one that can still be taken is not', () => {
  const need = (...codes: string[]) => codes.map((c) => ({ kind: 'subject' as const, codes: [c], min: 'pass' as const }));
  const plan = [
    s('WED201c', 3), s('SWE201c', 4), s('PRJ301', 4),
    s('FER202', 5, { requirements: need('WED201c') }), s('SWP391', 5, { requirements: need('PRJ301', 'SWE201c') }),
    s('SWR302', 5, { requirements: need('SWE201c') }), s('SWT301', 5, { requirements: need('SWE201c') }), s('WDU203c', 5), s('FREE101', 5),
    s('OJT202', 6, { requirements: need('SWP391') }), s('ENW493c', 6),
  ];
  const g = (code: string, score10: number | null, inProgress = false) => ({ subjectId: code, code, score10, inProgress });
  const run = (...grades: object[]) => evaluatePlan(plan, grades as never, { passMark: 5 }).results.filter((r) => r.late).map((r) => r.code);
  assert.deepEqual(run(g('SWE201c', 2), g('WDU203c', 6)), ['WED201c', 'PRJ301', 'FER202', 'SWP391', 'SWR302', 'SWT301']);
  // What it waits for is being studied right now: it may still open in time.
  assert.ok(!run(g('SWE201c', null, true), g('WDU203c', 6)).includes('SWR302'));
});
