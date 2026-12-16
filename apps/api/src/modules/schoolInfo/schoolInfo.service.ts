import { and, asc, count, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import {
  pickHeroTerm,
  type CampusDto,
  type CampusInput,
  departmentName,
  type DepartmentDto,
  type DepartmentInput,
  type ResourceCategory,
  type ResourceDto,
  type ResourceInput,
  type SchoolOverviewDto,
  type UniversityProfileInput,
} from '@kaned/shared';
import { db } from '../../db/index.js';
import { departments, documents, faculties, lecturers, notices, universities, universityCampuses, universityResources } from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';
import { logActivity } from '../../lib/activity.js';
import { listTerms } from '../admin/institutions.service.js';

/* A school's overview is read by every student of it: kept for a minute. */
const cache = new Map<string, { at: number; value: SchoolOverviewDto }>();
const TTL = 60_000;
export const dropOverviewCache = (universityId?: string) => (universityId ? cache.delete(universityId) : cache.clear());

async function university(id: string) {
  const [u] = await db.select().from(universities).where(eq(universities.id, id)).limit(1);
  if (!u) throw ApiError.notFound('Không tìm thấy trường.');
  return u;
}

const campusDto = (c: typeof universityCampuses.$inferSelect): CampusDto => ({ id: c.id, name: c.name, address: c.address, mapUrl: c.mapUrl, isMain: c.isMain, sortOrder: c.sortOrder });

export async function listCampuses(universityId: string): Promise<CampusDto[]> {
  const rows = await db.select().from(universityCampuses).where(eq(universityCampuses.universityId, universityId)).orderBy(sql`${universityCampuses.isMain} desc`, asc(universityCampuses.sortOrder), asc(universityCampuses.name));
  return rows.map(campusDto);
}

export async function overview(universityId: string): Promise<SchoolOverviewDto> {
  const hit = cache.get(universityId);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const u = await university(universityId);
  const now = new Date();
  const [campuses, terms, [lec], [staff], [dep], [fac], [docs], [nts]] = await Promise.all([
    listCampuses(universityId),
    listTerms(universityId),
    db.select({ n: count() }).from(lecturers).where(and(eq(lecturers.universityId, universityId), eq(lecturers.kind, 'LECTURER'))),
    db.select({ n: count() }).from(lecturers).where(and(eq(lecturers.universityId, universityId), eq(lecturers.kind, 'STAFF'))),
    db.select({ n: count() }).from(departments).where(eq(departments.universityId, universityId)),
    db.select({ n: count() }).from(faculties).where(eq(faculties.universityId, universityId)),
    db.select({ n: count() }).from(documents).where(and(eq(documents.universityId, universityId), eq(documents.status, 'PUBLISHED'), eq(documents.visibility, 'public'))),
    db.select({ n: count() }).from(notices).where(and(gt(notices.deadline, now), or(eq(notices.universityId, universityId), isNull(notices.universityId)))),
  ]);
  const value: SchoolOverviewDto = {
    university: {
      id: u.id,
      code: u.code,
      name: u.name,
      nameVi: u.nameVi,
      kind: u.kind,
      city: u.city,
      foundedYear: u.foundedYear,
      color: u.color,
      description: u.description,
      logoUrl: u.logoUrl,
      website: u.website,
    },
    campuses,
    term: pickHeroTerm(terms),
    counts: {
      lecturers: Number(lec?.n ?? 0),
      staff: Number(staff?.n ?? 0),
      departments: Number(dep?.n ?? 0),
      faculties: Number(fac?.n ?? 0),
      campuses: campuses.length,
      documents: Number(docs?.n ?? 0),
      activeNotices: Number(nts?.n ?? 0),
    },
  };
  cache.set(universityId, { at: Date.now(), value });
  return value;
}

export async function listDepartments(universityId: string): Promise<DepartmentDto[]> {
  const rows = await db
    .select()
    .from(departments)
    .where(eq(departments.universityId, universityId))
    .orderBy(asc(departments.sortOrder), asc(departments.name));
  // Staff per office, counted apart: a correlated subquery here rendered the office's id unqualified, so it
  // matched the staff row's own id and every office showed 0.
  const counts = rows.length
    ? await db
        .select({ id: lecturers.departmentId, n: count() })
        .from(lecturers)
        .where(and(eq(lecturers.kind, 'STAFF'), inArray(lecturers.departmentId, rows.map((d) => d.id))))
        .groupBy(lecturers.departmentId)
    : [];
  const staffBy = new Map(counts.map((c) => [c.id, Number(c.n)]));
  return rows.map((d) => ({
    id: d.id,
    name: d.name,
    nameEn: d.nameEn,
    code: d.code,
    description: d.description,
    email: d.email,
    phone: d.phone,
    website: d.website,
    location: d.location,
    sortOrder: d.sortOrder,
    staffCount: staffBy.get(d.id) ?? 0,
  }));
}

const resourceDto = (r: typeof universityResources.$inferSelect): ResourceDto => ({
  id: r.id,
  title: r.title,
  url: r.url,
  category: r.category as ResourceCategory,
  description: r.description,
  sortOrder: r.sortOrder,
  createdAt: r.createdAt.toISOString(),
});

export async function listResources(universityId: string): Promise<ResourceDto[]> {
  const rows = await db.select().from(universityResources).where(eq(universityResources.universityId, universityId)).orderBy(asc(universityResources.category), asc(universityResources.sortOrder), asc(universityResources.title));
  return rows.map(resourceDto);
}

/* ─────────────────────────────── staff (admin area) ─────────────────────────────── */

export async function updateProfile(actorId: string, universityId: string, input: UniversityProfileInput) {
  const u = await university(universityId);
  await db
    .update(universities)
    .set({ ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}), ...(input.website !== undefined ? { website: input.website } : {}), updatedAt: new Date() })
    .where(eq(universities.id, universityId));
  dropOverviewCache(universityId);
  await logActivity(actorId, 'update', 'university', universityId, `Sửa logo/website của ${u.code}`);
  return { ok: true };
}

/** Only one main campus per school. */
async function clearMain(universityId: string, except?: string) {
  await db.update(universityCampuses).set({ isMain: false }).where(and(eq(universityCampuses.universityId, universityId), except ? sql`${universityCampuses.id} <> ${except}` : undefined));
}

export async function createCampus(actorId: string, universityId: string, input: CampusInput) {
  await university(universityId);
  const [row] = await db.insert(universityCampuses).values({ universityId, name: input.name, address: input.address ?? null, mapUrl: input.mapUrl ?? null, isMain: Boolean(input.isMain), sortOrder: input.sortOrder ?? 0 }).returning();
  if (row!.isMain) await clearMain(universityId, row!.id);
  dropOverviewCache(universityId);
  await logActivity(actorId, 'create', 'university', universityId, `Thêm cơ sở ${row!.name}`);
  return campusDto(row!);
}

export async function updateCampus(actorId: string, id: string, input: CampusInput) {
  const [row] = await db
    .update(universityCampuses)
    .set({ name: input.name, address: input.address ?? null, mapUrl: input.mapUrl ?? null, isMain: Boolean(input.isMain), sortOrder: input.sortOrder ?? 0 })
    .where(eq(universityCampuses.id, id))
    .returning();
  if (!row) throw ApiError.notFound('Không tìm thấy cơ sở.');
  if (row.isMain) await clearMain(row.universityId, row.id);
  dropOverviewCache(row.universityId);
  await logActivity(actorId, 'update', 'university', row.universityId, `Sửa cơ sở ${row.name}`);
  return campusDto(row);
}

export async function deleteCampus(actorId: string, id: string) {
  const [row] = await db.delete(universityCampuses).where(eq(universityCampuses.id, id)).returning();
  if (!row) throw ApiError.notFound('Không tìm thấy cơ sở.');
  dropOverviewCache(row.universityId);
  await logActivity(actorId, 'delete', 'university', row.universityId, `Xoá cơ sở ${row.name}`);
}

const depValues = (input: DepartmentInput) => ({
  name: input.name ?? null,
  nameEn: input.nameEn ?? null,
  code: input.code ?? null,
  description: input.description ?? null,
  email: input.email ?? null,
  phone: input.phone ?? null,
  website: input.website ?? null,
  location: input.location ?? null,
  sortOrder: input.sortOrder ?? 0,
});
const dupDep = (e: unknown, name: string | null | undefined) => {
  if (String((e as { code?: string }).code) === '23505') throw ApiError.conflict(`Phòng ban "${name}" đã có ở trường này.`, { name: 'Tên này đã có.' });
  throw e;
};
const depLabel = (d: { name?: string | null; nameEn?: string | null; code?: string | null }) => departmentName(d) ?? '(chưa đặt tên)';

export async function createDepartment(actorId: string, universityId: string, input: DepartmentInput) {
  await university(universityId);
  try {
    const [row] = await db.insert(departments).values({ universityId, ...depValues(input) }).returning();
    // Staff whose office text has this name (Vietnamese or English) are linked to it.
    const names = [row!.name, row!.nameEn].filter((v): v is string => Boolean(v)).map((v) => v.toLowerCase());
    if (names.length)
      await db
        .update(lecturers)
        .set({ departmentId: row!.id })
        .where(and(eq(lecturers.universityId, universityId), eq(lecturers.kind, 'STAFF'), isNull(lecturers.departmentId), inArray(sql`lower(trim(${lecturers.department}))`, names)));
    dropOverviewCache(universityId);
    await logActivity(actorId, 'create', 'university', universityId, `Thêm phòng ban ${depLabel(row!)}`);
    return row!;
  } catch (e) {
    return dupDep(e, input.name);
  }
}

export async function updateDepartment(actorId: string, id: string, input: DepartmentInput) {
  try {
    const [row] = await db.update(departments).set({ ...depValues(input), updatedAt: new Date() }).where(eq(departments.id, id)).returning();
    if (!row) throw ApiError.notFound('Không tìm thấy phòng ban.');
    // The office's staff show its current name (kept as it was when the office has none).
    const label = departmentName(row);
    if (label) await db.update(lecturers).set({ department: label }).where(eq(lecturers.departmentId, id));
    dropOverviewCache(row.universityId);
    await logActivity(actorId, 'update', 'university', row.universityId, `Sửa phòng ban ${depLabel(row)}`);
    return row;
  } catch (e) {
    return dupDep(e, input.name);
  }
}

export async function deleteDepartment(actorId: string, id: string) {
  // Staff keep the office name as text (department_id goes back to null).
  const [row] = await db.delete(departments).where(eq(departments.id, id)).returning();
  if (!row) throw ApiError.notFound('Không tìm thấy phòng ban.');
  dropOverviewCache(row.universityId);
  await logActivity(actorId, 'delete', 'university', row.universityId, `Xoá phòng ban ${depLabel(row)}`);
}

export async function createResource(actorId: string, universityId: string, input: ResourceInput) {
  await university(universityId);
  const [row] = await db.insert(universityResources).values({ universityId, title: input.title, url: input.url, category: input.category ?? 'OTHER', description: input.description ?? null, sortOrder: input.sortOrder ?? 0 }).returning();
  await logActivity(actorId, 'create', 'university', universityId, `Thêm tài nguyên ${row!.title}`);
  return resourceDto(row!);
}

export async function updateResource(actorId: string, id: string, input: ResourceInput) {
  const [row] = await db
    .update(universityResources)
    .set({ title: input.title, url: input.url, category: input.category ?? 'OTHER', description: input.description ?? null, sortOrder: input.sortOrder ?? 0 })
    .where(eq(universityResources.id, id))
    .returning();
  if (!row) throw ApiError.notFound('Không tìm thấy tài nguyên.');
  await logActivity(actorId, 'update', 'university', row.universityId, `Sửa tài nguyên ${row.title}`);
  return resourceDto(row);
}

export async function deleteResource(actorId: string, id: string) {
  const [row] = await db.delete(universityResources).where(eq(universityResources.id, id)).returning();
  if (!row) throw ApiError.notFound('Không tìm thấy tài nguyên.');
  await logActivity(actorId, 'delete', 'university', row.universityId, `Xoá tài nguyên ${row.title}`);
}
