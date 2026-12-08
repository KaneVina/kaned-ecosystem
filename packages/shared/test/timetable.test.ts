import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  examKey,
  parseExamsPaste,
  parseRoom,
  parseSessionsPaste,
  parseTimeRange,
  parseViDate,
  roomLongLabel,
  sessionKey,
  slotFor,
  DEFAULT_TIMETABLE_SETTINGS,
  splitPastedRows,
  termForDate,
  termProblem,
  termWindow,
  timeState,
  vnInstant,
  vnNow,
  parseHolidaysPaste,
} from '../src/index.js';

// Copied from FLM's attendance report, exactly as pasted: stray tabs, line breaks after the row number,
// the date and the class, and no trailing note on the last row.
const FLM_SESSIONS = "#\tNgày học\tSlot học\tPhòng\tGiảng viên\tLớp học\tTrạng thái\tGhi chú\n1\t\nThứ Ba 23/02/2027\t\n09:30 - 11:45\tA506\tKieuNTT10\tSE1903\t\nChưa điểm danh\t-\n2\t\nThứ Năm 25/02/2027\t\n07:00 - 09:15\tA506\tKieuNTT10\tSE1903\t\nChưa điểm danh\t-\n3\t\nThứ Ba 02/03/2027\t\n09:30 - 11:45\tON13\tKieuNTT10\tSE1903\t\nChưa điểm danh\t-\n4\t\nThứ Năm 04/03/2027\t\n07:00 - 09:15\tON13\tKieuNTT10\tSE1903\t\nChưa điểm danh\t-\n5\t\nThứ Ba 09/03/2027\t\n09:30 - 11:45\tA506\tKieuNTT10\tSE1903\t\nChưa điểm danh\t-\n6\t\nThứ Năm 11/03/2027\t\n07:00 - 09:15\tA506\tKieuNTT10\tSE1903\t\nChưa điểm danh\t-\n7\t\nThứ Ba 16/03/2027\t\n09:30 - 11:45\tA506\tKieuNTT10\tSE1903\t\nChưa điểm danh\t-\n8\t\nThứ Năm 18/03/2027\t\n07:00 - 09:15\tA506\tKieuNTT10\tSE1903\t\nChưa điểm danh\t-\n9\t\nThứ Ba 23/03/2027\t\n09:30 - 11:45\tA506\tKieuNTT10\tSE1903\t\nChưa điểm danh\t-\n10\t\nThứ Năm 25/03/2027\t\n07:00 - 09:15\tA506\tKieuNTT10\tSE1903\t\nChưa điểm danh";

// Copied from FAP's exam schedule: trailing empty columns, no room for the second attempt, and the last
// row without its trailing empty columns.
const FAP_EXAMS = "Ngày\tThời gian\tPhòng\tMôn thi\tHình thức thi\tLoại thi\tNgày công bố điểm\tGhi chú điểm danh\tGhi chú\n06/12/2026\t12h50-15h00\tG204\tPMG201c - Quản trị dự án\tPractical_Exam\tFE\t11/12/2026\t\t\n06/12/2026\t15h00-16h10\tG204\tPMG201c - Quản trị dự án\tMultiple_Choices\tFE\t11/12/2026\t\t\n13/12/2026\t12h50-15h00\t-\tPMG201c - Quản trị dự án\tPractical_Exam\t2NDFE\t18/12/2026\t\t\n13/12/2026\t15h00-16h10\t-\tPMG201c - Quản trị dự án\tMultiple_Choices\t2NDFE\t18/12/2026";

test('FLM class sessions: 10 rows, status and # dropped, every field read', () => {
  const r = parseSessionsPaste(FLM_SESSIONS);
  assert.equal(r.headerFound, true);
  assert.equal(r.rows.length, 10);
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.ignored.sort(), ['#', 'Trạng thái'].sort());
  const first = r.rows[0];
  assert.equal(first.date, '2027-02-23');
  assert.equal(first.start, 9 * 60 + 30);
  assert.equal(first.end, 11 * 60 + 45);
  assert.equal(first.room, 'A506');
  assert.equal(first.lecturerCode, 'KieuNTT10');
  assert.equal(first.classCode, 'SE1903');
  assert.equal(first.note, null);
  assert.deepEqual(first.issues, []);
  assert.equal(r.rows[2].room, 'ON13');
  assert.equal(r.rows[9].date, '2027-03-25');
  assert.equal(r.rows[9].start, 7 * 60);
  assert.ok(r.rows.every((x) => x.issues.length === 0));
  assert.equal(new Set(r.rows.map(sessionKey)).size, 10);
});

test('FAP exams: 4 rows, subject split, empty rooms accepted', () => {
  const r = parseExamsPaste(FAP_EXAMS);
  assert.equal(r.headerFound, true);
  assert.equal(r.rows.length, 4);
  assert.deepEqual(r.ignored, []);
  const [a, b, c, d] = r.rows;
  assert.deepEqual([a.date, a.start, a.end, a.room, a.subjectCode, a.subjectName, a.form, a.examType, a.gradeDate], ['2026-12-06', 12 * 60 + 50, 15 * 60, 'G204', 'PMG201C', 'Quản trị dự án', 'Practical_Exam', 'FE', '2026-12-11']);
  assert.equal(b.form, 'Multiple_Choices');
  assert.equal(b.start, 15 * 60);
  assert.equal(b.end, 16 * 60 + 10);
  assert.equal(c.room, null);
  assert.equal(c.examType, '2NDFE');
  assert.equal(d.room, null);
  assert.equal(d.gradeDate, '2026-12-18');
  assert.ok(r.rows.every((x) => x.issues.length === 0));
  assert.equal(new Set(r.rows.map(examKey)).size, 4);
});

test('pasting without the header still reads the rows by position', () => {
  const body = FLM_SESSIONS.slice(FLM_SESSIONS.indexOf('\n') + 1);
  const r = parseSessionsPaste(body);
  assert.equal(r.headerFound, false);
  assert.equal(r.rows.length, 10);
  assert.equal(r.rows[4].classCode, 'SE1903');
  const e = parseExamsPaste(FAP_EXAMS.slice(FAP_EXAMS.indexOf('\n') + 1));
  assert.equal(e.rows.length, 4);
  assert.equal(e.rows[3].examType, '2NDFE');
});

test('garbled input gives row errors, not a crash', () => {
  const r = parseSessionsPaste('#\tNgày học\tSlot học\tPhòng\tGiảng viên\tLớp học\n1\tngày mai\tsáng\tA506\tX\t\n2\tThứ Hai 23/02/2027\t09:30 - 11:45\tA506\tX\tSE1903');
  assert.equal(r.rows.length, 2);
  assert.ok(r.rows[0].issues.some((i) => i.field === 'date' && i.level === 'error'));
  assert.ok(r.rows[0].issues.some((i) => i.field === 'time' && i.level === 'error'));
  assert.ok(r.rows[0].issues.some((i) => i.field === 'class'));
  // 23/02/2027 is a Tuesday, not a Monday: a warning only.
  assert.deepEqual(r.rows[1].issues.map((i) => i.level), ['warning']);
  assert.deepEqual(parseSessionsPaste('lorem ipsum\n\n').rows.length <= 1, true);
  assert.deepEqual(parseExamsPaste('').rows, []);
});

test('dates, times and slots', () => {
  assert.deepEqual(parseViDate('Thứ Ba 23/02/2027'), { date: '2027-02-23', weekday: 1 });
  assert.deepEqual(parseViDate('Chủ nhật 17/01/2027'), { date: '2027-01-17', weekday: 6 });
  assert.equal(parseViDate('31/02/2027'), null);
  assert.deepEqual(parseTimeRange('12h50-15h00'), { start: 770, end: 900 });
  assert.deepEqual(parseTimeRange(' 09:30  -  11:45 '), { start: 570, end: 705 });
  assert.deepEqual(parseTimeRange('7h-9h15'), { start: 420, end: 555 });
  assert.deepEqual(parseTimeRange('Slot 2'), { start: 570, end: 705 });
  assert.equal(parseTimeRange('15:00 - 14:00'), null);
  assert.equal(slotFor(570, 705, DEFAULT_TIMETABLE_SETTINGS.slots), 2);
  assert.equal(slotFor(900, 1020, DEFAULT_TIMETABLE_SETTINGS.slots), null);
});

test('rooms: building, floor, number, online', () => {
  const a = parseRoom('A503')!;
  assert.equal(a.building?.name, 'Alpha');
  assert.equal(a.floor, 5);
  assert.equal(a.number, '03');
  assert.equal(roomLongLabel(a), 'Toà Alpha · Tầng 5 · Phòng 03');
  assert.equal(parseRoom('R.G406')!.code, 'G406');
  assert.equal(parseRoom('ON13')!.online, true);
  assert.equal(parseRoom('-'), null);
  assert.equal(parseRoom('X12')!.building, null);
  assert.equal(roomLongLabel(parseRoom('X12')!), 'Phòng X12');
});

test('terms: only the current and the next term', () => {
  const terms = [
    { code: 'SU26', startsOn: '2026-05-04', endsOn: '2026-08-22' },
    { code: 'FA26', startsOn: '2026-09-07', endsOn: '2026-12-26' },
  ];
  assert.equal(termForDate('2026-12-07', terms), 'FA26');
  assert.deepEqual(termWindow('2026-12-07', terms), { current: 'FA26', next: 'SP27' });
  assert.equal(termForDate('2027-02-23', terms), 'SP27');
  assert.equal(termProblem('2027-02-23', '2026-12-07', terms), null);
  assert.equal(termProblem('2026-12-13', '2026-12-07', terms), null);
  assert.match(termProblem('2026-06-01', '2026-12-07', terms)!, /SU26/);
  assert.match(termProblem('2027-06-01', '2026-12-07', terms)!, /SU27/);
});

test('time states by day in Vietnam', () => {
  const now = vnNow(vnInstant('2026-12-07', 10 * 60));
  assert.deepEqual(now, { date: '2026-12-07', min: 600 });
  assert.equal(timeState('2026-12-06', 420, 555, now).state, 'past');
  const today = timeState('2026-12-07', 570, 705, now);
  assert.equal(today.state, 'today');
  assert.equal(today.live, true);
  assert.equal(timeState('2026-12-07', 420, 555, now).live, false);
  const soon = timeState('2026-12-08', 420, 555, now);
  assert.equal(soon.state, 'soon');
  assert.equal(soon.startsInMin, 1440 - 600 + 420);
  assert.equal(timeState('2026-12-10', 420, 555, now).state, 'later');
});

test('splitPastedRows keeps surplus cells and short last rows', () => {
  assert.deepEqual(splitPastedRows('a\tb\tc\td\n1\t2', 3, () => false), [['a', 'b', 'c', 'd'], ['1', '2']]);
});

test('a header copied without its "#" cell still lines up with numbered rows', () => {
  const noHash = FLM_SESSIONS.replace(/^#\t/, '');
  const r = parseSessionsPaste(noHash);
  assert.equal(r.rows.length, 10);
  assert.equal(r.rows[0].date, '2027-02-23');
  assert.equal(r.rows[0].room, 'A506');
  assert.equal(r.rows[0].classCode, 'SE1903');
  assert.ok(r.rows.every((x) => !x.issues.some((i) => i.level === 'error')));
});

test('a holiday notice reads into named date ranges', () => {
  const r = parseHolidaysPaste(
    '- Tết Âm lịch: Từ thứ Hai ngày 01/02/2027 đến hết thứ Bảy ngày 13/02/2027 (tức từ ngày 25 tháng Chạp).\nThe Lunar New Year Holiday: From Monday, February 1st, 2027.\n- Ngày Chiến thắng (thứ Sáu ngày 30/4/2027) & Ngày Quốc tế lao động (thứ Bảy ngày 01/5/2027): Từ thứ Sáu ngày 30/4/2027 đến hết thứ Hai ngày 03/5/2027\n- Ngày Tổ quốc tri ân (thứ Ba ngày 27/7/2027): Lịch nghỉ lễ ngày 27/7/2027 sẽ được thông báo sau.\n- Ngày Văn hóa Việt Nam (thứ Tư ngày 24/11/2027): Thứ Tư ngày 24/11/2027.',
  );
  assert.deepEqual(r.holidays, [
    { name: 'Tết Âm lịch', from: '2027-02-01', to: '2027-02-13' },
    { name: 'Ngày Chiến thắng & Ngày Quốc tế lao động', from: '2027-04-30', to: '2027-05-03' },
    { name: 'Ngày Văn hóa Việt Nam', from: '2027-11-24', to: '2027-11-24' },
  ]);
  assert.deepEqual(r.skipped, ['Ngày Tổ quốc tri ân']);
});
