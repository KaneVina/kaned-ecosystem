import { isNotNull, or, sql } from 'drizzle-orm';
import { CONSENT_VERSION } from '@kaned/shared';
import { db } from '../db/index.js';
import { users } from '../db/schema.js';

/*
 * Accounts that may not use the API freely, cached for a short while so every request does not hit the
 * database. One query loads both kinds:
 *  - blocked accounts: a ban revokes refresh tokens at once; this stops the access token within TTL_MS;
 *  - accounts that have not accepted the current onboarding terms (CONSENT_VERSION): they may only call /auth/*.
 */
const TTL_MS = 30_000;
type Flags = { banned: Set<string>; unconsented: Set<string> };
let cache: { at: number; flags: Flags } | null = null;
let loading: Promise<Flags> | null = null;

export async function accountFlags(): Promise<Flags> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.flags;
  loading ??= db
    .select({ id: users.id, banned: sql<boolean>`${users.bannedAt} is not null` })
    .from(users)
    .where(or(isNotNull(users.bannedAt), sql`${users.consentVersion} is distinct from ${CONSENT_VERSION}`))
    .then((rows) => {
      const flags: Flags = { banned: new Set(), unconsented: new Set() };
      for (const r of rows) {
        if (r.banned) flags.banned.add(r.id);
        // Banned accounts are stopped anyway; the rest still have to accept the terms.
        else flags.unconsented.add(r.id);
      }
      // Changes made on this instance while the query ran are kept.
      for (const id of pendingConsented) flags.unconsented.delete(id);
      for (const id of pendingUnconsented) flags.unconsented.add(id);
      cache = { at: Date.now(), flags };
      return flags;
    })
    .catch(() => cache?.flags ?? { banned: new Set<string>(), unconsented: new Set<string>() })
    .finally(() => {
      loading = null;
    });
  return loading;
}

export async function bannedIds(): Promise<Set<string>> {
  return (await accountFlags()).banned;
}

/** Drop the cache after a ban or unban so it applies on this instance right away. */
export const forgetBans = () => {
  cache = null;
};

/* A short memory of consent changes made here, so a reload of the cache that raced with them cannot undo them. */
const pendingConsented = new Set<string>();
const pendingUnconsented = new Set<string>();
const remember = (set: Set<string>, other: Set<string>, id: string) => {
  set.add(id);
  other.delete(id);
  setTimeout(() => set.delete(id), TTL_MS * 2).unref?.();
};

/** The account just accepted: the gate opens on the very next request. */
export function markConsented(id: string) {
  remember(pendingConsented, pendingUnconsented, id);
  cache?.flags.unconsented.delete(id);
}

/** A new account: gated from its first request, before the cache would notice it. */
export function markUnconsented(id: string) {
  remember(pendingUnconsented, pendingConsented, id);
  cache?.flags.unconsented.add(id);
}
