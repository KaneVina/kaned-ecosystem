import { and, count, desc, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import {
  INVITE_CODE_TTL_SECONDS,
  makeInviteCode,
  type ClaimStudentInput,
  type CurrentUserDto,
  type InviteCodeDto,
  type MyInviteDto,
  type VerifyStudentInput,
} from '@kaned/shared';
import { randomInt } from 'node:crypto';
import { db } from '../../db/index.js';
import { inviteCodes, students, users } from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';
import { markUnverified, markVerified } from '../../lib/banned.js';
import { presentUser } from './auth.service.js';

/*
 * Two-step verification (packages/shared/src/verification.ts).
 *  1. verifyStudent: the school and student code must match the school's roster (students). The account is then a
 *     verified student and its profile is filled from the record (name, birth date, gender, phone, other email).
 *  2. useCode: a 5-character Kaned code from a member's profile or from an admin. It works once, for 5 minutes,
 *     and records who invited the account.
 * Failed attempts are limited per account, so neither the roster nor the codes can be guessed.
 */

const WINDOW_MS = 15 * 60_000;
const MAX_STUDENT_TRIES = 8;
const MAX_CODE_TRIES = 10;
const tries = new Map<string, number[]>();

function guard(key: string, max: number) {
  const now = Date.now();
  const list = (tries.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  tries.set(key, list);
  if (list.length >= max) {
    const wait = Math.ceil((WINDOW_MS - (now - list[0]!)) / 60_000);
    throw new ApiError(429, 'TOO_MANY_TRIES', `Bạn đã thử quá nhiều lần. Thử lại sau ${wait} phút.`);
  }
}
const failed = (key: string) => tries.set(key, [...(tries.get(key) ?? []), Date.now()]);
/** Tests start from a clean slate. */
export const resetTries = () => tries.clear();

async function account(userId: string) {
  const u = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { id: true, email: true, role: true, universityId: true, majorId: true, secondaryEmail: true, studentVerifiedAt: true, kanedVerifiedAt: true },
  });
  if (!u) throw ApiError.notFound('Tài khoản không còn tồn tại.');
  return u;
}

/** Step 1: school + student code against the roster; a match fills the profile. */
export async function verifyStudent(userId: string, input: VerifyStudentInput): Promise<CurrentUserDto> {
  const me = await account(userId);
  if (me.studentVerifiedAt) return presentUser(userId);
  const key = `s:${userId}`;
  guard(key, MAX_STUDENT_TRIES);

  const record = await db.query.students.findFirst({
    where: and(eq(students.universityId, input.universityId), sql`upper(${students.studentCode}) = ${input.studentCode}`),
  });
  if (!record) {
    failed(key);
    throw new ApiError(404, 'STUDENT_NOT_FOUND', 'Không tìm thấy mã số sinh viên này trong danh sách của trường. Kiểm tra lại trường và mã, hoặc nhờ admin duyệt.', {
      studentCode: 'Mã số sinh viên không có trong danh sách của trường.',
    });
  }
  if (record.blacklisted) throw new ApiError(403, 'STUDENT_BLOCKED', 'Hồ sơ sinh viên này đang bị khoá. Liên hệ admin Kaned.');
  const taken = await db.query.users.findFirst({ where: and(eq(users.studentRecordId, record.id), ne(users.id, userId)), columns: { id: true, email: true } });
  if (taken) {
    failed(key);
    // The masked address tells the owner which of their accounts holds it; nothing more about it is shown.
    throw new ApiError(
      409,
      'STUDENT_TAKEN',
      `Mã số sinh viên này đã được xác thực ở tài khoản ${maskEmail(taken.email)}. Nếu đó là tài khoản cũ của bạn, đăng nhập tài khoản đó, vào Hồ sơ tạo mã xác thực rồi nhập vào đây. Nếu không phải bạn, liên hệ admin Kaned.`,
      { studentCode: 'Mã số sinh viên đã được tài khoản khác xác thực.', owner: maskEmail(taken.email) },
    );
  }

  await applyRecord(userId, me, record, input);
  if (me.kanedVerifiedAt) markVerified(userId);
  return presentUser(userId);
}

/** a.b.c@fpt.edu.vn → a***c@fpt.edu.vn */
export function maskEmail(email: string) {
  const [name = '', domain = ''] = email.split('@');
  const shown = name.length <= 2 ? `${name[0] ?? ''}***` : `${name[0]}***${name[name.length - 1]}`;
  return `${shown}@${domain}`;
}

type Me = Awaited<ReturnType<typeof account>>;
type StudentRecord = typeof students.$inferSelect;

/** Marks step 1 done with the roster record and fills the profile from it. */
async function applyRecord(userId: string, me: Me, record: StudentRecord, input: VerifyStudentInput, extra: Partial<typeof users.$inferInsert> = {}, tx: Pick<typeof db, 'update'> = db) {
  const otherEmail = record.email && record.email.toLowerCase() !== me.email.toLowerCase() && !me.secondaryEmail ? record.email : undefined;
  await tx
    .update(users)
    .set({
      studentVerifiedAt: new Date(),
      studentRecordId: record.id,
      universityId: input.universityId,
      // A major from another school no longer fits.
      ...(me.universityId && me.universityId !== input.universityId ? { majorId: null } : {}),
      studentCode: record.studentCode ?? input.studentCode,
      // The roster is the school's own record: it fills what it knows.
      name: record.fullName,
      ...(record.birthDate ? { birthDate: record.birthDate } : {}),
      ...(record.gender ? { gender: record.gender } : {}),
      ...(record.phone ? { phone: record.phone } : {}),
      ...(otherEmail ? { secondaryEmail: otherEmail } : {}),
      ...extra,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
}

/**
 * The student code is verified on another account: it moves here only with a code made on that account. That
 * proves the same person holds both; both steps then count as done here and the older account gives the code up
 * (it asks for verification again next time). Admins can still settle it by hand.
 */
export async function claimStudent(userId: string, input: ClaimStudentInput): Promise<CurrentUserDto> {
  const me = await account(userId);
  if (me.studentVerifiedAt) return presentUser(userId);
  const key = `c:${userId}`;
  guard(key, MAX_CODE_TRIES);
  const record = await db.query.students.findFirst({
    where: and(eq(students.universityId, input.universityId), sql`upper(${students.studentCode}) = ${input.studentCode}`),
  });
  if (!record || record.blacklisted) throw new ApiError(404, 'STUDENT_NOT_FOUND', 'Không tìm thấy mã số sinh viên này trong danh sách của trường.');
  const owner = await db.query.users.findFirst({
    where: and(eq(users.studentRecordId, record.id), ne(users.id, userId)),
    columns: { id: true, role: true, invitedById: true },
  });
  // Nobody holds it any more: the ordinary first step does.
  if (!owner) return verifyStudent(userId, input);

  const now = new Date();
  const moved = await db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(inviteCodes)
      .set({ usedAt: now, usedById: userId })
      .where(and(eq(inviteCodes.ownerId, owner.id), eq(inviteCodes.code, input.code), eq(inviteCodes.byAdmin, false), isNull(inviteCodes.usedAt), gt(inviteCodes.expiresAt, now)))
      .returning({ id: inviteCodes.id });
    if (!claimed) return false;
    await tx.update(users).set({ studentVerifiedAt: null, studentRecordId: null, updatedAt: now }).where(eq(users.id, owner.id));
    await applyRecord(userId, me, record, input, me.kanedVerifiedAt ? {} : { kanedVerifiedAt: now, kanedVerifiedVia: 'MOVED', invitedById: owner.invitedById ?? null }, tx);
    return true;
  });
  if (!moved) {
    failed(key);
    throw new ApiError(400, 'CODE_INVALID', 'Mã không đúng, đã dùng hoặc đã hết hạn. Mã phải được tạo trong Hồ sơ của tài khoản đang giữ mã số sinh viên này.', { code: 'Mã không đúng hoặc đã hết hạn.' });
  }
  if (owner.role === 'STUDENT') markUnverified(owner.id);
  markVerified(userId);
  return presentUser(userId);
}

/** Step 2: a Kaned code from a member or an admin. */
export async function useCode(userId: string, code: string): Promise<CurrentUserDto> {
  const me = await account(userId);
  if (me.kanedVerifiedAt) return presentUser(userId);
  if (!me.studentVerifiedAt) throw new ApiError(409, 'STUDENT_FIRST', 'Xác thực mã số sinh viên trước.');
  const key = `c:${userId}`;
  guard(key, MAX_CODE_TRIES);

  const now = new Date();
  const invite = await db.query.inviteCodes.findFirst({
    where: and(eq(inviteCodes.code, code), isNull(inviteCodes.usedAt), gt(inviteCodes.expiresAt, now)),
    orderBy: desc(inviteCodes.createdAt),
  });
  if (!invite) {
    failed(key);
    throw new ApiError(400, 'CODE_INVALID', 'Mã không đúng hoặc đã hết hạn. Mỗi mã chỉ dùng được một lần, trong 5 phút.', { code: 'Mã không đúng hoặc đã hết hạn.' });
  }
  if (invite.ownerId === userId) throw new ApiError(400, 'CODE_OWN', 'Không dùng được mã của chính bạn.', { code: 'Đây là mã của chính bạn.' });

  // One use: whoever marks it first gets it.
  const [claimed] = await db
    .update(inviteCodes)
    .set({ usedAt: now, usedById: userId })
    .where(and(eq(inviteCodes.id, invite.id), isNull(inviteCodes.usedAt)))
    .returning({ id: inviteCodes.id });
  if (!claimed) {
    failed(key);
    throw new ApiError(400, 'CODE_INVALID', 'Mã vừa được dùng. Xin một mã mới.', { code: 'Mã vừa được dùng.' });
  }
  await db.update(users).set({ kanedVerifiedAt: now, kanedVerifiedVia: 'CODE', invitedById: invite.ownerId, updatedAt: now }).where(eq(users.id, userId));
  markVerified(userId);
  return presentUser(userId);
}

/** A fresh code for `ownerId` (a verified member, or an admin making one); the owner's older open codes stop working. */
export async function createCode(ownerId: string, byAdmin = false): Promise<InviteCodeDto> {
  const now = new Date();
  await db
    .update(inviteCodes)
    .set({ expiresAt: now })
    .where(and(eq(inviteCodes.ownerId, ownerId), eq(inviteCodes.byAdmin, byAdmin), isNull(inviteCodes.usedAt), gt(inviteCodes.expiresAt, now)));
  // Unique among the codes still open, so a code always names one person.
  for (let i = 0; i < 20; i++) {
    const code = makeInviteCode(() => randomInt(0, 1 << 30) / (1 << 30));
    const clash = await db.query.inviteCodes.findFirst({ where: and(eq(inviteCodes.code, code), isNull(inviteCodes.usedAt), gt(inviteCodes.expiresAt, now)), columns: { id: true } });
    if (clash) continue;
    const expiresAt = new Date(now.getTime() + INVITE_CODE_TTL_SECONDS * 1000);
    await db.insert(inviteCodes).values({ code, ownerId, byAdmin, expiresAt });
    return { code, expiresAt: expiresAt.toISOString() };
  }
  throw new ApiError(503, 'UNAVAILABLE', 'Chưa tạo được mã, thử lại.');
}

/** A member's own code, from the profile. Only members who are verified themselves (or staff) can bring others in. */
export async function myCode(userId: string): Promise<InviteCodeDto> {
  const me = await account(userId);
  if (me.role === 'STUDENT' && (!me.studentVerifiedAt || !me.kanedVerifiedAt)) throw new ApiError(403, 'VERIFY_REQUIRED', 'Xác thực tài khoản của bạn trước khi mời người khác.');
  return createCode(userId);
}

export async function myInvite(userId: string): Promise<MyInviteDto> {
  const now = new Date();
  const [active] = await db
    .select({ code: inviteCodes.code, expiresAt: inviteCodes.expiresAt })
    .from(inviteCodes)
    .where(and(eq(inviteCodes.ownerId, userId), eq(inviteCodes.byAdmin, false), isNull(inviteCodes.usedAt), gt(inviteCodes.expiresAt, now)))
    .orderBy(desc(inviteCodes.createdAt))
    .limit(1);
  const [n] = await db.select({ n: count() }).from(users).where(eq(users.invitedById, userId));
  return { active: active ? { code: active.code, expiresAt: active.expiresAt.toISOString() } : null, invited: Number(n?.n ?? 0) };
}

/** An admin approves an account by hand: both steps count as done. */
export async function approve(userId: string): Promise<void> {
  const me = await account(userId);
  const now = new Date();
  await db
    .update(users)
    .set({
      studentVerifiedAt: me.studentVerifiedAt ?? now,
      ...(me.kanedVerifiedAt ? {} : { kanedVerifiedAt: now, kanedVerifiedVia: 'ADMIN' }),
      updatedAt: now,
    })
    .where(eq(users.id, userId));
  markVerified(userId);
}
