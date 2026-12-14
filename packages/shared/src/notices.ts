import { z } from 'zod';

/** Kinds of academic notice shown on the learner dashboard. */
/** SYSTEM: an announcement from Kaned itself, not from a school. */
export const NOTICE_KINDS = ['EXAM', 'REGISTRATION', 'FEE', 'SCHEDULE', 'ASSIGNMENT', 'EVENT', 'SYSTEM', 'OTHER'] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];
export const NOTICE_KIND_LABELS: Record<NoticeKind, string> = {
  EXAM: 'Lịch thi',
  REGISTRATION: 'Đăng ký môn',
  FEE: 'Học phí',
  SCHEDULE: 'Lịch học',
  ASSIGNMENT: 'Bài tập & nộp bài',
  EVENT: 'Sự kiện',
  SYSTEM: 'Hệ thống',
  OTHER: 'Khác',
};

export const noticeInputSchema = z.object({
  title: z.string().trim().min(3, 'Nhập tiêu đề (ít nhất 3 ký tự).').max(160, 'Tiêu đề tối đa 160 ký tự.'),
  body: z.string().trim().min(3, 'Nhập mô tả.').max(4000, 'Mô tả tối đa 4.000 ký tự.'),
  link: z
    .string()
    .trim()
    .max(500)
    .url('Liên kết phải là địa chỉ web đầy đủ, ví dụ https://…')
    .nullable()
    .optional()
    .or(z.literal('').transform(() => null)),
  deadline: z.string().datetime({ offset: true, message: 'Chọn hạn chót.' }),
  kind: z.enum(NOTICE_KINDS),
  /** Only learners of this school see it; null means everyone. */
  universityId: z.string().nullable().optional(),
  pinned: z.boolean().optional(),
});
export type NoticeInput = z.infer<typeof noticeInputSchema>;

export interface NoticeDto {
  id: string;
  title: string;
  body: string;
  link: string | null;
  deadline: string;
  kind: NoticeKind;
  pinned: boolean;
  university: { id: string; code: string } | null;
  author: { id: string; name: string; avatarUrl: string | null; role?: 'STUDENT' | 'MODERATOR' | 'ADMIN' } | null;
  createdAt: string;
  updatedAt: string;
  /** Learner side: when this learner marked it read. */
  readAt?: string | null;
  /** Learner side: kept under "Yêu thích". */
  starred?: boolean;
  /** Admin side: how many marked it read, out of how many it is shown to. */
  readCount?: number;
  audience?: number;
}

export interface NoticeReaderDto {
  user: { id: string; name: string; email: string; avatarUrl: string | null };
  readAt: string;
}
