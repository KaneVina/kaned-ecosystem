import { isNotNull, or, sql } from 'drizzle-orm';
import { CONSENT_VERSION } from '@kaned/shared';
import { db } from '../db/index.js';
import { users } from '../db/schema.js';

/*
 * Accounts that may not use the API freely, cached for a short while so every request does not hit the
 * database. One query loads both kinds:
 *  - blocked accounts: a ban revokes refresh tokens at once; this stops the access token within TTL_MS;
 *  - accounts that have not accepted the current onboarding terms (CONSENT_VERSION): they may only call /auth/*;
 *  - students who have not finished the two-step verification (school + student code, then a Kaned code): they may
 *    only call /auth/* (verification lives under /auth/verify) and the list of schools.
 */
const TTL_MS = 30_000;
type Flags = { banned: Set<string>; unconsented: Set<string>; unverified: Set<string> };
let cache: { at: number; flags: Flags } | null = null;
let loading: Promise<Flags> | null = null;

export async function accountFlags(): Promise<Flags> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.flags;
  loading ??= db
    .select({
      id: users.id,
      banned: sql<boolean>`${users.bannedAt} is not null`,
      unconsented: sql<boolean>`${users.consentVersion} is distinct from ${CONSENT_VERSION}`,
      unverified: sql<boolean>`${users.role} = 'STUDENT' and (${users.studentVerifiedAt} is null or ${users.kanedVerifiedAt} is null)`,
    })
    .from(users)
    .where(
      or(
        isNotNull(users.bannedAt),
        sql`${users.consentVersion} is distinct from ${CONSENT_VERSION}`,
        sql`${users.role} = 'STUDENT' and (${users.studentVerifiedAt} is null or ${users.kanedVerifiedAt} is null)`,
      ),
    )
    .then((rows) => {
      const flags: Flags = { banned: new Set(), unconsented: new Set(), unverified: new Set() };
      for (const r of rows) {
        // Banned accounts are stopped anyway; the rest still have to accept the terms and verify.
        if (r.banned) flags.banned.add(r.id);
        else {
          if (r.unconsented) flags.unconsented.add(r.id);
          if (r.unverified) flags.unverified.add(r.id);
        }
      }
      // Changes made on this instance while the query ran are kept.
      for (const id of pendingConsented) flags.unconsented.delete(id);
      for (const id of pendingUnconsented) flags.unconsented.add(id);
      for (const id of pendingVerified) flags.unverified.delete(id);
      for (const id of pendingUnverified) flags.unverified.add(id);
      cache = { at: Date.now(), flags };
      return flags;
    })
    .catch(() => cache?.flags ?? { banned: new Set<string>(), unconsented: new Set<string>(), unverified: new Set<string>() })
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

const pendingVerified = new Set<string>();
const pendingUnverified = new Set<string>();

/** Both verification steps are done (or an admin approved): the gate opens on the very next request. */
export function markVerified(id: string) {
  remember(pendingVerified, pendingUnverified, id);
  cache?.flags.unverified.delete(id);
}

/** A new student account: it must verify before anything but /auth/*. */
export function markUnverified(id: string) {
  remember(pendingUnverified, pendingVerified, id);
  cache?.flags.unverified.add(id);
}
