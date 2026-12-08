import { z } from 'zod';

/*
 * Timetable ("Thời khóa biểu"): class sessions and exam sessions of a class (e.g. SE1903) in a subject,
 * pasted by admins from the tables FPT's FLM/FAP shows, and the helpers both sides share: reading those
 * tables, rooms, slots, terms, and the time states computed in Vietnam's time zone.
 */

/* ───────────────────────────── time in Vietnam ───────────────────────────── */

/** Vietnam has no daylight saving: always UTC+7. */
export const VN_OFFSET_MIN = 7 * 60;

/** Today's date (YYYY-MM-DD) and the minute of the day, in Vietnam. */
export function vnNow(at: number = Date.now()): { date: string; min: number } {
  const d = new Date(at + VN_OFFSET_MIN * 60_000);
  return { date: d.toISOString().slice(0, 10), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

/** The instant (ms) of a Vietnam date and minute of the day. */
export function vnInstant(date: string, min: number): number {
  return Date.parse(`${date}T00:00:00Z`) + (min - VN_OFFSET_MIN) * 60_000;
}

/** Whole days from `a` to `b` (YYYY-MM-DD), negative when `b` is earlier. */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** 0 = Monday … 6 = Sunday (weeks start on Monday, "Thứ 2"). */
export function weekdayIndex(date: string): number {
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/** The Monday of the week holding `date`. */
export function weekStart(date: string): string {
  return addDays(date, -weekdayIndex(date));
}

export const WEEKDAY_SHORT = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;
export const WEEKDAY_LONG = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'] as const;

/** "23/02/2027" */
export function fmtDate(date: string): string {
  const [y, m, d] = date.split('-');
  return `${d}/${m}/${y}`;
}
/** "23/02" */
export function fmtDayMonth(date: string): string {
  const [, m, d] = date.split('-');
  return `${d}/${m}`;
}
/** 570 → "09:30" */
export function fmtClock(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}
/** "09:30–11:45" */
export function fmtRange(start: number, end: number): string {
  return `${fmtClock(start)}–${fmtClock(end)}`;
}
/** "15h00–17h00", as students write a time that is not a slot. */
export function fmtRangeH(start: number, end: number): string {
  const h = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}h${String(m % 60).padStart(2, '0')}`;
  return `${h(start)}–${h(end)}`;
}

/* ─────────────────────────────── time states ─────────────────────────────── */

/**
 * When something happens, judged by day in Vietnam: a later day is "not yet", tomorrow is "coming soon"
 * (with a countdown), today is "in progress" and an earlier day is "finished". `live` marks the one
 * running at this very minute, which the calendar highlights.
 */
export const TIME_STATES = ['later', 'soon', 'today', 'past'] as const;
export type TimeState = (typeof TIME_STATES)[number];
export const TIME_STATE_LABELS: Record<TimeState, string> = {
  later: 'Chưa tới thời gian',
  soon: 'Sắp tới',
  today: 'Đang diễn ra',
  past: 'Đã qua',
};

export function timeState(date: string, start: number, end: number, now = vnNow()): { state: TimeState; live: boolean; startsInMin: number } {
  const days = daysBetween(now.date, date);
  const startsInMin = days * 1440 + start - now.min;
  const state: TimeState = days < 0 ? 'past' : days === 0 ? 'today' : days === 1 ? 'soon' : 'later';
  return { state, live: days === 0 && now.min >= start && now.min < end, startsInMin };
}

/** "còn 18 giờ 20 phút", "còn 45 phút". */
export function fmtCountdown(min: number): string {
  if (min <= 0) return 'đang bắt đầu';
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d) return `còn ${d} ngày${h ? ` ${h} giờ` : ''}`;
  if (h) return `còn ${h} giờ${m ? ` ${m} phút` : ''}`;
  return `còn ${m} phút`;
}

/* ──────────────────────────────── settings ──────────────────────────────── */

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Giờ dạng HH:mm, ví dụ 07:00.');

export const slotDefSchema = z
  .object({ no: z.coerce.number().int().min(1).max(20), start: hhmm, end: hhmm })
  .refine((s) => s.end > s.start, { message: 'Giờ kết thúc phải sau giờ bắt đầu.', path: ['end'] });
export type SlotDef = z.infer<typeof slotDefSchema>;

export const buildingDefSchema = z.object({
  prefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{1,3}$/, 'Ký hiệu toà là 1–3 chữ cái, ví dụ A.'),
  name: z.string().trim().min(1, 'Đặt tên toà, ví dụ Alpha.').max(40),
});
export type BuildingDef = z.infer<typeof buildingDefSchema>;

/** Per school: the slot table (class sessions only) and the building letters. Editable by admins. */
/** A day or run of days the whole school is off (Tết, Quốc khánh, nghỉ hè). */
export const holidaySchema = z
  .object({
    name: z.string().trim().min(1, 'Nhập tên ngày nghỉ.').max(120),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày chưa đúng.'),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày chưa đúng.'),
  })
  .refine((h) => h.to >= h.from, { message: 'Ngày kết thúc phải sau ngày bắt đầu.', path: ['to'] });
export type Holiday = z.infer<typeof holidaySchema>;

export const timetableSettingsSchema = z.object({
  slots: z.array(slotDefSchema).max(20),
  buildings: z.array(buildingDefSchema).max(26),
  /** Room codes starting with these are online, e.g. ON13. */
  onlinePrefixes: z.array(z.string().trim().toUpperCase().min(1).max(6)).max(6),
  /** School-wide days off, for every class. */
  holidays: z.array(holidaySchema).max(80).default([]),
});
export type TimetableSettings = z.output<typeof timetableSettingsSchema>;

export const DEFAULT_TIMETABLE_SETTINGS: TimetableSettings = {
  slots: [
    { no: 1, start: '07:00', end: '09:15' },
    { no: 2, start: '09:30', end: '11:45' },
    { no: 3, start: '13:00', end: '15:15' },
    { no: 4, start: '15:30', end: '17:45' },
    { no: 5, start: '18:00', end: '20:15' },
    { no: 6, start: '20:30', end: '22:45' },
  ],
  buildings: [
    { prefix: 'A', name: 'Alpha' },
    { prefix: 'B', name: 'Beta' },
    { prefix: 'G', name: 'Gamma' },
    { prefix: 'D', name: 'Delta' },
  ],
  onlinePrefixes: ['ON'],
  holidays: [],
};

export const hhmmToMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

/** The slot whose times match exactly, or null for a time that is not a slot (shown as its own row). */
export function slotFor(start: number, end: number, slots: SlotDef[]): number | null {
  return slots.find((s) => hhmmToMin(s.start) === start && hhmmToMin(s.end) === end)?.no ?? null;
}

/* ────────────────────────────────── rooms ────────────────────────────────── */

export interface RoomInfo {
  /** As shown: "A506", "ON13". */
  code: string;
  online: boolean;
  building: BuildingDef | null;
  floor: number | null;
  /** "06" */
  number: string | null;
}

/** "R.A506", "a506 ", "-" → "A506" or null. */
export function cleanRoom(raw: string | null | undefined): string | null {
  const v = (raw ?? '').trim().replace(/^r\s*\.\s*/i, '').replace(/\s+/g, '').toUpperCase();
  return !v || /^[-–—]+$/.test(v) ? null : v.slice(0, 32);
}

/** A room's parts: A506 is building A (Alpha), floor 5, room 06; ON13 is online. Unknown letters keep the raw code. */
export function parseRoom(raw: string | null | undefined, settings: Pick<TimetableSettings, 'buildings' | 'onlinePrefixes'> = DEFAULT_TIMETABLE_SETTINGS): RoomInfo | null {
  const code = cleanRoom(raw);
  if (!code) return null;
  if (settings.onlinePrefixes.some((p) => code.startsWith(p.toUpperCase()))) return { code, online: true, building: null, floor: null, number: null };
  const m = /^([A-Z]{1,3})(\d+)$/.exec(code);
  if (!m) return { code, online: false, building: null, floor: null, number: null };
  const building = [...settings.buildings].sort((a, b) => b.prefix.length - a.prefix.length).find((b) => b.prefix === m[1]) ?? null;
  const digits = m[2];
  const floor = digits.length >= 3 ? Number(digits.slice(0, -2)) : null;
  const number = digits.length >= 3 ? digits.slice(-2) : digits;
  return { code, online: false, building, floor, number };
}

/** "Toà Alpha · Tầng 5 · Phòng 06", "Học online (ON13)". */
export function roomLongLabel(room: RoomInfo): string {
  if (room.online) return `Học online (${room.code})`;
  const parts = [room.building ? `Toà ${room.building.name}` : null, room.floor !== null ? `Tầng ${room.floor}` : null, room.number ? `Phòng ${room.number}` : null].filter(Boolean);
  return room.building ? parts.join(' · ') : `Phòng ${room.code}`;
}

/* ─────────────────────────────── exam labels ─────────────────────────────── */

const EXAM_FORM_LABELS: Record<string, string> = {
  practical_exam: 'Thi thực hành',
  multiple_choices: 'Trắc nghiệm',
  multiple_choice: 'Trắc nghiệm',
  written_exam: 'Tự luận',
  writing: 'Viết',
  speaking: 'Nói',
  oral: 'Vấn đáp',
  presentation: 'Thuyết trình',
  project: 'Đồ án',
};
/** "Practical_Exam" → "Thi thực hành"; an unknown form keeps its text, underscores as spaces. */
export function examFormLabel(raw: string): string {
  return EXAM_FORM_LABELS[raw.trim().toLowerCase()] ?? raw.replace(/_/g, ' ').trim();
}

const EXAM_TYPE_LABELS: Record<string, string> = {
  FE: 'Cuối kỳ',
  '2NDFE': 'Thi lại cuối kỳ',
  PE: 'Thực hành',
  '2NDPE': 'Thi lại thực hành',
  ME: 'Giữa kỳ',
  MT: 'Giữa kỳ',
  RE: 'Thi lại',
};
/** "FE" → "Cuối kỳ", "2NDFE" → "Thi lại cuối kỳ"; unknown types keep their code. */
export function examTypeLabel(raw: string): string {
  return EXAM_TYPE_LABELS[raw.trim().toUpperCase()] ?? raw.trim();
}
/** A second (or later) attempt, whose room only comes when the student has to sit it. */
export const isRetakeType = (raw: string) => /^(2ND|3RD|RE)/i.test(raw.trim());

/* ───────────────────────────────── terms ───────────────────────────────── */

export interface TermRange {
  code: string;
  startsOn: string | null;
  endsOn: string | null;
}

/** FPT's pattern when a school has no term on record for a date: SP (Jan–Apr), SU (May–Aug), FA (Sep–Dec). */
export function derivedTermCode(date: string): string {
  const y = date.slice(2, 4);
  const m = Number(date.slice(5, 7));
  return `${m <= 4 ? 'SP' : m <= 8 ? 'SU' : 'FA'}${y}`;
}
function derivedNext(code: string): string | null {
  const m = /^(SP|SU|FA)(\d{2})$/.exec(code);
  if (!m) return null;
  const y = Number(m[2]);
  return m[1] === 'SP' ? `SU${m[2]}` : m[1] === 'SU' ? `FA${m[2]}` : `SP${String((y + 1) % 100).padStart(2, '0')}`;
}

/** The term a date belongs to: the school's own term, else (between terms) the one starting soon, else FPT's pattern. */
export function termForDate(date: string, terms: TermRange[]): string {
  const dated = terms.filter((t) => t.startsOn && t.endsOn).sort((a, b) => a.startsOn!.localeCompare(b.startsOn!));
  const inside = dated.find((t) => t.startsOn! <= date && date <= t.endsOn!);
  if (inside) return inside.code;
  const nextUp = dated.find((t) => t.startsOn! > date);
  if (nextUp && daysBetween(date, nextUp.startsOn!) <= 45) return nextUp.code;
  return derivedTermCode(date);
}

/** The current term and the next one: the only two a timetable may be imported for. */
export function termWindow(today: string, terms: TermRange[]): { current: string; next: string | null } {
  const current = termForDate(today, terms);
  const dated = terms.filter((t) => t.startsOn && t.endsOn).sort((a, b) => a.startsOn!.localeCompare(b.startsOn!));
  const i = dated.findIndex((t) => t.code === current);
  const next = i >= 0 && dated[i + 1] ? dated[i + 1].code : derivedNext(current);
  return { current, next };
}

/** Why a date cannot be imported now, or null when its term is the current or the next one. */
export function termProblem(date: string, today: string, terms: TermRange[]): string | null {
  const w = termWindow(today, terms);
  const t = termForDate(date, terms);
  if (t === w.current || t === w.next) return null;
  return `Ngày ${fmtDate(date)} thuộc học kỳ ${t}; chỉ nhập được cho ${w.current} (hiện tại)${w.next ? ` và ${w.next} (kế tiếp)` : ''}.`;
}

/** Why a date cannot go into a class of the given term, or null when it belongs to that term. */
export function dateTermProblem(date: string, termCode: string, terms: TermRange[]): string | null {
  const t = termForDate(date, terms);
  return t === termCode ? null : `Ngày ${fmtDate(date)} thuộc kỳ ${t}, không thuộc kỳ ${termCode} của lớp.`;
}

/** A term code can take new timetables only while it is the current or the next term. */
export function termWritable(termCode: string, today: string, terms: TermRange[]): boolean {
  const w = termWindow(today, terms);
  return termCode === w.current || termCode === w.next;
}

/* ──────────────────────────── reading pasted tables ──────────────────────────── */

export interface PasteIssue {
  level: 'error' | 'warning';
  field?: string;
  message: string;
}

const VI_WEEKDAYS: Array<[RegExp, number]> = [
  [/^th[ứu]\s*(2|hai)$/i, 0],
  [/^th[ứu]\s*(3|ba)$/i, 1],
  [/^th[ứu]\s*(4|t[ưu])$/i, 2],
  [/^th[ứu]\s*(5|n[ăa]m)$/i, 3],
  [/^th[ứu]\s*(6|s[áa]u)$/i, 4],
  [/^th[ứu]\s*(7|b[ảa]y)$/i, 5],
  [/^(ch[ủu]\s*nh[ậa]t|cn)$/i, 6],
];

/** "Thứ Ba 23/02/2027", "23/02/2027", "2027-02-23" → the date and the weekday written with it (0 = Monday). */
export function parseViDate(raw: string): { date: string; weekday: number | null } | null {
  const s = raw.replace(/\s+/g, ' ').trim();
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})|(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return null;
  const [y, mo, d] = m[1] ? [m[3], m[2], m[1]] : [m[4], m[5], m[6]];
  const date = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  const t = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== date) return null;
  const before = s.slice(0, m.index).replace(/[,\s]+$/, '').trim();
  const weekday = before ? (VI_WEEKDAYS.find(([re]) => re.test(before))?.[1] ?? null) : null;
  return { date, weekday };
}

/** "09:30 - 11:45", "12h50-15h00", "7h-9h15", "Slot 2" (with a slot table) → minutes. */
export function parseTimeRange(raw: string, slots: SlotDef[] = DEFAULT_TIMETABLE_SETTINGS.slots): { start: number; end: number } | null {
  const s = raw.replace(/\s+/g, ' ').trim();
  const slot = /^(?:slot\s*)?(\d{1,2})$/i.exec(s);
  if (slot) {
    const def = slots.find((x) => x.no === Number(slot[1]));
    return def ? { start: hhmmToMin(def.start), end: hhmmToMin(def.end) } : null;
  }
  const m = /(\d{1,2})\s*[:hH]\s*(\d{2})?\s*[-–—~]\s*(\d{1,2})\s*[:hH]\s*(\d{2})?/.exec(s);
  if (!m) return null;
  const start = Number(m[1]) * 60 + Number(m[2] ?? 0);
  const end = Number(m[3]) * 60 + Number(m[4] ?? 0);
  if (start >= 1440 || end > 1440 || end <= start) return null;
  return { start, end };
}

const dash = (v: string | undefined) => {
  const t = (v ?? '').replace(/\s+/g, ' ').trim();
  return !t || /^[-–—]+$/.test(t) ? null : t;
};
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

interface ColumnSpec<F extends string> {
  field: F | null;
  names: string[];
}

/** Columns of FLM's attendance table, which lists a class's sessions. `null` columns are read and dropped. */
const SESSION_COLUMNS: ColumnSpec<'date' | 'time' | 'room' | 'lecturer' | 'class' | 'note'>[] = [
  { field: null, names: ['#', 'stt', 'no', 'no.'] },
  { field: 'date', names: ['ngay hoc', 'ngay', 'date'] },
  { field: 'time', names: ['slot hoc', 'slot', 'thoi gian', 'time'] },
  { field: 'room', names: ['phong', 'room'] },
  { field: 'lecturer', names: ['giang vien', 'lecturer'] },
  { field: 'class', names: ['lop hoc', 'lop', 'class', 'group'] },
  { field: null, names: ['trang thai', 'status', 'attendance', 'diem danh'] },
  { field: 'note', names: ['ghi chu', 'note', 'comment'] },
];

/** Columns of FAP's exam schedule. */
const EXAM_COLUMNS: ColumnSpec<'date' | 'time' | 'room' | 'subject' | 'form' | 'type' | 'gradeDate' | 'attendanceNote' | 'note'>[] = [
  { field: 'date', names: ['ngay', 'ngay thi', 'date'] },
  { field: 'time', names: ['thoi gian', 'gio thi', 'time', 'slot'] },
  { field: 'room', names: ['phong', 'phong thi', 'room'] },
  { field: 'subject', names: ['mon thi', 'mon hoc', 'mon', 'subject', 'course'] },
  { field: 'form', names: ['hinh thuc thi', 'hinh thuc', 'form'] },
  { field: 'type', names: ['loai thi', 'loai', 'exam type', 'type'] },
  { field: 'gradeDate', names: ['ngay cong bo diem', 'cong bo diem', 'publication date'] },
  { field: 'attendanceNote', names: ['ghi chu diem danh'] },
  { field: 'note', names: ['ghi chu', 'note'] },
];

/**
 * Cuts a table copied from a web page into rows of cells. Cells are separated by tabs. A cell can carry
 * line breaks of its own (FLM writes "1\t\nThứ Ba 23/02/2027\t\n09:30 - 11:45…"), so a line break ends a row
 * only when the row has reached its last column, or when what follows starts a new row. A line break right
 * after a tab is the next cell's own. The last row may lack its trailing cells; surplus cells are kept and
 * ignored by the caller.
 */
export function splitPastedRows(body: string, columns: number, looksLikeRowStart: (cell: string) => boolean): string[][] {
  const text = body.replace(/\r\n?/g, '\n').replace(/ /g, ' ');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let afterTab = false;
  const endRow = () => {
    row.push(cell);
    const cells = row.map((c) => c.replace(/\s+/g, ' ').trim());
    if (cells.some(Boolean)) rows.push(cells);
    row = [];
    cell = '';
    afterTab = false;
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\t') {
      row.push(cell);
      cell = '';
      afterTab = true;
      continue;
    }
    if (ch !== '\n') {
      cell += ch;
      if (ch.trim()) afterTab = false;
      continue;
    }
    // A line break.
    const nextLine = text.slice(i + 1).split('\n')[0];
    const next = (nextLine.split('\t')[0] ?? '').trim();
    const startsRow = !nextLine.trim() || looksLikeRowStart(next);
    const inLast = row.length >= columns - 1;
    if (!row.length && !cell.trim()) continue; // a blank line
    if (inLast) {
      if (cell.trim() || startsRow) endRow();
      else cell += ' ';
    } else if (afterTab || !cell.trim()) {
      cell += ' '; // the next cell's own leading break
    } else if (startsRow) {
      endRow(); // a short row: its trailing cells were not copied
    } else {
      cell += ' '; // a cell written on several lines
    }
  }
  if (cell.trim() || row.length) endRow();
  return rows;
}

function readHeader<F extends string>(firstLine: string, specs: ColumnSpec<F>[]): { fields: Array<F | null>; names: string[] } | null {
  const names = firstLine.split('\t').map((c) => c.replace(/\s+/g, ' ').trim());
  const folded = names.map(fold);
  let known = 0;
  const fields = folded.map((n) => {
    if (!n) return null;
    // The longest matching name wins: "ghi chu diem danh" before "ghi chu".
    let best: { field: F | null; len: number } | null = null;
    for (const s of specs) for (const name of s.names) if (n === name && (!best || name.length > best.len)) best = { field: s.field, len: name.length };
    if (best) known += 1;
    return best ? best.field : null;
  });
  return known >= 2 ? { fields, names } : null;
}

export interface PasteResult<T> {
  rows: T[];
  /** The header row was found; otherwise columns were taken in FLM/FAP's usual order. */
  headerFound: boolean;
  /** Columns read and dropped, e.g. "#", "Trạng thái". */
  ignored: string[];
  /** Problems with the paste as a whole. */
  problems: string[];
}

export interface SessionDraft {
  /** 1-based row in the paste. */
  row: number;
  date: string | null;
  start: number | null;
  end: number | null;
  room: string | null;
  lecturerCode: string | null;
  classCode: string | null;
  note: string | null;
  issues: PasteIssue[];
}

export interface ExamDraft {
  row: number;
  date: string | null;
  start: number | null;
  end: number | null;
  room: string | null;
  subjectCode: string | null;
  subjectName: string | null;
  form: string | null;
  examType: string | null;
  gradeDate: string | null;
  attendanceNote: string | null;
  note: string | null;
  issues: PasteIssue[];
}

function tableOf<F extends string>(text: string, specs: ColumnSpec<F>[], rowStart: (fields: Array<F | null>) => (cell: string) => boolean) {
  const clean = text.replace(/\r\n?/g, '\n').replace(/^\s*\n/, '');
  const firstBreak = clean.indexOf('\n');
  const header = readHeader(firstBreak < 0 ? clean : clean.slice(0, firstBreak), specs);
  const fields = header ? header.fields : specs.map((s) => s.field);
  const names = header ? header.names : specs.map((s) => s.names[0]);
  const body = header ? (firstBreak < 0 ? '' : clean.slice(firstBreak + 1)) : clean;
  return { headerFound: Boolean(header), fields, names, body, rows: splitPastedRows(body, fields.length, rowStart(fields)) };
}

/** FLM's class sessions ("Báo cáo điểm danh" table): date, time, room, lecturer, class; "#" and "Trạng thái" are dropped. */
export function parseSessionsPaste(text: string, slots: SlotDef[] = DEFAULT_TIMETABLE_SETTINGS.slots): PasteResult<SessionDraft> {
  if (!text.trim()) return { rows: [], headerFound: false, ignored: [], problems: [] };
  const head = tableOf(text, SESSION_COLUMNS, (fields) => (cell) => (fields[0] === null ? /^\d+$/.test(cell) : Boolean(parseViDate(cell))));
  let { fields, rows, names } = head;
  const { headerFound } = head;
  // The header copied without its "#" cell while the rows still start with the row number: add the column back.
  const firstCell = (head.body.split('\n').find((l) => l.trim()) ?? '').split('\t')[0].trim();
  if (headerFound && fields[0] !== null && /^\d+$/.test(firstCell)) {
    fields = [null, ...fields];
    names = ['#', ...names];
    rows = splitPastedRows(head.body, fields.length, (cell) => /^\d+$/.test(cell));
  }
  // Without a header, a first cell that is a date means the "#" column was not copied.
  if (!headerFound && rows[0] && parseViDate(rows[0][0]) && !/^\d+$/.test(rows[0][0])) {
    fields = SESSION_COLUMNS.slice(1).map((s) => s.field);
    rows = splitPastedRows(head.body, fields.length, (cell) => Boolean(parseViDate(cell)));
  }
  const at = (r: string[], f: string) => {
    const i = fields.indexOf(f as never);
    return i < 0 ? undefined : r[i];
  };
  const ignored = headerFound ? names.filter((n, i) => fields[i] === null && n).filter((n, i, a) => a.indexOf(n) === i) : [];
  const problems: string[] = [];
  if (!fields.includes('date' as never) || !fields.includes('time' as never)) problems.push('Không thấy cột "Ngày học" hoặc "Slot học". Hãy copy cả dòng tiêu đề của bảng.');
  const out = rows.map((r, i): SessionDraft => {
    const issues: PasteIssue[] = [];
    const rawDate = at(r, 'date') ?? '';
    const d = parseViDate(rawDate);
    if (!d) issues.push({ level: 'error', field: 'date', message: rawDate ? `Không đọc được ngày "${rawDate}".` : 'Thiếu ngày học.' });
    else if (d.weekday !== null && d.weekday !== weekdayIndex(d.date)) issues.push({ level: 'warning', field: 'date', message: `Ngày ${fmtDate(d.date)} là ${WEEKDAY_LONG[weekdayIndex(d.date)]}, không phải thứ đã ghi.` });
    const rawTime = at(r, 'time') ?? '';
    const t = parseTimeRange(rawTime, slots);
    if (!t) issues.push({ level: 'error', field: 'time', message: rawTime ? `Không đọc được giờ "${rawTime}".` : 'Thiếu giờ học.' });
    const classCode = dash(at(r, 'class'))?.replace(/\s+/g, '').toUpperCase().slice(0, 40) ?? null;
    if (!classCode) issues.push({ level: 'error', field: 'class', message: 'Thiếu lớp học.' });
    const lecturer = dash(at(r, 'lecturer'))?.replace(/\s+/g, '').slice(0, 32) ?? null;
    return {
      row: i + 1,
      date: d?.date ?? null,
      start: t?.start ?? null,
      end: t?.end ?? null,
      room: cleanRoom(at(r, 'room')),
      lecturerCode: lecturer,
      classCode,
      note: dash(at(r, 'note'))?.slice(0, 500) ?? null,
      issues,
    };
  });
  return { rows: out, headerFound, ignored, problems };
}

/** FAP's exam schedule: every column is kept; "Môn thi" is split into code and name; "-" or empty is no room. */
export function parseExamsPaste(text: string): PasteResult<ExamDraft> {
  if (!text.trim()) return { rows: [], headerFound: false, ignored: [], problems: [] };
  const { fields, rows, names, headerFound } = tableOf(text, EXAM_COLUMNS, () => (cell) => Boolean(parseViDate(cell)));
  const at = (r: string[], f: string) => {
    const i = fields.indexOf(f as never);
    return i < 0 ? undefined : r[i];
  };
  const ignored = headerFound ? names.filter((n, i) => fields[i] === null && n).filter((n, i, a) => a.indexOf(n) === i) : [];
  const problems: string[] = [];
  if (!fields.includes('date' as never) || !fields.includes('time' as never)) problems.push('Không thấy cột "Ngày" hoặc "Thời gian". Hãy copy cả dòng tiêu đề của bảng.');
  const out = rows.map((r, i): ExamDraft => {
    const issues: PasteIssue[] = [];
    const rawDate = at(r, 'date') ?? '';
    const d = parseViDate(rawDate);
    if (!d) issues.push({ level: 'error', field: 'date', message: rawDate ? `Không đọc được ngày "${rawDate}".` : 'Thiếu ngày thi.' });
    const rawTime = at(r, 'time') ?? '';
    const t = parseTimeRange(rawTime, []);
    if (!t) issues.push({ level: 'error', field: 'time', message: rawTime ? `Không đọc được giờ "${rawTime}".` : 'Thiếu giờ thi.' });
    const subject = dash(at(r, 'subject'));
    const cut = subject ? /^([A-Za-z]{2,}\d+[A-Za-z]?)\s*[-–—:]\s*(.+)$/.exec(subject) : null;
    const rawGrade = dash(at(r, 'gradeDate'));
    const g = rawGrade ? parseViDate(rawGrade) : null;
    if (rawGrade && !g) issues.push({ level: 'warning', field: 'gradeDate', message: `Không đọc được ngày công bố điểm "${rawGrade}".` });
    const form = dash(at(r, 'form'))?.slice(0, 40) ?? null;
    const examType = dash(at(r, 'type'))?.replace(/\s+/g, '').toUpperCase().slice(0, 20) ?? null;
    if (!form) issues.push({ level: 'warning', field: 'form', message: 'Thiếu hình thức thi.' });
    if (!examType) issues.push({ level: 'warning', field: 'type', message: 'Thiếu loại thi.' });
    return {
      row: i + 1,
      date: d?.date ?? null,
      start: t?.start ?? null,
      end: t?.end ?? null,
      room: cleanRoom(at(r, 'room')),
      subjectCode: cut ? cut[1].toUpperCase() : subject && /^[A-Za-z]{2,}\d+[A-Za-z]?$/.test(subject) ? subject.toUpperCase() : null,
      subjectName: cut ? cut[2].trim().slice(0, 160) : null,
      form,
      examType,
      gradeDate: g?.date ?? null,
      attendanceNote: dash(at(r, 'attendanceNote'))?.slice(0, 300) ?? null,
      note: dash(at(r, 'note'))?.slice(0, 500) ?? null,
      issues,
    };
  });
  return { rows: out, headerFound, ignored, problems };
}

/** Rows saved under one key replace each other: same subject, class, day and start time (and, for exams, form and type). */
export const sessionKey = (s: { classCode: string | null; date: string | null; start: number | null }) => `${(s.classCode ?? '').toUpperCase()}|${s.date}|${s.start}`;
export const examKey = (s: { date: string | null; start: number | null; form: string | null; examType: string | null }) =>
  `${s.date}|${s.start}|${(s.form ?? '').toLowerCase()}|${(s.examType ?? '').toUpperCase()}`;

/* ─────────────────────────────── API inputs ─────────────────────────────── */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày dạng YYYY-MM-DD.');
const minute = z.coerce.number().int().min(0).max(1440);
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));
const optUrl = z
  .string()
  .trim()
  .max(2000)
  .nullish()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^https?:\/\//i.test(v), 'Liên kết phải bắt đầu bằng http:// hoặc https://');

export const classSessionInputSchema = z
  .object({
    date: isoDate,
    start: minute,
    end: minute,
    room: optText(32).transform((v) => cleanRoom(v)),
    lecturerCode: optText(32).transform((v) => (v ? v.replace(/\s+/g, '') : null)),
    classCode: z
      .string()
      .trim()
      .min(1, 'Nhập lớp học, ví dụ SE1903.')
      .max(40)
      .transform((v) => v.replace(/\s+/g, '').toUpperCase()),
    note: optText(500),
    /** Overrides the lecturer's link for this one session. */
    link: optUrl,
  })
  .refine((v) => v.end > v.start, { message: 'Giờ kết thúc phải sau giờ bắt đầu.', path: ['end'] });
export type ClassSessionInput = z.input<typeof classSessionInputSchema>;

export const examSessionInputSchema = z
  .object({
    date: isoDate,
    start: minute,
    end: minute,
    room: optText(32).transform((v) => cleanRoom(v)),
    form: z.string().trim().max(40).default(''),
    examType: z
      .string()
      .trim()
      .max(20)
      .default('')
      .transform((v) => v.replace(/\s+/g, '').toUpperCase()),
    gradeDate: isoDate.nullish().transform((v) => v ?? null),
    attendanceNote: optText(300),
    note: optText(500),
  })
  .refine((v) => v.end > v.start, { message: 'Giờ kết thúc phải sau giờ bắt đầu.', path: ['end'] });
export type ExamSessionInput = z.input<typeof examSessionInputSchema>;

export const IMPORT_MODES = ['merge', 'replace'] as const;
export type ImportMode = (typeof IMPORT_MODES)[number];

export const sessionImportSchema = z.object({
  subjectId: z.string().min(1),
  /** Pasting into a class (admin timetable page): every row must be that class, in that class's term. */
  classId: z.string().min(1).optional(),
  /** merge: add and update by key · replace: first remove what was saved before for these classes in this subject. */
  mode: z.enum(IMPORT_MODES).default('merge'),
  rows: z.array(classSessionInputSchema).min(1, 'Chưa có dòng nào để lưu.').max(400),
});
export type SessionImport = z.input<typeof sessionImportSchema>;

export const examImportSchema = z.object({
  subjectId: z.string().min(1),
  classCode: z
    .string()
    .trim()
    .min(1, 'Chọn lớp cho lịch thi.')
    .max(40)
    .transform((v) => v.replace(/\s+/g, '').toUpperCase()),
  mode: z.enum(IMPORT_MODES).default('merge'),
  rows: z.array(examSessionInputSchema).min(1, 'Chưa có dòng nào để lưu.').max(200),
});
export type ExamImport = z.input<typeof examImportSchema>;

export const lecturerLinkInputSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .transform((v) => v.replace(/\s+/g, '')),
  url: optUrl,
});
export type LecturerLinkInput = z.input<typeof lecturerLinkInputSchema>;

export const myClassesSchema = z.object({
  classes: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(40)
        .transform((v) => v.replace(/\s+/g, '').toUpperCase()),
    )
    .max(20),
});

export const timetableRangeQuery = z
  .object({ from: isoDate, to: isoDate })
  .refine((q) => q.to >= q.from && daysBetween(q.from, q.to) <= 62, { message: 'Khoảng ngày tối đa 62 ngày.' });

/* ──────────────────────────────── DTOs ──────────────────────────────── */

export interface TimetableSubjectRef {
  id: string;
  code: string;
  name: string;
}

export interface LecturerRef {
  code: string;
  /** Set when a lecturer with this code exists at the school: the name links to their profile. */
  id: string | null;
  name: string | null;
}

export interface ClassSessionDto {
  id: string;
  subject: TimetableSubjectRef;
  classCode: string;
  termCode: string;
  date: string;
  start: number;
  end: number;
  room: string | null;
  lecturer: LecturerRef | null;
  /** The link to join: this session's own, else the lecturer's. */
  link: string | null;
  /** This session's own link, when it overrides the lecturer's. */
  linkOverride: string | null;
  note: string | null;
}

export interface ExamSessionDto {
  id: string;
  subject: TimetableSubjectRef;
  classCode: string;
  termCode: string;
  date: string;
  start: number;
  end: number;
  room: string | null;
  form: string;
  examType: string;
  gradeDate: string | null;
  attendanceNote: string | null;
  note: string | null;
  /** The learner's own exam room, when they entered one (learner views only). */
  myRoom?: string | null;
}

export interface LecturerLinkDto {
  code: string;
  url: string | null;
  lecturer: LecturerRef | null;
}

export interface TimetableImportResult {
  /** Pass to the undo call. */
  batchId: string;
  added: number;
  updated: number;
  /** Already saved exactly so: pasting the same table twice changes nothing. */
  unchanged: number;
  /** Saved before for these classes and gone from the new paste ("replace" only). */
  removed: number;
}

export interface TimetableAdminDto {
  sessions: ClassSessionDto[];
  exams: ExamSessionDto[];
  settings: TimetableSettings;
  terms: TermRange[];
  today: string;
  lecturerLinks: LecturerLinkDto[];
}

/* ──────────────────────────── classes of a term (admin) ──────────────────────────── */

const classCode = z
  .string()
  .trim()
  .min(1, 'Nhập mã lớp, ví dụ SE1903.')
  .max(40)
  .transform((v) => v.replace(/\s+/g, '').toUpperCase())
  .refine((v) => /^[A-Z0-9_.-]+$/.test(v), 'Mã lớp chỉ gồm chữ, số và dấu gạch, ví dụ SE1903 hoặc EXE201_G03.');

export const timetableClassInputSchema = z.object({
  universityId: z.string().min(1),
  termCode: z
    .string()
    .trim()
    .min(1, 'Chọn kỳ học.')
    .max(16)
    .transform((v) => v.toUpperCase()),
  code: classCode,
  majorId: z.string().min(1).nullish().transform((v) => v ?? null),
  termNo: z.number().int().min(1).max(20).nullish().transform((v) => v ?? null),
  subjectIds: z.array(z.string().min(1)).max(40).default([]),
});
export type TimetableClassInput = z.input<typeof timetableClassInputSchema>;

export const timetableClassUpdateSchema = z.object({
  code: classCode.optional(),
  majorId: z.string().min(1).nullish(),
  termNo: z.number().int().min(1).max(20).nullish(),
  /** The full list; a subject left out loses its sessions and exams in this class. */
  subjectIds: z.array(z.string().min(1)).max(40).optional(),
});
export type TimetableClassUpdate = z.input<typeof timetableClassUpdateSchema>;

/** A class's exam table from FAP: one paste, several subjects, each row already matched to a subject of the class. */
export const classExamImportSchema = z.object({
  mode: z.enum(IMPORT_MODES).default('merge'),
  rows: z
    .array(examSessionInputSchema.and(z.object({ subjectId: z.string().min(1) })))
    .min(1, 'Chưa có dòng nào để lưu.')
    .max(300),
});
export type ClassExamImport = z.input<typeof classExamImportSchema>;

export const classSessionCreateSchema = classSessionInputSchema.and(z.object({ subjectId: z.string().min(1) }));
export const classExamCreateSchema = examSessionInputSchema.and(z.object({ subjectId: z.string().min(1) }));

export interface TimetableTermDto extends TermRange {
  name: string;
  current: boolean;
  next: boolean;
  /** Only the current and the next term take new timetables; older ones are read only. */
  writable: boolean;
  classCount: number;
}

export interface TimetableClassSubjectDto {
  id: string;
  code: string;
  name: string;
  nameVi: string;
  sessions: number;
  exams: number;
  firstDate: string | null;
  lastDate: string | null;
  lecturers: string[];
}

export interface TimetableClassDto {
  id: string;
  universityId: string;
  termCode: string;
  code: string;
  major: { id: string; code: string; nameVi: string } | null;
  termNo: number | null;
  subjects: TimetableClassSubjectDto[];
  sessions: number;
  exams: number;
}

export interface TimetableClassListDto {
  terms: TimetableTermDto[];
  classes: TimetableClassDto[];
  today: string;
}

export interface TimetableClassDetailDto extends TimetableAdminDto {
  class: TimetableClassDto;
  term: TimetableTermDto;
}

/** A subject a class needs that the catalogue may not have yet: an alternative of a curriculum subject (SEP490 for SE_GRA_ELE). */
export const subjectEnsureSchema = z.object({
  universityId: z.string().min(1),
  code: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .regex(/^[A-Za-z0-9_.-]+$/, 'Mã môn chỉ gồm chữ, số và dấu gạch.'),
  /** The curriculum subject it stands in for: a new subject takes its faculty, names and credits. */
  likeSubjectId: z.string().min(1).optional(),
});
export type SubjectEnsure = z.input<typeof subjectEnsureSchema>;

/** The school holiday a date falls in, if any. */
export function holidayOn(date: string, holidays: Holiday[] | undefined): Holiday | null {
  return holidays?.find((h) => date >= h.from && date <= h.to) ?? null;
}

/**
 * Reads a holiday notice as schools post it, one line per holiday:
 * "- Tết Âm lịch: Từ thứ Hai ngày 01/02/2027 đến hết thứ Bảy ngày 13/02/2027 (…)."
 * The name is what comes before the colon (dates in brackets dropped); the days are the first and last date
 * after it. English lines and lines whose days are "thông báo sau" are left out and reported.
 */
export function parseHolidaysPaste(text: string): { holidays: Holiday[]; skipped: string[] } {
  const holidays: Holiday[] = [];
  const skipped: string[] = [];
  const iso = (d: string) => {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(d);
    return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^[-–•*]\s*/, '');
    if (!line || !/\d{1,2}\/\d{1,2}\/\d{4}/.test(line)) continue;
    const colon = line.indexOf(':');
    const head = colon > 0 ? line.slice(0, colon) : line;
    const body = colon > 0 ? line.slice(colon + 1) : line;
    const name = head.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim().replace(/[.,;]$/, '');
    if (/thông báo sau/i.test(body)) {
      skipped.push(name);
      continue;
    }
    const dates = [...body.replace(/\([^)]*\)/g, '').matchAll(/\d{1,2}\/\d{1,2}\/\d{4}/g)].map((m) => iso(m[0])).filter(Boolean) as string[];
    if (!dates.length || !name) continue;
    const from = dates[0];
    const to = /đến/i.test(body) ? dates[dates.length - 1] : from;
    holidays.push({ name, from, to: to >= from ? to : from });
  }
  return { holidays, skipped };
}

/** A learner of a class on the admin page: all of its subjects (subjectIds null) or only some. */
export interface ClassMemberDto {
  user: { id: string; name: string; email: string; avatarUrl: string | null };
  subjectIds: string[] | null;
  /** Put there by staff rather than picked by the learner. */
  byStaff: boolean;
  since: string;
}

export const classMemberSchema = z.object({
  /** null: every subject of the class. */
  subjectIds: z.array(z.string().min(1)).max(40).nullable(),
});

/** class_code of an exam set for a subject in every class of the term. */
export const ALL_CLASSES = '*';

/** A term's exam table: one paste, several subjects, each row for every class studying that subject. */
export const termExamImportSchema = z.object({
  mode: z.enum(IMPORT_MODES).default('merge'),
  rows: z
    .array(examSessionInputSchema.and(z.object({ subjectId: z.string().min(1) })))
    .min(1, 'Chưa có dòng nào để lưu.')
    .max(400),
});
export type TermExamImport = z.input<typeof termExamImportSchema>;

export interface TermExamSubjectDto {
  id: string;
  code: string;
  name: string;
  nameVi: string;
  classes: string[];
}

export interface TermExamsDto {
  term: TimetableTermDto;
  subjects: TermExamSubjectDto[];
  exams: ExamSessionDto[];
  settings: TimetableSettings;
  terms: TermRange[];
  today: string;
}

export const examRoomSchema = z.object({
  room: z
    .string()
    .trim()
    .max(20)
    .transform((v) => v.replace(/\s+/g, '').toUpperCase() || null)
    .nullable(),
});
