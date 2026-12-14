import { z } from 'zod';

/** A file a document used before it was replaced (document_file_versions). */
export interface DocumentFileVersionDto {
  id: string;
  format: string;
  fileUrl: string;
  bytes: number | null;
  pages: number | null;
  replacedAt: string;
  replacedBy: { id: string; name: string } | null;
}

export interface DocumentFileHistoryDto {
  current: { format: string; fileUrl: string; bytes: number | null; pages: number | null; updatedAt: string };
  versions: DocumentFileVersionDto[];
}

export const fileVersionDeleteSchema = z.object({
  /** Versions to delete for good; `all` deletes every old version. The current file is never in this list. */
  ids: z.array(z.string().uuid()).max(200).optional(),
  all: z.boolean().optional(),
});
export type FileVersionDeleteInput = z.infer<typeof fileVersionDeleteSchema>;

export interface FileDeleteResultDto {
  deleted: string[];
  /** Kept in the list: the storage refused or failed. */
  failed: { id: string; reason: string }[];
}

/** A file found in storage that no database row points at. */
export interface OrphanFileDto {
  publicId: string;
  store: 'cloudinary-raw' | 'cloudinary-image' | 'video';
  url: string;
  bytes: number | null;
  createdAt: string;
  /** The uploader folder the file sits in (Cloudinary <folder>/<userId>/…, videos/<userId>/…). */
  ownerId: string | null;
  suggestions: { documentId: string; title: string; score: number }[];
}

export interface OrphanScanDto {
  scannedAt: string;
  totalFiles: number;
  matched: OrphanFileDto[];
  unmatched: OrphanFileDto[];
  /** Files newer than this are skipped (still uploading or just replaced). */
  minAgeHours: number;
}

export const orphanAttachSchema = z.object({ publicId: z.string().min(1).max(400), store: z.enum(['cloudinary-raw', 'cloudinary-image', 'video']), documentId: z.string().uuid() });
export const orphanDeleteSchema = z.object({ files: z.array(z.object({ publicId: z.string().min(1).max(400), store: z.enum(['cloudinary-raw', 'cloudinary-image', 'video']) })).min(1).max(200) });

/** The uploader id in a storage path: "<folder>/<userId>/name" or "videos/<userId>/name" (publicId may start with "vs:"). */
export function storageOwner(publicId: string): string | null {
  const parts = publicId.replace(/^vs:/, '').split('/');
  const uuid = parts.find((p) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p));
  return uuid ?? null;
}

/** Words of a file name, without the random suffix and extension: "de-thi-csd201-a1b2c3d4e5f6.pdf" → "de thi csd201". */
export function fileSlug(publicId: string): string {
  const name = publicId.split('/').pop() ?? '';
  return name
    .replace(/\.[a-z0-9]{1,8}$/i, '')
    .replace(/-[0-9a-f]{12}$/i, '')
    .replace(/^\d{10,}-?/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Whether any stored value points at a file. `refs` holds every public id and URL found in the database;
 * a URL counts when it contains the public id as a whole path part.
 */
export function isReferenced(publicId: string, refs: { ids: ReadonlySet<string>; urls: readonly string[] }): boolean {
  const id = publicId.replace(/^vs:/, '');
  if (refs.ids.has(publicId) || refs.ids.has(id) || refs.ids.has(`vs:${id}`)) return true;
  const enc = id.split('/').map(encodeURIComponent).join('/');
  return refs.urls.some((u) => {
    for (const k of [id, enc]) {
      const i = u.indexOf(k);
      if (i < 0) continue;
      const before = u[i - 1];
      const after = u[i + k.length];
      if ((before === '/' || before === ':' || i === 0) && (after === undefined || after === '.' || after === '?' || after === '#' || after === '"')) return true;
    }
    return false;
  });
}

/**
 * Documents a lost file may have belonged to: same uploader folder, and words of the file name shared with the
 * title. Best first, at most `max`; a score of 0 is no suggestion.
 */
export function suggestDocuments(publicId: string, docs: readonly { id: string; title: string; uploaderId: string }[], max = 3) {
  const owner = storageOwner(publicId);
  const words = new Set(fileSlug(publicId).split(' ').filter((w) => w.length >= 2));
  return docs
    .map((d) => {
      const t = new Set(fold(d.title).split(' ').filter((w) => w.length >= 2));
      const shared = [...words].filter((w) => t.has(w)).length;
      const sameOwner = owner !== null && d.uploaderId === owner;
      const score = (sameOwner ? 1 : 0) + (words.size ? shared / words.size : 0) * 2;
      return { documentId: d.id, title: d.title, score: sameOwner || shared ? Math.round(score * 100) / 100 : 0 };
    })
    .filter((s) => s.score >= 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, max);
}
