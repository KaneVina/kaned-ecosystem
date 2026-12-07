import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { deckEventSchema, type DeckEventDto, type DeckEventKind, type DeckInsightsDto } from '@kaned/shared';
import { db } from '../../db/index.js';
import { deckEvents, decks, users } from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';

const DAY = 86_400_000;

/** Stores a batch from the learner's device. Device times older than a day or in the future fall back to now. */
export async function recordEvents(userId: string, deckId: string, raw: unknown[]) {
  const [deck] = await db.select({ id: decks.id }).from(decks).where(eq(decks.id, deckId));
  if (!deck) throw ApiError.notFound('Không tìm thấy bộ đề.');
  const now = Date.now();
  // Valid events are kept even when a neighbour in the batch is not.
  const events = raw.flatMap((e) => {
    const r = deckEventSchema.safeParse(e);
    return r.success ? [r.data] : [];
  });
  if (!events.length) return { saved: 0 };
  await db.insert(deckEvents).values(
    events.map((e) => ({
      userId,
      deckId,
      kind: e.kind,
      detail: e.detail,
      at: new Date(e.at && e.at > now - DAY && e.at <= now + 60_000 ? e.at : now),
    })),
  );
  return { saved: events.length };
}

export async function listEvents(deckId: string, q: { userId?: string; kind?: string; page: number; pageSize: number }) {
  const conds = [eq(deckEvents.deckId, deckId)];
  if (q.userId) conds.push(eq(deckEvents.userId, q.userId));
  if (q.kind) conds.push(eq(deckEvents.kind, q.kind));
  const where = and(...conds);
  const [rows, [{ total }]] = await Promise.all([
    db
      .select({ id: deckEvents.id, kind: deckEvents.kind, detail: deckEvents.detail, at: deckEvents.at, uid: users.id, name: users.name, email: users.email })
      .from(deckEvents)
      .innerJoin(users, eq(users.id, deckEvents.userId))
      .where(where)
      .orderBy(desc(deckEvents.at), desc(deckEvents.id))
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize),
    db.select({ total: sql<number>`count(*)::int` }).from(deckEvents).where(where),
  ]);
  const items: DeckEventDto[] = rows.map((r) => ({
    id: r.id,
    kind: r.kind as DeckEventKind,
    detail: r.detail as DeckEventDto['detail'],
    at: r.at.toISOString(),
    user: { id: r.uid, name: r.name, email: r.email },
  }));
  return { items, total, page: q.page, totalPages: Math.max(1, Math.ceil(total / q.pageSize)) };
}

export async function insights(deckId: string, days: number, userId?: string): Promise<DeckInsightsDto> {
  const since = new Date(Date.now() - days * DAY);
  const base = and(eq(deckEvents.deckId, deckId), gte(deckEvents.at, since), userId ? eq(deckEvents.userId, userId) : undefined);
  const ans = and(base, eq(deckEvents.kind, 'answer'));
  const ms = sql`nullif((${deckEvents.detail}->>'ms'), '')::numeric`;
  const q = sql<string>`${deckEvents.detail}->>'q'`;
  const wrong = sql`(${deckEvents.detail}->>'ok') = 'false'`;

  const [[sum], modes, settings, hardest, slowest] = await Promise.all([
    db
      .select({
        learners: sql<number>`count(distinct ${deckEvents.userId})::int`,
        answers: sql<number>`count(*) filter (where ${deckEvents.kind} = 'answer')::int`,
        right: sql<number>`count(*) filter (where ${deckEvents.kind} = 'answer' and (${deckEvents.detail}->>'ok') = 'true')::int`,
        median: sql<number | null>`percentile_cont(0.5) within group (order by ${ms}) filter (where ${deckEvents.kind} = 'answer' and ${ms} between 300 and 600000)`,
      })
      .from(deckEvents)
      .where(base),
    db
      .select({ mode: sql<string>`${deckEvents.detail}->>'to'`, count: sql<number>`count(*)::int` })
      .from(deckEvents)
      .where(and(base, eq(deckEvents.kind, 'mode')))
      .groupBy(sql`1`)
      .orderBy(sql`2 desc`),
    db.execute<{ key: string; value: string; users: number }>(sql`
      select key, value, count(*)::int as users from (
        select distinct on (${deckEvents.userId}, ${deckEvents.detail}->>'key')
          ${deckEvents.detail}->>'key' as key, ${deckEvents.detail}->>'value' as value
        from ${deckEvents}
        where ${and(base, eq(deckEvents.kind, 'setting'))} and ${deckEvents.detail}->>'key' is not null
        order by ${deckEvents.userId}, ${deckEvents.detail}->>'key', ${deckEvents.at} desc
      ) latest group by key, value order by key, users desc`),
    db
      .select({
        q,
        answers: sql<number>`count(*)::int`,
        wrong: sql<number>`count(*) filter (where ${wrong})::int`,
        avg: sql<number | null>`avg(${ms}) filter (where ${ms} between 300 and 600000)`,
      })
      .from(deckEvents)
      .where(ans)
      .groupBy(q)
      .having(sql`count(*) >= 3 and count(*) filter (where ${wrong}) > 0`)
      .orderBy(sql`count(*) filter (where ${wrong})::float / count(*) desc, count(*) desc`)
      .limit(10),
    db
      .select({ q, answers: sql<number>`count(*)::int`, avg: sql<number>`avg(${ms})` })
      .from(deckEvents)
      .where(and(ans, sql`${ms} between 300 and 600000`))
      .groupBy(q)
      .having(sql`count(*) >= 3`)
      .orderBy(sql`3 desc`)
      .limit(10),
  ]);
  const sec = (v: number | string | null | undefined) => (v == null ? null : Math.round(Number(v) / 100) / 10);
  const rows = Array.isArray(settings) ? settings : (settings as { rows: Array<{ key: string; value: string; users: number }> }).rows;
  return {
    days,
    learners: sum?.learners ?? 0,
    answers: sum?.answers ?? 0,
    accuracy: sum?.answers ? Math.round((sum.right / sum.answers) * 1000) / 10 : null,
    medianSec: sec(sum?.median),
    modes: modes.filter((m) => m.mode),
    settings: rows.map((r) => ({ key: r.key, value: String(r.value), users: Number(r.users) })),
    hardest: hardest.map((h) => ({ q: h.q, answers: h.answers, wrong: h.wrong, avgSec: sec(h.avg) })),
    slowest: slowest.map((s) => ({ q: s.q, answers: s.answers, avgSec: sec(s.avg) ?? 0 })),
  };
}
