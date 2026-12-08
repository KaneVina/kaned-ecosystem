import { and, asc, count, eq, ilike, inArray, max, min, ne, or, sql } from 'drizzle-orm';
import {
  examKey,
  termForDate,
  termWindow,
  vnNow,
  type TermRange,
  type TimetableClassDetailDto,
  type TimetableClassDto,
  type TimetableClassListDto,
  type TimetableImportResult,
  type TimetableTermDto,
  type classExamImportSchema,
  type classExamCreateSchema,
  type classSessionCreateSchema,
  type timetableClassInputSchema,
  type timetableClassUpdateSchema,
  type subjectEnsureSchema,
  type ClassMemberDto,
  type TermExamsDto,
  type termExamImportSchema,
  ALL_CLASSES,
} from '@kaned/shared';
import type { z } from 'zod';
import { db } from '../../db/index.js';
import { academicTerms, classSessions, examSessions, majors, subjects, timetableClassSubjects, timetableClasses, timetableImports, userClasses, users } from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';
import { logActivity } from '../../lib/activity.js';
import {
  assertWritable,
  checkClassRows,
  classOf,
  createExam,
  createSession,
  dedupe,
  examDtos,
  examValues,
  fixExam,
  isoDay,
  linksFor,
  sameExam,
  sessionDtos,
  settingsFor,
  termsFor,
  type ClassRow,
  type ExamRow,
} from './timetable.service.js';

/*
 * The admin timetable page works class by class: pick a term, set up its classes (each studying several
 * subjects), then paste each subject's sessions and the class's exam table. Sessions and exams stay keyed by
 * subject, class code and term, so the learner side is unchanged.
 */

/** FPT-style codes sort by when they start; anything else goes last. */
const codeStart = (code: string) => {
  const m = /^(SP|SU|FA)(\d{2})$/.exec(code);
  return m ? `20${m[2]}-${m[1] === 'SP' ? '01' : m[1] === 'SU' ? '05' : '09'}-01` : '';
};

export async function listTerms(universityId: string): Promise<TimetableTermDto[]> {
  const [rows, counts] = await Promise.all([
    db
      .select({ code: academicTerms.code, name: academicTerms.name, startsOn: academicTerms.startsOn, endsOn: academicTerms.endsOn })
      .from(academicTerms)
      .where(eq(academicTerms.universityId, universityId)),
    db.select({ termCode: timetableClasses.termCode, n: count() }).from(timetableClasses).where(eq(timetableClasses.universityId, universityId)).groupBy(timetableClasses.termCode),
  ]);
  const ranges: TermRange[] = rows.map((r) => ({ code: r.code, startsOn: isoDay(r.startsOn), endsOn: isoDay(r.endsOn) }));
  const w = termWindow(vnNow().date, ranges);
  const byCode = new Map(rows.map((r) => [r.code, { ...r, startsOn: isoDay(r.startsOn), endsOn: isoDay(r.endsOn) }]));
  for (const code of [w.current, w.next, ...counts.map((c) => c.termCode)]) if (code && !byCode.has(code)) byCode.set(code, { code, name: code, startsOn: null, endsOn: null });
  const n = new Map(counts.map((c) => [c.termCode, Number(c.n)]));
  return [...byCode.values()]
    .map((t) => ({ ...t, current: t.code === w.current, next: t.code === w.next, writable: t.code === w.current || t.code === w.next, classCount: n.get(t.code) ?? 0 }))
    .sort((a, b) => (b.startsOn ?? codeStart(b.code)).localeCompare(a.startsOn ?? codeStart(a.code)) || a.code.localeCompare(b.code));
}

/** Subjects, counts and lecturers of some classes (all of one school). */
async function classDtos(list: ClassRow[]): Promise<TimetableClassDto[]> {
  if (!list.length) return [];
  const ids = list.map((c) => c.id);
  const links = await db
    .select({ classId: timetableClassSubjects.classId, id: subjects.id, code: subjects.code, name: subjects.name, nameVi: subjects.nameVi })
    .from(timetableClassSubjects)
    .innerJoin(subjects, eq(subjects.id, timetableClassSubjects.subjectId))
    .where(inArray(timetableClassSubjects.classId, ids))
    .orderBy(asc(timetableClassSubjects.createdAt), asc(subjects.code));
  const majorIds = [...new Set(list.map((c) => c.majorId).filter(Boolean) as string[])];
  const majorRows = majorIds.length ? await db.select({ id: majors.id, code: majors.code, nameVi: majors.nameVi }).from(majors).where(inArray(majors.id, majorIds)) : [];
  const majorsById = new Map(majorRows.map((m) => [m.id, m]));
  const subjectIds = [...new Set(links.map((l) => l.id))];
  const codes = [...new Set(list.map((c) => c.code))];
  const terms = [...new Set(list.map((c) => c.termCode))];
  const where = <T extends typeof classSessions | typeof examSessions>(t: T) =>
    subjectIds.length ? and(inArray(t.subjectId, subjectIds), inArray(t.classCode, codes), inArray(t.termCode, terms)) : sql`false`;
  const [sStats, eStats] = await Promise.all([
    db
      .select({
        subjectId: classSessions.subjectId,
        classCode: classSessions.classCode,
        termCode: classSessions.termCode,
        n: count(),
        first: min(classSessions.date),
        last: max(classSessions.date),
        lecturers: sql<string[]>`coalesce(array_agg(distinct ${classSessions.lecturerCode}) filter (where ${classSessions.lecturerCode} is not null), '{}')`,
      })
      .from(classSessions)
      .where(where(classSessions))
      .groupBy(classSessions.subjectId, classSessions.classCode, classSessions.termCode),
    db
      .select({ subjectId: examSessions.subjectId, classCode: examSessions.classCode, termCode: examSessions.termCode, n: count() })
      .from(examSessions)
      .where(where(examSessions))
      .groupBy(examSessions.subjectId, examSessions.classCode, examSessions.termCode),
  ]);
  const k = (subjectId: string, classCode: string, termCode: string) => `${subjectId}|${classCode}|${termCode}`;
  const sMap = new Map(sStats.map((r) => [k(r.subjectId, r.classCode, r.termCode), r]));
  const eMap = new Map(eStats.map((r) => [k(r.subjectId, r.classCode, r.termCode), Number(r.n)]));
  return list.map((c) => {
    const subs = links
      .filter((l) => l.classId === c.id)
      .map((l) => {
        const st = sMap.get(k(l.id, c.code, c.termCode));
        return {
          id: l.id,
          code: l.code,
          name: l.name,
          nameVi: l.nameVi,
          sessions: Number(st?.n ?? 0),
          exams: eMap.get(k(l.id, c.code, c.termCode)) ?? 0,
          firstDate: isoDay(st?.first),
          lastDate: isoDay(st?.last),
          lecturers: (st?.lecturers ?? []).filter(Boolean).sort(),
        };
      });
    return {
      id: c.id,
      universityId: c.universityId,
      termCode: c.termCode,
      code: c.code,
      major: c.majorId ? (majorsById.get(c.majorId) ?? null) : null,
      termNo: c.termNo,
      subjects: subs,
      sessions: subs.reduce((a, s) => a + s.sessions, 0),
      exams: subs.reduce((a, s) => a + s.exams, 0),
    };
  });
}

export async function listClasses(universityId: string, termCode: string): Promise<TimetableClassListDto> {
  const [terms, rows] = await Promise.all([
    listTerms(universityId),
    db
      .select()
      .from(timetableClasses)
      .where(and(eq(timetableClasses.universityId, universityId), eq(timetableClasses.termCode, termCode.toUpperCase())))
      .orderBy(asc(timetableClasses.code)),
  ]);
  return { terms, classes: await classDtos(rows), today: vnNow().date };
}

/** Sessions and exams of a class in its term, for its subjects. */
const ofClass = <T extends typeof classSessions | typeof examSessions>(t: T, c: ClassRow, subjectIds: string[]) =>
  and(eq(t.classCode, c.code), eq(t.termCode, c.termCode), subjectIds.length ? inArray(t.subjectId, subjectIds) : sql`false`);

export async function classDetail(classId: string): Promise<TimetableClassDetailDto> {
  const c = await classOf(classId);
  const [dto] = await classDtos([c]);
  const subjectIds = dto.subjects.map((s) => s.id);
  const [srows, erows, settings, ranges, terms] = await Promise.all([
    db.select().from(classSessions).where(ofClass(classSessions, c, subjectIds)).orderBy(asc(classSessions.date), asc(classSessions.startMin)),
    db.select().from(examSessions).where(ofClass(examSessions, c, subjectIds)).orderBy(asc(examSessions.date), asc(examSessions.startMin)),
    settingsFor(c.universityId),
    termsFor(c.universityId),
    listTerms(c.universityId),
  ]);
  const codes = [...new Set(srows.map((r) => r.lecturerCode).filter(Boolean) as string[])];
  return {
    class: dto,
    term: terms.find((t) => t.code === c.termCode)!,
    sessions: await sessionDtos(srows),
    exams: await examDtos(erows),
    settings,
    terms: ranges,
    today: vnNow().date,
    lecturerLinks: await linksFor(c.universityId, codes),
  };
}

async function checkSubjects(universityId: string, subjectIds: string[]) {
  if (!subjectIds.length) return;
  const rows = await db
    .select({ id: subjects.id })
    .from(subjects)
    .where(and(inArray(subjects.id, subjectIds), eq(subjects.universityId, universityId)));
  if (rows.length !== new Set(subjectIds).size) throw ApiError.badRequest('Có môn không thuộc trường của lớp.');
}

const unique = (e: unknown) => (e as { code?: string })?.code === '23505';

export async function createClass(actorId: string, input: z.output<typeof timetableClassInputSchema>): Promise<TimetableClassDto> {
  assertWritable(input.termCode, await termsFor(input.universityId));
  const subjectIds = [...new Set(input.subjectIds)];
  await checkSubjects(input.universityId, subjectIds);
  try {
    const c = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(timetableClasses)
        .values({ universityId: input.universityId, termCode: input.termCode, code: input.code, majorId: input.majorId, termNo: input.termNo })
        .returning();
      if (subjectIds.length) await tx.insert(timetableClassSubjects).values(subjectIds.map((subjectId, i) => ({ classId: row.id, subjectId, createdAt: new Date(Date.now() + i) })));
      return row;
    });
    await logActivity(actorId, 'create', 'timetable', c.id, `Thêm lớp ${c.code} kỳ ${c.termCode} (${subjectIds.length} môn)`);
    return (await classDtos([c]))[0];
  } catch (e) {
    if (unique(e)) throw ApiError.conflict(`Lớp ${input.code} đã có trong kỳ ${input.termCode}.`, { code: 'Mã lớp đã có trong kỳ này.' });
    throw e;
  }
}

export async function updateClass(actorId: string, classId: string, input: z.output<typeof timetableClassUpdateSchema>): Promise<TimetableClassDto> {
  const c = await classOf(classId);
  assertWritable(c.termCode, await termsFor(c.universityId));
  const current = (await db.select({ id: timetableClassSubjects.subjectId }).from(timetableClassSubjects).where(eq(timetableClassSubjects.classId, c.id))).map((r) => r.id);
  const nextIds = input.subjectIds ? [...new Set(input.subjectIds)] : current;
  const added = nextIds.filter((id) => !current.includes(id));
  const removed = current.filter((id) => !nextIds.includes(id));
  await checkSubjects(c.universityId, added);
  const code = input.code ?? c.code;
  try {
    await db.transaction(async (tx) => {
      if (removed.length) {
        // A subject taken off the class takes its sessions and exams in this class with it.
        await tx.delete(classSessions).where(ofClass(classSessions, c, removed));
        await tx.delete(examSessions).where(ofClass(examSessions, c, removed));
        await tx.delete(timetableClassSubjects).where(and(eq(timetableClassSubjects.classId, c.id), inArray(timetableClassSubjects.subjectId, removed)));
      }
      if (added.length) await tx.insert(timetableClassSubjects).values(added.map((subjectId, i) => ({ classId: c.id, subjectId, createdAt: new Date(Date.now() + i) }))).onConflictDoNothing();
      await tx
        .update(timetableClasses)
        .set({ code, ...(input.majorId !== undefined ? { majorId: input.majorId } : {}), ...(input.termNo !== undefined ? { termNo: input.termNo } : {}) })
        .where(eq(timetableClasses.id, c.id));
      if (code !== c.code) {
        const keep = nextIds.filter((id) => !removed.includes(id));
        await tx.update(classSessions).set({ classCode: code }).where(ofClass(classSessions, c, keep));
        await tx.update(examSessions).set({ classCode: code }).where(ofClass(examSessions, c, keep));
        // Learners who follow the old code move with it, unless another class still uses that code.
        const [other] = await tx
          .select({ id: timetableClasses.id })
          .from(timetableClasses)
          .where(and(eq(timetableClasses.code, c.code), ne(timetableClasses.id, c.id)))
          .limit(1);
        if (!other)
          await tx.execute(
            sql`update ${userClasses} set class_code = ${code} where class_code = ${c.code} and not exists (select 1 from ${userClasses} u2 where u2.user_id = ${userClasses.userId} and u2.class_code = ${code})`,
          );
      }
    });
  } catch (e) {
    if (unique(e)) throw ApiError.conflict(`Lớp ${code} đã có trong kỳ ${c.termCode}.`, { code: 'Mã lớp đã có trong kỳ này.' });
    throw e;
  }
  const parts = [code !== c.code && `đổi mã từ ${c.code}`, added.length && `thêm ${added.length} môn`, removed.length && `bỏ ${removed.length} môn`].filter(Boolean).join(', ');
  await logActivity(actorId, 'update', 'timetable', c.id, `Sửa lớp ${code} kỳ ${c.termCode}${parts ? `: ${parts}` : ''}`);
  return (await classDtos([await classOf(c.id)]))[0];
}

/** Removes the class with its sessions and exams in that term. */
export async function deleteClass(actorId: string, classId: string) {
  const c = await classOf(classId);
  const subjectIds = (await db.select({ id: timetableClassSubjects.subjectId }).from(timetableClassSubjects).where(eq(timetableClassSubjects.classId, c.id))).map((r) => r.id);
  await db.transaction(async (tx) => {
    await tx.delete(classSessions).where(ofClass(classSessions, c, subjectIds));
    await tx.delete(examSessions).where(ofClass(examSessions, c, subjectIds));
    await tx.delete(timetableClasses).where(eq(timetableClasses.id, c.id));
  });
  await logActivity(actorId, 'delete', 'timetable', c.id, `Xoá lớp ${c.code} kỳ ${c.termCode}`);
}

async function subjectInClass(c: ClassRow, subjectId: string) {
  const [row] = await db
    .select({ id: timetableClassSubjects.subjectId })
    .from(timetableClassSubjects)
    .where(and(eq(timetableClassSubjects.classId, c.id), eq(timetableClassSubjects.subjectId, subjectId)))
    .limit(1);
  if (!row) throw ApiError.badRequest(`Môn này chưa có trong lớp ${c.code}; thêm môn vào lớp trước.`);
}

export async function createClassSession(actorId: string, classId: string, input: z.output<typeof classSessionCreateSchema>) {
  const c = await classOf(classId);
  await subjectInClass(c, input.subjectId);
  checkClassRows(c, [{ date: input.date }], await termsFor(c.universityId));
  return createSession(actorId, input.subjectId, { ...input, classCode: c.code });
}

export async function createClassExam(actorId: string, classId: string, input: z.output<typeof classExamCreateSchema>) {
  const c = await classOf(classId);
  await subjectInClass(c, input.subjectId);
  checkClassRows(c, [{ date: input.date }], await termsFor(c.universityId));
  return createExam(actorId, input.subjectId, c.code, input);
}

/**
 * Saves a class's exam table: one paste, several subjects. "replace" drops the exams saved before for the
 * pasted subjects that are not in the table any more. One import record, so one undo.
 */
export async function importClassExams(actorId: string, classId: string, input: z.output<typeof classExamImportSchema>): Promise<TimetableImportResult> {
  const c = await classOf(classId);
  const terms = await termsFor(c.universityId);
  checkClassRows(c, input.rows, terms);
  const inClass = new Set((await db.select({ id: timetableClassSubjects.subjectId }).from(timetableClassSubjects).where(eq(timetableClassSubjects.classId, c.id))).map((r) => r.id));
  for (const [i, r] of input.rows.entries()) if (!inClass.has(r.subjectId)) throw ApiError.badRequest(`Dòng ${i + 1}: môn này chưa có trong lớp ${c.code}.`);
  const key = (subjectId: string, r: { date: string; start: number; form: string; examType: string }) => `${subjectId}|${examKey(r)}`;
  const rows = dedupe(input.rows, (r) => key(r.subjectId, r));
  const subjectIds = [...new Set(rows.map((r) => r.subjectId))];
  const result = await db.transaction(async (tx) => {
    const [imp] = await tx.insert(timetableImports).values({ kind: 'EXAMS', subjectId: subjectIds.length === 1 ? subjectIds[0] : null, actorId }).returning({ id: timetableImports.id });
    const existing = (await tx.select().from(examSessions).where(ofClass(examSessions, c, subjectIds))).map(fixExam);
    const byKey = new Map(existing.map((e) => [key(e.subjectId, { date: e.date, start: e.startMin, form: e.form, examType: e.examType }), e]));
    const previous: ExamRow[] = [];
    let removed = 0;
    if (input.mode === 'replace') {
      const keep = new Set(rows.map((r) => key(r.subjectId, r)));
      const gone = existing.filter((e) => !keep.has(key(e.subjectId, { date: e.date, start: e.startMin, form: e.form, examType: e.examType })));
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
      const v = examValues(r, r.subjectId, c.code, termForDate(r.date, terms), imp.id);
      const old = byKey.get(key(r.subjectId, r));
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
    return { batchId: imp.id, added: added.length, updated, unchanged, removed };
  });
  await logActivity(actorId, 'update', 'timetable', c.id, `Lịch thi lớp ${c.code} kỳ ${c.termCode}: thêm ${result.added}, cập nhật ${result.updated}${result.removed ? `, thay ${result.removed}` : ''}`);
  return result;
}

/**
 * The subject with this code at the school, created when missing. Curricula list alternatives by code only
 * (SE_GRA_ELE: EXE401, SEP490…), and a class studies one of them; a new one copies the subject it stands in for.
 */
export async function ensureSubject(actorId: string, input: z.output<typeof subjectEnsureSchema>) {
  const pick = { id: subjects.id, code: subjects.code, name: subjects.name, nameVi: subjects.nameVi };
  const [found] = await db
    .select(pick)
    .from(subjects)
    .where(and(eq(subjects.universityId, input.universityId), sql`lower(${subjects.code}) = lower(${input.code})`))
    .limit(1);
  if (found) return found;
  const [like] = input.likeSubjectId
    ? await db
        .select()
        .from(subjects)
        .where(and(eq(subjects.id, input.likeSubjectId), eq(subjects.universityId, input.universityId)))
        .limit(1)
    : [];
  const [row] = await db
    .insert(subjects)
    .values({
      universityId: input.universityId,
      code: input.code.toUpperCase(),
      name: like?.name ?? input.code.toUpperCase(),
      nameVi: like?.nameVi ?? input.code.toUpperCase(),
      credits: like?.credits ?? 3,
      facultyId: like?.facultyId ?? null,
    })
    .onConflictDoNothing()
    .returning(pick);
  if (!row) {
    const [again] = await db.select(pick).from(subjects).where(and(eq(subjects.universityId, input.universityId), eq(subjects.code, input.code.toUpperCase()))).limit(1);
    return again;
  }
  await logActivity(actorId, 'create', 'subject', row.id, `Thêm môn ${row.code}${like ? ` (thay thế cho ${like.code})` : ''} từ thời khoá biểu`);
  return row;
}

/* ─────────────────────────────── learners of a class ─────────────────────────────── */

const personCols = { id: users.id, name: users.name, email: users.email, avatarUrl: users.avatarUrl };

/** Learners of the class's school who follow it, with the subjects they take in it (null: all). */
export async function classMembers(classId: string): Promise<ClassMemberDto[]> {
  const c = await classOf(classId);
  const rows = await db
    .select({ ...personCols, subjectIds: userClasses.subjectIds, assignedBy: userClasses.assignedBy, at: userClasses.createdAt })
    .from(userClasses)
    .innerJoin(users, eq(users.id, userClasses.userId))
    .where(and(eq(userClasses.classCode, c.code), eq(users.universityId, c.universityId)))
    .orderBy(asc(users.name));
  return rows.map((r) => ({
    user: { id: r.id, name: r.name, email: r.email, avatarUrl: r.avatarUrl },
    subjectIds: r.subjectIds?.length ? r.subjectIds : null,
    byStaff: Boolean(r.assignedBy),
    since: r.at.toISOString(),
  }));
}

/** Puts a learner in the class, for all its subjects (null) or some; again to change the subjects. */
export async function setClassMember(actorId: string, classId: string, userId: string, subjectIds: string[] | null) {
  const c = await classOf(classId);
  const [u] = await db.select({ id: users.id, name: users.name, universityId: users.universityId }).from(users).where(eq(users.id, userId)).limit(1);
  if (!u) throw ApiError.notFound('Không tìm thấy tài khoản này.');
  if (u.universityId && u.universityId !== c.universityId) throw ApiError.badRequest(`${u.name} học trường khác, không thêm vào lớp ${c.code} được.`);
  if (subjectIds) {
    const inClass = new Set((await db.select({ id: timetableClassSubjects.subjectId }).from(timetableClassSubjects).where(eq(timetableClassSubjects.classId, c.id))).map((r) => r.id));
    if (!subjectIds.length) throw ApiError.badRequest('Chọn ít nhất một môn, hoặc chọn tất cả môn.');
    if (subjectIds.some((id) => !inClass.has(id))) throw ApiError.badRequest(`Có môn không thuộc lớp ${c.code}.`);
  }
  const ids = subjectIds ? [...new Set(subjectIds)] : null;
  await db
    .insert(userClasses)
    .values({ userId, classCode: c.code, subjectIds: ids, assignedBy: actorId })
    .onConflictDoUpdate({ target: [userClasses.userId, userClasses.classCode], set: { subjectIds: ids, assignedBy: actorId } });
  await logActivity(actorId, 'update', 'timetable', c.id, `Thêm ${u.name} vào lớp ${c.code}${ids ? ` (${ids.length} môn)` : ' (tất cả môn)'}`);
  return (await classMembers(classId)).find((m) => m.user.id === userId)!;
}

export async function removeClassMember(actorId: string, classId: string, userId: string) {
  const c = await classOf(classId);
  await db.delete(userClasses).where(and(eq(userClasses.userId, userId), eq(userClasses.classCode, c.code)));
  await logActivity(actorId, 'update', 'timetable', c.id, `Bỏ một sinh viên khỏi lớp ${c.code}`);
}

/** Accounts of the class's school (or with no school yet) matching a name or email, for "Thêm sinh viên". */
export async function findPeople(classId: string, q: string) {
  const c = await classOf(classId);
  const term = q.trim();
  if (term.length < 2) return [];
  const like = `%${term.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
  return db
    .select(personCols)
    .from(users)
    .where(and(or(eq(users.universityId, c.universityId), sql`${users.universityId} is null`), or(ilike(users.name, like), ilike(users.email, like))))
    .orderBy(asc(users.name))
    .limit(12);
}

/* ─────────────────────────────── exams by subject ─────────────────────────────── */

/** A term's exams set per subject (every class), with the subjects its classes study. */
export async function termExams(universityId: string, termCode: string): Promise<TermExamsDto> {
  const term = termCode.toUpperCase();
  const [terms, ranges, settings, links, rows] = await Promise.all([
    listTerms(universityId),
    termsFor(universityId),
    settingsFor(universityId),
    db
      .select({ id: subjects.id, code: subjects.code, name: subjects.name, nameVi: subjects.nameVi, cls: timetableClasses.code })
      .from(timetableClasses)
      .innerJoin(timetableClassSubjects, eq(timetableClassSubjects.classId, timetableClasses.id))
      .innerJoin(subjects, eq(subjects.id, timetableClassSubjects.subjectId))
      .where(and(eq(timetableClasses.universityId, universityId), eq(timetableClasses.termCode, term))),
    db
      .select()
      .from(examSessions)
      .innerJoin(subjects, eq(subjects.id, examSessions.subjectId))
      .where(and(eq(subjects.universityId, universityId), eq(examSessions.termCode, term), eq(examSessions.classCode, ALL_CLASSES)))
      .orderBy(asc(examSessions.date), asc(examSessions.startMin)),
  ]);
  const bySubject = new Map<string, { id: string; code: string; name: string; nameVi: string; classes: Set<string> }>();
  for (const l of links) {
    if (!bySubject.has(l.id)) bySubject.set(l.id, { id: l.id, code: l.code, name: l.name, nameVi: l.nameVi, classes: new Set() });
    bySubject.get(l.id)!.classes.add(l.cls);
  }
  for (const r of rows) if (!bySubject.has(r.subjects.id)) bySubject.set(r.subjects.id, { id: r.subjects.id, code: r.subjects.code, name: r.subjects.name, nameVi: r.subjects.nameVi, classes: new Set() });
  return {
    term: terms.find((t) => t.code === term) ?? { code: term, name: term, startsOn: null, endsOn: null, current: false, next: false, writable: false, classCount: 0 },
    subjects: [...bySubject.values()].map((x) => ({ ...x, classes: [...x.classes].sort() })).sort((a, b) => a.code.localeCompare(b.code)),
    exams: await examDtos(rows.map((r) => r.exam_sessions)),
    settings,
    terms: ranges,
    today: vnNow().date,
  };
}

/** Saves a term's exam table for whole subjects. "replace" drops earlier ones of the pasted subjects that are gone. */
export async function importTermExams(actorId: string, universityId: string, termCode: string, input: z.output<typeof termExamImportSchema>): Promise<TimetableImportResult> {
  const term = termCode.toUpperCase();
  const terms = await termsFor(universityId);
  assertWritable(term, terms);
  for (const [i, r] of input.rows.entries()) {
    const t = termForDate(r.date, terms);
    if (t !== term) throw ApiError.badRequest(`Dòng ${i + 1}: ngày thi thuộc kỳ ${t}, không thuộc kỳ ${term}.`);
  }
  await checkSubjects(universityId, [...new Set(input.rows.map((r) => r.subjectId))]);
  const key = (subjectId: string, r: { date: string; start: number; form: string; examType: string }) => `${subjectId}|${examKey(r)}`;
  const rows = dedupe(input.rows, (r) => key(r.subjectId, r));
  const subjectIds = [...new Set(rows.map((r) => r.subjectId))];
  const result = await db.transaction(async (tx) => {
    const [imp] = await tx.insert(timetableImports).values({ kind: 'EXAMS', subjectId: subjectIds.length === 1 ? subjectIds[0] : null, actorId }).returning({ id: timetableImports.id });
    const existing = (
      await tx
        .select()
        .from(examSessions)
        .where(and(eq(examSessions.classCode, ALL_CLASSES), eq(examSessions.termCode, term), inArray(examSessions.subjectId, subjectIds)))
    ).map(fixExam);
    const byKey = new Map(existing.map((e) => [key(e.subjectId, { date: e.date, start: e.startMin, form: e.form, examType: e.examType }), e]));
    const previous: ExamRow[] = [];
    let removed = 0;
    if (input.mode === 'replace') {
      const keep = new Set(rows.map((r) => key(r.subjectId, r)));
      const gone = existing.filter((e) => !keep.has(key(e.subjectId, { date: e.date, start: e.startMin, form: e.form, examType: e.examType })));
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
      const v = examValues(r, r.subjectId, ALL_CLASSES, term, imp.id);
      const old = byKey.get(key(r.subjectId, r));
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
    return { batchId: imp.id, added: added.length, updated, unchanged, removed };
  });
  await logActivity(actorId, 'update', 'timetable', universityId, `Lịch thi theo môn kỳ ${term}: thêm ${result.added}, cập nhật ${result.updated}${result.removed ? `, thay ${result.removed}` : ''}`);
  return result;
}

export async function createTermExam(actorId: string, universityId: string, termCode: string, input: z.output<typeof classExamCreateSchema>) {
  const term = termCode.toUpperCase();
  const terms = await termsFor(universityId);
  assertWritable(term, terms);
  if (termForDate(input.date, terms) !== term) throw ApiError.badRequest(`Ngày thi không thuộc kỳ ${term}.`);
  await checkSubjects(universityId, [input.subjectId]);
  return createExam(actorId, input.subjectId, ALL_CLASSES, input);
}
