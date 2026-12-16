import { z } from 'zod';

/* ───────── Miếu Qua Môn: offerings, kept so admins can read them ───────── */

export const FORTUNE_GRADES = ['Thượng thượng', 'Thượng cát', 'Trung cát', 'Tiểu cát', 'Bình an'] as const;
export type FortuneGradeName = (typeof FORTUNE_GRADES)[number];

/** Collapse runs of whitespace and drop control characters from visitor text. */
const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

/** What the page sends when someone lights incense. Visitor text, so trimmed, cleaned and bounded. */
export const shrineOfferingSchema = z.object({
  name: z.string().transform(clean).pipe(z.string().min(1, 'Xin ghi khấn danh của bạn.').max(60)),
  prayer: z.string().max(400).transform(clean).pipe(z.string().min(1, 'Xin ghi lời cầu nguyện.').max(160)),
  fortune: z.number().int().min(1).max(999),
  grade: z.enum(FORTUNE_GRADES),
});
export type ShrineOfferingInput = z.input<typeof shrineOfferingSchema>;

/** Admin list: newest first, searchable by name or prayer. */
export const shrineOfferingQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ShrineOfferingQuery = z.infer<typeof shrineOfferingQuerySchema>;

/** Admin: hard-delete offerings by id. Gone from the database, no undo. */
export const shrineOfferingDeleteSchema = z.object({
  ids: z.array(z.string().uuid()).min(1, 'Chọn ít nhất một lời nguyện.').max(100),
});
export type ShrineOfferingDeleteInput = z.infer<typeof shrineOfferingDeleteSchema>;

export interface ShrineOfferingDto {
  id: string;
  name: string;
  prayer: string;
  fortune: number;
  grade: FortuneGradeName;
  createdAt: string;
  /** The signed-in account that made the offering, if any. */
  user: { id: string; name: string; email: string; avatarUrl: string | null } | null;
}
