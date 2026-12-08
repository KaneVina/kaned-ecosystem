import { randomUUID } from 'node:crypto';
import { and, asc, count, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import type { NoticeDto, NoticeInput, NoticeKind, NoticeReaderDto } from '@kaned/shared';
import { db } from '../../db/index.js';
import { noticeReads, noticeStars, notices, universities, users } from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';
import { logActivity } from '../../lib/activity.js';

type Row = typeof notices.$inferSelect;
type Extra = {
  uni: { id: string; code: string } | null;
  author: { id: string; name: string; avatarUrl: string | null; role: 'STUDENT' | 'MODERATOR' | 'ADMIN' } | null;
};

const toDto = (r: Row, x: Extra, more: Partial<NoticeDto> = {}): NoticeDto => ({
  id: r.id,
  title: r.title,
  body: r.body,
  link: r.link,
  deadline: r.deadline.toISOString(),
  kind: r.kind as NoticeKind,
  pinned: r.pinned,
  university: x.uni,
  author: x.author,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
  ...more,
});

async function extras(rows: Row[]) {
  const uniIds = [...new Set(rows.map((r) => r.universityId).filter(Boolean))] as string[];
  const authorIds = [...new Set(rows.map((r) => r.authorId).filter(Boolean))] as string[];
  const [us, as] = await Promise.all([
    uniIds.length ? db.select({ id: universities.id, code: universities.code }).from(universities).where(inArray(universities.id, uniIds)) : [],
    authorIds.length ? db.select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl, role: users.role }).from(users).where(inArray(users.id, authorIds)) : [],
  ]);
  const U = new Map(us.map((u) => [u.id, u]));
  const A = new Map(as.map((a) => [a.id, a]));
  return (r: Row): Extra => ({ uni: r.universityId ? (U.get(r.universityId) ?? null) : null, author: r.authorId ? (A.get(r.authorId) ?? null) : null });
}

/** Notices a learner sees: for everyone or for their school, from 14 days past their deadline onwards. */
export async function listForUser(userId: string): Promise<NoticeDto[]> {
  const [me] = await db.select({ universityId: users.universityId }).from(users).where(eq(users.id, userId)).limit(1);
  // Live ones, the last 60 days of expired ones ("Hết hạn"), and every favourite whatever its age.
  const since = new Date(Date.now() - 60 * 86_400_000);
  const mine = db.select({ id: noticeStars.noticeId }).from(noticeStars).where(eq(noticeStars.userId, userId));
  const rows = await db
    .select()
    .from(notices)
    .where(
      and(
        or(gte(notices.deadline, since), inArray(notices.id, mine)),
        me?.universityId ? or(isNull(notices.universityId), eq(notices.universityId, me.universityId)) : isNull(notices.universityId),
      ),
    )
    .orderBy(desc(notices.pinned), asc(notices.deadline))
    .limit(120);
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [reads, stars] = await Promise.all([
    db.select({ id: noticeReads.noticeId, at: noticeReads.readAt }).from(noticeReads).where(and(eq(noticeReads.userId, userId), inArray(noticeReads.noticeId, ids))),
    db.select({ id: noticeStars.noticeId }).from(noticeStars).where(and(eq(noticeStars.userId, userId), inArray(noticeStars.noticeId, ids))),
  ]);
  const R = new Map(reads.map((r) => [r.id, r.at.toISOString()]));
  const S = new Set(stars.map((r) => r.id));
  const x = await extras(rows);
  return rows.map((r) => toDto(r, x(r), { readAt: R.get(r.id) ?? null, starred: S.has(r.id) }));
}

export async function setStar(userId: string, noticeId: string, on: boolean) {
  const [n] = await db.select({ id: notices.id }).from(notices).where(eq(notices.id, noticeId)).limit(1);
  if (!n) throw ApiError.notFound('Không tìm thấy thông báo này.');
  if (on) await db.insert(noticeStars).values({ noticeId, userId }).onConflictDoNothing();
  else await db.delete(noticeStars).where(and(eq(noticeStars.noticeId, noticeId), eq(noticeStars.userId, userId)));
  return { starred: on };
}

export async function setRead(userId: string, noticeId: string, read: boolean) {
  const [n] = await db.select({ id: notices.id }).from(notices).where(eq(notices.id, noticeId)).limit(1);
  if (!n) throw ApiError.notFound('Không tìm thấy thông báo này.');
  if (read) await db.insert(noticeReads).values({ noticeId, userId }).onConflictDoNothing();
  else await db.delete(noticeReads).where(and(eq(noticeReads.noticeId, noticeId), eq(noticeReads.userId, userId)));
  return { read };
}

/** Learners a notice is shown to. */
async function audience(universityId: string | null) {
  const [r] = await db
    .select({ n: count() })
    .from(users)
    .where(and(eq(users.role, 'STUDENT'), universityId ? eq(users.universityId, universityId) : sql`true`));
  return Number(r?.n ?? 0);
}

export async function listAdmin(): Promise<NoticeDto[]> {
  const rows = await db.select().from(notices).orderBy(desc(notices.createdAt)).limit(300);
  if (!rows.length) return [];
  const counts = await db
    .select({ id: noticeReads.noticeId, n: count() })
    .from(noticeReads)
    .where(inArray(noticeReads.noticeId, rows.map((r) => r.id)))
    .groupBy(noticeReads.noticeId);
  const C = new Map(counts.map((c) => [c.id, Number(c.n)]));
  const sizes = new Map<string, number>();
  for (const key of new Set(rows.map((r) => r.universityId ?? ''))) sizes.set(key, await audience(key || null));
  const x = await extras(rows);
  return rows.map((r) => toDto(r, x(r), { readCount: C.get(r.id) ?? 0, audience: sizes.get(r.universityId ?? '') ?? 0 }));
}

export async function readers(noticeId: string): Promise<NoticeReaderDto[]> {
  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email, avatarUrl: users.avatarUrl, at: noticeReads.readAt })
    .from(noticeReads)
    .innerJoin(users, eq(users.id, noticeReads.userId))
    .where(eq(noticeReads.noticeId, noticeId))
    .orderBy(desc(noticeReads.readAt));
  return rows.map((r) => ({ user: { id: r.id, name: r.name, email: r.email, avatarUrl: r.avatarUrl }, readAt: r.at.toISOString() }));
}

export async function create(actorId: string, input: NoticeInput) {
  const [row] = await db
    .insert(notices)
    .values({
      id: randomUUID(),
      title: input.title,
      body: input.body,
      link: input.link ?? null,
      deadline: new Date(input.deadline),
      kind: input.kind,
      pinned: input.pinned ?? false,
      universityId: input.universityId || null,
      authorId: actorId,
    })
    .returning();
  await logActivity(actorId, 'create', 'notice', row!.id, `Đăng thông báo "${input.title}"`);
  return row!.id;
}

export async function update(actorId: string, id: string, input: NoticeInput) {
  const [row] = await db
    .update(notices)
    .set({
      title: input.title,
      body: input.body,
      link: input.link ?? null,
      deadline: new Date(input.deadline),
      kind: input.kind,
      pinned: input.pinned ?? false,
      universityId: input.universityId || null,
      updatedAt: new Date(),
    })
    .where(eq(notices.id, id))
    .returning({ id: notices.id });
  if (!row) throw ApiError.notFound('Không tìm thấy thông báo này.');
  await logActivity(actorId, 'update', 'notice', id, `Sửa thông báo "${input.title}"`);
  return id;
}

export async function remove(actorId: string, id: string) {
  const [row] = await db.delete(notices).where(eq(notices.id, id)).returning({ title: notices.title });
  if (!row) throw ApiError.notFound('Không tìm thấy thông báo này.');
  await logActivity(actorId, 'delete', 'notice', id, `Xoá thông báo "${row.title}"`);
}
