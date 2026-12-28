import { and, asc, count, eq, gte, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import { API_DATASET_BY_ID, foldVi, type ApiDatasetId } from '@kaned/shared';
import { db } from '../../db/index.js';
import { faculties, lecturers, majorSubjects, majors, students, subjectPrerequisites, subjects, universities } from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';

/*
 * What /api/v1 reads. Every query here runs inside a READ ONLY transaction, so Postgres itself refuses any write:
 * nothing a caller sends can change Kaned's data. Rows go out with only the fields the key (and the request) asks
 * for, plus `id`.
 */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const readOnly = <T>(fn: (tx: Tx) => Promise<T>) => db.transaction(fn, { accessMode: 'read only' });

export interface Scope {
  /** Only these schools; empty = all. */
  universityIds: string[];
}

export interface ListQuery {
  page: number;
  pageSize: number;
  q?: string;
  universityCode?: string;
  updatedSince?: Date;
  sort: 'name' | 'updated';
  filters: Record<string, string | undefined>;
}

export interface Page<T> {
  rows: T[];
  total: number;
}

type Row = Record<string, unknown> & { id: string };

/** Keeps `id` and the chosen fields, in the order the data set lists them. */
export function project(dataset: ApiDatasetId, row: Row, fields: string[]): Row {
  const keep = new Set(fields);
  const out: Row = { id: row.id };
  for (const f of API_DATASET_BY_ID[dataset].fields) if (keep.has(f.key)) out[f.key] = row[f.key] ?? null;
  return out;
}

const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const school = (u: { id: string; code: string; nameVi: string } | null) => (u ? { id: u.id, code: u.code, name: u.nameVi } : null);

function schoolFilter(column: SQL | typeof universities.id, scope: Scope, code: string | undefined, codeColumn: typeof universities.code) {
  const parts: SQL[] = [];
  if (scope.universityIds.length) parts.push(inArray(column as typeof universities.id, scope.universityIds));
  if (code) parts.push(sql`upper(${codeColumn}) = ${code.toUpperCase()}`);
  return parts;
}

async function paged<T>(tx: Tx, total: Promise<Array<{ n: number }>>, rows: Promise<T[]>): Promise<Page<T>> {
  const [[t], r] = await Promise.all([total, rows]);
  return { rows: r, total: t?.n ?? 0 };
}

/* ── Trường học ── */

export function listUniversities(scope: Scope, q: ListQuery) {
  return readOnly(async (tx) => {
    const where = and(
      ...schoolFilter(universities.id, scope, q.universityCode ?? q.filters.code, universities.code),
      q.q ? or(ilike(universities.nameVi, like(q.q)), ilike(universities.name, like(q.q)), ilike(universities.code, like(q.q))) : undefined,
      q.updatedSince ? gte(universities.updatedAt, q.updatedSince) : undefined,
    );
    const order = q.sort === 'updated' ? [asc(universities.updatedAt), asc(universities.id)] : [asc(universities.code), asc(universities.id)];
    const page = await paged(
      tx,
      tx.select({ n: count() }).from(universities).where(where),
      tx.select().from(universities).where(where).orderBy(...order).limit(q.pageSize).offset((q.page - 1) * q.pageSize),
    );
    return { ...page, rows: page.rows.map(universityRow) };
  });
}

function universityRow(u: typeof universities.$inferSelect): Row {
  return {
    id: u.id,
    code: u.code,
    name: u.name,
    nameVi: u.nameVi,
    city: u.city,
    region: u.region,
    kind: u.kind,
    foundedYear: u.foundedYear,
    website: u.website,
    logoUrl: u.logoUrl,
    description: u.description,
    updatedAt: iso(u.updatedAt),
  };
}

export function getUniversity(scope: Scope, id: string) {
  return readOnly(async (tx) => {
    const [u] = await tx
      .select()
      .from(universities)
      .where(and(eq(universities.id, id), ...schoolFilter(universities.id, scope, undefined, universities.code)))
      .limit(1);
    if (!u) throw ApiError.notFound('Không tìm thấy trường.');
    return universityRow(u);
  });
}

/* ── Ngành ── */

const majorSelect = {
  major: majors,
  faculty: { id: faculties.id, code: faculties.code, nameVi: faculties.nameVi },
  university: { id: universities.id, code: universities.code, nameVi: universities.nameVi },
};
type MajorJoin = { major: typeof majors.$inferSelect; faculty: { id: string; code: string; nameVi: string }; university: { id: string; code: string; nameVi: string } };

function majorRow(r: MajorJoin): Row {
  return {
    id: r.major.id,
    code: r.major.code,
    name: r.major.name,
    nameVi: r.major.nameVi,
    totalCredits: r.major.totalCredits,
    termCount: r.major.termCount,
    passMark: r.major.passMark,
    faculty: { id: r.faculty.id, code: r.faculty.code, name: r.faculty.nameVi },
    university: school(r.university),
  };
}

export function listMajors(scope: Scope, q: ListQuery) {
  if (q.updatedSince || q.sort === 'updated') throw ApiError.badRequest('Ngành không có thời điểm cập nhật: bỏ updatedSince và sort=updated.');
  return readOnly(async (tx) => {
    const where = and(
      ...schoolFilter(universities.id, scope, q.universityCode, universities.code),
      q.filters.code ? sql`upper(${majors.code}) = ${q.filters.code.toUpperCase()}` : undefined,
      q.q ? or(ilike(majors.nameVi, like(q.q)), ilike(majors.name, like(q.q)), ilike(majors.code, like(q.q))) : undefined,
    );
    const base = () => tx.select(majorSelect).from(majors).innerJoin(faculties, eq(faculties.id, majors.facultyId)).innerJoin(universities, eq(universities.id, faculties.universityId));
    const page = await paged(
      tx,
      tx.select({ n: count() }).from(majors).innerJoin(faculties, eq(faculties.id, majors.facultyId)).innerJoin(universities, eq(universities.id, faculties.universityId)).where(where),
      base().where(where).orderBy(asc(universities.code), asc(majors.code), asc(majors.id)).limit(q.pageSize).offset((q.page - 1) * q.pageSize),
    );
    return { ...page, rows: (page.rows as MajorJoin[]).map(majorRow) };
  });
}

export function getMajor(scope: Scope, id: string) {
  return readOnly(async (tx) => {
    const [r] = await tx
      .select(majorSelect)
      .from(majors)
      .innerJoin(faculties, eq(faculties.id, majors.facultyId))
      .innerJoin(universities, eq(universities.id, faculties.universityId))
      .where(and(eq(majors.id, id), ...schoolFilter(universities.id, scope, undefined, universities.code)))
      .limit(1);
    if (!r) throw ApiError.notFound('Không tìm thấy ngành.');
    return majorRow(r as MajorJoin);
  });
}

/* ── Môn học ── */

type SubjectJoin = {
  subject: typeof subjects.$inferSelect;
  faculty: { id: string; code: string; nameVi: string } | null;
  university: { id: string; code: string; nameVi: string };
};
const subjectSelect = {
  subject: subjects,
  faculty: { id: faculties.id, code: faculties.code, nameVi: faculties.nameVi },
  university: { id: universities.id, code: universities.code, nameVi: universities.nameVi },
};

async function prerequisitesOf(tx: Tx, ids: string[]) {
  const out = new Map<string, Array<{ code: string; name: string; type: string; minScore: number | null }>>();
  if (!ids.length) return out;
  const rows = await tx
    .select({ subjectId: subjectPrerequisites.subjectId, code: subjects.code, name: subjects.nameVi, type: subjectPrerequisites.type, minScore: subjectPrerequisites.minScore })
    .from(subjectPrerequisites)
    .innerJoin(subjects, eq(subjects.id, subjectPrerequisites.requiresId))
    .where(inArray(subjectPrerequisites.subjectId, ids))
    .orderBy(asc(subjects.code));
  for (const r of rows) {
    const list = out.get(r.subjectId) ?? [];
    list.push({ code: r.code, name: r.name, type: r.type, minScore: r.minScore });
    out.set(r.subjectId, list);
  }
  return out;
}

function subjectRow(r: SubjectJoin, prereq: Map<string, unknown[]>): Row {
  const s = r.subject;
  return {
    id: s.id,
    code: s.code,
    name: s.name,
    nameVi: s.nameVi,
    credits: s.credits,
    description: s.description,
    topics: s.topics,
    outcomes: s.outcomes,
    typicalYear: s.typicalYear,
    typicalSemester: s.typicalSemester,
    difficulty: s.difficulty,
    prerequisites: prereq.get(s.id) ?? [],
    faculty: r.faculty?.id ? { id: r.faculty.id, code: r.faculty.code, name: r.faculty.nameVi } : null,
    university: school(r.university),
    updatedAt: iso(s.updatedAt),
  };
}

export function listSubjects(scope: Scope, q: ListQuery, fields: string[]) {
  return readOnly(async (tx) => {
    const where = and(
      ...schoolFilter(universities.id, scope, q.universityCode, universities.code),
      q.filters.code ? sql`upper(${subjects.code}) = ${q.filters.code.toUpperCase()}` : undefined,
      q.q ? or(ilike(subjects.nameVi, like(q.q)), ilike(subjects.name, like(q.q)), ilike(subjects.code, like(q.q))) : undefined,
      q.updatedSince ? gte(subjects.updatedAt, q.updatedSince) : undefined,
    );
    const order = q.sort === 'updated' ? [asc(subjects.updatedAt), asc(subjects.id)] : [asc(universities.code), asc(subjects.code), asc(subjects.id)];
    const page = await paged(
      tx,
      tx.select({ n: count() }).from(subjects).innerJoin(universities, eq(universities.id, subjects.universityId)).where(where),
      tx
        .select(subjectSelect)
        .from(subjects)
        .innerJoin(universities, eq(universities.id, subjects.universityId))
        .leftJoin(faculties, eq(faculties.id, subjects.facultyId))
        .where(where)
        .orderBy(...order)
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
    );
    const prereq = fields.includes('prerequisites') ? await prerequisitesOf(tx, page.rows.map((r) => r.subject.id)) : new Map();
    return { ...page, rows: (page.rows as SubjectJoin[]).map((r) => subjectRow(r, prereq)) };
  });
}

export function getSubject(scope: Scope, id: string) {
  return readOnly(async (tx) => {
    const [r] = await tx
      .select(subjectSelect)
      .from(subjects)
      .innerJoin(universities, eq(universities.id, subjects.universityId))
      .leftJoin(faculties, eq(faculties.id, subjects.facultyId))
      .where(and(eq(subjects.id, id), ...schoolFilter(universities.id, scope, undefined, universities.code)))
      .limit(1);
    if (!r) throw ApiError.notFound('Không tìm thấy môn học.');
    return subjectRow(r as SubjectJoin, await prerequisitesOf(tx, [id]));
  });
}

/** The subjects of a major's programme, by term. */
export function curriculum(scope: Scope, majorId: string) {
  return readOnly(async (tx) => {
    const [m] = await tx
      .select({ id: majors.id })
      .from(majors)
      .innerJoin(faculties, eq(faculties.id, majors.facultyId))
      .innerJoin(universities, eq(universities.id, faculties.universityId))
      .where(and(eq(majors.id, majorId), ...schoolFilter(universities.id, scope, undefined, universities.code)))
      .limit(1);
    if (!m) throw ApiError.notFound('Không tìm thấy ngành.');
    const rows = await tx
      .select({ ...subjectSelect, termNo: majorSubjects.termNo, isRequired: majorSubjects.isRequired, outside: majorSubjects.outside, choiceGroup: majorSubjects.choiceGroup })
      .from(majorSubjects)
      .innerJoin(subjects, eq(subjects.id, majorSubjects.subjectId))
      .innerJoin(universities, eq(universities.id, subjects.universityId))
      .leftJoin(faculties, eq(faculties.id, subjects.facultyId))
      .where(eq(majorSubjects.majorId, majorId))
      .orderBy(sql`${majorSubjects.termNo} asc nulls last`, asc(subjects.code));
    const prereq = await prerequisitesOf(tx, rows.map((r) => r.subject.id));
    return rows.map((r) => ({ termNo: r.termNo, isRequired: r.isRequired, outside: r.outside, choiceGroup: r.choiceGroup, subject: subjectRow(r as SubjectJoin, prereq) }));
  });
}

/* ── Sinh viên (dữ liệu cá nhân) ── */

/** Blacklisted records never leave Kaned: every student query starts from this. */
const NOT_BLACKLISTED = eq(students.blacklisted, false);

type StudentJoin = { student: typeof students.$inferSelect; university: { id: string; code: string; nameVi: string } | null };
const studentSelect = { student: students, university: { id: universities.id, code: universities.code, nameVi: universities.nameVi } };

function studentRow(r: StudentJoin): Row {
  const s = r.student;
  // Deliberately absent: note (internal), blacklisted, blacklistReason, blacklistedAt, blacklistedBy, search.
  return {
    id: s.id,
    fullName: s.fullName,
    studentCode: s.studentCode,
    email: s.email,
    phone: s.phone,
    gender: s.gender,
    birthDate: s.birthDate,
    hometown: s.hometown,
    studyStatus: s.studyStatus,
    term: s.term,
    links: s.links ?? [],
    university: school(r.university?.id ? r.university : null),
    createdAt: iso(s.createdAt),
    updatedAt: iso(s.updatedAt),
  };
}

function studentScope(scope: Scope, universityCode?: string) {
  const parts: SQL[] = [];
  if (scope.universityIds.length) parts.push(inArray(students.universityId, scope.universityIds));
  if (universityCode) parts.push(sql`upper(${universities.code}) = ${universityCode.toUpperCase()}`);
  return parts;
}

export function listStudents(scope: Scope, q: ListQuery) {
  return readOnly(async (tx) => {
    const where = and(
      NOT_BLACKLISTED,
      ...studentScope(scope, q.universityCode),
      q.filters.studentCode ? eq(students.studentCode, q.filters.studentCode.toUpperCase()) : undefined,
      q.filters.studyStatus ? eq(students.studyStatus, q.filters.studyStatus.toUpperCase()) : undefined,
      q.q ? ilike(students.search, like(foldVi(q.q))) : undefined,
      q.updatedSince ? gte(students.updatedAt, q.updatedSince) : undefined,
    );
    const order = q.sort === 'updated' ? [asc(students.updatedAt), asc(students.id)] : [asc(students.fullName), asc(students.id)];
    const page = await paged(
      tx,
      tx.select({ n: count() }).from(students).leftJoin(universities, eq(universities.id, students.universityId)).where(where),
      tx
        .select(studentSelect)
        .from(students)
        .leftJoin(universities, eq(universities.id, students.universityId))
        .where(where)
        .orderBy(...order)
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
    );
    return { ...page, rows: (page.rows as StudentJoin[]).map(studentRow) };
  });
}

export function getStudent(scope: Scope, id: string) {
  return readOnly(async (tx) => {
    const [r] = await tx
      .select(studentSelect)
      .from(students)
      .leftJoin(universities, eq(universities.id, students.universityId))
      .where(and(eq(students.id, id), NOT_BLACKLISTED, ...studentScope(scope)))
      .limit(1);
    // A blacklisted record answers exactly like one that does not exist.
    if (!r) throw ApiError.notFound('Không tìm thấy sinh viên.');
    return studentRow(r as StudentJoin);
  });
}

/* ── Giảng viên & cán bộ (dữ liệu cá nhân) ── */

type LecturerJoin = { lecturer: typeof lecturers.$inferSelect; university: { id: string; code: string; nameVi: string } };
const lecturerSelect = { lecturer: lecturers, university: { id: universities.id, code: universities.code, nameVi: universities.nameVi } };

function lecturerRow(r: LecturerJoin): Row {
  const l = r.lecturer;
  return {
    id: l.id,
    code: l.code,
    kind: l.kind,
    fullName: l.fullName,
    department: l.department,
    email: l.email,
    phone: l.phone,
    gender: l.gender,
    birthDate: l.birthDate,
    description: l.description,
    links: l.links ?? [],
    university: school(r.university),
    updatedAt: iso(l.updatedAt),
  };
}

export function listLecturers(scope: Scope, q: ListQuery) {
  return readOnly(async (tx) => {
    const where = and(
      ...schoolFilter(universities.id, scope, q.universityCode, universities.code),
      q.filters.code ? sql`upper(${lecturers.code}) = ${q.filters.code.toUpperCase()}` : undefined,
      q.filters.kind ? eq(lecturers.kind, q.filters.kind.toUpperCase()) : undefined,
      q.q ? ilike(lecturers.search, like(foldVi(q.q))) : undefined,
      q.updatedSince ? gte(lecturers.updatedAt, q.updatedSince) : undefined,
    );
    const order = q.sort === 'updated' ? [asc(lecturers.updatedAt), asc(lecturers.id)] : [asc(lecturers.fullName), asc(lecturers.id)];
    const page = await paged(
      tx,
      tx.select({ n: count() }).from(lecturers).innerJoin(universities, eq(universities.id, lecturers.universityId)).where(where),
      tx
        .select(lecturerSelect)
        .from(lecturers)
        .innerJoin(universities, eq(universities.id, lecturers.universityId))
        .where(where)
        .orderBy(...order)
        .limit(q.pageSize)
        .offset((q.page - 1) * q.pageSize),
    );
    return { ...page, rows: (page.rows as LecturerJoin[]).map(lecturerRow) };
  });
}

export function getLecturer(scope: Scope, id: string) {
  return readOnly(async (tx) => {
    const [r] = await tx
      .select(lecturerSelect)
      .from(lecturers)
      .innerJoin(universities, eq(universities.id, lecturers.universityId))
      .where(and(eq(lecturers.id, id), ...schoolFilter(universities.id, scope, undefined, universities.code)))
      .limit(1);
    if (!r) throw ApiError.notFound('Không tìm thấy giảng viên / cán bộ.');
    return lecturerRow(r as LecturerJoin);
  });
}
