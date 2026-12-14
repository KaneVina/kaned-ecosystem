import { and, count, eq } from 'drizzle-orm';
import { CONSENT_VERSION, type CurrentUserDto } from '@kaned/shared';
import { db } from '../../db/index.js';
import { deckProgress, documents, grades, users } from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';
import { markConsented } from '../../lib/banned.js';
import { deleteUser } from '../admin/monitoring.service.js';
import { presentUser } from './auth.service.js';

/** A brand-new account declining within a day may be removed; older ones only sign out. */
export const DECLINE_DELETE_WINDOW_MS = 24 * 3600_000;

/** Accepts the onboarding terms. A version other than the current one (an old tab) is refused. */
export async function accept(userId: string, version: string): Promise<CurrentUserDto> {
  if (version !== CONSENT_VERSION) throw new ApiError(409, 'CONSENT_STALE', 'Nội dung lưu ý vừa được cập nhật. Tải lại trang để đọc bản mới.');
  await db.update(users).set({ consentVersion: CONSENT_VERSION, consentAcceptedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, userId));
  markConsented(userId);
  return presentUser(userId);
}

export async function welcomeSeen(userId: string): Promise<CurrentUserDto> {
  await db.update(users).set({ welcomeSeenAt: new Date() }).where(eq(users.id, userId));
  return presentUser(userId);
}

/**
 * Whether declining removes the account: it never accepted any version, it was created less than a day ago
 * (so it is not an older account that just linked a provider), and it owns nothing yet: no upload, no study
 * progress, no grade.
 */
export async function canDeleteOnDecline(userId: string, now = Date.now()): Promise<boolean> {
  const [u] = await db.select({ consentVersion: users.consentVersion, createdAt: users.createdAt, role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
  if (!u || u.consentVersion !== null || u.role !== 'STUDENT') return false;
  if (now - u.createdAt.getTime() > DECLINE_DELETE_WINDOW_MS) return false;
  const [[up], [pr], [gr]] = await Promise.all([
    db.select({ n: count() }).from(documents).where(eq(documents.uploaderId, userId)),
    db.select({ n: count() }).from(deckProgress).where(eq(deckProgress.userId, userId)),
    db.select({ n: count() }).from(grades).where(and(eq(grades.userId, userId))),
  ]);
  return !Number(up?.n) && !Number(pr?.n) && !Number(gr?.n);
}

/** Declining: a fresh, empty account is deleted completely (same cascade as an admin delete); any other signs out. */
export async function decline(userId: string): Promise<{ deleted: boolean }> {
  if (await canDeleteOnDecline(userId)) {
    await deleteUser(undefined, userId);
    return { deleted: true };
  }
  return { deleted: false };
}
