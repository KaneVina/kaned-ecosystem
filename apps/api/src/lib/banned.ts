import { isNotNull } from 'drizzle-orm';
import { db } from '../db/index.js';
import { users } from '../db/schema.js';

/*
 * Blocked accounts, cached for a short while so every request does not hit
 * the database. A ban revokes refresh tokens at once; this stops the access
 * token the person still holds within TTL_MS.
 */
const TTL_MS = 30_000;
let cache: { at: number; ids: Set<string> } | null = null;
let loading: Promise<Set<string>> | null = null;

export async function bannedIds(): Promise<Set<string>> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.ids;
  loading ??= db
    .select({ id: users.id })
    .from(users)
    .where(isNotNull(users.bannedAt))
    .then((rows) => {
      cache = { at: Date.now(), ids: new Set(rows.map((r) => r.id)) };
      return cache.ids;
    })
    .catch(() => cache?.ids ?? new Set<string>())
    .finally(() => {
      loading = null;
    });
  return loading;
}

/** Drop the cache after a ban or unban so it applies on this instance right away. */
export const forgetBans = () => {
  cache = null;
};
