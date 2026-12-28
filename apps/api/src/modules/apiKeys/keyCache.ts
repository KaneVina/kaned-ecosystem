import { eq } from 'drizzle-orm';
import type { Role } from '@kaned/shared';
import { db } from '../../db/index.js';
import { apiKeys, users } from '../../db/schema.js';

/*
 * Calls look their key up by the secret's hash. The answer is kept 30 seconds so a busy integration does not cost
 * a query per call; editing, renewing or revoking a key drops it from here at once (on this server), and the
 * 30 seconds bound how long another server instance may still serve it.
 */

type KeyRow = typeof apiKeys.$inferSelect;
export interface CachedKey {
  key: KeyRow | null;
  ownerRole: Role | null;
  ownerBanned: boolean;
}

const TTL_MS = 30_000;
const MAX = 2000;
const cache = new Map<string, { at: number; value: CachedKey }>();

export async function findKey(secretHash: string): Promise<CachedKey> {
  const hit = cache.get(secretHash);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const [row] = await db
    .select({ key: apiKeys, ownerRole: users.role, ownerBannedAt: users.bannedAt })
    .from(apiKeys)
    .innerJoin(users, eq(users.id, apiKeys.ownerId))
    .where(eq(apiKeys.secretHash, secretHash))
    .limit(1);
  const value: CachedKey = row ? { key: row.key, ownerRole: row.ownerRole as Role, ownerBanned: Boolean(row.ownerBannedAt) } : { key: null, ownerRole: null, ownerBanned: false };
  if (cache.size >= MAX) cache.delete(cache.keys().next().value!);
  cache.set(secretHash, { at: Date.now(), value });
  return value;
}

export function forgetKey(secretHash: string) {
  cache.delete(secretHash);
}
