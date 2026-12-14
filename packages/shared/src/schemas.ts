import { passCriteriaValuesSchema } from './passCriteria.js';
import { z } from 'zod';
import {
  DOCUMENT_LANGUAGES,
  DOCUMENT_SORTS,
  DOCUMENT_TYPES,
  FILE_FORMATS,
  MAX_UPLOAD_BYTES,
  MAX_VIDEO_BYTES,
  SEMESTERS,
  languageCode,
  sortLanguages,
} from './domain.js';

/* ------------------------------------------------------------------ auth */

export const emailSchema = z
  .string()
  .trim()
  .min(1, 'Enter your email address.')
  .email('That does not look like an email address.')
  .max(190)
  .transform((v) => v.toLowerCase());

export const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters.')
  .max(128, 'That password is too long.');

export const otpStartSchema = z.object({
  name: z.string().trim().min(2, 'Nhập họ và tên.').max(80).optional(),
  email: emailSchema,
});
export const otpVerifySchema = z.object({
  email: emailSchema,
  code: z.string().trim().regex(/^\d{6}$/, 'Mã gồm 6 chữ số.'),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name.').max(80),
  email: emailSchema,
  password: passwordSchema,
  /** Proof the email was verified with a code (POST /auth/register/verify). */
  signupToken: z.string().max(1000).optional(),
  universityId: z.string().uuid().optional().nullable(),
  majorId: z.string().uuid().optional().nullable(),
  year: z.coerce.number().int().min(1).max(8).optional().nullable(),
  studentCode: z.string().trim().max(20).optional().nullable(),
  secondaryEmail: z.union([z.literal(''), z.string().trim().email('Email phụ không hợp lệ.').max(190)]).optional().nullable(),
  birthDate: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày sinh không hợp lệ.')]).optional().nullable(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER', '']).optional().nullable(),
  phone: z.union([z.literal(''), z.string().trim().regex(/^[+\d][\d\s.()-]{7,20}$/, 'Số điện thoại không hợp lệ.')]).optional().nullable(),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.'),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  bio: z.string().trim().max(280).optional().nullable(),
  universityId: z.string().uuid().optional().nullable(),
  majorId: z.string().uuid().optional().nullable(),
  year: z.coerce.number().int().min(1).max(8).optional().nullable(),
  avatarUrl: z.string().url('Dán một liên kết ảnh hợp lệ.').max(500).optional().nullable(),
  studentCode: z.string().trim().max(20).optional().nullable(),
  secondaryEmail: z.union([z.literal(''), z.string().trim().email('Email phụ không hợp lệ.').max(190)]).optional().nullable(),
  birthDate: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày sinh không hợp lệ.')]).optional().nullable(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER', '']).optional().nullable(),
  phone: z.union([z.literal(''), z.string().trim().regex(/^[+\d][\d\s.()-]{7,20}$/, 'Số điện thoại không hợp lệ.')]).optional().nullable(),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

/* -------------------------------------------------------------- documents */

const idList = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) => {
    if (!v) return undefined;
    const arr = Array.isArray(v) ? v : v.split(',');
    const cleaned = arr.map((s) => s.trim()).filter(Boolean);
    return cleaned.length ? cleaned : undefined;
  });

const numberList = z
  .union([z.string(), z.array(z.string()), z.number()])
  .optional()
  .transform((v) => {
    if (v === undefined) return undefined;
    const arr = Array.isArray(v) ? v : String(v).split(',');
    const nums = arr.map((s) => Number(String(s).trim())).filter((n) => Number.isFinite(n));
    return nums.length ? nums : undefined;
  });

export const documentQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  /** Search options: '1' = case-sensitive (cs), whole words only (ww). */
  cs: z.enum(['1']).optional(),
  ww: z.enum(['1']).optional(),
  universityId: idList,
  facultyId: z.string().optional(),
  majorId: z.string().optional(),
  subjectId: idList,
  type: idList,
  format: idList,
  year: numberList,
  semester: idList,
  /** The school's own terms (academic_terms ids), e.g. FPT "Fall 2026". */
  termId: idList,
  /** The school's own teaching periods, e.g. FPT "Block 10". */
  period: idList,
  minRating: z.coerce.number().min(0).max(5).optional(),
  uploaderId: z.string().optional(),
  bookmarkedBy: z.string().optional(),
  folderId: z.string().optional(),
  sort: z.enum(DOCUMENT_SORTS).default('downloads'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(48).default(12),
});
export type DocumentQuery = z.infer<typeof documentQuerySchema>;

/** A positive whole number, or null to clear it. Empty input counts as "not given". */
const countField = (max: number) => z.preprocess((v) => (v === '' ? undefined : v), z.union([z.null(), z.coerce.number().int().min(1).max(max)]).optional());
/** A document has a page count or a file count, never both. */
export const oneCountOnly = (v: { pages?: number | null; fileCount?: number | null }) => !(v.pages != null && v.fileCount != null);
export const ONE_COUNT_MESSAGE = 'Chỉ nhập số trang hoặc số tệp, không nhập cả hai.';

/**
 * The languages a document is written in: known codes (names such as "English" are read as their code), at
 * least one, each once, kept in the display order whatever order they were ticked in.
 */
export const documentLanguagesField = z
  .array(z.string().trim().min(1).max(30))
  .min(1, 'Chọn ít nhất một ngôn ngữ.')
  .max(DOCUMENT_LANGUAGES.length * 2)
  .superRefine((list, ctx) => {
    const unknown = list.filter((v) => !languageCode(v));
    if (unknown.length) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Ngôn ngữ không hỗ trợ: ${unknown.join(', ')}.` });
  })
  .transform((list) => sortLanguages(list.map((v) => languageCode(v)!)));

export const MAX_DOC_SUBJECTS = 5;
export const MAX_DOC_LECTURERS = 5;
export const documentSubjectLinkSchema = z.object({ subjectId: z.string().min(1), folderId: z.string().uuid().nullish() });
export const documentLecturerLinkSchema = z.object({ lecturerId: z.string().uuid().nullish(), name: z.string().trim().min(1).max(120) });
export type DocumentSubjectLink = z.infer<typeof documentSubjectLinkSchema>;
export type DocumentLecturerLink = z.infer<typeof documentLecturerLinkSchema>;

/**
 * The subjects and lecturers to store for a document: the lists when given (duplicates dropped, order kept), else the
 * single legacy fields. The first of each is the one mirrored into documents.subject_id / folder_id / lecturer.
 */
export function normalizeDocLinks(input: {
  subjectId?: string | null;
  folderId?: string | null;
  lecturer?: string | null;
  lecturerId?: string | null;
  subjects?: DocumentSubjectLink[] | null;
  lecturers?: DocumentLecturerLink[] | null;
}): { subjects: DocumentSubjectLink[] | null; lecturers: DocumentLecturerLink[] | null } {
  let subjects: DocumentSubjectLink[] | null = null;
  if (input.subjects?.length) {
    const seen = new Set<string>();
    subjects = input.subjects.filter((s) => !seen.has(s.subjectId) && Boolean(seen.add(s.subjectId))).slice(0, MAX_DOC_SUBJECTS);
  } else if (input.subjectId) subjects = [{ subjectId: input.subjectId, folderId: input.folderId ?? null }];
  let lecturers: DocumentLecturerLink[] | null = null;
  if (input.lecturers) {
    const seen = new Set<string>();
    lecturers = input.lecturers
      .map((l) => ({ lecturerId: l.lecturerId ?? null, name: l.name.trim() }))
      .filter((l) => l.name && !seen.has(l.lecturerId ?? `n:${l.name.toLowerCase()}`) && Boolean(seen.add(l.lecturerId ?? `n:${l.name.toLowerCase()}`)))
      .slice(0, MAX_DOC_LECTURERS);
  } else if (input.lecturer !== undefined || input.lecturerId !== undefined) {
    lecturers = input.lecturer?.trim() ? [{ lecturerId: input.lecturerId ?? null, name: input.lecturer.trim() }] : [];
  }
  return { subjects, lecturers };
}

export const createDocumentBase = z.object({
  title: z.string().trim().min(10, 'Make the title a little longer.').max(180),
  description: z.string().trim().min(30, 'Add a short description.').max(2000),
  type: z.enum(DOCUMENT_TYPES),
  format: z.enum(FILE_FORMATS),
  universityId: z.string().min(1, 'Choose a university.'),
  subjectId: z.string().min(1, 'Choose a subject.'),
  year: z.coerce.number().int().min(1).max(8),
  semester: z.enum(SEMESTERS),
  schoolYear: z.string().trim().max(20).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(8).default([]),
  /** Codes from DOCUMENT_LANGUAGES; left out means Vietnamese. */
  languages: documentLanguagesField.optional(),
  /** Older clients send one language by name ("Vietnamese"); read only when `languages` is missing. */
  language: z.string().trim().max(30).optional(),
  /** Which of the university's own terms this is from; fills semester and school year. */
  academicTermId: z.string().uuid().nullish(),
  /** Folder inside the subject, e.g. "Đề thi". */
  folderId: z.string().uuid().nullish(),
  /** Lecturer who taught it, optional. */
  lecturer: z.string().trim().max(120).nullish(),
  /** The lecturer's profile in the directory, when picked from the suggestions. */
  lecturerId: z.string().uuid().nullish(),
  /**
   * Every subject the document belongs to, main one first (max 5, all from one university), each with its own
   * folder. Without it, subjectId + folderId is the only subject (older clients keep working).
   */
  subjects: z.array(documentSubjectLinkSchema).min(1).max(MAX_DOC_SUBJECTS, `Tối đa ${MAX_DOC_SUBJECTS} môn.`).optional(),
  /** Every lecturer, first one shown first (max 5): from the directory (lecturerId) or typed (name only). */
  lecturers: z.array(documentLecturerLinkSchema).max(MAX_DOC_LECTURERS, `Tối đa ${MAX_DOC_LECTURERS} giảng viên.`).optional(),
  /** The school's own teaching period, e.g. FPT "Block 10 - Half 1". */
  period: z.string().trim().max(40).nullish(),
  /** How to download and use it, written by the uploader (GitHub documents). */
  guide: z.string().trim().max(1500).nullish(),
  // A file returned by Cloudinary after a direct browser upload, or, with
  // format LINK or GITHUB, the address of a document hosted elsewhere (no public id, 0 bytes).
  fileUrl: z.string().trim().url('Dán một liên kết hợp lệ, bắt đầu bằng https://').max(2000),
  filePublicId: z.string().max(300).default(''),
  fileBytes: z.coerce.number().int().min(0).max(MAX_VIDEO_BYTES).default(0),
  /** Real page count (PDF, slides…). */
  pages: countField(5000),
  /** For folders, archives and bundles: how many files. */
  fileCount: countField(20000),
  thumbnailUrl: z.string().url().optional().nullable(),
  /** Lưu hành nội bộ, and what viewers may do with it. */
  internal: z.boolean().default(false),
  allowDownload: z.boolean().default(true),
  allowShare: z.boolean().default(true),
});
export const createDocumentSchema = createDocumentBase.refine(oneCountOnly, { message: ONE_COUNT_MESSAGE, path: ['fileCount'] });
export type CreateDocumentInput = z.infer<typeof createDocumentSchema>;

// The version number is deliberately not here: only the admin schemas accept it, and unknown keys are stripped.
export const updateDocumentBase = createDocumentBase.partial().omit({
  fileUrl: true,
  filePublicId: true,
  fileBytes: true,
});
export const updateDocumentSchema = updateDocumentBase.refine(oneCountOnly, { message: ONE_COUNT_MESSAGE, path: ['fileCount'] });
export type UpdateDocumentInput = z.infer<typeof updateDocumentSchema>;

export const reviewSchema = z.object({
  score: z.coerce.number().int().min(1, 'Choose a star rating.').max(5),
  comment: z.string().trim().min(10, 'Write a few words about the document.').max(1000),
});
export type ReviewInput = z.infer<typeof reviewSchema>;

export const collectionSchema = z.object({
  name: z.string().trim().min(1, 'Give the collection a name.').max(60),
});
export type CollectionInput = z.infer<typeof collectionSchema>;

/* ----------------------------------------------------------------- grades */

export const gradeEntrySchema = z.object({
  subjectId: z.string().min(1),
  score10: z.coerce.number().min(0).max(10).nullable(),
  termNo: z.coerce.number().int().min(1).max(16).nullable().optional(),
  inProgress: z.boolean().optional().default(false),
  /** Component scores and ticked tasks, keyed by the subject's pass criterion id. */
  criteria: passCriteriaValuesSchema.optional(),
  /** An alternative code taken instead of this subject; only one counts. */
  takenAs: z.string().trim().max(24).nullable().optional(),
});
export type GradeEntryInputDto = z.infer<typeof gradeEntrySchema>;

export const saveGradesSchema = z.object({
  entries: z.array(gradeEntrySchema).max(300),
});
export type SaveGradesInput = z.infer<typeof saveGradesSchema>;

export const plannerQuerySchema = z.object({
  majorId: z.string().min(1, 'Choose a major.'),
  passMark: z.coerce.number().min(0).max(10).optional(),
});
export type PlannerQuery = z.infer<typeof plannerQuerySchema>;

/* ---------------------------------------------------------------- catalog */

export const subjectQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  universityId: z.string().optional(),
  facultyId: z.string().optional(),
  majorId: z.string().optional(),
  year: z.coerce.number().int().min(1).max(8).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(24),
});
export type SubjectQuery = z.infer<typeof subjectQuerySchema>;

/* ---------------------------------------------------------------- uploads */

export const uploadSignatureSchema = z.object({
  filename: z.string().trim().min(1).max(200),
  bytes: z.coerce.number().int().min(1).max(MAX_VIDEO_BYTES),
  mimeType: z.string().trim().max(120).optional(),
});
export type UploadSignatureInput = z.infer<typeof uploadSignatureSchema>;

/**
 * Which of a document's subjects the card should show as its own: the one being filtered, browsed or searched
 * (by code or name), else the main one (index 0).
 */
export function contextSubjectIndex(subjects: readonly { id: string; code: string; nameVi?: string; name?: string }[], ctx: { subjectIds?: readonly string[] | null; q?: string | null }): number {
  if (subjects.length < 2) return 0;
  if (ctx.subjectIds?.length) {
    const i = subjects.findIndex((s) => ctx.subjectIds!.includes(s.id));
    if (i >= 0) return i;
  }
  const q = (ctx.q ?? '').trim().toLowerCase();
  if (q) {
    const fold = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
    const fq = fold(q);
    const i = subjects.findIndex((s) => fold(s.code) === fq || fq.split(/\s+/).some((w) => w.length >= 3 && fold(s.code).startsWith(w)));
    if (i >= 0) return i;
    const j = subjects.findIndex((s) => fold(`${s.nameVi ?? ''} ${s.name ?? ''}`).includes(fq));
    if (j >= 0) return j;
  }
  return 0;
}
