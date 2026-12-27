import { addDays, fmtDate, weekStart, type ExamSessionDto, type TaskDetailDto, type TaskDto, type TaskGroupDto, type TaskTypeDto } from '@kaned/shared';
import type { TimetableRange } from '@/features/timetable/api';
import { http } from '@/lib/api';
import { offline, patient } from './offline';
import { NotKept } from './saved';
import type { OnShare } from './vault/vault';

/*
 * The timetable without a network: five weeks back and about five months ahead, with every exam and task, as one
 * sealed record. Fetched again on its own whenever the app has a connection.
 */

export const TIMETABLE = 'timetable';
/** The API answers at most this many days at once. */
const SPAN = 62;
const BACK = 35;
const PARTS = 3;
const FRESH_MS = 30 * 60_000;
const MAX_DETAILS = 40;

interface Stored {
  from: string;
  to: string;
  range: TimetableRange;
  exams: ExamSessionDto[];
  tasks: TaskDto[];
  groups: TaskGroupDto[];
  types: TaskTypeDto[];
  details: Record<string, TaskDetailDto>;
}

const vnDate = (ms = Date.now()) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);
const get = async <T,>(url: string, params?: object) => (await patient(() => http.get<T>(url, { params }))).data;

async function fetchAll(onShare?: OnShare) {
  const today = vnDate();
  const from = addDays(weekStart(today), -BACK);
  const starts = Array.from({ length: PARTS }, (_, i) => addDays(from, i * (SPAN + 1)));
  const to = addDays(starts[PARTS - 1]!, SPAN);
  const [ranges, exams, tasks, groups, types] = await Promise.all([
    Promise.all(starts.map((f) => get<TimetableRange>('/timetable/range', { from: f, to: addDays(f, SPAN) }))),
    get<ExamSessionDto[]>('/timetable/exams'),
    get<TaskDto[]>('/tasks'),
    get<TaskGroupDto[]>('/tasks/groups'),
    get<TaskTypeDto[]>('/tasks/types'),
  ]);
  onShare?.(0.5);
  const details: Stored['details'] = {};
  // Open tasks and recent ones can be read in full; a few requests at a time.
  const wanted = tasks.filter((t) => !t.deadlineAt || Date.parse(t.deadlineAt) > Date.now() - 14 * 86_400_000).slice(0, MAX_DETAILS);
  for (let i = 0; i < wanted.length; i += 4) for (const d of await Promise.all(wanted.slice(i, i + 4).map((t) => get<TaskDetailDto>(`/tasks/${t.id}`)))) details[d.id] = d;

  const range: TimetableRange = { ...ranges[0]!, sessions: ranges.flatMap((r) => r.sessions), exams: ranges.flatMap((r) => r.exams) };
  const ahead = range.sessions.filter((s) => s.date >= today).length;
  const info = [`${ahead} buổi học sắp tới`, exams.length && `${exams.length} lịch thi`, tasks.length && `${tasks.length} nhiệm vụ`].filter(Boolean).join(', ');
  const value: Stored = { from, to, range, exams, tasks, groups, types, details };
  await offline.putJson(TIMETABLE, { title: 'Thời khoá biểu', kind: 'timetable', info, subject: null, fingerprint: String(Date.now()) }, value, onShare);
}
offline.source('timetable', (_f, onShare) => fetchAll(onShare));

export const saveTimetable = () => offline.keep(TIMETABLE, fetchAll);

export async function syncTimetable(force = false): Promise<void> {
  const f = offline.get().files.find((x) => x.id === TIMETABLE);
  if (f && (force || Date.now() - f.savedAt > FRESH_MS)) await offline.update(f);
}

const read = async () => (await offline.readJson<Stored>(TIMETABLE)) ?? null;
const part =
  <T,>(pick: (s: Stored) => T) =>
  async (): Promise<T | null> => {
    const r = await read();
    return r && pick(r.value);
  };

export const savedTimetable = {
  /** Days that were not kept are an error, never an empty (and wrong) week. */
  async range(from: string, to: string): Promise<TimetableRange | null> {
    const r = await read();
    if (!r) return null;
    const s = r.value;
    if (from < s.from || to > s.to) throw new NotKept(`Khoảng này chưa được lưu. Bản ngoại tuyến có từ ${fmtDate(s.from)} đến ${fmtDate(s.to)}.`);
    const inside = (x: { date: string }) => x.date >= from && x.date <= to;
    return { ...s.range, sessions: s.range.sessions.filter(inside), exams: s.range.exams.filter(inside), today: vnDate(), savedAt: r.file.savedAt };
  },
  tasksRange: (from: string, to: string) =>
    part((s) => {
      const inside = (iso: string | null) => Boolean(iso) && vnDate(Date.parse(iso!)) >= from && vnDate(Date.parse(iso!)) <= to;
      return s.tasks.filter((t) => inside(t.eventAt) || inside(t.deadlineAt));
    })(),
  classes: part((s) => s.range.classes),
  exams: part((s) => s.exams),
  tasks: part((s) => s.tasks),
  groups: part((s) => s.groups),
  types: part((s) => s.types),
  task: (id: string) => part((s) => s.details[id] ?? null)(),
};
