import { and, asc, eq, gte, ilike, inArray, lte, or, sql } from 'drizzle-orm';
import {
  DEFAULT_TIMETABLE_SETTINGS,
  ALL_CLASSES,
  classSessionInputSchema,
  dateTermProblem,
  examSessionInputSchema,
  examKey,
  sessionKey,
  termForDate,
  termProblem,
  termWindow,
  termWritable,
  vnNow,
  type ClassSessionDto,
  type ExamSessionDto,
  type LecturerLinkDto,
  type LecturerRef,
  type TermRange,
  type TimetableAdminDto,
  type TimetableImportResult,
  type TimetableSettings,
  type examImportSchema,
  type sessionImportSchema,
} from '@kaned/shared';
import type { z } from 'zod';
import { db } from '../../db/index.js';
import {
  academicTerms,
  classSessions,
  examSessions,
  lecturerLinks,
  lecturers,
  subjects,
  timetableClassSubjects,
  timetableClasses,
  timetableImports,
  timetableSettings,
  userClasses,
  userExamRooms,
  users,
} from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';
import { logActivity } from '../../lib/activity.js';

export type SessionRow = typeof classSessions.$inferSelect;
export type ExamRow = typeof examSessions.$inferSelect;
type SessionIn = z.output<typeof classSessionInputSchema>;
type ExamIn = z.output<typeof examSessionInputSchema>;
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type ClassRow = typeof timetableClasses.$inferSelect;

/* ─────────────────────────────── shared look-ups ─────────────────────────────── */

export async function settingsFor(universityId: string | null): Promise<TimetableSettings> {
  if (!universityId) return DEFAULT_TIMETABLE_SETTINGS;
  const [row] = await db.select({ data: timetableSettings.data }).from(timetableSettings).where(eq(timetableSettings.universityId, universityId)).limit(1);
  return row?.data ? { ...DEFAULT_TIMETABLE_SETTINGS, ...row.data, holidays: row.data.holidays ?? [] } : DEFAULT_TIMETABLE_SETTINGS;
}

export async function saveSettings(actorId: string, universityId: string, data: TimetableSettings) {
  const slots = [...data.slots].sort((a, b) => a.no - b.no);
  if (new Set(slots.map((s) => s.no)).size !== slots.length) throw ApiError.badRequest('Mỗi slot chỉ có một dòng.');
  if (new Set(data.buildings.map((b) => b.prefix)).size !== data.buildings.length) throw ApiError.badRequest('Mỗi ký hiệu toà chỉ dùng một lần.');
  const holidays = [...(data.holidays ?? [])].sort((a, b) => a.from.localeCompare(b.from));
  const clean = { ...data, slots, holidays };
  await db.insert(timetableSettings).values({ universityId, data: clean }).onConflictDoUpdate({ target: timetableSettings.universityId, set: { data: clean, updatedAt: new Date() } });
  await logActivity(actorId, 'update', 'timetable', universityId, 'Cập nhật slot, toà nhà và ngày nghỉ');
  return clean;
}

/** Some drivers hand back date columns as Date objects; the timetable works with 'YYYY-MM-DD'. */
export const isoDay = (d: unknown): string | null => (d == null ? null : d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));

/** Rows as read back: dates as 'YYYY-MM-DD' whatever the driver returned. */
export const fixSession = (r: SessionRow): SessionRow => ({ ...r, date: isoDay(r.date)! });
export const fixExam = (r: ExamRow): ExamRow => ({ ...r, date: isoDay(r.date)!, gradeDate: isoDay(r.gradeDate) });

export async function termsFor(universityId: string): Promise<TermRange[]> {
  const rows = await db
    .select({ code: academicTerms.code, startsOn: academicTerms.startsOn, endsOn: academicTerms.endsOn })
    .from(academicTerms)
    .where(eq(academicTerms.universityId, universityId));
  return rows.map((r) => ({ code: r.code, startsOn: isoDay(r.startsOn), endsOn: isoDay(r.endsOn) }));
}

export async function subjectOf(subjectId: string) {
  const [s] = await db
    .select({ id: subjects.id, code: subjects.code, name: subjects.name, nameVi: subjects.nameVi, universityId: subjects.universityId })
    .from(subjects)
    .where(eq(subjects.id, subjectId))
    .limit(1);
  if (!s) throw ApiError.notFound('Không tìm thấy môn học.');
  return s;
}

/** Lecturers by code at a school (codes compared without case), and the links taught from. */
async function lecturerInfo(universityIds: string[], codes: string[]) {
  const lower = [...new Set(codes.filter(Boolean).map((c) => c.toLowerCase()))];
  const profiles = new Map<string, { id: string; name: string; code: string }>();
  const links = new Map<string, string>();
  if (!lower.length || !universityIds.length) return { profiles, links };
  const [ls, lk] = await Promise.all([
    db
      .select({ id: lecturers.id, code: lecturers.code, name: lecturers.fullName, universityId: lecturers.universityId })
      .from(lecturers)
      .where(and(inArray(lecturers.universityId, universityIds), inArray(sql`lower(${lecturers.code})`, lower))),
    db
      .select()
      .from(lecturerLinks)
      .where(and(inArray(lecturerLinks.universityId, universityIds), inArray(lecturerLinks.code, lower))),
  ]);
  for (const l of ls) profiles.set(`${l.universityId}|${l.code.toLowerCase()}`, { id: l.id, name: l.name, code: l.code });
  for (const l of lk) links.set(`${l.universityId}|${l.code}`, l.url);
  return { profiles, links };
}

type SubjectInfo = { id: string; code: string; name: string; nameVi: string; universityId: string };

async function subjectsById(ids: string[]): Promise<Map<string, SubjectInfo>> {
  if (!ids.length) return new Map();
  const rows = await db
    .select({ id: subjects.id, code: subjects.code, name: subjects.name, nameVi: subjects.nameVi, universityId: subjects.universityId })
    .from(subjects)
    .where(inArray(subjects.id, [...new Set(ids)]));
  return new Map(rows.map((r) => [r.id, r]));
}

const subjectRef = (s: SubjectInfo | undefined) => ({ id: s?.id ?? '', code: s?.code ?? '', name: s ? s.nameVi || s.name : '' });

export async function sessionDtos(raw: SessionRow[]): Promise<ClassSessionDto[]> {
  const rows = raw.map(fixSession);
  const subs = await subjectsById(rows.map((r) => r.subjectId));
  const unis = [...new Set([...subs.values()].map((s) => s.universityId))];
  const { profiles, links } = await lecturerInfo(
    unis,
    rows.map((r) => r.lecturerCode ?? ''),
  );
  return rows.map((r) => {
    const s = subs.get(r.subjectId);
    const key = `${s?.universityId}|${(r.lecturerCode ?? '').toLowerCase()}`;
    const p = r.lecturerCode ? profiles.get(key) : undefined;
    const lecturer: LecturerRef | null = r.lecturerCode ? { code: r.lecturerCode, id: p?.id ?? null, name: p?.name ?? null } : null;
    return {
      id: r.id,
      subject: subjectRef(s),
      classCode: r.classCode,
      termCode: r.termCode,
      date: r.date,
      start: r.startMin,
      end: r.endMin,
      room: r.room,
      lecturer,
      link: r.link ?? (r.lecturerCode ? (links.get(key) ?? null) : null),
      linkOverride: r.link,
      note: r.note,
    };
  });
}

export async function examDtos(raw: ExamRow[]): Promise<ExamSessionDto[]> {
  const rows = raw.map(fixExam);
  const subs = await subjectsById(rows.map((r) => r.subjectId));
  return rows.map((r) => ({
    id: r.id,
    subject: subjectRef(subs.get(r.subjectId)),
    classCode: r.classCode,
    termCode: r.termCode,
    date: r.date,
    start: r.startMin,
    end: r.endMin,
    room: r.room,
    form: r.form,
    examType: r.examType,
    gradeDate: r.gradeDate,
    attendanceNote: r.attendanceNote,
    note: r.note,
  }));
}

/**
 * Makes sure each (term, class) has a class record and that the subject is one of its subjects, so a class
 * shows up on the admin timetable page however its sessions were saved.
 */
export async function ensureClasses(tx: Tx | typeof db, universityId: string, list: Array<{ termCode: string; classCode: string; subjectId: string }>) {
  const seen = new Map<string, { termCode: string; classCode: string; subjects: Set<string> }>();
  for (const l of list) {
    if (l.classCode === ALL_CLASSES) continue;
    const k = `${l.termCode}|${l.classCode}`;
    if (!seen.has(k)) seen.set(k, { termCode: l.termCode, classCode: l.classCode, subjects: new Set() });
    seen.get(k)!.subjects.add(l.subjectId);
  }
  for (const c of seen.values()) {
    await tx.insert(timetableClasses).values({ universityId, termCode: c.termCode, code: c.classCode }).onConflictDoNothing();
    const [row] = await tx
      .select({ id: timetableClasses.id })
      .from(timetableClasses)
      .where(and(eq(timetableClasses.universityId, universityId), eq(timetableClasses.termCode, c.termCode), eq(timetableClasses.code, c.classCode)))
      .limit(1);
    if (row) await tx.insert(timetableClassSubjects).values([...c.subjects].map((subjectId) => ({ classId: row.id, subjectId }))).onConflictDoNothing();
  }
}

export async function classOf(classId: string): Promise<ClassRow> {
  const [c] = await db.select().from(timetableClasses).where(eq(timetableClasses.id, classId)).limit(1);
  if (!c) throw ApiError.notFound('Không tìm thấy lớp này.');
  return c;
}

/** New timetables go only into the current and the next term. */
export function assertWritable(termCode: string, terms: TermRange[]) {
  if (termWritable(termCode, vnNow().date, terms)) return;
  const w = termWindow(vnNow().date, terms);
  throw ApiError.badRequest(`Kỳ ${termCode} chỉ xem được; chỉ nhập lịch cho ${w.current} (hiện tại)${w.next ? ` và ${w.next} (kế tiếp)` : ''}.`);
}

/** Rows pasted into a class: each must be that class, on a day of its term. */
export function checkClassRows(cls: ClassRow, rows: Array<{ date: string; classCode?: string }>, terms: TermRange[]) {
  assertWritable(cls.termCode, terms);
  for (const [i, r] of rows.entries()) {
    if (r.classCode && r.classCode !== cls.code) throw ApiError.badRequest(`Dòng ${i + 1}: lớp ${r.classCode} khác lớp ${cls.code} đang mở.`);
    const p = dateTermProblem(r.date, cls.termCode, terms);
    if (p) throw ApiError.badRequest(`Dòng ${i + 1}: ${p}`);
  }
}

/** Every row's date must fall in the current or the next term; the first offending row is reported. */
function checkTerms(dates: string[], terms: TermRange[]) {
  const today = vnNow().date;
  for (const [i, d] of dates.entries()) {
    const problem = termProblem(d, today, terms);
    if (problem) throw ApiError.badRequest(`Dòng ${i + 1}: ${problem}`);
  }
}

/* ─────────────────────────────────── learner ─────────────────────────────────── */

/** The learner's classes, each with the subjects they take in it (null: all of the class's subjects). */
export async function myClassRows(userId: string): Promise<Array<{ classCode: string; subjectIds: string[] | null }>> {
  const rows = await db
    .select({ classCode: userClasses.classCode, subjectIds: userClasses.subjectIds })
    .from(userClasses)
    .where(eq(userClasses.userId, userId))
    .orderBy(asc(userClasses.createdAt));
  if (rows.length) return rows.map((r) => ({ classCode: r.classCode, subjectIds: r.subjectIds?.length ? r.subjectIds : null }));
  // Nothing chosen yet: start from the class in the learner's profile.
  const [me] = await db.select({ className: users.className }).from(users).where(eq(users.id, userId)).limit(1);
  const c = me?.className?.replace(/\s+/g, '').toUpperCase();
  return c ? [{ classCode: c, subjectIds: null }] : [];
}

export async function myClasses(userId: string): Promise<string[]> {
  return (await myClassRows(userId)).map((r) => r.classCode);
}

/** Rows of these classes, limited to the chosen subjects where a class has a choice. */
function ofMyClasses(t: typeof classSessions | typeof examSessions, rows: Array<{ classCode: string; subjectIds: string[] | null }>) {
  const all = rows.filter((r) => !r.subjectIds).map((r) => r.classCode);
  const some = rows.filter((r) => r.subjectIds);
  return or(all.length ? inArray(t.classCode, all) : undefined, ...some.map((r) => and(eq(t.classCode, r.classCode), inArray(t.subjectId, r.subjectIds!))));
}

/**
 * Exams set for a whole subject (class '*') reach the learners whose classes study that subject in that term,
 * within the subjects they take in the class.
 */
async function subjectWideExams(universityId: string | null | undefined, rows: Array<{ classCode: string; subjectIds: string[] | null }>) {
  if (!universityId || !rows.length) return undefined;
  const links = await db
    .select({ termCode: timetableClasses.termCode, code: timetableClasses.code, subjectId: timetableClassSubjects.subjectId })
    .from(timetableClasses)
    .innerJoin(timetableClassSubjects, eq(timetableClassSubjects.classId, timetableClasses.id))
    .where(and(eq(timetableClasses.universityId, universityId), inArray(timetableClasses.code, rows.map((r) => r.classCode))));
  const byTerm = new Map<string, Set<string>>();
  for (const l of links) {
    const r = rows.find((x) => x.classCode === l.code);
    if (r?.subjectIds && !r.subjectIds.includes(l.subjectId)) continue;
    if (!byTerm.has(l.termCode)) byTerm.set(l.termCode, new Set());
    byTerm.get(l.termCode)!.add(l.subjectId);
  }
  if (!byTerm.size) return undefined;
  return or(...[...byTerm.entries()].map(([termCode, ids]) => and(eq(examSessions.classCode, ALL_CLASSES), eq(examSessions.termCode, termCode), inArray(examSessions.subjectId, [...ids]))));
}

/** The learner's exams with the room they entered in place of the shared one. */
async function withMyRooms(userId: string, exams: ExamSessionDto[]): Promise<ExamSessionDto[]> {
  if (!exams.length) return exams;
  const mine = await db
    .select({ examId: userExamRooms.examId, room: userExamRooms.room })
    .from(userExamRooms)
    .where(and(eq(userExamRooms.userId, userId), inArray(userExamRooms.examId, exams.map((e) => e.id))));
  const m = new Map(mine.map((r) => [r.examId, r.room]));
  return exams.map((e) => ({ ...e, myRoom: m.get(e.id) ?? null, room: m.get(e.id) ?? e.room }));
}

export async function setMyExamRoom(userId: string, examId: string, room: string | null) {
  const [e] = await db.select({ id: examSessions.id }).from(examSessions).where(eq(examSessions.id, examId)).limit(1);
  if (!e) throw ApiError.notFound('Không tìm thấy buổi thi này.');
  if (!room) await db.delete(userExamRooms).where(and(eq(userExamRooms.userId, userId), eq(userExamRooms.examId, examId)));
  else
    await db
      .insert(userExamRooms)
      .values({ userId, examId, room })
      .onConflictDoUpdate({ target: [userExamRooms.userId, userExamRooms.examId], set: { room, updatedAt: new Date() } });
  return { examId, room };
}

export async function setMyClasses(userId: string, classes: string[]) {
  const list = [...new Set(classes)];
  await db.transaction(async (tx) => {
    // Keep the subjects and who set them for classes the learner keeps.
    const before = await tx.select().from(userClasses).where(eq(userClasses.userId, userId));
    const kept = new Map(before.map((r) => [r.classCode, r]));
    await tx.delete(userClasses).where(eq(userClasses.userId, userId));
    if (list.length)
      await tx.insert(userClasses).values(
        list.map((classCode, i) => ({ userId, classCode, subjectIds: kept.get(classCode)?.subjectIds ?? null, assignedBy: kept.get(classCode)?.assignedBy ?? null, createdAt: kept.get(classCode)?.createdAt ?? new Date(Date.now() + i) })),
      );
  });
  return list;
}

/** Class codes that have a timetable at the learner's school, for the "Lớp của tôi" picker. */
export async function knownClasses(userId: string, q: string | undefined) {
  const [me] = await db.select({ universityId: users.universityId }).from(users).where(eq(users.id, userId)).limit(1);
  const like = q ? `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%` : null;
  const pick = (t: typeof classSessions | typeof examSessions) =>
    db
      .selectDistinct({ classCode: t.classCode, subjectCode: subjects.code })
      .from(t)
      .innerJoin(subjects, eq(subjects.id, t.subjectId))
      .where(and(me?.universityId ? eq(subjects.universityId, me.universityId) : undefined, like ? ilike(t.classCode, like) : undefined, gte(t.date, vnNow().date.slice(0, 4) + '-01-01')))
      .limit(400);
  // Classes set up on the admin page count too, even before their sessions are pasted.
  const window = me?.universityId ? termWindow(vnNow().date, await termsFor(me.universityId)) : null;
  const set = window
    ? db
        .select({ classCode: timetableClasses.code, subjectCode: subjects.code })
        .from(timetableClasses)
        .innerJoin(timetableClassSubjects, eq(timetableClassSubjects.classId, timetableClasses.id))
        .innerJoin(subjects, eq(subjects.id, timetableClassSubjects.subjectId))
        .where(
          and(
            eq(timetableClasses.universityId, me!.universityId!),
            inArray(timetableClasses.termCode, [window.current, window.next].filter(Boolean) as string[]),
            like ? ilike(timetableClasses.code, like) : undefined,
          ),
        )
        .limit(400)
    : Promise.resolve([] as Array<{ classCode: string; subjectCode: string }>);
  const [a, b, c] = await Promise.all([pick(classSessions), pick(examSessions), set]);
  const byClass = new Map<string, Set<string>>();
  for (const r of [...a, ...b, ...c]) {
    if (r.classCode === ALL_CLASSES) continue;
    if (!byClass.has(r.classCode)) byClass.set(r.classCode, new Set());
    byClass.get(r.classCode)!.add(r.subjectCode);
  }
  return [...byClass.entries()].map(([classCode, s]) => ({ classCode, subjects: [...s].sort() })).sort((x, y) => x.classCode.localeCompare(y.classCode));
}

/** What a learner sees between two dates: the sessions and exams of their classes, and their school's settings. */
export async function range(userId: string, from: string, to: string) {
  const [me] = await db.select({ universityId: users.universityId }).from(users).where(eq(users.id, userId)).limit(1);
  const rows = await myClassRows(userId);
  const classes = rows.map((r) => r.classCode);
  const settings = await settingsFor(me?.universityId ?? null);
  if (!classes.length) return { classes, sessions: [] as ClassSessionDto[], exams: [] as ExamSessionDto[], settings, today: vnNow().date };
  const wide = await subjectWideExams(me?.universityId, rows);
  const inSchool = (t: typeof classSessions | typeof examSessions) =>
    me?.universityId ? inArray(t.subjectId, db.select({ id: subjects.id }).from(subjects).where(eq(subjects.universityId, me.universityId))) : undefined;
  const [s, e] = await Promise.all([
    db
      .select()
      .from(classSessions)
      .where(and(ofMyClasses(classSessions, rows), gte(classSessions.date, from), lte(classSessions.date, to), inSchool(classSessions)))
      .orderBy(asc(classSessions.date), asc(classSessions.startMin)),
    db
      .select()
      .from(examSessions)
      .where(and(or(ofMyClasses(examSessions, rows), wide), gte(examSessions.date, from), lte(examSessions.date, to), inSchool(examSessions)))
      .orderBy(asc(examSessions.date), asc(examSessions.startMin)),
  ]);
  return { classes, sessions: await sessionDtos(s), exams: await withMyRooms(userId, await examDtos(e)), settings, today: vnNow().date };
}

/** Every exam of the learner's classes from a year back, for the exam table. */
export async function myExams(userId: string) {
  const mine = await myClassRows(userId);
  if (!mine.length) return [];
  const [me] = await db.select({ universityId: users.universityId }).from(users).where(eq(users.id, userId)).limit(1);
  const since = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);
  const rows = await db
    .select()
    .from(examSessions)
    .where(
      and(
        or(ofMyClasses(examSessions, mine), await subjectWideExams(me?.universityId, mine)),
        gte(examSessions.date, since),
        me?.universityId ? inArray(examSessions.subjectId, db.select({ id: subjects.id }).from(subjects).where(eq(subjects.universityId, me.universityId))) : undefined,
      ),
    )
    .orderBy(asc(examSessions.date), asc(examSessions.startMin));
  return withMyRooms(userId, await examDtos(rows));
}

/* ──────────────────────────────────── admin ──────────────────────────────────── */

export async function adminForSubject(subjectId: string): Promise<TimetableAdminDto> {
  const s = await subjectOf(subjectId);
  const [srows, erows, settings, terms] = await Promise.all([
    db.select().from(classSessions).where(eq(classSessions.subjectId, subjectId)).orderBy(asc(classSessions.classCode), asc(classSessions.date), asc(classSessions.startMin)),
    db.select().from(examSessions).where(eq(examSessions.subjectId, subjectId)).orderBy(asc(examSessions.classCode), asc(examSessions.date), asc(examSessions.startMin)),
    settingsFor(s.universityId),
    termsFor(s.universityId),
  ]);
  const sessions = await sessionDtos(srows);
  const codes = [...new Set(srows.map((r) => r.lecturerCode).filter(Boolean) as string[])];
  return { sessions, exams: await examDtos(erows), settings, terms, today: vnNow().date, lecturerLinks: await linksFor(s.universityId, codes) };
}

export async function linksFor(universityId: string, codes: string[]): Promise<LecturerLinkDto[]> {
  const { profiles, links } = await lecturerInfo([universityId], codes);
  const seen = new Map<string, string>();
  for (const c of codes) if (c && !seen.has(c.toLowerCase())) seen.set(c.toLowerCase(), c);
  return [...seen.entries()].map(([lower, code]) => {
    const p = profiles.get(`${universityId}|${lower}`);
    return { code: p?.code ?? code, url: links.get(`${universityId}|${lower}`) ?? null, lecturer: { code: p?.code ?? code, id: p?.id ?? null, name: p?.name ?? null } };
  });
}

export async function setLecturerLink(actorId: string, universityId: string, code: string, url: string | null) {
  const lower = code.toLowerCase();
  if (url) await db.insert(lecturerLinks).values({ universityId, code: lower, url }).onConflictDoUpdate({ target: [lecturerLinks.universityId, lecturerLinks.code], set: { url, updatedAt: new Date() } });
  else await db.delete(lecturerLinks).where(and(eq(lecturerLinks.universityId, universityId), eq(lecturerLinks.code, lower)));
  await logActivity(actorId, 'update', 'timetable', universityId, `Link vào học của ${code}`);
  return (await linksFor(universityId, [code]))[0];
}

export const sessionValues = (r: SessionIn, subjectId: string, termCode: string, importId: string | null) => ({
  subjectId,
  classCode: r.classCode,
  termCode,
  date: r.date,
  startMin: r.start,
  endMin: r.end,
  room: r.room,
  lecturerCode: r.lecturerCode,
  note: r.note,
  ...(r.link !== undefined ? { link: r.link } : {}),
  importId,
});
export const examValues = (r: ExamIn, subjectId: string, classCode: string, termCode: string, importId: string | null) => ({
  subjectId,
  classCode,
  termCode,
  date: r.date,
  startMin: r.start,
  endMin: r.end,
  room: r.room,
  form: r.form,
  examType: r.examType,
  gradeDate: r.gradeDate,
  attendanceNote: r.attendanceNote,
  note: r.note,
  importId,
});
const sameSession = (a: SessionRow, b: ReturnType<typeof sessionValues>) =>
  a.endMin === b.endMin && a.room === b.room && a.lecturerCode === b.lecturerCode && a.note === b.note && a.termCode === b.termCode && (b.link === undefined || a.link === b.link);
export const sameExam = (a: ExamRow, b: ReturnType<typeof examValues>) =>
  a.endMin === b.endMin && a.room === b.room && a.gradeDate === b.gradeDate && a.attendanceNote === b.attendanceNote && a.note === b.note && a.termCode === b.termCode;

/** Last row wins when a paste holds the same session twice. */
export function dedupe<T>(rows: T[], key: (r: T) => string): T[] {
  const m = new Map<string, T>();
  for (const r of rows) m.set(key(r), r);
  return [...m.values()];
}

/**
 * Saves pasted class sessions. "merge" adds new sessions and updates those with the same subject, class,
 * day and start time; "replace" first removes what was saved before for the pasted classes. Pasting the same
 * table twice changes nothing. The import is recorded so it can be undone.
 */
export async function importSessions(actorId: string, input: z.output<typeof sessionImportSchema>): Promise<TimetableImportResult> {
  const s = await subjectOf(input.subjectId);
  const terms = await termsFor(s.universityId);
  const cls = input.classId ? await classOf(input.classId) : null;
  if (cls) {
    if (cls.universityId !== s.universityId) throw ApiError.badRequest('Môn này không thuộc trường của lớp.');
    checkClassRows(cls, input.rows, terms);
  } else
    checkTerms(
      input.rows.map((r) => r.date),
      terms,
    );
  const rows = dedupe(input.rows, (r) => sessionKey(r));
  const classes = [...new Set(rows.map((r) => r.classCode))];
  const result = await db.transaction(async (tx) => {
    const [imp] = await tx.insert(timetableImports).values({ kind: 'SESSIONS', subjectId: s.id, actorId }).returning({ id: timetableImports.id });
    const existing = (
      await tx
        .select()
        .from(classSessions)
        .where(and(eq(classSessions.subjectId, s.id), inArray(classSessions.classCode, classes), cls ? eq(classSessions.termCode, cls.termCode) : undefined))
    ).map(fixSession);
    const byKey = new Map(existing.map((e) => [sessionKey({ classCode: e.classCode, date: e.date, start: e.startMin }), e]));
    const previous: SessionRow[] = [];
    let removed = 0;
    if (input.mode === 'replace') {
      // What was saved before for these classes and is not in this paste any more goes away.
      const keep = new Set(rows.map((r) => sessionKey(r)));
      const gone = existing.filter((e) => !keep.has(sessionKey({ classCode: e.classCode, date: e.date, start: e.startMin })));
      if (gone.length) {
        previous.push(...gone);
        removed = gone.length;
        await tx.delete(classSessions).where(inArray(classSessions.id, gone.map((e) => e.id)));
      }
    }
    const added: string[] = [];
    let updated = 0;
    let unchanged = 0;
    for (const r of rows) {
      const v = sessionValues(r, s.id, termForDate(r.date, terms), imp.id);
      const old = byKey.get(sessionKey(r));
      if (old) {
        if (sameSession(old, v)) {
          unchanged += 1;
          continue;
        }
        previous.push(old);
        updated += 1;
        await tx.update(classSessions).set(v).where(eq(classSessions.id, old.id));
      } else {
        const [row] = await tx.insert(classSessions).values(v).returning({ id: classSessions.id });
        added.push(row.id);
      }
    }
    await tx.update(timetableImports).set({ added, previous: previous as unknown as Record<string, unknown>[] }).where(eq(timetableImports.id, imp.id));
    await ensureClasses(
      tx,
      s.universityId,
      rows.map((r) => ({ termCode: termForDate(r.date, terms), classCode: r.classCode, subjectId: s.id })),
    );
    return { batchId: imp.id, added: added.length, updated, unchanged, removed };
  });
  await logActivity(actorId, 'update', 'timetable', s.id, `Lịch học ${s.code}: thêm ${result.added}, cập nhật ${result.updated}${result.removed ? `, thay ${result.removed}` : ''}`);
  return result;
}

/** Saves a pasted exam schedule for one class of a subject; the same rules as class sessions. */
export async function importExams(actorId: string, input: z.output<typeof examImportSchema>): Promise<TimetableImportResult> {
  const s = await subjectOf(input.subjectId);
  const terms = await termsFor(s.universityId);
  checkTerms(
    input.rows.map((r) => r.date),
    terms,
  );
  const rows = dedupe(input.rows, (r) => examKey(r));
  const result = await db.transaction(async (tx) => {
    const [imp] = await tx.insert(timetableImports).values({ kind: 'EXAMS', subjectId: s.id, actorId }).returning({ id: timetableImports.id });
    const existing = (
      await tx
        .select()
        .from(examSessions)
        .where(and(eq(examSessions.subjectId, s.id), eq(examSessions.classCode, input.classCode)))
    ).map(fixExam);
    const byKey = new Map(existing.map((e) => [examKey({ date: e.date, start: e.startMin, form: e.form, examType: e.examType }), e]));
    const previous: ExamRow[] = [];
    let removed = 0;
    if (input.mode === 'replace') {
      const keep = new Set(rows.map((r) => examKey(r)));
      const gone = existing.filter((e) => !keep.has(examKey({ date: e.date, start: e.startMin, form: e.form, examType: e.examType })));
      if (gone.length) {
        previous.push(...gone);
        removed = gone.length;
        await tx.delete(examSessions).where(inArray(examSessions.id, gone.map((e) => e.id)));
      }
    }
    const added: string[] = [];
    let updated = 0;
    let unchanged = 0;
    for (const r of rows) {
      const v = examValues(r, s.id, input.classCode, termForDate(r.date, terms), imp.id);
      const old = byKey.get(examKey(r));
      if (old) {
        if (sameExam(old, v)) {
          unchanged += 1;
          continue;
        }
        previous.push(old);
        updated += 1;
        await tx.update(examSessions).set(v).where(eq(examSessions.id, old.id));
      } else {
        const [row] = await tx.insert(examSessions).values(v).returning({ id: examSessions.id });
        added.push(row.id);
      }
    }
    await tx.update(timetableImports).set({ added, previous: previous as unknown as Record<string, unknown>[] }).where(eq(timetableImports.id, imp.id));
    await ensureClasses(
      tx,
      s.universityId,
      rows.map((r) => ({ termCode: termForDate(r.date, terms), classCode: input.classCode, subjectId: s.id })),
    );
    return { batchId: imp.id, added: added.length, updated, unchanged, removed };
  });
  await logActivity(actorId, 'update', 'timetable', s.id, `Lịch thi ${s.code} ${input.classCode}: thêm ${result.added}, cập nhật ${result.updated}${result.removed ? `, thay ${result.removed}` : ''}`);
  return result;
}

const revive = <T extends Record<string, unknown>>(r: T): T => ({
  ...r,
  createdAt: new Date(String(r.createdAt)),
  updatedAt: new Date(String(r.updatedAt)),
});

/** Puts back what an import changed: removes the rows it added and restores the ones it removed or overwrote. */
export async function undoImport(actorId: string, importId: string) {
  const [imp] = await db.select().from(timetableImports).where(eq(timetableImports.id, importId)).limit(1);
  if (!imp) throw ApiError.notFound('Không tìm thấy lần nhập này.');
  if (imp.undoneAt) return { undone: true };
  if (Date.now() - imp.createdAt.getTime() > 24 * 3_600_000) throw ApiError.badRequest('Chỉ hoàn tác được trong 24 giờ sau khi nhập.');
  const table = imp.kind === 'SESSIONS' ? classSessions : examSessions;
  await db.transaction(async (tx: Tx) => {
    if (imp.added.length) await tx.delete(table).where(inArray(table.id, imp.added));
    for (const raw of imp.previous) {
      const row = revive(raw as Record<string, unknown>);
      if (imp.kind === 'SESSIONS') {
        const r = row as unknown as SessionRow;
        await tx.insert(classSessions).values(r).onConflictDoUpdate({ target: classSessions.id, set: { ...r } });
      } else {
        const r = row as unknown as ExamRow;
        await tx.insert(examSessions).values(r).onConflictDoUpdate({ target: examSessions.id, set: { ...r } });
      }
    }
    await tx.update(timetableImports).set({ undoneAt: new Date() }).where(eq(timetableImports.id, imp.id));
  });
  await logActivity(actorId, 'update', 'timetable', imp.subjectId ?? imp.id, 'Hoàn tác một lần nhập lịch');
  return { undone: true };
}

/* ─────────────────────────── editing rows by hand ─────────────────────────── */

const conflict = (e: unknown) => (e as { code?: string })?.code === '23505';

export async function createSession(actorId: string, subjectId: string, input: SessionIn) {
  const s = await subjectOf(subjectId);
  const terms = await termsFor(s.universityId);
  checkTerms([input.date], terms);
  try {
    const [row] = await db.insert(classSessions).values(sessionValues(input, s.id, termForDate(input.date, terms), null)).returning();
    await ensureClasses(db, s.universityId, [{ termCode: row.termCode, classCode: row.classCode, subjectId: s.id }]);
    await logActivity(actorId, 'create', 'timetable', s.id, `Thêm buổi học ${s.code} ${input.classCode} ${input.date}`);
    return (await sessionDtos([row]))[0];
  } catch (e) {
    if (conflict(e)) throw ApiError.badRequest('Lớp này đã có buổi học bắt đầu cùng giờ trong ngày đó.');
    throw e;
  }
}

export async function updateSession(actorId: string, id: string, input: SessionIn) {
  const [old] = await db.select().from(classSessions).where(eq(classSessions.id, id)).limit(1);
  if (!old) throw ApiError.notFound('Không tìm thấy buổi học.');
  const s = await subjectOf(old.subjectId);
  const terms = await termsFor(s.universityId);
  try {
    const [row] = await db
      .update(classSessions)
      .set({ ...sessionValues(input, s.id, termForDate(input.date, terms), old.importId), link: input.link ?? null })
      .where(eq(classSessions.id, id))
      .returning();
    await ensureClasses(db, s.universityId, [{ termCode: row.termCode, classCode: row.classCode, subjectId: s.id }]);
    await logActivity(actorId, 'update', 'timetable', s.id, `Sửa buổi học ${s.code} ${row.classCode} ${row.date}`);
    return (await sessionDtos([row]))[0];
  } catch (e) {
    if (conflict(e)) throw ApiError.badRequest('Lớp này đã có buổi học bắt đầu cùng giờ trong ngày đó.');
    throw e;
  }
}

/** Deleting by hand is recorded like an import, so the toast can undo it. */
export async function deleteSession(actorId: string, id: string): Promise<{ batchId: string }> {
  return db.transaction(async (tx) => {
    const [row] = await tx.delete(classSessions).where(eq(classSessions.id, id)).returning();
    if (!row) throw ApiError.notFound('Không tìm thấy buổi học.');
    const [imp] = await tx.insert(timetableImports).values({ kind: 'SESSIONS', subjectId: row.subjectId, actorId, previous: [row as unknown as Record<string, unknown>] }).returning({ id: timetableImports.id });
    await logActivity(actorId, 'delete', 'timetable', row.subjectId, `Xoá buổi học ${row.classCode} ${row.date}`);
    return { batchId: imp.id };
  });
}

export async function createExam(actorId: string, subjectId: string, classCode: string, input: ExamIn) {
  const s = await subjectOf(subjectId);
  const terms = await termsFor(s.universityId);
  checkTerms([input.date], terms);
  try {
    const [row] = await db.insert(examSessions).values(examValues(input, s.id, classCode, termForDate(input.date, terms), null)).returning();
    await ensureClasses(db, s.universityId, [{ termCode: row.termCode, classCode: row.classCode, subjectId: s.id }]);
    await logActivity(actorId, 'create', 'timetable', s.id, `Thêm lịch thi ${s.code} ${classCode} ${input.date}`);
    return (await examDtos([row]))[0];
  } catch (e) {
    if (conflict(e)) throw ApiError.badRequest('Đã có buổi thi này (cùng ngày, giờ, hình thức và loại thi).');
    throw e;
  }
}

export async function updateExam(actorId: string, id: string, input: ExamIn) {
  const [old] = await db.select().from(examSessions).where(eq(examSessions.id, id)).limit(1);
  if (!old) throw ApiError.notFound('Không tìm thấy buổi thi.');
  const s = await subjectOf(old.subjectId);
  const terms = await termsFor(s.universityId);
  try {
    const [row] = await db
      .update(examSessions)
      .set(examValues(input, s.id, old.classCode, termForDate(input.date, terms), old.importId))
      .where(eq(examSessions.id, id))
      .returning();
    await ensureClasses(db, s.universityId, [{ termCode: row.termCode, classCode: row.classCode, subjectId: s.id }]);
    await logActivity(actorId, 'update', 'timetable', s.id, `Sửa lịch thi ${s.code} ${row.classCode} ${row.date}`);
    return (await examDtos([row]))[0];
  } catch (e) {
    if (conflict(e)) throw ApiError.badRequest('Đã có buổi thi này (cùng ngày, giờ, hình thức và loại thi).');
    throw e;
  }
}

export async function deleteExam(actorId: string, id: string): Promise<{ batchId: string }> {
  return db.transaction(async (tx) => {
    const [row] = await tx.delete(examSessions).where(eq(examSessions.id, id)).returning();
    if (!row) throw ApiError.notFound('Không tìm thấy buổi thi.');
    const [imp] = await tx.insert(timetableImports).values({ kind: 'EXAMS', subjectId: row.subjectId, actorId, previous: [row as unknown as Record<string, unknown>] }).returning({ id: timetableImports.id });
    await logActivity(actorId, 'delete', 'timetable', row.subjectId, `Xoá lịch thi ${row.classCode} ${row.date}`);
    return { batchId: imp.id };
  });
}
