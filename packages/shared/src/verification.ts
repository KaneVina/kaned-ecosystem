import { z } from 'zod';

/*
 * Two-step account verification for students.
 *  1. School and student code (mã số sinh viên), checked against the school's student roster. A match marks the
 *     account as a verified student of that school and fills the profile from the roster.
 *  2. A 5-character Kaned code from someone already on Kaned (shown in their profile) or from an admin. It says
 *     who brought the new student in, so each code works once and only for 5 minutes.
 * Admins and moderators are not asked; an admin may also approve an account by hand.
 */

export const INVITE_CODE_LENGTH = 5;
export const INVITE_CODE_TTL_SECONDS = 5 * 60;
/** Letters and digits without the look-alikes (0/O, 1/I/L), so a code read aloud or from a screen is typed right. */
export const INVITE_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Upper case, spaces and dashes dropped (a code pasted as "AB3 7K" or "ab37k" still works). */
export function normaliseInviteCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, INVITE_CODE_LENGTH);
}

/** A valid code: 5 characters from the alphabet, with at least one letter and one digit. */
export function isInviteCode(code: string): boolean {
  if (code.length !== INVITE_CODE_LENGTH) return false;
  if (![...code].every((c) => INVITE_CODE_ALPHABET.includes(c))) return false;
  return /[A-Z]/.test(code) && /\d/.test(code);
}

/** A new code from `random` (0 ≤ x < 1), always with at least one letter and one digit. */
export function makeInviteCode(random: () => number = Math.random): string {
  const pick = (set: string) => set[Math.floor(random() * set.length)]!;
  const letters = INVITE_CODE_ALPHABET.replace(/\d/g, '');
  const digits = INVITE_CODE_ALPHABET.replace(/\D/g, '');
  for (;;) {
    const code = Array.from({ length: INVITE_CODE_LENGTH }, () => pick(INVITE_CODE_ALPHABET)).join('');
    if (isInviteCode(code)) return code;
    // rare: all letters or all digits; swap one place for the missing kind
    const i = Math.floor(random() * INVITE_CODE_LENGTH);
    const fixed = code.slice(0, i) + (/\d/.test(code) ? pick(letters) : pick(digits)) + code.slice(i + 1);
    if (isInviteCode(fixed)) return fixed;
  }
}

export const verifyStudentSchema = z.object({
  universityId: z.string().uuid('Chọn trường.'),
  studentCode: z
    .string()
    .trim()
    .min(1, 'Nhập mã số sinh viên.')
    .max(32)
    .transform((v) => v.replace(/\s+/g, '').toUpperCase()),
});
export type VerifyStudentInput = z.infer<typeof verifyStudentSchema>;

export const verifyCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .max(16)
    .transform(normaliseInviteCode)
    .refine(isInviteCode, `Mã gồm ${INVITE_CODE_LENGTH} ký tự chữ và số.`),
});

/** How an account passed step 2. */
/** MOVED: the student code came over from the person's older account, with a code made there. */
/**
 * A student code already verified on another account moves only with a code made on that account (its profile):
 * proof that the same person holds both. Both steps then count as done here, and the older account loses the code.
 */
export const claimStudentSchema = verifyStudentSchema.extend({ code: verifyCodeSchema.shape.code });
export type ClaimStudentInput = z.infer<typeof claimStudentSchema>;

export const KANED_VERIFIED_VIA = ['CODE', 'ADMIN', 'LEGACY', 'MOVED'] as const;
export type KanedVerifiedVia = (typeof KANED_VERIFIED_VIA)[number];

export interface VerificationDto {
  /** False for admins and moderators: the steps are not asked of them. */
  required: boolean;
  /** Step 1 done: the student code matched the school's roster (or an admin approved). */
  student: boolean;
  /** Step 2 done: a Kaned code (or an admin, or an account from before verification existed). */
  kaned: boolean;
  via: KanedVerifiedVia | null;
  /** Who brought the account in, when it came with a code. */
  invitedBy: { id: string; name: string } | null;
}

/** Whether the account still has a verification step to take. */
export const needsVerification = (v: Pick<VerificationDto, 'required' | 'student' | 'kaned'> | null | undefined) => Boolean(v && v.required && (!v.student || !v.kaned));

export interface InviteCodeDto {
  code: string;
  expiresAt: string;
}

export interface MyInviteDto {
  /** The code still valid, if any. */
  active: InviteCodeDto | null;
  /** Accounts that joined with one of this person's codes. */
  invited: number;
}
