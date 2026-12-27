import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_REMINDER_PREFS, fmtClock, reminderMinute, reminderPrefsSchema, reminderText, sortReminderItems, type ReminderItem, type ReminderPrefs } from '../src/index.ts';

const at = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const item = (kind: ReminderItem['kind'], start: string, name: string, over: Partial<ReminderItem> = {}): ReminderItem => ({
  kind,
  start: at(start),
  end: at(start) + (kind === 'class' || kind === 'exam' ? 135 : 0),
  name,
  detail: null,
  place: null,
  placeLong: null,
  link: null,
  ...over,
});
const when = (items: ReminderItem[], p: Partial<ReminderPrefs> = {}) => {
  const m = reminderMinute(items, { ...DEFAULT_REMINDER_PREFS, ...p });
  return m === null ? null : m < 0 ? `hôm trước ${fmtClock(1440 + m)}` : fmtClock(m);
};

test('default: 20 minutes before the first event of the day', () => {
  assert.equal(when([item('class', '07:00', 'PRN212')]), '06:40');
  assert.equal(when([item('task', '04:00', 'Ra sân bay'), item('class', '07:00', 'PRN212')]), '03:40');
  assert.equal(when([item('task', '00:10', 'Mở đăng ký môn')]), 'hôm trước 23:50');
  assert.equal(when([item('class', '12:50', 'PRN212')], { lead: 60 }), '11:50');
  assert.equal(when([]), null, 'nothing on, nothing sent');
});

test('a day that opens with a deadline is told in the morning, not 20 minutes before it is too late', () => {
  assert.equal(when([item('deadline', '23:59', 'Nộp lab')]), '08:00');
  assert.equal(when([item('deadline', '07:30', 'Nộp lab')]), '07:10');
  assert.equal(when([item('class', '12:50', 'PRN212'), item('deadline', '23:59', 'Nộp lab')]), '12:30', 'a class first: the usual rule');
});

test('a fixed time, moved up on days that begin before it', () => {
  assert.equal(when([item('class', '12:50', 'PRN212')], { mode: 'time', time: at('06:00') }), '06:00');
  assert.equal(when([item('class', '07:00', 'PRN212')], { mode: 'time', time: at('07:30') }), '06:40');
});

test('several events: the first is the title, the others one line each, times first', () => {
  const items = sortReminderItems([
    item('deadline', '23:59', 'Nộp báo cáo'),
    item('exam', '15:20', 'MAD101', { place: 'A301' }),
    item('class', '07:00', 'PRN212', { place: 'A506' }),
    item('class', '12:50', 'SWP391', { place: 'Online' }),
  ]);
  assert.deepEqual(reminderText(items), { title: '07:00 Học PRN212 · A506', body: '12:50 Học SWP391 · Online\n15:20 Thi MAD101 · A301\n23:59 Hạn chót: Nộp báo cáo' });
});

test('one event: the lines below say more about it', () => {
  assert.deepEqual(reminderText([item('class', '07:00', 'PRN212', { place: 'A506', placeLong: 'Toà Alpha, Tầng 5, Phòng 06', detail: 'Lập trình .NET' })]), {
    title: '07:00 Học PRN212 · A506',
    body: 'Lập trình .NET, đến 09:15\nToà Alpha, Tầng 5, Phòng 06',
  });
  assert.deepEqual(reminderText([item('task', '19:00', 'Họp nhóm', { detail: 'Nhóm SWP391' })]), { title: '19:00 Họp nhóm', body: 'Nhóm SWP391' });
});

test('long names are cut so that no line wraps, long days end with how many are left', () => {
  const long = item('deadline', '23:59', 'Nộp báo cáo giữa kỳ môn Phát triển ứng dụng web nâng cao');
  const days = Array.from({ length: 9 }, (_, i) => item('task', `1${i}:00`.slice(-5), `Việc ${i + 1}`));
  const text = reminderText([...days, long]);
  assert.ok([text.title, ...text.body.split('\n')].every((l) => [...l].length <= 38), text.body);
  assert.equal(text.body.split('\n').length, 6);
  assert.equal(text.body.split('\n').at(-1), 'và 4 việc nữa');
  assert.match(reminderText([long]).title, /…$/);
});

test('settings outside their limits are refused', () => {
  const ok = DEFAULT_REMINDER_PREFS;
  assert.ok(reminderPrefsSchema.safeParse(ok).success);
  for (const bad of [{ lead: 0 }, { lead: 500 }, { time: 1440 }, { kinds: [] }, { mode: 'x' }, { time: 6.5 }]) assert.ok(!reminderPrefsSchema.safeParse({ ...ok, ...bad }).success, JSON.stringify(bad));
});
