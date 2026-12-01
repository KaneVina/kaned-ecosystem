import { and, eq, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { db } from '../db/index.js';
import { contentViewers } from '../db/schema.js';

/*
 * Visibility of documents and decks:
 *   public   — listed everywhere
 *   unlisted — opens with the link, never listed
 *   private  — only staff, the uploader and people added to content_viewers
 */
export type ContentKind = 'document' | 'deck';
type Viewer = { id: string; role: string } | undefined;

export const isStaff = (viewer: Viewer) => viewer?.role === 'ADMIN' || viewer?.role === 'MODERATOR';

export async function canOpen(kind: ContentKind, item: { id: string; visibility: string; uploaderId?: string | null }, viewer: Viewer) {
  if (item.visibility !== 'private') return true;
  if (!viewer) return false;
  if (isStaff(viewer) || (item.uploaderId && item.uploaderId === viewer.id)) return true;
  const [row] = await db
    .select({ u: contentViewers.userId })
    .from(contentViewers)
    .where(and(eq(contentViewers.kind, kind), eq(contentViewers.itemId, item.id), eq(contentViewers.userId, viewer.id)))
    .limit(1);
  return Boolean(row);
}

/** SQL: a private item this viewer was added to. */
export const sharedWith = (kind: ContentKind, idCol: AnyPgColumn, userId: string): SQL =>
  sql`exists (select 1 from content_viewers cv where cv.kind = ${kind} and cv.item_id = ${idCol} and cv.user_id = ${userId})`;
