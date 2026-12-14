import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { v2 as cloudinary } from 'cloudinary';
import {
  isReferenced,
  storageOwner,
  suggestDocuments,
  type DocumentFileHistoryDto,
  type FileDeleteResultDto,
  type FileVersionDeleteInput,
  type OrphanFileDto,
  type OrphanScanDto,
} from '@kaned/shared';
import { db } from '../../db/index.js';
import { documentFileVersions, documents, users } from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';
import { logActivity } from '../../lib/activity.js';
import { storage } from '../../lib/storage.js';
import { videoStore } from '../../lib/videoStore.js';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Store = OrphanFileDto['store'];
const MIN_AGE_HOURS = 24;

/** Records the file a document is about to stop using ("Thay tệp"), in the caller's transaction. */
export async function recordReplaced(tx: Tx, before: { id: string; format: string; fileUrl: string; filePublicId: string | null; fileBytes: number | null; pages: number | null }, actorId: string) {
  if (!before.fileUrl) return;
  await tx.insert(documentFileVersions).values({
    documentId: before.id,
    format: before.format as typeof documentFileVersions.$inferInsert.format,
    fileUrl: before.fileUrl,
    filePublicId: before.filePublicId || null,
    bytes: before.fileBytes,
    pages: before.pages,
    replacedBy: actorId,
  });
}

export async function history(documentId: string): Promise<DocumentFileHistoryDto> {
  const [doc] = await db
    .select({ format: documents.format, fileUrl: documents.fileUrl, filePublicId: documents.filePublicId, bytes: documents.fileBytes, pages: documents.pages, updatedAt: documents.updatedAt })
    .from(documents)
    .where(eq(documents.id, documentId));
  if (!doc) throw ApiError.notFound('Không tìm thấy tài liệu.');
  const rows = await db
    .select({ v: documentFileVersions, by: { id: users.id, name: users.name } })
    .from(documentFileVersions)
    .leftJoin(users, eq(users.id, documentFileVersions.replacedBy))
    .where(eq(documentFileVersions.documentId, documentId))
    .orderBy(desc(documentFileVersions.replacedAt));
  return {
    current: { format: doc.format, fileUrl: storage.deliveryUrl({ fileUrl: doc.fileUrl, filePublicId: doc.filePublicId, format: doc.format }), bytes: doc.bytes, pages: doc.pages, updatedAt: doc.updatedAt.toISOString() },
    versions: rows.map(({ v, by }) => ({
      id: v.id,
      format: v.format,
      fileUrl: storage.deliveryUrl({ fileUrl: v.fileUrl, filePublicId: v.filePublicId, format: v.format }),
      bytes: v.bytes,
      pages: v.pages,
      replacedAt: v.replacedAt.toISOString(),
      replacedBy: by?.id ? { id: by.id, name: by.name } : null,
    })),
  };
}

/** How many other rows still use a stored file: then only the record goes, never the file. */
async function stillUsed(publicId: string, exceptVersion?: string) {
  const [a] = await db.select({ n: sql<number>`count(*)::int` }).from(documents).where(eq(documents.filePublicId, publicId));
  const [b] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(documentFileVersions)
    .where(and(eq(documentFileVersions.filePublicId, publicId), exceptVersion ? sql`${documentFileVersions.id} <> ${exceptVersion}` : sql`true`));
  return (a?.n ?? 0) + (b?.n ?? 0) > 0;
}

/**
 * "Xóa vĩnh viễn": deletes old versions from storage, then their records. A version whose file the storage did not
 * delete keeps its record and is reported. The current file is never a version, so it cannot be deleted here.
 */
export async function deleteVersions(actorId: string, documentId: string, input: FileVersionDeleteInput): Promise<FileDeleteResultDto> {
  const [doc] = await db.select({ title: documents.title }).from(documents).where(eq(documents.id, documentId));
  if (!doc) throw ApiError.notFound('Không tìm thấy tài liệu.');
  const where = input.all ? eq(documentFileVersions.documentId, documentId) : and(eq(documentFileVersions.documentId, documentId), inArray(documentFileVersions.id, input.ids?.length ? input.ids : ['']));
  const rows = await db.select().from(documentFileVersions).where(where);
  const result: FileDeleteResultDto = { deleted: [], failed: [] };
  for (const v of rows) {
    if (v.filePublicId && !(await stillUsed(v.filePublicId, v.id))) {
      const r = await storage.destroyStrict(v.filePublicId);
      if (!r.ok) {
        result.failed.push({ id: v.id, reason: r.reason ?? 'Kho lưu trữ không xoá được tệp.' });
        continue;
      }
    }
    await db.delete(documentFileVersions).where(eq(documentFileVersions.id, v.id));
    result.deleted.push(v.id);
  }
  if (result.deleted.length || result.failed.length)
    await logActivity(actorId, 'delete', 'document', documentId, `Xoá vĩnh viễn ${result.deleted.length} bản tệp cũ của “${doc.title}”${result.failed.length ? ` (${result.failed.length} bản không xoá được)` : ''}`);
  return result;
}

/** Old versions of documents about to be deleted: their files go too (after the rows are gone). */
export async function versionFilesOf(documentIds: string[]) {
  if (!documentIds.length) return [];
  const rows = await db.select({ publicId: documentFileVersions.filePublicId }).from(documentFileVersions).where(inArray(documentFileVersions.documentId, documentIds));
  return rows.map((r) => r.publicId).filter((x): x is string => Boolean(x));
}
export async function destroyFiles(publicIds: string[]) {
  for (const id of new Set(publicIds)) if (!(await stillUsed(id))) await storage.destroy(id).catch(() => undefined);
}

/**
 * Every public id and storage URL the database holds, in any table: document files and versions, avatars, logos,
 * images inside deck or notice content… Text and JSON columns are searched for Cloudinary and video-store values.
 */
export async function storedRefs(): Promise<{ ids: Set<string>; urls: string[] }> {
  const cols = await db.execute<{ table_name: string; column_name: string }>(sql`
    select c.table_name, c.column_name from information_schema.columns c
    join information_schema.tables t on t.table_name = c.table_name and t.table_schema = c.table_schema and t.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.data_type in ('text', 'character varying', 'jsonb', 'json', 'ARRAY')
      and c.table_name not like '\\_\\_%'`);
  const ids = new Set<string>();
  const urls: string[] = [];
  for (const { table_name, column_name } of cols) {
    const t = `"${table_name.replace(/"/g, '')}"`;
    const c = `"${column_name.replace(/"/g, '')}"`;
    const found = await db.execute<{ v: string }>(
      sql.raw(`select distinct (regexp_matches(${c}::text, '(https?://[^"\\s<>)\\]]+|vs:[^"\\s<>)\\]]+|videos/[^"\\s<>)\\]]+)', 'g'))[1] as v from ${t} where ${c}::text ~ '(cloudinary|vs:|videos/|${(process.env.CLOUDINARY_FOLDER ?? 'kaned').replace(/[^\w-]/g, '')}/)'`),
    );
    for (const { v } of found) urls.push(v);
    if (/public_id$/.test(column_name)) {
      const plain = await db.execute<{ v: string }>(sql.raw(`select distinct ${c}::text as v from ${t} where ${c} is not null`));
      for (const { v } of plain) ids.add(v);
    }
  }
  return { ids, urls };
}

/**
 * "Tìm tệp cũ": files in storage that no row points at, older than a day, with documents they may have belonged to
 * (same uploader folder, matching file name). Nothing is changed here.
 */
export async function scanOrphans(): Promise<OrphanScanDto> {
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(documents);
  if (!n) throw ApiError.badRequest('Chưa có tài liệu nào trong cơ sở dữ liệu: dừng quét để không coi mọi tệp là tệp thừa.');
  const files: Omit<OrphanFileDto, 'ownerId' | 'suggestions'>[] = [];
  try {
    for (const f of await storage.listCloudinary()) files.push({ publicId: f.publicId, store: f.store, url: f.url, bytes: f.bytes, createdAt: f.createdAt });
    if (videoStore.enabled) for (const v of await videoStore.list()) files.push({ publicId: `vs:${v.key}`, store: 'video', url: videoStore.objectUrl(v.key), bytes: v.bytes, createdAt: v.modified });
  } catch (e) {
    throw new ApiError(502, 'STORAGE_UNAVAILABLE', `Không đọc được danh sách tệp trong kho: ${(e as Error).message}`);
  }
  const refs = await storedRefs();
  const cutoff = Date.now() - MIN_AGE_HOURS * 3600_000;
  const docs = await db.select({ id: documents.id, title: documents.title, uploaderId: documents.uploaderId }).from(documents);
  const matched: OrphanFileDto[] = [];
  const unmatched: OrphanFileDto[] = [];
  for (const f of files) {
    if (new Date(f.createdAt).getTime() > cutoff) continue;
    if (isReferenced(f.publicId, refs) || refs.urls.some((u) => u === f.url)) continue;
    const suggestions = suggestDocuments(f.publicId, docs);
    const item: OrphanFileDto = { ...f, ownerId: storageOwner(f.publicId), suggestions };
    (suggestions.length ? matched : unmatched).push(item);
  }
  return { scannedAt: new Date().toISOString(), totalFiles: files.length, matched, unmatched, minAgeHours: MIN_AGE_HOURS };
}

const FORMAT_BY_EXT: Record<string, string> = { pdf: 'PDF', docx: 'DOCX', doc: 'DOCX', pptx: 'PPTX', ppt: 'PPTX', xlsx: 'XLSX', xls: 'XLSX', zip: 'ZIP', md: 'MD', markdown: 'MD', html: 'HTML', htm: 'HTML', mp4: 'VIDEO', webm: 'VIDEO', mov: 'VIDEO', png: 'IMAGE', jpg: 'IMAGE', jpeg: 'IMAGE' };

/** "Thêm vào lịch sử": an old file becomes a version of the chosen document. */
export async function attachOrphan(actorId: string, input: { publicId: string; store: Store; documentId: string }) {
  const [doc] = await db.select({ id: documents.id, title: documents.title, format: documents.format }).from(documents).where(eq(documents.id, input.documentId));
  if (!doc) throw ApiError.notFound('Không tìm thấy tài liệu.');
  const refs = await storedRefs();
  if (isReferenced(input.publicId, refs)) throw ApiError.conflict('Tệp này đã được dùng ở nơi khác.');
  const key = input.publicId.replace(/^vs:/, '');
  const url =
    input.store === 'video'
      ? videoStore.objectUrl(key)
      : cloudinary.url(input.publicId, { resource_type: input.store === 'cloudinary-raw' ? 'raw' : 'image', secure: true });
  const ext = (key.split('.').pop() ?? '').toLowerCase();
  const format = (FORMAT_BY_EXT[ext] ?? doc.format) as typeof documentFileVersions.$inferInsert.format;
  const [row] = await db
    .insert(documentFileVersions)
    .values({ documentId: doc.id, format, fileUrl: url, filePublicId: input.store === 'video' ? `vs:${key}` : input.publicId, replacedBy: actorId })
    .returning({ id: documentFileVersions.id });
  await logActivity(actorId, 'update', 'document', doc.id, `Thêm tệp cũ vào lịch sử của “${doc.title}”`);
  return { id: row!.id };
}

/** Deletes old files the scan found, after checking again that nothing points at them. */
export async function deleteOrphans(actorId: string, files: { publicId: string; store: Store }[]): Promise<FileDeleteResultDto> {
  const refs = await storedRefs();
  const result: FileDeleteResultDto = { deleted: [], failed: [] };
  for (const f of files) {
    if (isReferenced(f.publicId, refs)) {
      result.failed.push({ id: f.publicId, reason: 'Tệp đang được dùng, không xoá.' });
      continue;
    }
    const r = await storage.destroyStrict(f.store === 'video' ? `vs:${f.publicId.replace(/^vs:/, '')}` : f.publicId, f.store);
    if (r.ok) result.deleted.push(f.publicId);
    else result.failed.push({ id: f.publicId, reason: r.reason ?? 'Kho lưu trữ không xoá được tệp.' });
  }
  if (result.deleted.length) await logActivity(actorId, 'delete', 'document', 'storage', `Xoá vĩnh viễn ${result.deleted.length} tệp cũ không còn dùng trong kho`);
  return result;
}
