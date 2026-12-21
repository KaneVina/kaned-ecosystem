import bcrypt from 'bcryptjs';
import { and, count, eq, isNull, sql } from 'drizzle-orm';
import type { CurrentUserDto, RegisterInput, SetPasswordInput } from '@kaned/shared';
import { db } from '../../db/index.js';
import { bookmarks, documents, majors, pageViews, refreshTokens, reviews, users } from '../../db/schema.js';
import { checkStudentCode, contactFields } from '../../lib/studentCode.js';
import { readSignupToken } from './otp.service.js';
import { emailOtpOn } from './oauth/oauth.service.js';
import { ApiError } from '../../lib/errors.js';
import { createRefreshToken, hashRefreshToken, signAccessToken } from '../../lib/jwt.js';
import { toCurrentUser, userWith } from '../../lib/dto.js';

/**
 * bcrypt cost for password hashes. 10 rounds is about a quarter of the CPU of 12: a sign-in stays quick on a
 * small server (Render Free has 0.1 CPU), and 10 is still the usual minimum for bcrypt.
 */
const HASH_ROUNDS = 10;

async function findUser(userId: string) {
  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
    with: { ...userWith, identities: { columns: { provider: true } } },
  });
  if (!user) return user;
  // Who brought the account in (verification step 2), shown in the profile.
  const inviter = user.invitedById ? await db.query.users.findFirst({ where: eq(users.id, user.invitedById), columns: { id: true, name: true } }) : null;
  return { ...user, inviter: inviter ?? null };
}

async function statsFor(userId: string): Promise<CurrentUserDto['stats']> {
  const [[uploads], [bookmarkCount], [reviewCount], [downloadSum], [study]] = await Promise.all([
    db.select({ value: count() }).from(documents).where(eq(documents.uploaderId, userId)),
    db.select({ value: count() }).from(bookmarks).where(eq(bookmarks.userId, userId)),
    db.select({ value: count() }).from(reviews).where(eq(reviews.userId, userId)),
    db
      .select({ value: sql<number>`coalesce(sum(${documents.downloads}), 0)::int` })
      .from(documents)
      .where(eq(documents.uploaderId, userId)),
    db
      .select({
        live: sql<number>`(select coalesce(sum(${pageViews.seconds}), 0)::int from ${pageViews} where ${pageViews.userId} = ${userId})`,
        kept: users.archivedSeconds,
      })
      .from(users)
      .where(eq(users.id, userId)),
  ]);

  return {
    uploads: uploads?.value ?? 0,
    bookmarks: bookmarkCount?.value ?? 0,
    reviews: reviewCount?.value ?? 0,
    downloadsReceived: downloadSum?.value ?? 0,
    studySeconds: (study?.live ?? 0) + (study?.kept ?? 0),
  };
}

export async function presentUser(userId: string): Promise<CurrentUserDto> {
  const user = await findUser(userId);
  if (!user) throw ApiError.notFound('Tài khoản không còn tồn tại.');
  return toCurrentUser(user, await statsFor(userId));
}

export async function issueSession(userId: string, userAgent?: string) {
  const user = await findUser(userId);
  if (!user) throw ApiError.notFound('Tài khoản không còn tồn tại.');
  if (user.bannedAt)
    throw new ApiError(
      403,
      'ACCOUNT_BANNED',
      `Tài khoản này đã bị khoá${user.bannedReason ? `: ${user.bannedReason}` : ''}. Liên hệ quản trị viên nếu bạn nghĩ đây là nhầm lẫn.`,
      user.bannedReason ? { reason: user.bannedReason } : undefined,
    );

  const refresh = createRefreshToken();
  await db.insert(refreshTokens).values({
    userId,
    tokenHash: refresh.hash,
    expiresAt: refresh.expiresAt,
    userAgent: userAgent?.slice(0, 190) ?? null,
  });

  return {
    user: toCurrentUser(user, await statsFor(userId)),
    accessToken: signAccessToken({ sub: user.id, email: user.email, role: user.role }),
    refreshToken: refresh.token,
    refreshExpiresAt: refresh.expiresAt,
  };
}

export const findByEmail = (email: string) => db.query.users.findFirst({ where: eq(users.email, email), columns: { id: true } });

export async function register(input: RegisterInput, userAgent?: string) {
  const otpOn = emailOtpOn();
  if (otpOn) readSignupToken(input.signupToken, input.email);
  const existing = await db.query.users.findFirst({ where: eq(users.email, input.email) });
  if (existing) {
    throw ApiError.conflict('Email này đã được đăng ký.', {
      email: 'This email is already registered. Try signing in instead.',
    });
  }

  let universityId = input.universityId ?? null;
  if (input.majorId && !universityId) {
    const major = await db.query.majors.findFirst({ where: eq(majors.id, input.majorId), with: { faculty: true } });
    universityId = major?.faculty.universityId ?? null;
  }
  const studentCode = await checkStudentCode(input.studentCode, universityId, Boolean(universityId || input.majorId));

  const [created] = await db
    .insert(users)
    .values({
      ...contactFields(input),
      studentCode,
      // Without codes there is nothing to verify with; the address is taken as given.
      emailVerifiedAt: new Date(),
      email: input.email,
      name: input.name,
      passwordHash: await bcrypt.hash(input.password, HASH_ROUNDS),
      universityId,
      majorId: input.majorId ?? null,
      year: input.year ?? null,
    })
    .returning({ id: users.id });

  return issueSession(created.id, userAgent);
}

export async function login(email: string, password: string, userAgent?: string) {
  const user = await db.query.users.findFirst({ where: eq(users.email, email) });

  // The same message either way, so the endpoint cannot be used to find out
  // which email addresses have an account.
  const invalid = ApiError.badRequest('Email hoặc mật khẩu không đúng.', {
    password: 'Check your email and password.',
  });

  if (!user?.passwordHash) throw invalid;
  if (!(await bcrypt.compare(password, user.passwordHash))) throw invalid;
  // Hashes made with more rounds (12 before) are redone at the current cost, so later sign-ins are quicker.
  if (bcrypt.getRounds(user.passwordHash) > HASH_ROUNDS) {
    await db.update(users).set({ passwordHash: await bcrypt.hash(password, HASH_ROUNDS) }).where(eq(users.id, user.id));
  }

  return issueSession(user.id, userAgent);
}

/**
 * Sets a password, or changes it. Accounts created with an outside provider
 * have none until they set one here; changing an existing one needs the old.
 */
export async function setPassword(userId: string, input: SetPasswordInput) {
  const user = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { passwordHash: true } });
  if (!user) throw ApiError.notFound('Tài khoản không còn tồn tại.');
  if (user.passwordHash) {
    const ok = input.currentPassword ? await bcrypt.compare(input.currentPassword, user.passwordHash) : false;
    if (!ok) {
      throw ApiError.badRequest('Mật khẩu hiện tại không đúng.', { currentPassword: 'Mật khẩu hiện tại không đúng.' });
    }
  }
  await db
    .update(users)
    .set({ passwordHash: await bcrypt.hash(input.newPassword, HASH_ROUNDS) })
    .where(eq(users.id, userId));
  return { hadPassword: Boolean(user.passwordHash) };
}

/**
 * How long a just-rotated refresh token still works: for parallel requests, and for a refresh whose answer never
 * reached the browser (the server was busy and answered 503), so the browser still holds the old cookie and asks again.
 */
const REFRESH_GRACE_MS = 2 * 60_000;

export async function refreshSession(token: string | undefined, userAgent?: string) {
  const expired = new ApiError(
    401,
    'REFRESH_INVALID',
    'Your session has expired. Please sign in again.',
  );
  if (!token) throw expired;

  const hash = hashRefreshToken(token);
  const record = await db.query.refreshTokens.findFirst({
    where: eq(refreshTokens.tokenHash, hash),
  });

  if (!record || record.expiresAt < new Date()) throw expired;

  if (record.revokedAt) {
    // Two tabs can present the same cookie before either stores the new one.
    // Inside a short window that is a race, not a stolen token; after it the
    // session is gone for good.
    const age = Date.now() - record.revokedAt.getTime();
    if (age > REFRESH_GRACE_MS) throw expired;
    return issueSession(record.userId, userAgent);
  }

  // Rotate: the token is spent the moment it is used.
  await db
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(eq(refreshTokens.id, record.id));

  return issueSession(record.userId, userAgent);
}

/** Signs one device out; returns whose session it was, if it was live. */
export async function revokeSession(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  const rows = await db
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(refreshTokens.tokenHash, hashRefreshToken(token)), isNull(refreshTokens.revokedAt)))
    .returning({ userId: refreshTokens.userId })
    .catch(() => []);
  return rows[0]?.userId ?? null;
}

export async function currentUser(userId: string): Promise<CurrentUserDto> {
  return presentUser(userId);
}
