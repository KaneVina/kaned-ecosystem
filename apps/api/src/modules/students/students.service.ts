import { and, asc, count, desc, eq, ilike, inArray, isNotNull, or, sql, type SQL } from 'drizzle-orm';
import {
  STUDY_STATUSES,
  foldVi,
  studentBlacklistSchema,
  studentInputSchema,
  type Paginated,
  type StudentBlacklistInput,
  type StudentCodeHitDto,
  type StudentImportResult,
  type StudentDto,
  type StudentInput,
  type StudentQuery,
  type StudentStatsDto,
  type StudyStatus,
} from '@kaned/shared';
import { db } from '../../db/index.js';
import { students, universities, users } from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';
import { logActivity } from '../../lib/activity.js';

/** Hồ sơ sinh viên: admins only (the routes check the role). */

type Row = typeof students.$inferSelect & {
  university: { id: string; code: string; nameVi: string; color: string } | null;
  blacklister: { id: string; name: string } | null;
};
type Account = StudentDto['accounts'][number];
type Extras = Pick<StudentDto, 'accounts' | 'sameEmail'>;
const NONE: Extras = { accounts: [], sameEmail: [] };

const withRefs = {
  university: { columns: { id: true, code: true, nameVi: true, color: true } },
  blacklister: { columns: { id: true, name: true } },
} as const;

const searchText = (v: { fullName: string; studentCode: string | null; email: string | null; phone: string | null }) =>
  foldVi([v.fullName, v.studentCode, v.email, v.phone?.replace(/\D/g, '')].filter(Boolean).join(' '));

function toDto(r: Row, x: Extras = NONE): StudentDto {
  const first = x.accounts[0];
  return {
    id: r.id,
    fullName: r.fullName,
    studentCode: r.studentCode,
    university: r.university,
    email: r.email,
    phone: r.phone,
    gender: (r.gender as StudentDto['gender']) ?? null,
    birthDate: r.birthDate,
    hometown: r.hometown,
    links: r.links ?? [],
    studyStatus: (r.studyStatus as StudyStatus | null) ?? null,
    term: r.term,
    note: r.note,
    blacklisted: r.blacklisted,
    blacklistReason: r.blacklistReason,
    blacklistedAt: r.blacklistedAt?.toISOString() ?? null,
    blacklistedBy: r.blacklister,
    account: first ? { id: first.id, name: first.name, email: first.email, avatarUrl: first.avatarUrl } : null,
    accounts: x.accounts,
    sameEmail: x.sameEmail,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

/**
 * Which account belongs to which record (sid, uid): same email, same second email, or same student code at the same
 * school. Three plain equality joins, so the database can hash them however long the lists get.
 */
const LINKS = sql`(
  select s.id as sid, u.id as uid from students s join users u on lower(u.email) = lower(s.email) where s.email <> ''
  union
  select s.id, u.id from students s join users u on lower(u.secondary_email) = lower(s.email) where s.email <> ''
  union
  select s.id, u.id from students s join users u on upper(u.student_code) = s.student_code and (s.university_id is null or u.university_id = s.university_id) where s.student_code <> ''
)`;
const HAS_ACCOUNT = sql`select l.sid from ${LINKS} l`;
const MULTI_ACCOUNT = sql`select l.sid from ${LINKS} l group by l.sid having count(*) > 1`;
const SHARED_EMAIL = sql`select lower(e.email) from students e where e.email <> '' group by 1 having count(*) > 1`;

const VIA_ORDER = { email: 0, code: 1, secondary: 2 } as const;

/** The Kaned accounts tied to these records, and the other records with the same email. */
async function extrasFor(rows: Row[]): Promise<Map<string, Extras>> {
  const out = new Map<string, Extras>();
  const emails = [...new Set(rows.map((r) => r.email?.toLowerCase()).filter((v): v is string => Boolean(v)))];
  const codes = [...new Set(rows.map((r) => r.studentCode).filter((v): v is string => Boolean(v)))];
  if (!emails.length && !codes.length) return out;
  const [found, twins] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, email: users.email, secondaryEmail: users.secondaryEmail, avatarUrl: users.avatarUrl, studentCode: users.studentCode, universityId: users.universityId })
      .from(users)
      .where(
        or(
          emails.length ? inArray(sql`lower(${users.email})`, emails) : undefined,
          emails.length ? inArray(sql`lower(${users.secondaryEmail})`, emails) : undefined,
          codes.length ? and(isNotNull(users.studentCode), inArray(sql`upper(${users.studentCode})`, codes)) : undefined,
        ),
      )
      .limit(1000),
    emails.length
      ? db
          .select({ id: students.id, fullName: students.fullName, studentCode: students.studentCode, email: students.email })
          .from(students)
          .where(inArray(sql`lower(${students.email})`, emails))
          .orderBy(asc(students.fullName))
          .limit(1000)
      : [],
  ]);
  for (const r of rows) {
    const mail = r.email?.toLowerCase();
    const accounts: Account[] = [];
    for (const u of found) {
      const via =
        mail && u.email.toLowerCase() === mail
          ? 'email'
          : r.studentCode && u.studentCode?.toUpperCase() === r.studentCode && (!r.universityId || u.universityId === r.universityId)
            ? 'code'
            : mail && u.secondaryEmail?.toLowerCase() === mail
              ? 'secondary'
              : null;
      if (via) accounts.push({ id: u.id, name: u.name, email: u.email, avatarUrl: u.avatarUrl, via });
    }
    accounts.sort((a, b) => VIA_ORDER[a.via] - VIA_ORDER[b.via]);
    const sameEmail = mail ? twins.filter((t) => t.id !== r.id && t.email?.toLowerCase() === mail).map((t) => ({ id: t.id, fullName: t.fullName, studentCode: t.studentCode })) : [];
    if (accounts.length || sameEmail.length) out.set(r.id, { accounts, sameEmail });
  }
  return out;
}

function filters(q: StudentQuery): SQL | undefined {
  const where: SQL[] = [];
  if (q.universityId) where.push(eq(students.universityId, q.universityId));
  if (q.status) where.push(eq(students.studyStatus, q.status));
  if (q.list === 'only') where.push(eq(students.blacklisted, true));
  if (q.list === 'clean') where.push(eq(students.blacklisted, false));
  if (q.gender) where.push(eq(students.gender, q.gender));
  if (q.missing === 'school') where.push(sql`${students.universityId} is null`);
  if (q.missing === 'email') where.push(sql`coalesce(${students.email}, '') = ''`);
  if (q.missing === 'phone') where.push(sql`coalesce(${students.phone}, '') = ''`);
  if (q.account === 'has') where.push(sql`${students.id} in (${HAS_ACCOUNT})`);
  if (q.account === 'none') where.push(sql`${students.id} not in (${HAS_ACCOUNT})`);
  if (q.account === 'multi') where.push(sql`${students.id} in (${MULTI_ACCOUNT})`);
  if (q.account === 'shared') where.push(sql`lower(${students.email}) in (${SHARED_EMAIL})`);
  if (q.cohort) where.push(sql`${students.studentCode} ~ ${`^[A-Z]{2}${q.cohort}[0-9]`}`);
  // Every word must appear somewhere: "an ce18" finds Nguyễn Văn An (CE181515).
  for (const word of foldVi(q.q ?? '').split(/\s+/).filter(Boolean).slice(0, 6)) {
    where.push(ilike(students.search, `%${word.replace(/[%_\\]/g, '\\$&')}%`));
  }
  return where.length ? and(...where) : undefined;
}

export async function listStudents(q: StudentQuery & { page: number; pageSize: number }): Promise<Paginated<StudentDto>> {
  const cond = filters(q);
  const [{ total }] = await db.select({ total: count() }).from(students).where(cond);
  const rows = (await db.query.students.findMany({
    where: cond,
    with: withRefs,
    // The blacklist first when it is shown with everyone else, then by name; records sharing an email stay side by side.
    orderBy: q.account === 'shared' ? [asc(sql`lower(${students.email})`), asc(students.fullName)] : [desc(students.blacklisted), asc(students.fullName)],
    limit: q.pageSize,
    offset: (q.page - 1) * q.pageSize,
  })) as Row[];
  const extras = await extrasFor(rows);
  return {
    items: rows.map((r) => toDto(r, extras.get(r.id))),
    total,
    page: q.page,
    pageSize: q.pageSize,
    totalPages: Math.max(1, Math.ceil(total / q.pageSize)),
  };
}

export async function studentStats(universityId?: string): Promise<StudentStatsDto> {
  const scope = universityId ? eq(students.universityId, universityId) : undefined;
  const [all, byStatus, linked, cohorts] = await Promise.all([
    db
      .select({ total: count(), blacklisted: sql<number>`count(*) filter (where ${students.blacklisted})` })
      .from(students)
      .where(scope),
    db.select({ status: students.studyStatus, n: count() }).from(students).where(scope).groupBy(students.studyStatus),
    db
      .select({
        withAccount: sql<number>`count(*) filter (where ${students.id} in (${HAS_ACCOUNT}))`,
        multi: sql<number>`count(*) filter (where ${students.id} in (${MULTI_ACCOUNT}))`,
        shared: sql<number>`count(*) filter (where lower(${students.email}) in (${SHARED_EMAIL}))`,
      })
      .from(students)
      .where(scope),
    db
      .select({ cohort: sql<string>`substring(${students.studentCode} from 3 for 2)`, n: count() })
      .from(students)
      .where(and(scope, sql`${students.studentCode} ~ '^[A-Z]{2}[0-9]{3}'`))
      .groupBy(sql`1`)
      .orderBy(sql`1 desc`),
  ]);
  const counts = Object.fromEntries(STUDY_STATUSES.map((s) => [s, 0])) as Record<StudyStatus, number>;
  for (const r of byStatus) if (r.status && r.status in counts) counts[r.status as StudyStatus] = Number(r.n);
  return { total: Number(all[0]?.total ?? 0), byStatus: counts, blacklisted: Number(all[0]?.blacklisted ?? 0), withAccount: Number(linked[0]?.withAccount ?? 0), multiAccount: Number(linked[0]?.multi ?? 0), sharedEmail: Number(linked[0]?.shared ?? 0), cohorts: cohorts.map((c) => ({ cohort: c.cohort, n: Number(c.n) })) };
}

async function findRow(id: string): Promise<Row> {
  const row = await db.query.students.findFirst({ where: eq(students.id, id), with: withRefs });
  if (!row) throw ApiError.notFound('Không tìm thấy sinh viên này.');
  return row as Row;
}

export async function getStudent(id: string): Promise<StudentDto> {
  const row = await findRow(id);
  return toDto(row, (await extrasFor([row])).get(row.id));
}

async function assertUniversity(id: string | null) {
  if (!id) return;
  const u = await db.query.universities.findFirst({ where: eq(universities.id, id), columns: { id: true } });
  if (!u) throw ApiError.badRequest('Trường không tồn tại.', { universityId: 'Chọn lại trường.' });
}

/** Records holding these codes (upper case). */
export async function findCodes(codes: string[]): Promise<StudentCodeHitDto[]> {
  const list = [...new Set(codes.map((c) => c.replace(/\s+/g, '').toUpperCase()).filter(Boolean))];
  if (!list.length) return [];
  const rows = await db.select({ studentCode: students.studentCode, id: students.id, fullName: students.fullName }).from(students).where(inArray(students.studentCode, list));
  return rows.map((r) => ({ studentCode: r.studentCode!, id: r.id, fullName: r.fullName }));
}

/** A student code belongs to one record only, at any school. */
async function assertCodeFree(code: string | null, exceptId?: string) {
  if (!code) return;
  const [hit] = (await findCodes([code])).filter((h) => h.id !== exceptId);
  if (hit) throw ApiError.conflict(`MSSV ${code} đã có hồ sơ: ${hit.fullName}.`, { studentCode: `MSSV này đã có hồ sơ: ${hit.fullName}.` });
}
const duplicate = (code: string) => ApiError.conflict(`MSSV ${code} đã có hồ sơ.`, { studentCode: 'MSSV này đã có hồ sơ.' });
const isUniqueViolation = (e: unknown) => String((e as { code?: string })?.code) === '23505';
const label = (v: { fullName: string; studentCode: string | null }) => (v.studentCode ? `${v.fullName} (${v.studentCode})` : v.fullName);

export async function createStudent(actorId: string, input: StudentInput): Promise<StudentDto> {
  const v = studentInputSchema.parse(input);
  await assertUniversity(v.universityId);
  await assertCodeFree(v.studentCode);
  try {
    const [row] = await db
      .insert(students)
      .values({ ...v, search: searchText(v) })
      .returning({ id: students.id });
    await logActivity(actorId, 'create', 'student', row!.id, `Thêm sinh viên ${label(v)}`);
    return getStudent(row!.id);
  } catch (e) {
    if (isUniqueViolation(e)) throw duplicate(v.studentCode ?? '');
    throw e;
  }
}

export async function updateStudent(actorId: string, id: string, input: StudentInput): Promise<StudentDto> {
  await findRow(id);
  const v = studentInputSchema.parse(input);
  await assertUniversity(v.universityId);
  await assertCodeFree(v.studentCode, id);
  try {
    await db
      .update(students)
      .set({ ...v, search: searchText(v), updatedAt: new Date() })
      .where(eq(students.id, id));
  } catch (e) {
    if (isUniqueViolation(e)) throw duplicate(v.studentCode ?? '');
    throw e;
  }
  await logActivity(actorId, 'update', 'student', id, `Sửa hồ sơ sinh viên ${label(v)}`);
  return getStudent(id);
}

export async function setBlacklist(actorId: string, id: string, input: StudentBlacklistInput): Promise<StudentDto> {
  const before = await findRow(id);
  const v = studentBlacklistSchema.parse(input);
  await db
    .update(students)
    .set(
      v.blacklisted
        ? { blacklisted: true, blacklistReason: v.reason, blacklistedAt: before.blacklisted ? before.blacklistedAt : new Date(), blacklistedBy: before.blacklisted ? before.blacklistedBy : actorId, updatedAt: new Date() }
        : { blacklisted: false, blacklistReason: null, blacklistedAt: null, blacklistedBy: null, updatedAt: new Date() },
    )
    .where(eq(students.id, id));
  // The reason stays on the record only: the change log is read by moderators too.
  await logActivity(actorId, 'update', 'student', id, `${v.blacklisted ? (before.blacklisted ? 'Sửa lý do blacklist' : 'Đưa vào blacklist') : 'Gỡ khỏi blacklist'}: ${label(before)}`);
  return getStudent(id);
}

export async function deleteStudent(actorId: string, id: string) {
  const row = await findRow(id);
  await db.delete(students).where(eq(students.id, id));
  await logActivity(actorId, 'delete', 'student', id, `Xoá hồ sơ sinh viên ${label(row)}`);
}

/**
 * Many students at once (pasted). A code that already has a record, or repeats in the list, is left out and
 * reported; the rest are added. The unique index settles a race with another admin the same way.
 */
export async function importStudents(actorId: string, rows: StudentInput[]): Promise<StudentImportResult> {
  const parsed = rows.map((r) => studentInputSchema.parse(r));
  const schools = [...new Set(parsed.map((r) => r.universityId).filter((v): v is string => Boolean(v)))];
  if (schools.length) {
    const known = new Set((await db.select({ id: universities.id }).from(universities).where(inArray(universities.id, schools))).map((u) => u.id));
    for (const r of parsed) if (r.universityId && !known.has(r.universityId)) r.universityId = null;
  }
  const codes = parsed.map((r) => r.studentCode).filter((c): c is string => Boolean(c));
  const existingRows = codes.length ? await db.select().from(students).where(inArray(students.studentCode, [...new Set(codes)])) : [];
  const existing = new Map(existingRows.map((r) => [r.studentCode!, r]));
  const skipped: StudentImportResult['skipped'] = [];
  const filled: StudentImportResult['filled'] = [];
  const fresh: typeof parsed = [];
  const seen = new Set<string>();
  const FILL = { email: 'email', phone: 'số điện thoại', birthDate: 'ngày sinh', hometown: 'quê quán', gender: 'giới tính', universityId: 'trường', studyStatus: 'tình trạng', term: 'kỳ', note: 'thông tin thêm' } as const;
  for (const r of parsed) {
    const code = r.studentCode;
    if (code && seen.has(code)) {
      skipped.push({ studentCode: code, fullName: r.fullName, existing: 'dòng trước trong danh sách dán' });
      continue;
    }
    if (code) seen.add(code);
    const old = code ? existing.get(code) : undefined;
    if (!old) {
      fresh.push(r);
      continue;
    }
    // Already on file: only its empty fields take the pasted values; nothing it has is overwritten.
    const patch: Record<string, unknown> = {};
    const fields: string[] = [];
    if (!old.links?.length && r.links.length) {
      patch.links = r.links;
      fields.push('liên kết');
    }
    for (const k of Object.keys(FILL) as Array<keyof typeof FILL>) {
      if ((old[k] === null || old[k] === '') && r[k] !== null && r[k] !== undefined) {
        patch[k] = r[k];
        fields.push(FILL[k]);
      }
    }
    if (!fields.length) {
      skipped.push({ studentCode: code!, fullName: r.fullName, existing: old.fullName });
      continue;
    }
    const next = { ...old, ...patch } as typeof old;
    await db
      .update(students)
      .set({ ...patch, search: searchText(next), updatedAt: new Date() })
      .where(eq(students.id, old.id));
    filled.push({ studentCode: code!, fullName: old.fullName, fields });
  }
  let created = 0;
  for (let i = 0; i < fresh.length; i += 200) {
    const part = fresh.slice(i, i + 200);
    const got = await db
      .insert(students)
      .values(part.map((v) => ({ ...v, search: searchText(v) })))
      .onConflictDoNothing()
      .returning({ studentCode: students.studentCode });
    created += got.length;
    const inserted = new Set(got.map((g) => g.studentCode));
    for (const r of part) if (r.studentCode && !inserted.has(r.studentCode)) skipped.push({ studentCode: r.studentCode, fullName: r.fullName, existing: 'vừa được thêm ở nơi khác' });
  }
  await logActivity(actorId, 'create', 'student', null, `Nhập ${created} sinh viên từ danh sách dán${filled.length ? `, bổ sung ${filled.length} hồ sơ có sẵn` : ''}${skipped.length ? `, bỏ ${skipped.length} MSSV trùng` : ''}`);
  return { created, skipped, filled };
}
