import { randomInt } from 'node:crypto';
import { and, count, eq, inArray, or, sql } from 'drizzle-orm';
import { K_KEY_ALPHABET, K_KEY_LENGTH, K_KEY_TTL_MS, normaliseKKey, type DeckKeyDto, type DeckLockDto } from '@kaned/shared';
import { db } from '../../db/index.js';
import { certificates, deckKeyTries, deckKeys, deckUnlocks, decks, subjects } from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';
import { logActivity } from '../../lib/activity.js';

/** Wrong K-Keys a learner may enter for one deck in a window before being told to wait. */
const MAX_MISSES = 5;
const MISS_WINDOW_MS = 10 * 60_000;

const newKey = () => Array.from({ length: K_KEY_LENGTH }, () => K_KEY_ALPHABET[randomInt(K_KEY_ALPHABET.length)]).join('');

/**
 * Locks for these decks as one learner sees them. Decks without a lock are left out of the map.
 * A certificate counts when it came from a deck of the subject, or (deck since deleted) carries its code.
 */
export async function locksFor(userId: string, deckIds: string[]): Promise<Map<string, DeckLockDto>> {
  const out = new Map<string, DeckLockDto>();
  if (!deckIds.length) return out;
  const rows = await db
    .select({ id: decks.id, certIds: decks.lockCertSubjectIds, key: decks.lockKey })
    .from(decks)
    .where(and(inArray(decks.id, deckIds), or(eq(decks.lockKey, true), sql`cardinality(${decks.lockCertSubjectIds}) > 0`)));
  if (!rows.length) return out;
  const subjectIds = [...new Set(rows.flatMap((r) => r.certIds))];
  const [subjectRows, held, unlocked] = await Promise.all([
    subjectIds.length
      ? db.select({ id: subjects.id, code: subjects.code, nameVi: subjects.nameVi }).from(subjects).where(inArray(subjects.id, subjectIds))
      : Promise.resolve([]),
    subjectIds.length
      ? db
          .select({ code: certificates.subjectCode, subjectId: decks.subjectId })
          .from(certificates)
          .leftJoin(decks, eq(decks.id, certificates.deckId))
          .where(eq(certificates.userId, userId))
      : Promise.resolve([]),
    db
      .select({ deckId: deckUnlocks.deckId })
      .from(deckUnlocks)
      .where(and(eq(deckUnlocks.userId, userId), inArray(deckUnlocks.deckId, rows.map((r) => r.id)))),
  ]);
  const subjectBy = new Map(subjectRows.map((s) => [s.id, s]));
  const heldIds = new Set(held.map((h) => h.subjectId).filter(Boolean));
  const heldCodes = new Set(held.map((h) => h.code));
  const opened = new Set(unlocked.map((u) => u.deckId));
  for (const r of rows) {
    const list = r.certIds
      .map((id) => subjectBy.get(id))
      .filter((s): s is { id: string; code: string; nameVi: string } => Boolean(s))
      .map((s) => ({ ...s, held: heldIds.has(s.id) || heldCodes.has(s.code) }));
    const byCert = list.length > 0 && list.every((s) => s.held);
    const byKey = opened.has(r.id);
    // A lock whose subjects were all deleted and has no K-Key locks nothing.
    if (!list.length && !r.key) continue;
    out.set(r.id, { subjects: list, key: r.key, open: byCert || byKey, via: byCert ? 'cert' : byKey ? 'key' : null });
  }
  return out;
}

/** Refuses a learner who may not open the deck yet; staff always pass. */
export async function assertOpen(userId: string, deckId: string, isStaff: boolean) {
  if (isStaff) return;
  const lock = (await locksFor(userId, [deckId])).get(deckId);
  if (lock && !lock.open) throw new ApiError(403, 'DECK_LOCKED', 'Bộ ôn tập này đang khoá. Mở bằng chứng chỉ hoặc K-Key.');
}

/** The deck's live K-Key, made anew when the last one ran out. */
async function liveKey(deckId: string): Promise<{ key: string; expiresAt: Date }> {
  const [row] = await db.select().from(deckKeys).where(eq(deckKeys.deckId, deckId)).limit(1);
  if (row && row.expiresAt.getTime() > Date.now()) return row;
  const fresh = { key: newKey(), expiresAt: new Date(Date.now() + K_KEY_TTL_MS) };
  // Only replace a key that is still the expired one, so two readers at once agree on the next.
  if (row) {
    const [next] = await db
      .update(deckKeys)
      .set(fresh)
      .where(and(eq(deckKeys.deckId, deckId), eq(deckKeys.key, row.key)))
      .returning();
    if (next) return next;
  } else {
    const [made] = await db.insert(deckKeys).values({ deckId, ...fresh }).onConflictDoNothing().returning();
    if (made) return made;
  }
  const [now] = await db.select().from(deckKeys).where(eq(deckKeys.deckId, deckId)).limit(1);
  return now;
}

async function keyDeck(deckId: string) {
  const [deck] = await db.select({ id: decks.id, title: decks.title, lockKey: decks.lockKey }).from(decks).where(eq(decks.id, deckId)).limit(1);
  if (!deck) throw ApiError.notFound('Không tìm thấy bộ đề này.');
  if (!deck.lockKey) throw ApiError.badRequest('Bộ đề này chưa bật mở khoá bằng K-Key.');
  return deck;
}

/** For staff: the current K-Key, how long it lasts, and how many have used one. */
export async function readKey(deckId: string): Promise<DeckKeyDto> {
  await keyDeck(deckId);
  const [k, [{ n }]] = await Promise.all([
    liveKey(deckId),
    db.select({ n: count() }).from(deckUnlocks).where(eq(deckUnlocks.deckId, deckId)),
  ]);
  return { key: k.key, expiresAt: k.expiresAt.toISOString(), now: new Date().toISOString(), unlocked: Number(n) };
}

/** For staff: throw the current K-Key away and show a new one. */
export async function rotateKey(actorId: string, deckId: string): Promise<DeckKeyDto> {
  const deck = await keyDeck(deckId);
  const fresh = { key: newKey(), expiresAt: new Date(Date.now() + K_KEY_TTL_MS) };
  await db.insert(deckKeys).values({ deckId, ...fresh }).onConflictDoUpdate({ target: deckKeys.deckId, set: fresh });
  await logActivity(actorId, 'update', 'deck', deckId, `Đổi K-Key bộ đề “${deck.title}”`);
  return readKey(deckId);
}

/**
 * A learner enters a K-Key. A right, unexpired key opens the deck for good and is used up at once:
 * the swap to a new key and the check happen in one statement, so two people cannot both use it.
 */
export async function unlock(userId: string, deckId: string, typed: string): Promise<DeckLockDto> {
  const deck = await keyDeck(deckId);
  const before = (await locksFor(userId, [deckId])).get(deckId);
  if (before?.open) return before;

  const [tries] = await db.select().from(deckKeyTries).where(and(eq(deckKeyTries.userId, userId), eq(deckKeyTries.deckId, deckId))).limit(1);
  const fresh = !tries || Date.now() - tries.since.getTime() > MISS_WINDOW_MS;
  if (!fresh && tries.misses >= MAX_MISSES) {
    const wait = Math.max(1, Math.ceil((tries.since.getTime() + MISS_WINDOW_MS - Date.now()) / 60_000));
    throw new ApiError(429, 'TOO_MANY_TRIES', `Bạn đã nhập sai ${MAX_MISSES} lần. Thử lại sau ${wait} phút.`);
  }

  const key = normaliseKKey(typed);
  const next = { key: newKey(), expiresAt: new Date(Date.now() + K_KEY_TTL_MS) };
  const used = key.length === K_KEY_LENGTH
    ? await db
        .update(deckKeys)
        .set(next)
        .where(and(eq(deckKeys.deckId, deckId), eq(deckKeys.key, key), sql`${deckKeys.expiresAt} > now()`))
        .returning({ deckId: deckKeys.deckId })
    : [];

  if (!used.length) {
    await db
      .insert(deckKeyTries)
      .values({ userId, deckId, misses: 1, since: new Date() })
      .onConflictDoUpdate({
        target: [deckKeyTries.userId, deckKeyTries.deckId],
        set: fresh ? { misses: 1, since: new Date() } : { misses: sql`${deckKeyTries.misses} + 1` },
      });
    const left = MAX_MISSES - (fresh ? 1 : tries!.misses + 1);
    throw new ApiError(
      400,
      'BAD_KEY',
      left > 0 ? `K-Key không đúng hoặc đã hết hạn. Bạn còn ${left} lần thử.` : `K-Key không đúng. Bạn đã hết lượt, thử lại sau 10 phút.`,
    );
  }

  await db.insert(deckUnlocks).values({ userId, deckId }).onConflictDoNothing();
  await db.delete(deckKeyTries).where(and(eq(deckKeyTries.userId, userId), eq(deckKeyTries.deckId, deckId)));
  await logActivity(userId, 'update', 'deck', deckId, `Mở khoá bộ đề “${deck.title}” bằng K-Key`).catch(() => undefined);
  return (await locksFor(userId, [deckId])).get(deckId)!;
}
