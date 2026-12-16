import { z } from 'zod';
import { LECTURER_GENDERS, LECTURER_GENDER_LABELS, type LecturerGender } from './lecturers.js';

/**
 * Hồ sơ sinh viên: a roster admins keep (admins only, never shown to students). A record stands on its own; when a
 * Kaned account has the same email, or the same student code at the same school, it is shown alongside.
 */

export const STUDENT_GENDERS = LECTURER_GENDERS;
export type StudentGender = LecturerGender;
export const STUDENT_GENDER_LABELS = LECTURER_GENDER_LABELS;

/** Latest study status (trạng thái học tập gần nhất). */
export const STUDY_STATUSES = ['STUDYING', 'RESERVED', 'SUSPENDED', 'DROPPED', 'GRADUATED'] as const;
export type StudyStatus = (typeof STUDY_STATUSES)[number];
export const STUDY_STATUS_LABELS: Record<StudyStatus, string> = {
  STUDYING: 'Đang học',
  RESERVED: 'Bảo lưu',
  SUSPENDED: 'Đình chỉ',
  DROPPED: 'Thôi học',
  GRADUATED: 'Đã tốt nghiệp',
};

/** Highest term number (kỳ) a student can be in. */
export const STUDENT_MAX_TERM = 20;

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

export const studentInputSchema = z.object({
  fullName: z.string().trim().min(2, 'Nhập họ và tên.').max(120, 'Họ tên tối đa 120 ký tự.'),
  /** Mã số sinh viên, kept upper case without spaces. */
  studentCode: optText(32)
    .transform((v) => (v ? v.replace(/\s+/g, '').toUpperCase() : null))
    .refine((v) => !v || /^[\p{L}\p{N}._-]+$/u.test(v), 'Mã số sinh viên chỉ gồm chữ, số, dấu chấm, gạch.'),
  universityId: z.string().uuid('Chọn trường.').nullish().transform((v) => v ?? null),
  email: optText(160).refine((v) => !v || z.string().email().safeParse(v).success, 'Email không hợp lệ.'),
  phone: optText(32).refine((v) => !v || /^[+\d][\d\s.()-]{5,30}$/.test(v), 'Số điện thoại không hợp lệ.'),
  gender: z.enum(STUDENT_GENDERS).nullish().transform((v) => v ?? null),
  /** Ngày sinh, YYYY-MM-DD. */
  birthDate: z
    .string()
    .trim()
    .nullish()
    .transform((v) => v || null)
    .refine((v) => !v || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && v <= new Date().toISOString().slice(0, 10) && v >= '1900-01-01'), 'Ngày sinh không hợp lệ.'),
  studyStatus: z.enum(STUDY_STATUSES).nullish().transform((v) => v ?? null),
  /** Latest term the student was in (kỳ 1, kỳ 2…). */
  term: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : v),
    z.coerce
      .number({ invalid_type_error: 'Kỳ là một số.' })
      .int('Kỳ là số nguyên.')
      .min(1, 'Kỳ từ 1 trở lên.')
      .max(STUDENT_MAX_TERM, `Kỳ tối đa ${STUDENT_MAX_TERM}.`)
      .nullable(),
  ),
  /** Thông tin thêm. */
  note: optText(2000),
});
export type StudentInput = z.input<typeof studentInputSchema>;

/** Put on or take off the blacklist; a reason is required to put on. */
export const studentBlacklistSchema = z
  .object({
    blacklisted: z.boolean(),
    reason: optText(500),
  })
  .refine((v) => !v.blacklisted || Boolean(v.reason && v.reason.length >= 3), { message: 'Nhập lý do (ít nhất 3 ký tự).', path: ['reason'] });
export type StudentBlacklistInput = z.input<typeof studentBlacklistSchema>;

export const studentQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  universityId: z.string().uuid().optional(),
  status: z.enum(STUDY_STATUSES).optional(),
  /** only: just the blacklist; clean: everyone not on it. */
  list: z.enum(['only', 'clean']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type StudentQuery = z.input<typeof studentQuerySchema>;

export interface StudentDto {
  id: string;
  fullName: string;
  studentCode: string | null;
  university: { id: string; code: string; nameVi: string; color: string } | null;
  email: string | null;
  phone: string | null;
  gender: StudentGender | null;
  birthDate: string | null;
  studyStatus: StudyStatus | null;
  term: number | null;
  note: string | null;
  blacklisted: boolean;
  blacklistReason: string | null;
  blacklistedAt: string | null;
  blacklistedBy: { id: string; name: string } | null;
  /** The Kaned account with the same email, or the same code at the same school. */
  account: { id: string; name: string; email: string; avatarUrl: string | null } | null;
  createdAt: string;
  updatedAt: string;
}

export interface StudentStatsDto {
  total: number;
  byStatus: Record<StudyStatus, number>;
  blacklisted: number;
  /** Records with a matching Kaned account. */
  withAccount: number;
}

/** "Kỳ 5 · Đang học", or what there is of it. */
export function studyLine(s: { studyStatus: StudyStatus | null; term: number | null }): string | null {
  const parts = [s.term ? `Kỳ ${s.term}` : null, s.studyStatus ? STUDY_STATUS_LABELS[s.studyStatus] : null].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}
