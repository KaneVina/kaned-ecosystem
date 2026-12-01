import { and, eq, inArray, sql } from 'drizzle-orm';
import type { ContentViewerDto } from '@kaned/shared';
import { db } from '../../db/index.js';
import { contentViewers, users } from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';
import type { ContentKind } from '../../lib/visibility.js';

/* People allowed to open a private document or deck. */

const kindOf = (k: string): ContentKind => {
  if (k !== 'document' && k !== 'deck') throw ApiError.badRequest('Loại nội dung không hợp lệ.');
  return k;
};

export async function listViewers(kind: string, itemId: string): Promise<ContentViewerDto[]> {
  const rows = await db
    .select({ userId: users.id, name: users.name, email: users.email, avatarUrl: users.avatarUrl, addedAt: contentViewers.createdAt })
    .from(contentViewers)
    .innerJoin(users, eq(users.id, contentViewers.userId))
    .where(and(eq(contentViewers.kind, kindOf(kind)), eq(contentViewers.itemId, itemId)))
    .orderBy(contentViewers.createdAt);
  return rows.map((r) => ({ ...r, avatarUrl: r.avatarUrl ?? null, addedAt: r.addedAt.toISOString() }));
}

/** Adds accounts by email; emails without a Kaned account come back in notFound. */
export async function addViewers(actorId: string | undefined, kind: string, itemId: string, emails: string[]) {
  const wanted = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))].slice(0, 200);
  if (!wanted.length) return { added: 0, notFound: [] as string[], viewers: await listViewers(kind, itemId) };
  const found = await db.select({ id: users.id, email: users.email }).from(users).where(inArray(sql`lower(${users.email})`, wanted));
  if (found.length) {
    await db
      .insert(contentViewers)
      .values(found.map((u) => ({ kind: kindOf(kind), itemId, userId: u.id, addedBy: actorId ?? null })))
      .onConflictDoNothing();
  }
  const have = new Set(found.map((u) => u.email.toLowerCase()));
  return { added: found.length, notFound: wanted.filter((e) => !have.has(e)), viewers: await listViewers(kind, itemId) };
}

export async function removeViewer(kind: string, itemId: string, userId: string) {
  await db.delete(contentViewers).where(and(eq(contentViewers.kind, kindOf(kind)), eq(contentViewers.itemId, itemId), eq(contentViewers.userId, userId)));
  return { viewers: await listViewers(kind, itemId) };
}
