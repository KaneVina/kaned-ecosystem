import { and, desc, eq, inArray, isNull, lt } from 'drizzle-orm';
import type { UserNotificationDto } from '@kaned/shared';
import { db } from '../../db/index.js';
import { userNotifications } from '../../db/schema.js';

export interface NotificationInput {
  kind: string;
  refId?: string;
  title: string;
  body?: string;
  link?: string;
}

/**
 * Sends one in-app notification to each account. An unread one of the same kind about the same thing is
 * replaced instead of stacking up (a busy vote does not flood its creator).
 */
export async function notify(userIds: string[], n: NotificationInput) {
  const to = [...new Set(userIds.filter(Boolean))];
  if (!to.length) return;
  try {
    if (n.refId) {
      await db
        .delete(userNotifications)
        .where(and(inArray(userNotifications.userId, to), eq(userNotifications.kind, n.kind), eq(userNotifications.refId, n.refId), isNull(userNotifications.readAt)));
    }
    await db.insert(userNotifications).values(
      to.map((userId) => ({ userId, kind: n.kind, refId: n.refId ?? null, title: n.title.slice(0, 200), body: (n.body ?? '').slice(0, 400), link: n.link ?? null })),
    );
  } catch (e) {
    // A notification must never break what triggered it.
    console.warn('[notify] failed', (e as Error).message);
  }
}

const dto = (r: typeof userNotifications.$inferSelect): UserNotificationDto => ({
  id: r.id,
  kind: r.kind,
  title: r.title,
  body: r.body,
  link: r.link,
  readAt: r.readAt?.toISOString() ?? null,
  createdAt: r.createdAt.toISOString(),
});

export async function listMine(userId: string): Promise<UserNotificationDto[]> {
  const rows = await db.select().from(userNotifications).where(eq(userNotifications.userId, userId)).orderBy(desc(userNotifications.createdAt)).limit(40);
  return rows.map(dto);
}

export async function markRead(userId: string, ids: string[] | 'all') {
  const where = ids === 'all' ? eq(userNotifications.userId, userId) : and(eq(userNotifications.userId, userId), inArray(userNotifications.id, ids.length ? ids : ['']));
  await db.update(userNotifications).set({ readAt: new Date() }).where(and(where, isNull(userNotifications.readAt)));
  return { ok: true };
}

/** Read notifications older than 90 days go. */
export async function sweepNotifications() {
  await db.delete(userNotifications).where(lt(userNotifications.createdAt, new Date(Date.now() - 90 * 86_400_000)));
}
