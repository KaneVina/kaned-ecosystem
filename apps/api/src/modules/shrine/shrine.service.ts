import { count, desc, ilike, or, type SQL } from 'drizzle-orm';
import type { FortuneGradeName, Paginated, ShrineOfferingDto, ShrineOfferingQuery } from '@kaned/shared';
import { db } from '../../db/index.js';
import { shrineOfferings } from '../../db/schema.js';

/** Escape LIKE wildcards in a search term. */
const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** Records one offering. The text was cleaned and bounded by the schema already. */
export async function record(input: { name: string; prayer: string; fortune: number; grade: string }, userId: string | null) {
  const [row] = await db
    .insert(shrineOfferings)
    .values({ name: input.name, prayer: input.prayer, fortune: input.fortune, grade: input.grade, userId })
    .returning({ id: shrineOfferings.id, createdAt: shrineOfferings.createdAt });
  return { id: row!.id, createdAt: row!.createdAt.toISOString() };
}

/** Offerings for the admin page, newest first, optionally filtered by name or prayer. */
export async function list(query: ShrineOfferingQuery): Promise<Paginated<ShrineOfferingDto>> {
  const where: SQL | undefined = query.q ? or(ilike(shrineOfferings.name, like(query.q)), ilike(shrineOfferings.prayer, like(query.q))) : undefined;
  const [[total], rows] = await Promise.all([
    db.select({ value: count() }).from(shrineOfferings).where(where),
    db.query.shrineOfferings.findMany({
      where,
      with: { user: true },
      orderBy: desc(shrineOfferings.createdAt),
      limit: query.pageSize,
      offset: (query.page - 1) * query.pageSize,
    }),
  ]);
  const n = total?.value ?? 0;
  return {
    items: rows.map((r) => ({
      id: r.id,
      name: r.name,
      prayer: r.prayer,
      fortune: r.fortune,
      grade: r.grade as FortuneGradeName,
      createdAt: r.createdAt.toISOString(),
      user: r.user ? { id: r.user.id, name: r.user.name, email: r.user.email, avatarUrl: r.user.avatarUrl } : null,
    })),
    page: query.page,
    pageSize: query.pageSize,
    total: n,
    totalPages: Math.max(1, Math.ceil(n / query.pageSize)),
  };
}
