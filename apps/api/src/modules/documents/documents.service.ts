import { and, count, desc, eq, gte, ilike, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import * as links from '../../lib/docLinks.js';
import { normalizeDocLinks } from '@kaned/shared';
import type {
  CreateDocumentInput,
  DocumentDetailDto,
  DocumentQuery,
  DocumentSummaryDto,
  Paginated,
  ReviewInput,
  UpdateDocumentInput,
} from '@kaned/shared';
import { MAX_VIDEO_BYTES, resolveLanguages } from '@kaned/shared';
import { videoStore } from '../../lib/videoStore.js';
import { canOpen } from '../../lib/visibility.js';
import { db } from '../../db/index.js';
import {
  academicTerms,
  bookmarks,
  subjectFolders,
  documentTags,
  documents,
  majorSubjects,
  reviews,
  subjects,
  tags,
  documentSubjects,
} from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';
import { storage } from '../../lib/storage.js';
import { foldVietnamese, slugify } from '../../lib/slug.js';
import { isExternalFormat, isPreviewableLink, isWebUrl, parseGithubUrl } from '@kaned/shared';
import { previewLink } from '../links/links.service.js';
import { documentPolicy, documentWith, toDocumentSummary, toReview, userWith } from '../../lib/dto.js';
import { protectedEmbed } from './embed.js';
import { lecturerForDocument } from '../lecturers/lecturers.service.js';

/** Who is looking: owners and admins always see everything of their own documents. */
export type Viewer = { id: string; role: string } | undefined;
const manages = (viewer: Viewer, uploaderId: string) => Boolean(viewer && (viewer.id === uploaderId || viewer.role === 'ADMIN'));

function buildFilters(query: DocumentQuery): SQL[] {
  // Only public documents are listed; unlisted and private ones open by link.
  const filters: SQL[] = [eq(documents.status, 'PUBLISHED'), eq(documents.visibility, 'public')];

  if (query.universityId?.length) filters.push(inArray(documents.universityId, query.universityId));
  if (query.subjectId?.length) filters.push(links.inSubjects(query.subjectId));
  if (query.type?.length) {
    filters.push(inArray(documents.type, query.type as DocumentSummaryDto['type'][]));
  }
  if (query.format?.length) {
    filters.push(inArray(documents.format, query.format as DocumentSummaryDto['format'][]));
  }
  if (query.year?.length) filters.push(inArray(documents.year, query.year));
  if (query.semester?.length) {
    filters.push(inArray(documents.semester, query.semester as DocumentSummaryDto['semester'][]));
  }
  if (query.termId?.length) filters.push(inArray(documents.academicTermId, query.termId));
  if (query.period?.length) filters.push(inArray(documents.period, query.period));
  if (query.minRating) filters.push(gte(documents.ratingAvg, query.minRating));
  if (query.uploaderId) filters.push(eq(documents.uploaderId, query.uploaderId));
  if (query.folderId) filters.push(links.inFolder(query.folderId, query.subjectId));

  if (query.facultyId) {
    filters.push(
      links.anySubject(sql`s.faculty_id = ${query.facultyId}`),
    );
  }
  if (query.majorId) {
    filters.push(
      sql`exists (select 1 from ${documentSubjects} ds join ${majorSubjects} ms on ms.subject_id = ds.subject_id where ds.document_id = ${documents.id} and ms.major_id = ${query.majorId})`,
    );
  }
  if (query.bookmarkedBy) {
    filters.push(
      sql`exists (select 1 from ${bookmarks} b where b.document_id = ${documents.id} and b.user_id = ${query.bookmarkedBy})`,
    );
  }

  if (query.q && (query.cs || query.ww)) {
    // Exact search, like a code editor's find box: the phrase as typed (spaces = any spaces),
    // case kept with cs, only standalone words with ww. Regex boundaries are spaces and punctuation
    // so Vietnamese letters count as word characters.
    const words = query.q.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    let re = words.join('\\s+');
    if (query.ww) re = `(^|[[:space:][:punct:]])${re}($|[[:space:][:punct:]])`;
    const op = sql.raw(query.cs ? '~' : '~*');
    filters.push(
      sql`(${documents.title} ${op} ${re} or coalesce(${documents.description}, '') ${op} ${re}
        or ${links.anySubject(sql`s.code ${op} ${re} or s.name ${op} ${re} or s.name_vi ${op} ${re}`)}
        or ${links.anyLecturer(sql`dl.name ${op} ${re}`)}
        or exists (select 1 from ${documentTags} dt join ${tags} t on t.id = dt.tag_id where dt.document_id = ${documents.id} and t.name ${op} ${re}))`,
    );
  } else if (query.q) {
    const q = `%${query.q.trim()}%`;
    const folded = `%${foldVietnamese(query.q)}%`;
    const match = or(
      ilike(documents.title, q),
      ilike(documents.title, folded),
      ilike(documents.description, q),
      links.anySubject(sql`s.code ilike ${folded} or s.name ilike ${q} or s.name_vi ilike ${q}`),
      links.anyLecturer(sql`dl.name ilike ${q}`),
      sql`exists (select 1 from ${documentTags} dt join ${tags} t on t.id = dt.tag_id where dt.document_id = ${documents.id} and t.name ilike ${q})`,
    );
    if (match) filters.push(match);
  }

  return filters;
}

function buildOrder(sort: DocumentQuery['sort']) {
  switch (sort) {
    case 'views':
      return [desc(documents.views), desc(documents.createdAt)];
    case 'recent':
      return [desc(documents.createdAt)];
    case 'rating':
      return [desc(documents.ratingAvg), desc(documents.ratingCount)];
    case 'relevance':
      // Without a full-text index, popularity is the most useful proxy.
      return [desc(documents.downloads), desc(documents.ratingAvg)];
    case 'downloads':
    default:
      return [desc(documents.downloads), desc(documents.createdAt)];
  }
}

async function bookmarkSet(viewerId: string | undefined, documentIds: string[]) {
  if (!viewerId || !documentIds.length) return new Set<string>();
  const rows = await db
    .select({ documentId: bookmarks.documentId })
    .from(bookmarks)
    .where(and(eq(bookmarks.userId, viewerId), inArray(bookmarks.documentId, documentIds)));
  return new Set(rows.map((r) => r.documentId));
}

export async function listDocuments(
  query: DocumentQuery,
  viewerId?: string,
): Promise<Paginated<DocumentSummaryDto>> {
  // Lưu hành nội bộ: signed-in members only.
  const where = and(...buildFilters(query), viewerId ? undefined : eq(documents.internal, false));

  const [[total], rows] = await Promise.all([
    db.select({ value: count() }).from(documents).where(where),
    db.query.documents.findMany({
      where,
      with: documentWith,
      orderBy: buildOrder(query.sort),
      limit: query.pageSize,
      offset: (query.page - 1) * query.pageSize,
    }),
  ]);

  const bookmarked = await bookmarkSet(viewerId, rows.map((r) => r.id));

  return {
    items: rows.map((row) => toDocumentSummary(row, { isBookmarked: bookmarked.has(row.id) })),
    page: query.page,
    pageSize: query.pageSize,
    total: total?.value ?? 0,
    totalPages: Math.max(1, Math.ceil((total?.value ?? 0) / query.pageSize)),
  };
}

/** Facet counts so the filter panel can show how many results each option has. */
export async function documentFacets(query: DocumentQuery) {
  const where = and(...buildFilters(query));

  const [byType, byFormat, byUniversity, bySubject] = await Promise.all([
    db.select({ key: documents.type, value: count() }).from(documents).where(where).groupBy(documents.type),
    db
      .select({ key: documents.format, value: count() })
      .from(documents)
      .where(where)
      .groupBy(documents.format),
    db
      .select({ key: documents.universityId, value: count() })
      .from(documents)
      .where(where)
      .groupBy(documents.universityId),
    // A document with two subjects counts once under each (it is found by either).
    db
      .select({ key: documentSubjects.subjectId, value: count() })
      .from(documentSubjects)
      .innerJoin(documents, eq(documents.id, documentSubjects.documentId))
      .where(where)
      .groupBy(documentSubjects.subjectId),
  ]);

  const toMap = (rows: Array<{ key: string; value: number }>) =>
    Object.fromEntries(rows.map((r) => [r.key, r.value]));

  return {
    type: toMap(byType),
    format: toMap(byFormat),
    universityId: toMap(byUniversity),
    subjectId: toMap(bySubject),
  };
}

export async function getDocument(id: string, viewer?: Viewer): Promise<DocumentDetailDto> {
  const viewerId = viewer?.id;
  const row = await db.query.documents.findFirst({
    where: eq(documents.id, id),
    with: documentWith,
  });
  if (!row || row.status === 'REMOVED') throw ApiError.notFound('Tài liệu không còn tồn tại.');
  if (row.internal && !viewer) throw ApiError.unauthorized('Tài liệu lưu hành nội bộ. Vui lòng đăng nhập để xem.');
  if (!(await canOpen('document', row, viewer))) {
    throw viewer ? ApiError.forbidden('Tài liệu riêng tư: bạn chưa được thêm vào danh sách xem.') : ApiError.unauthorized('Tài liệu riêng tư: đăng nhập để xem.');
  }

  // Fire and forget: counting a view must never slow the response down.
  void db
    .update(documents)
    .set({ views: sql`${documents.views} + 1` })
    .where(eq(documents.id, id))
    .catch(() => undefined);

  const [reviewRows, related, moreFromUploader, bookmarked, [stats]] = await Promise.all([
    db.query.reviews.findMany({
      where: eq(reviews.documentId, id),
      with: { user: { with: userWith } },
      orderBy: desc(reviews.createdAt),
      limit: 20,
    }),
    db.query.documents.findMany({
      where: and(
        eq(documents.status, 'PUBLISHED'),
        eq(documents.visibility, 'public'),
        ne(documents.id, id),
        or(links.inSubjects((row.subjectLinks?.length ? row.subjectLinks.map((l) => l.subjectId) : [row.subjectId])), eq(documents.type, row.type)),
        viewer ? undefined : eq(documents.internal, false),
      ),
      with: documentWith,
      orderBy: desc(documents.downloads),
      limit: 4,
    }),
    db.query.documents.findMany({
      where: and(
        eq(documents.status, 'PUBLISHED'),
        eq(documents.visibility, 'public'),
        eq(documents.uploaderId, row.uploaderId),
        ne(documents.id, id),
        viewer ? undefined : eq(documents.internal, false),
      ),
      with: documentWith,
      orderBy: desc(documents.createdAt),
      limit: 4,
    }),
    bookmarkSet(viewerId, [id]),
    // The uploader's own totals across everything they have published.
    db
      .select({
        documents: sql<number>`count(*)::int`,
        downloads: sql<number>`coalesce(sum(${documents.downloads}), 0)::int`,
        views: sql<number>`coalesce(sum(${documents.views}), 0)::int`,
        ratings: sql<number>`coalesce(sum(${documents.ratingCount}), 0)::int`,
        ratingSum: sql<number>`coalesce(sum(${documents.ratingAvg} * ${documents.ratingCount}), 0)::float`,
      })
      .from(documents)
      .where(and(eq(documents.uploaderId, row.uploaderId), eq(documents.status, 'PUBLISHED'), eq(documents.visibility, 'public'))),
  ]);

  const policy = documentPolicy(row);
  const manager = manages(viewer, row.uploaderId);
  // The original file or link stays on the server when viewers may not have it.
  const withheld = policy.internal && !policy.allowDownload && !manager;
  const summary = toDocumentSummary(row, { isBookmarked: bookmarked.has(id) });
  const embed = policy.internal && !policy.allowDownload && viewer ? protectedEmbed(row, viewer.id) : null;
  return {
    ...summary,
    linkUrl: manager && isExternalFormat(row.format) ? row.fileUrl : summary.linkUrl,
    views: row.views + 1,
    fileUrl: withheld ? '' : storage.deliveryUrl(row),
    access: { canDownload: manager || policy.allowDownload, canShare: manager || policy.allowShare, canSeeSource: manager || !policy.hideLink },
    embed,
    reviews: reviewRows.map(toReview),
    related: related.map((d) => toDocumentSummary(d)),
    moreFromUploader: moreFromUploader.map((d) => toDocumentSummary(d)),
    uploaderStats: {
      documents: stats?.documents ?? 0,
      downloads: stats?.downloads ?? 0,
      views: stats?.views ?? 0,
      ratingAvg: stats?.ratings ? Math.round((stats.ratingSum / stats.ratings) * 10) / 10 : null,
      ratingCount: stats?.ratings ?? 0,
    },
  };
}

async function tagIdsFor(names: string[]): Promise<string[]> {
  const unique = [...new Set(names.map((t) => t.trim()).filter(Boolean))].slice(0, 8);
  const ids: string[] = [];

  for (const name of unique) {
    const slug = slugify(name);
    if (!slug) continue;
    const [row] = await db
      .insert(tags)
      .values({ name, slug })
      .onConflictDoUpdate({ target: tags.slug, set: { name } })
      .returning({ id: tags.id });
    ids.push(row.id);
  }
  return ids;
}

/**
 * A file needs the storage id and size from the upload; a link needs an
 * http(s) address and has neither.
 */
function assertSource(input: Pick<CreateDocumentInput, 'format' | 'fileUrl' | 'filePublicId' | 'fileBytes'>) {
  if (input.format === 'GITHUB') {
    if (!parseGithubUrl(input.fileUrl)) {
      throw ApiError.badRequest('Đây không phải liên kết GitHub.', {
        fileUrl: 'Dán liên kết dạng https://github.com/ten-ban/ten-repo',
      });
    }
    return;
  }
  if (input.format === 'LINK') {
    if (!isWebUrl(input.fileUrl)) {
      throw ApiError.badRequest('Liên kết phải bắt đầu bằng http:// hoặc https://', { fileUrl: 'Liên kết không hợp lệ.' });
    }
    return;
  }
  if (!input.filePublicId || input.fileBytes < 1) {
    throw ApiError.badRequest('Tệp chưa tải lên xong.', { fileUrl: 'Tải tệp lên trước khi đăng.' });
  }
}

/** A folder must belong to the document's subject. */
export async function assertFolder(folderId: string | null | undefined, subjectId: string) {
  if (!folderId) return null;
  const folder = await db.query.subjectFolders.findFirst({ where: eq(subjectFolders.id, folderId) });
  if (!folder || folder.subjectId !== subjectId) {
    throw ApiError.badRequest('Thư mục không thuộc môn này.', { folderId: 'Chọn thư mục của môn này.' });
  }
  return folder.id;
}

/** The university's term, if one was picked, decides semester and school year. */
async function termFields(academicTermId: string | null | undefined, universityId: string) {
  if (!academicTermId) return {};
  const term = await db.query.academicTerms.findFirst({ where: eq(academicTerms.id, academicTermId) });
  if (!term || term.universityId !== universityId) {
    throw ApiError.badRequest('Kỳ học không thuộc trường của môn này.', { academicTermId: 'Chọn lại kỳ học.' });
  }
  return { academicTermId: term.id, semester: term.semester, schoolYear: term.schoolYear };
}

/** A video in the video store must be the caller's own, and really there, within the size limit. */
export async function assertVideoFile(userId: string, input: { format: string; filePublicId?: string | null }) {
  const id = input.filePublicId;
  if (!videoStore.isKey(id)) {
    if (input.format === 'VIDEO') throw ApiError.badRequest('Video chưa được tải lên.', { fileUrl: 'Tải lại video.' });
    return;
  }
  const key = videoStore.keyOf(id);
  if (input.format !== 'VIDEO' || !key.startsWith(`videos/${userId}/`)) throw ApiError.badRequest('Tệp video không hợp lệ.', { fileUrl: 'Tải lại video.' });
  const size = await videoStore.size(key);
  if (size === null) throw ApiError.badRequest('Video chưa tải lên xong. Hãy thử lại.', { fileUrl: 'Tải lại video.' });
  if (size > MAX_VIDEO_BYTES) {
    await videoStore.remove(key);
    throw ApiError.tooLarge('Video lớn hơn giới hạn 100 MB.');
  }
}

/** Subjects and lecturers to store: directory lecturers take their profile name. */
async function resolvedLinks(input: Parameters<typeof normalizeDocLinks>[0]) {
  const n = normalizeDocLinks(input);
  if (n.lecturers) n.lecturers = await Promise.all(n.lecturers.map(async (l) => {
    const ref = await lecturerForDocument(l.lecturerId);
    return ref ? { lecturerId: ref.id, name: ref.fullName.slice(0, 120) } : { lecturerId: null, name: l.name };
  }));
  return n;
}

export async function createDocument(
  uploaderId: string,
  input: CreateDocumentInput,
  options: { status?: DocumentSummaryDto['status'] } = {},
) {
  // Several subjects: the first is the main one (mirrored in subject_id / folder_id).
  if (input.subjects?.length) input = { ...input, subjectId: input.subjects[0]!.subjectId, folderId: input.subjects[0]!.folderId ?? null };
  const subject = await db.query.subjects.findFirst({ where: eq(subjects.id, input.subjectId) });
  if (!subject) {
    throw ApiError.badRequest('Môn học không tồn tại.', { subjectId: 'Unknown subject.' });
  }
  const linkSet = await resolvedLinks(input);
  assertSource(input);
  await assertVideoFile(uploaderId, input);
  const term = await termFields(input.academicTermId, subject.universityId);
  const folderId = await assertFolder(input.folderId, subject.id);
  const isLink = isExternalFormat(input.format);
  // A lecturer picked from the directory: the profile's name is the one shown.
  const lecturerRef = await lecturerForDocument(input.lecturerId);
  // YouTube and Canva: save the full design address and a cover picture.
  let fileUrl = input.fileUrl;
  let thumbnailUrl = input.thumbnailUrl ?? null;
  if (input.format === 'LINK' && isPreviewableLink(fileUrl)) {
    const found = await previewLink(fileUrl).catch(() => null);
    if (found) {
      if (found.url !== fileUrl && isWebUrl(found.url)) fileUrl = found.url;
      thumbnailUrl ??= found.thumbnailUrl;
    }
  }

  const created = await db.transaction(async (tx) => {
  const [made] = await tx
    .insert(documents)
    .values({
      title: input.title,
      description: input.description,
      type: input.type,
      format: input.format,
      languages: resolveLanguages(input),
      fileUrl,
      filePublicId: isLink ? '' : input.filePublicId,
      fileBytes: isLink ? 0 : input.fileBytes,
      pages: input.fileCount != null ? null : (input.pages ?? null),
      fileCount: input.fileCount ?? null,
      thumbnailUrl: thumbnailUrl ?? (isLink ? null : storage.thumbnailFor(input.filePublicId, input.format)),
      guide: input.guide?.trim() || null,
      internal: input.internal ?? false,
      allowDownload: input.allowDownload ?? true,
      allowShare: input.allowShare ?? true,
      year: input.year,
      semester: input.semester,
      schoolYear: input.schoolYear ?? null,
      lecturer: lecturerRef ? lecturerRef.fullName.slice(0, 120) : input.lecturer?.trim() || null,
      lecturerId: lecturerRef?.id ?? null,
      period: input.period?.trim() || null,
      ...term,
      folderId,
      status: options.status ?? 'PUBLISHED',
      universityId: subject.universityId,
      subjectId: input.subjectId,
      uploaderId,
    })
    .returning({ id: documents.id });
  await links.writeLinks(tx, made!.id, subject.universityId, { subjects: linkSet.subjects, lecturers: linkSet.lecturers ?? [] });
  return made!;
  });

  const tagIds = await tagIdsFor(input.tags);
  if (tagIds.length) {
    await db
      .insert(documentTags)
      .values(tagIds.map((tagId) => ({ documentId: created.id, tagId })))
      .onConflictDoNothing();
  }

  const row = await db.query.documents.findFirst({
    where: eq(documents.id, created.id),
    with: documentWith,
  });
  return toDocumentSummary(row!);
}

async function assertCanEdit(documentId: string, userId: string, role: string) {
  const doc = await db.query.documents.findFirst({ where: eq(documents.id, documentId) });
  if (!doc) throw ApiError.notFound('Tài liệu không còn tồn tại.');
  if (doc.uploaderId !== userId && role !== 'ADMIN' && role !== 'MODERATOR') {
    throw ApiError.forbidden('Bạn chỉ có thể sửa tài liệu do mình đăng.');
  }
  return doc;
}

/** What to write for the page / file count: the unit that is set wins, and the other is cleared. */
export function countFields(i: { pages?: number | null; fileCount?: number | null }) {
  if (i.fileCount != null) return { pages: null, fileCount: i.fileCount };
  if (i.pages != null) return { pages: i.pages, fileCount: null };
  return { ...(i.pages === null ? { pages: null } : {}), ...(i.fileCount === null ? { fileCount: null } : {}) };
}

export async function updateDocument(
  id: string,
  userId: string,
  role: string,
  input: UpdateDocumentInput,
) {
  const doc = await assertCanEdit(id, userId, role);
  const term =
    input.academicTermId !== undefined
      ? input.academicTermId
        ? await termFields(input.academicTermId, input.universityId ?? doc.universityId)
        : { academicTermId: null }
      : {};

  if (input.subjects?.length) input = { ...input, subjectId: input.subjects[0]!.subjectId, folderId: input.subjects[0]!.folderId ?? null };
  const linkSet = await resolvedLinks({ ...input, subjectId: input.subjects?.length ? input.subjectId : undefined });
  const subjectId = input.subjectId ?? doc.subjectId;
  // Moving to another subject leaves the old subject's folder behind.
  const folder =
    input.folderId !== undefined
      ? { folderId: await assertFolder(input.folderId, subjectId) }
      : input.subjectId && input.subjectId !== doc.subjectId
        ? { folderId: null }
        : {};

  await db.transaction(async (tx) => {
  await tx
    .update(documents)
    .set({
      title: input.title,
      description: input.description,
      type: input.type,
      year: input.year,
      semester: input.semester,
      schoolYear: input.schoolYear,
      ...(input.lecturerId !== undefined || input.lecturer !== undefined ? await lecturerFields(input) : {}),
      ...(input.period !== undefined ? { period: input.period?.trim() || null } : {}),
      ...(input.guide !== undefined ? { guide: input.guide?.trim() || null } : {}),
      ...countFields(input),
      internal: input.internal,
      allowDownload: input.allowDownload,
      allowShare: input.allowShare,
      ...(input.languages !== undefined || input.language !== undefined ? { languages: resolveLanguages(input) } : {}),
      subjectId: input.subjectId,
      universityId: input.universityId,
      ...term,
      ...folder,
    })
    .where(eq(documents.id, id));
  // The link tables follow in the same transaction: a full list replaces them; a change of the single subject
  // or lecturer fields (older clients) replaces only the main one.
  if (linkSet.subjects) await links.writeLinks(tx, id, input.universityId ?? doc.universityId, { subjects: linkSet.subjects, lecturers: null });
  else if (input.subjectId !== undefined || input.folderId !== undefined) await links.syncPrimarySubject(tx, id);
  if (input.lecturers) await links.writeLinks(tx, id, input.universityId ?? doc.universityId, { subjects: null, lecturers: linkSet.lecturers ?? [] });
  else if (input.lecturerId !== undefined || input.lecturer !== undefined) await links.syncPrimaryLecturer(tx, id);
  });

  if (input.tags) {
    await db.delete(documentTags).where(eq(documentTags.documentId, id));
    const tagIds = await tagIdsFor(input.tags);
    if (tagIds.length) {
      await db.insert(documentTags).values(tagIds.map((tagId) => ({ documentId: id, tagId })));
    }
  }

  const row = await db.query.documents.findFirst({
    where: eq(documents.id, id),
    with: documentWith,
  });
  return toDocumentSummary(row!);
}

export async function deleteDocument(id: string, userId: string, role: string) {
  const doc = await assertCanEdit(id, userId, role);
  await db.delete(documents).where(eq(documents.id, id));
  if (!isExternalFormat(doc.format) && doc.filePublicId) await storage.destroy(doc.filePublicId);
}

/** Lecturer text and link for an update: a picked profile wins; typing a name by hand drops the link. */
async function lecturerFields(input: { lecturer?: string | null; lecturerId?: string | null }) {
  const ref = await lecturerForDocument(input.lecturerId);
  if (ref) return { lecturer: ref.fullName.slice(0, 120), lecturerId: ref.id };
  return { ...(input.lecturer !== undefined ? { lecturer: input.lecturer?.trim() || null } : {}), lecturerId: null };
}

/** The document's row when this viewer may have its file; throws the reason when not. */
export async function assertDownloadable(id: string, viewer?: Viewer) {
  const doc = await db.query.documents.findFirst({
    where: eq(documents.id, id),
    columns: { id: true, title: true, version: true, uploaderId: true, format: true, fileUrl: true, filePublicId: true, internal: true, allowDownload: true, allowShare: true, status: true, visibility: true },
  });
  if (!doc || doc.status === 'REMOVED') throw ApiError.notFound('Tài liệu không còn tồn tại.');
  if (doc.internal && !viewer) throw ApiError.unauthorized('Tài liệu lưu hành nội bộ. Vui lòng đăng nhập để xem.');
  if (!(await canOpen('document', doc, viewer))) throw ApiError.forbidden('Tài liệu riêng tư: bạn chưa được thêm vào danh sách xem.');
  if (!documentPolicy(doc).allowDownload && !manages(viewer, doc.uploaderId)) {
    throw ApiError.forbidden(
      doc.format === 'LINK' ? 'Tài liệu lưu hành nội bộ: chỉ xem được trong Kaned.' : 'Tài liệu lưu hành nội bộ: không cho phép tải về.',
    );
  }
  return doc;
}

/** Counts the download and hands back the file URL, unless an internal document forbids it. */
export async function registerDownload(id: string, viewer?: Viewer) {
  await assertDownloadable(id, viewer);
  const [row] = await db
    .update(documents)
    .set({ downloads: sql`${documents.downloads} + 1` })
    .where(eq(documents.id, id))
    .returning({
      fileUrl: documents.fileUrl,
      filePublicId: documents.filePublicId,
      title: documents.title,
      format: documents.format,
      downloads: documents.downloads,
    });

  if (!row) throw ApiError.notFound('Tài liệu không còn tồn tại.');
  const { filePublicId: _id, ...rest } = row;
  return { ...rest, fileUrl: storage.deliveryUrl(row, { attachment: true }) };
}

/** The cover picture of an internal link, served by Kaned so its address (a YouTube id) stays hidden. */
const COVER_HOSTS = /^(i\.ytimg\.com|img\.youtube\.com|([\w-]+\.)*canva\.com|res\.cloudinary\.com)$/;
export async function documentCover(id: string): Promise<{ type: string; body: ArrayBuffer } | null> {
  const doc = await db.query.documents.findFirst({ where: eq(documents.id, id), columns: { thumbnailUrl: true, status: true } });
  if (!doc?.thumbnailUrl || doc.status === 'REMOVED') return null;
  let url: URL;
  try {
    url = new URL(doc.thumbnailUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !COVER_HOSTS.test(url.hostname)) return null;
  const r = await fetch(url, { signal: AbortSignal.timeout(6000) }).catch(() => null);
  const type = r?.headers.get('content-type') ?? '';
  if (!r?.ok || !type.startsWith('image/')) return null;
  return { type, body: await r.arrayBuffer() };
}

export async function toggleBookmark(documentId: string, userId: string) {
  const existing = await db.query.bookmarks.findFirst({
    where: and(eq(bookmarks.userId, userId), eq(bookmarks.documentId, documentId)),
  });

  if (existing) {
    await db
      .delete(bookmarks)
      .where(and(eq(bookmarks.userId, userId), eq(bookmarks.documentId, documentId)));
    return { bookmarked: false };
  }

  await db.insert(bookmarks).values({ userId, documentId }).onConflictDoNothing();
  return { bookmarked: true };
}

export async function upsertReview(documentId: string, userId: string, input: ReviewInput) {
  const document = await db.query.documents.findFirst({ where: eq(documents.id, documentId) });
  if (!document) throw ApiError.notFound('Tài liệu không còn tồn tại.');
  if (document.uploaderId === userId) throw ApiError.badRequest('Bạn không thể đánh giá tài liệu của chính mình.');

  await db
    .insert(reviews)
    .values({ userId, documentId, score: input.score, comment: input.comment })
    .onConflictDoUpdate({
      target: [reviews.userId, reviews.documentId],
      set: { score: input.score, comment: input.comment, updatedAt: new Date() },
    });

  // Keep the denormalised rating on the document in step with the reviews.
  const [aggregate] = await db
    .select({
      avg: sql<number>`coalesce(avg(${reviews.score}), 0)::float8`,
      total: count(),
    })
    .from(reviews)
    .where(eq(reviews.documentId, documentId));

  await db
    .update(documents)
    .set({ ratingAvg: aggregate?.avg ?? 0, ratingCount: aggregate?.total ?? 0 })
    .where(eq(documents.id, documentId));

  const review = await db.query.reviews.findFirst({
    where: and(eq(reviews.userId, userId), eq(reviews.documentId, documentId)),
    with: { user: { with: userWith } },
  });

  return toReview(review!);
}

/** Documents the signed-in user saved, used by the "Saved" page. */
export async function listBookmarked(userId: string) {
  const rows = await db.query.bookmarks.findMany({
    where: eq(bookmarks.userId, userId),
    orderBy: desc(bookmarks.createdAt),
    with: { document: { with: documentWith } },
  });

  return rows
    .filter((r) => r.document)
    .map((r) => toDocumentSummary(r.document, { isBookmarked: true }));
}
