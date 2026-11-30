import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { emailOtps, users } from '../../db/schema.js';
import { env } from '../../env.js';
import { ApiError } from '../../lib/errors.js';
import { sendMail } from '../../lib/mailer.js';
import { otpEmail } from '../../emails/otp.js';

const TTL_MIN = 10;
const MAX_TRIES = 5;
const RESEND_AFTER_S = 60;
export type OtpPurpose = 'signup' | 'verify';

const hash = (email: string, code: string) => crypto.createHmac('sha256', env.JWT_REFRESH_SECRET).update(`${email}:${code}`).digest('hex');

/** Creates a code, mails it, and returns when another may be asked for. */
export async function sendOtp(emailRaw: string, purpose: OtpPurpose, name?: string | null) {
  const email = emailRaw.trim().toLowerCase();
  const [last] = await db
    .select({ createdAt: emailOtps.createdAt })
    .from(emailOtps)
    .where(and(eq(emailOtps.email, email), eq(emailOtps.purpose, purpose)))
    .orderBy(desc(emailOtps.createdAt))
    .limit(1);
  const wait = last ? RESEND_AFTER_S - Math.floor((Date.now() - last.createdAt.getTime()) / 1000) : 0;
  if (wait > 0) throw new ApiError(429, 'OTP_COOLDOWN', `Đợi ${wait} giây rồi gửi lại mã.`, { retryAfter: String(wait) });

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await db.insert(emailOtps).values({ email, purpose, codeHash: hash(email, code), expiresAt: new Date(Date.now() + TTL_MIN * 60_000) });
  try {
    await sendMail({ to: email, ...otpEmail({ code, name, minutes: TTL_MIN, purpose }) });
  } catch (e) {
    console.error('[otp] send failed', e);
    throw new ApiError(502, 'EMAIL_UNAVAILABLE', 'Chưa gửi được email lúc này, thử lại sau ít phút.');
  }
  return { resendAfter: RESEND_AFTER_S, expiresIn: TTL_MIN * 60 };
}

/** Checks a code; on success it is spent. */
export async function checkOtp(emailRaw: string, purpose: OtpPurpose, code: string) {
  const email = emailRaw.trim().toLowerCase();
  const [row] = await db
    .select()
    .from(emailOtps)
    .where(and(eq(emailOtps.email, email), eq(emailOtps.purpose, purpose), isNull(emailOtps.usedAt), gt(emailOtps.expiresAt, new Date())))
    .orderBy(desc(emailOtps.createdAt))
    .limit(1);
  const bad = (msg: string) => ApiError.badRequest(msg, { code: msg });
  if (!row) throw bad('Mã đã hết hạn hoặc chưa được gửi. Bấm “Gửi lại mã”.');
  if (row.attempts >= MAX_TRIES) throw bad('Nhập sai quá nhiều lần. Bấm “Gửi lại mã” để nhận mã mới.');
  if (row.codeHash !== hash(email, code.trim())) {
    await db.update(emailOtps).set({ attempts: row.attempts + 1 }).where(eq(emailOtps.id, row.id));
    const left = MAX_TRIES - row.attempts - 1;
    throw bad(left > 0 ? `Mã chưa đúng, còn ${left} lần thử.` : 'Nhập sai quá nhiều lần. Bấm “Gửi lại mã” để nhận mã mới.');
  }
  await db.update(emailOtps).set({ usedAt: new Date() }).where(eq(emailOtps.id, row.id));
  return email;
}

/** A short-lived pass proving the address, handed to the last step of sign-up. */
export const signupToken = (email: string) => jwt.sign({ email, p: 'signup' }, env.JWT_ACCESS_SECRET, { expiresIn: '30m', issuer: 'kaned' });
export function readSignupToken(token: string | undefined, email: string) {
  try {
    const t = jwt.verify(token ?? '', env.JWT_ACCESS_SECRET, { issuer: 'kaned' }) as { email?: string; p?: string };
    if (t.p === 'signup' && t.email === email.trim().toLowerCase()) return true;
  } catch {
    /* fall through */
  }
  throw ApiError.badRequest('Phiên xác minh email đã hết hạn, hãy nhập lại mã.', { email: 'Xác minh lại email.' });
}

export async function markVerified(userId: string) {
  await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, userId));
}
