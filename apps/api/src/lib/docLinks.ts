import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { MAX_DOC_LECTURERS, MAX_DOC_SUBJECTS, type DocumentLecturerLink, type DocumentSubjectLink } from '@kaned/shared';
import { db } from '../db/index.js';
import { documentLecturers, documentSubjects, documents, subjectFolders, subjects } from '../db/schema.js';
import { ApiError } from './errors.js';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0] | typeof db;
const list = (ids: readonly string[]) => sql.join(ids.map((i) => sql`${i}`), sql`, `);

/**
 * Filters over a document's subjects and lecturers (document_subjects / document_lecturers). They are EXISTS
 * checks, never joins, so a document with several subjects still appears once and counts once.
 */
export const inSubjects = (ids: readonly string[]): SQL =>
  sql`exists (select 1 from ${documentSubjects} ds where ds.document_id = ${documents.id} and ds.subject_id in (${list(ids)}))`;

/** A folder of one of the document's subjects ('none': no folder on the subjects in `subjectIds`, or on any). */
export function inFolder(folderId: string, subjectIds?: readonly string[]): SQL {
  const scope = subjectIds?.length ? sql` and ds.subject_id in (${list(subjectIds)})` : sql``;
  return folderId === 'none'
    ? sql`exists (select 1 from ${documentSubjects} ds where ds.document_id = ${documents.id} and ds.folder_id is null${scope})`
    : sql`exists (select 1 from ${documentSubjects} ds where ds.document_id = ${documents.id} and ds.folder_id = ${folderId})`;
}

/** Any of the document's subjects satisfies `cond` (written against alias s = subjects). */
export const anySubject = (cond: SQL): SQL =>
  sql`exists (select 1 from ${documentSubjects} ds join ${subjects} s on s.id = ds.subject_id where ds.document_id = ${documents.id} and (${cond}))`;

export const hasLecturer = (lecturerId: string): SQL =>
  sql`exists (select 1 from ${documentLecturers} dl where dl.document_id = ${documents.id} and dl.lecturer_id = ${lecturerId})`;

/** Any lecturer's name satisfies `cond` (alias dl). */
export const anyLecturer = (cond: SQL): SQL => sql`exists (select 1 from ${documentLecturers} dl where dl.document_id = ${documents.id} and (${cond}))`;

/**
 * Stores a document's subjects and lecturers and mirrors the first of each into the documents row, in the caller's
 * transaction. All subjects must be from the document's university; each folder must belong to its subject.
 */
export async function writeLinks(
  tx: Tx,
  documentId: string,
  universityId: string,
  links: { subjects: DocumentSubjectLink[] | null; lecturers: DocumentLecturerLink[] | null },
) {
  const mirror: Partial<typeof documents.$inferInsert> = {};
  if (links.subjects) {
    const ss = links.subjects.slice(0, MAX_DOC_SUBJECTS);
    if (!ss.length) throw ApiError.badRequest('Tài liệu cần ít nhất một môn.', { subjects: 'Chọn ít nhất một môn.' });
    const rows = await tx.select({ id: subjects.id, universityId: subjects.universityId }).from(subjects).where(inArray(subjects.id, ss.map((s) => s.subjectId)));
    if (rows.length !== ss.length) throw ApiError.badRequest('Có môn học không tồn tại.', { subjects: 'Có môn học không tồn tại.' });
    if (rows.some((r) => r.universityId !== universityId)) throw ApiError.badRequest('Các môn phải cùng một trường với tài liệu.', { subjects: 'Các môn phải cùng một trường.' });
    const folderIds = ss.map((s) => s.folderId).filter((x): x is string => Boolean(x));
    if (folderIds.length) {
      const fs = await tx.select({ id: subjectFolders.id, subjectId: subjectFolders.subjectId }).from(subjectFolders).where(inArray(subjectFolders.id, folderIds));
      const bad = ss.some((s) => s.folderId && fs.find((f) => f.id === s.folderId)?.subjectId !== s.subjectId);
      if (bad) throw ApiError.badRequest('Thư mục không thuộc môn đã chọn.', { subjects: 'Thư mục không thuộc môn đã chọn.' });
    }
    await tx.delete(documentSubjects).where(eq(documentSubjects.documentId, documentId));
    await tx.insert(documentSubjects).values(ss.map((s, i) => ({ documentId, subjectId: s.subjectId, folderId: s.folderId ?? null, position: i })));
    mirror.subjectId = ss[0]!.subjectId;
    mirror.folderId = ss[0]!.folderId ?? null;
  }
  if (links.lecturers) {
    const ls = links.lecturers.slice(0, MAX_DOC_LECTURERS);
    await tx.delete(documentLecturers).where(eq(documentLecturers.documentId, documentId));
    if (ls.length) await tx.insert(documentLecturers).values(ls.map((l, i) => ({ documentId, position: i, lecturerId: l.lecturerId ?? null, name: l.name.slice(0, 120) })));
    mirror.lecturer = ls[0]?.name.slice(0, 120) ?? null;
    mirror.lecturerId = ls[0]?.lecturerId ?? null;
  }
  if (Object.keys(mirror).length) await tx.update(documents).set(mirror).where(eq(documents.id, documentId));
}

/** Keeps the link tables in step when code writes the legacy columns directly. */
export async function syncPrimarySubject(tx: Tx, documentId: string) {
  const [d] = await tx.select({ subjectId: documents.subjectId, folderId: documents.folderId }).from(documents).where(eq(documents.id, documentId));
  if (!d) return;
  const existing = await tx.select().from(documentSubjects).where(eq(documentSubjects.documentId, documentId));
  const others = existing.filter((x) => x.subjectId !== d.subjectId).sort((a, b) => a.position - b.position);
  await tx.delete(documentSubjects).where(eq(documentSubjects.documentId, documentId));
  await tx.insert(documentSubjects).values([{ documentId, subjectId: d.subjectId, folderId: d.folderId, position: 0 }, ...others.map((o, i) => ({ ...o, position: i + 1 }))]);
}

/** The single lecturer fields changed (older clients): position 0 follows them, the others stay. */
export async function syncPrimaryLecturer(tx: Tx, documentId: string) {
  const [d] = await tx.select({ lecturer: documents.lecturer, lecturerId: documents.lecturerId }).from(documents).where(eq(documents.id, documentId));
  if (!d) return;
  const rest = (await tx.select().from(documentLecturers).where(eq(documentLecturers.documentId, documentId))).filter((l) => l.position > 0).sort((a, b) => a.position - b.position);
  await tx.delete(documentLecturers).where(eq(documentLecturers.documentId, documentId));
  const list = [...(d.lecturer?.trim() ? [{ lecturerId: d.lecturerId, name: d.lecturer }] : []), ...rest.map((l) => ({ lecturerId: l.lecturerId, name: l.name }))];
  if (list.length) await tx.insert(documentLecturers).values(list.map((l, i) => ({ documentId, position: i, lecturerId: l.lecturerId ?? null, name: l.name.slice(0, 120) })));
}

/**
 * Before a subject is deleted: documents whose only subject it is block the delete; documents that have others
 * lose this link and, when it was their main subject, take the next one as main.
 */
export async function releaseSubject(tx: Tx, subjectId: string) {
  const linked = await tx.select({ documentId: documentSubjects.documentId }).from(documentSubjects).where(eq(documentSubjects.subjectId, subjectId));
  const primaries = await tx.select({ id: documents.id }).from(documents).where(eq(documents.subjectId, subjectId));
  const ids = [...new Set([...linked.map((l) => l.documentId), ...primaries.map((p) => p.id)])];
  if (!ids.length) return 0;
  const all = await tx.select().from(documentSubjects).where(inArray(documentSubjects.documentId, ids));
  const only = ids.filter((id) => !all.some((l) => l.documentId === id && l.subjectId !== subjectId));
  if (only.length) throw ApiError.conflict(`Môn này là môn duy nhất của ${only.length} tài liệu. Hãy chuyển các tài liệu đó sang môn khác trước khi xoá.`);
  for (const id of ids) {
    const rest = all.filter((l) => l.documentId === id && l.subjectId !== subjectId).sort((a, b) => a.position - b.position);
    await tx.delete(documentSubjects).where(and(eq(documentSubjects.documentId, id), eq(documentSubjects.subjectId, subjectId)));
    for (const [i, l] of rest.entries()) await tx.update(documentSubjects).set({ position: i }).where(and(eq(documentSubjects.documentId, id), eq(documentSubjects.subjectId, l.subjectId)));
    await tx.update(documents).set({ subjectId: rest[0]!.subjectId, folderId: rest[0]!.folderId }).where(eq(documents.id, id));
  }
  return ids.length;
}
