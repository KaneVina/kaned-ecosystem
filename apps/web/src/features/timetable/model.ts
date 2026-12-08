import { useEffect, useState } from 'react';
import {
  addDays,
  fmtRange,
  hhmmToMin,
  parseRoom,
  slotFor,
  timeState,
  vnNow,
  weekStart,
  type ClassSessionDto,
  type ExamSessionDto,
  type RoomInfo,
  type TimeState,
  type TaskDto,
  type TimetableSettings,
} from '@kaned/shared';

/** What the calendar shows, whatever it came from: a class session, an exam, a task (event or deadline). */
export type LayerKey = 'class' | 'exam' | 'task';
export const LAYERS: Array<{ key: LayerKey; label: string }> = [
  { key: 'class', label: 'Lịch học' },
  { key: 'exam', label: 'Lịch thi' },
  { key: 'task', label: 'Nhiệm vụ' },
];

export interface CalItem {
  kind: LayerKey;
  id: string;
  date: string;
  start: number;
  end: number;
  /** Subject code, or the task code (TT-001). */
  code: string;
  title: string;
  classCode: string | null;
  room: RoomInfo | null;
  online: boolean;
  /** Deterministic hue for the subject. */
  hue: number;
  session?: ClassSessionDto;
  exam?: ExamSessionDto;
  task?: TaskDto;
  /** A task shows on its event time and on its deadline. */
  taskWhen?: 'event' | 'deadline';
}

/* ─────────────────────────────── the clock ─────────────────────────────── */

/** Vietnam's date and minute, refreshed every 30 seconds and when the tab comes back. */
export function useNow() {
  const [now, setNow] = useState(() => vnNow());
  useEffect(() => {
    const tick = () => setNow((p) => {
      const n = vnNow();
      return n.date === p.date && n.min === p.min ? p : n;
    });
    const t = window.setInterval(tick, 30_000);
    const onVis = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
  return now;
}

/* ─────────────────────────────── colours ─────────────────────────────── */

/** A subject keeps its colour everywhere: one of a few hues that read well on light and dark. */
const HUES = [222, 262, 292, 330, 12, 28, 152, 172, 192, 205];
export function subjectHue(code: string): number {
  let h = 0;
  for (const ch of code.toUpperCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return HUES[h % HUES.length];
}

/* ─────────────────────────────── items ─────────────────────────────── */

export function toItems(sessions: ClassSessionDto[], exams: ExamSessionDto[], settings: TimetableSettings, tasks: TaskDto[] = []): CalItem[] {
  const out: CalItem[] = [];
  for (const t of tasks) {
    for (const when of ['event', 'deadline'] as const) {
      const iso = when === 'event' ? t.eventAt : t.deadlineAt;
      if (!iso) continue;
      const n = vnNow(Date.parse(iso));
      out.push({ kind: 'task', id: `${t.id}-${when}`, date: n.date, start: n.min, end: n.min, code: t.code, title: t.content, classCode: null, room: null, online: false, hue: 268, task: t, taskWhen: when });
    }
  }
  for (const s of sessions) {
    const room = parseRoom(s.room, settings);
    out.push({ kind: 'class', id: s.id, date: s.date, start: s.start, end: s.end, code: s.subject.code, title: s.subject.name, classCode: s.classCode, room, online: Boolean(room?.online), hue: subjectHue(s.subject.code), session: s });
  }
  for (const e of exams) {
    const room = parseRoom(e.room, settings);
    out.push({ kind: 'exam', id: e.id, date: e.date, start: e.start, end: e.end, code: e.subject.code, title: e.subject.name, classCode: e.classCode === '*' ? null : e.classCode, room, online: Boolean(room?.online), hue: subjectHue(e.subject.code), exam: e });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start || a.kind.localeCompare(b.kind));
}

/* ─────────────────────────────── filters ─────────────────────────────── */

export type ModeFilter = 'all' | 'online' | 'offline';
export interface Filters {
  layers: LayerKey[];
  subjects: string[];
  mode: ModeFilter;
  states: TimeState[];
}
export const DEFAULT_FILTERS: Filters = { layers: ['class', 'exam', 'task'], subjects: [], mode: 'all', states: [] };
const STORE = 'kaned.timetable.filters';

export function loadFilters(): Filters {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return DEFAULT_FILTERS;
    const v = JSON.parse(raw) as Partial<Filters>;
    return { ...DEFAULT_FILTERS, ...v, layers: Array.isArray(v.layers) && v.layers.length ? v.layers : DEFAULT_FILTERS.layers };
  } catch {
    return DEFAULT_FILTERS;
  }
}
export function saveFilters(f: Filters) {
  try {
    localStorage.setItem(STORE, JSON.stringify(f));
  } catch {
    /* private mode */
  }
}

/** Filters in the address: show=class,exam · subj=VNR202,PMG201c · mode=online · st=today,soon */
export function filtersFromParams(p: URLSearchParams, fallback: Filters): Filters {
  const list = (k: string) => p.get(k)?.split(',').filter(Boolean);
  const layers = list('show')?.filter((x): x is LayerKey => x === 'class' || x === 'exam' || x === 'task');
  const states = list('st')?.filter((x): x is TimeState => ['later', 'soon', 'today', 'past'].includes(x));
  const mode = p.get('mode');
  return {
    layers: layers?.length ? layers : fallback.layers,
    subjects: list('subj') ?? fallback.subjects,
    mode: mode === 'online' || mode === 'offline' ? mode : p.has('show') ? 'all' : fallback.mode,
    states: states ?? fallback.states,
  };
}
export function filtersToParams(f: Filters, p: URLSearchParams) {
  const set = (k: string, v: string | null) => (v ? p.set(k, v) : p.delete(k));
  set('show', f.layers.length === 3 ? null : f.layers.join(','));
  set('subj', f.subjects.join(',') || null);
  set('mode', f.mode === 'all' ? null : f.mode);
  set('st', f.states.join(',') || null);
}
export const filtersActive = (f: Filters) => f.layers.length !== 3 || f.subjects.length > 0 || f.mode !== 'all' || f.states.length > 0;

export function applyFilters(items: CalItem[], f: Filters, now: { date: string; min: number }): CalItem[] {
  return items.filter((it) => {
    if (!f.layers.includes(it.kind)) return false;
    if (it.kind !== 'task') {
      if (f.subjects.length && !f.subjects.includes(it.code)) return false;
      if (f.mode === 'online' && !it.online) return false;
      if (f.mode === 'offline' && (it.online || !it.room)) return false;
    }
    if (f.states.length && !f.states.includes(timeState(it.date, it.start, it.end, now).state)) return false;
    return true;
  });
}

/* ─────────────────────────────── week rows ─────────────────────────────── */

export interface WeekRow {
  key: string;
  /** "Slot 2" or "15h00–17h00" */
  label: string;
  sub: string | null;
  start: number;
  end: number;
  slot: number | null;
}

/**
 * The rows of a week, the way students read FAP's table: one row per slot that has something this week
 * (empty slots are hidden), and an extra row for each time that is not a slot.
 */
export function weekRows(items: CalItem[], settings: TimetableSettings): { rows: WeekRow[]; rowOf: (it: CalItem) => string } {
  const rows = new Map<string, WeekRow>();
  // Off-slot times (an exam at 12:50, a class at 09:30–12:00) go into the slot they fall in, or the closest one,
  // so the grid keeps one row per slot; the card still shows its own time.
  const slotMins = settings.slots.map((d) => ({ no: d.no, start: hhmmToMin(d.start), end: hhmmToMin(d.end) }));
  const rowOf = (it: CalItem) => {
    const exact = slotFor(it.start, it.end, settings.slots);
    if (exact) return `s${exact}`;
    const inside = slotMins.find((d) => it.start >= d.start && it.start < d.end);
    const near = inside ?? [...slotMins].sort((a, b) => Math.abs(a.start - it.start) - Math.abs(b.start - it.start))[0];
    return near ? `s${near.no}` : `t${it.start}-${it.end}`;
  };
  for (const it of items) {
    if (it.kind === 'task') continue;
    const key = rowOf(it);
    if (rows.has(key)) continue;
    const slot = key.startsWith('s') ? Number(key.slice(1)) : null;
    const def = slot ? settings.slots.find((s) => s.no === slot) : null;
    rows.set(
      key,
      def
        ? { key, label: `Slot ${slot}`, sub: `${def.start}–${def.end}`, start: hhmmToMin(def.start), end: hhmmToMin(def.end), slot }
        : { key, label: 'Ngoài slot', sub: fmtRange(it.start, it.end), start: it.start, end: it.end, slot: null },
    );
  }
  return { rows: [...rows.values()].sort((a, b) => a.start - b.start || a.end - b.end), rowOf };
}

/** Mondays to Sundays covering a month (5 or 6 weeks). */
export function monthGrid(anchor: string): { first: string; last: string; days: string[]; month: string } {
  const month = anchor.slice(0, 7);
  const first = weekStart(`${month}-01`);
  const end = new Date(Date.UTC(Number(anchor.slice(0, 4)), Number(anchor.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const last = addDays(weekStart(end), 6);
  const days: string[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(d);
  return { first, last, days, month };
}

export const MONTHS_VI = ['Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6', 'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12'];
