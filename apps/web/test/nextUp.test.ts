import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRoom } from '@kaned/shared';
import type { CalItem } from '../src/features/timetable/model.ts';
import { nextUp } from '../src/components/layout/pill/nextUp.ts';

const D = '2026-12-31';
const it = (kind: CalItem['kind'], start: number, end: number, code: string, more: Partial<CalItem> = {}): CalItem => ({ kind, id: `${code}-${start}`, date: D, start, end, code, title: 'Phát triển ứng dụng web', classCode: 'SE1903', room: parseRoom('BE-300'), online: false, hue: 0, ...more });
const at = (h: number, m = 0) => h * 60 + m;
const cls = it('class', at(12, 30), at(14, 45), 'PRJ301');

test('counts down in the last hour', () => {
  const n = nextUp([cls], { date: D, min: at(12, 5) })!;
  assert.equal(`${n.lead} ${n.what}`, '25 phút nữa học PRJ301');
  assert.equal(n.title, 'PRJ301 bắt đầu lúc 12:30');
  assert.equal(n.sub, 'Phòng BE-300, học đến 14:45');
  assert.equal(n.badge, '25');
  assert.ok(Math.abs(n.ring - 25 / 60) < 1e-9);
  assert.ok(n.soon, 'shown on every page now');
  assert.equal(n.to, `/app/timetable?date=${D}`);
});

test('gives the hour when it is further away', () => {
  const n = nextUp([cls], { date: D, min: at(7) })!;
  assert.equal(`${n.lead} ${n.what}`, '12:30 học PRJ301');
  assert.equal(n.badge, '6h');
  assert.ok(!n.soon, 'other pages keep the clock');
  assert.equal(n.ring, 0);
});

test('says what is going on, and for how long', () => {
  const n = nextUp([cls], { date: D, min: at(13, 45) })!;
  assert.equal(`${n.lead} ${n.what}`, 'Đang học PRJ301');
  assert.equal(n.sub, 'Phòng BE-300, còn 60 phút, đến 14:45');
  assert.ok(Math.abs(n.ring - 60 / 135) < 1e-9);
});

test('the next thing takes over when it is about to start', () => {
  const exam = it('exam', at(14, 50), at(16), 'MAS291');
  assert.equal(nextUp([cls, exam], { date: D, min: at(14, 30) })!.lead, 'Đang học');
  const n = nextUp([cls, exam], { date: D, min: at(14, 36) })!;
  assert.equal(`${n.lead} ${n.what}`, '14 phút nữa thi MAS291');
});

test('tasks go by their name, a deadline says so', () => {
  const due = it('task', at(23, 59), at(23, 59), 'TB-001', { title: 'Nộp Lab 3', taskWhen: 'deadline', room: null });
  const n = nextUp([due], { date: D, min: at(23, 29) })!;
  assert.equal(`${n.lead} ${n.what}`, '30 phút nữa hết hạn Nộp Lab 3');
  assert.equal(n.title, 'Nộp Lab 3: hết hạn lúc 23:59');
  const event = it('task', at(4), at(4), 'TB-002', { title: 'Họp nhóm', taskWhen: 'event', room: null });
  assert.equal(nextUp([event], { date: D, min: at(3, 40) })!.lead, '20 phút nữa có');
});

test('once today is over, tomorrow; then nothing', () => {
  const tomorrow = { ...cls, date: '2027-01-01', start: at(7), end: at(9, 15) };
  const n = nextUp([cls, tomorrow], { date: D, min: at(20) })!;
  assert.equal(`${n.lead} ${n.what}`, 'Mai 07:00 học PRJ301');
  assert.equal(n.title, 'PRJ301 ngày mai lúc 07:00');
  assert.equal(nextUp([cls], { date: D, min: at(20) }), null);
  assert.equal(nextUp([], { date: D, min: 0 }), null);
});
