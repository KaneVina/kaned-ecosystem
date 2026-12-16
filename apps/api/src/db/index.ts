import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { env } from '../env.js';
import * as schema from './schema.js';
import { logDbSnapshot } from './diagnose.js';

/**
 * One pool for the process. `globalThis` keeps it alive across the reloads
 * tsx performs in development, which otherwise exhausts the connection limit.
 */
const globalForDb = globalThis as unknown as { sql?: ReturnType<typeof postgres> };

/**
 * Hosted Postgres (Neon, Supabase, Render) requires TLS; a database on this
 * machine does not have it. DATABASE_SSL=require|disable overrides the guess.
 */
function needsTls(url: string): boolean {
  if (env.DATABASE_SSL === 'require') return true;
  if (env.DATABASE_SSL === 'disable') return false;
  try {
    const { hostname } = new URL(url);
    return !['localhost', '127.0.0.1', '::1', '0.0.0.0', 'host.docker.internal', 'postgres', 'db'].includes(
      hostname,
    );
  } catch {
    return true;
  }
}

/**
 * Supabase and other PgBouncer poolers in transaction mode hand a different
 * backend to every statement, so a prepared statement from one is unknown to
 * the next. postgres-js prepares by default, which fails there with
 * "prepared statement does not exist".
 */
function isTransactionPooler(url: string): boolean {
  try {
    const { hostname, port, searchParams } = new URL(url);
    if (searchParams.get('pgbouncer') === 'true') return true;
    return hostname.includes('pooler.supabase.com') && port === '6543';
  } catch {
    return false;
  }
}

const serverless = Boolean(process.env.VERCEL);

/*
 * Supabase's transaction pooler (6543) suits serverless functions, which send a few queries each. One long-running
 * server sends many at once down a handful of sockets, and there the pooler stalled: queries hung for 15 s and more
 * while the database itself sat idle and a fresh connection was answered at once. The session pooler (5432, same
 * host and sign-in) hands each socket its own backend and passes everything through, so a server uses that.
 */
function pickUrl(url: string): string {
  const mode = env.DATABASE_POOL_MODE === 'auto' ? (serverless ? 'transaction' : 'session') : env.DATABASE_POOL_MODE;
  if (mode !== 'session') return url;
  try {
    const u = new URL(url);
    if (!u.hostname.includes('pooler.supabase.com') || u.port !== '6543') return url;
    u.port = '5432';
    u.searchParams.delete('pgbouncer');
    return u.toString();
  } catch {
    return url;
  }
}
const DB_URL = pickUrl(env.DATABASE_URL);
const pooled = isTransactionPooler(DB_URL);
/** The session pooler counts clients against a small limit (15 on the free plan): two instances overlap during a deploy. */
const sessionPooler = !pooled && DB_URL.includes('pooler.supabase.com');

function createClient() {
  return postgres(DB_URL, {
    /*
     * A serverless instance serves several requests at once, so one slot
     * makes every request wait behind the slowest one. The transaction
     * pooler shares backends, so a few client slots cost Supabase nothing.
     */
    max: serverless ? 4 : pooled || sessionPooler ? 5 : env.isProd ? 10 : 5,
    /*
     * A long-running server keeps its sockets a while: opening one (TLS and sign-in at the pooler, on a 0.1 CPU) is
     * the slow part, and closing them after 20 s quiet meant every burst of requests had to open them all again.
     */
    idle_timeout: serverless ? 5 : 5 * 60,
    max_lifetime: serverless ? 60 : 60 * 30,
    connect_timeout: 10,
    keep_alive: 15,
    ssl: needsTls(DB_URL) ? 'require' : false,
    prepare: !pooled,
    // "already exists, skipping" notices from re-run migrations are not news.
    onnotice: () => {},
  });
}

let pool = globalForDb.sql ?? createClient();
/** Why the database is slow, in the log (only where the watchdog runs: the API server, not scripts or migrations). */
const snapshot = () => {
  if (watchdog) logDbSnapshot(env.DATABASE_URL, needsTls(env.DATABASE_URL) ? 'require' : false);
};
/** Which pooler the server talks to, for the start-up banner. */
export const dbPoolerNote = () => {
  try {
    const u = new URL(DB_URL);
    return u.hostname.includes('pooler.supabase.com') ? `Supabase ${u.port === '6543' ? 'transaction' : 'session'} pooler, ${serverless ? 4 : 5} sockets` : u.hostname;
  } catch {
    return 'unknown';
  }
};
if (!env.isProd) globalForDb.sql = pool;

/* ───────────────────────────── query watchdog ─────────────────────────────
 * On Vercel a pooled socket can die without either side noticing (the
 * instance was frozen, the pooler moved on). Every query on it then waits
 * forever. With the watchdog on, a query still unanswered after
 * QUERY_TIMEOUT_MS throws the pool away; a read is run once more on the fresh
 * pool, a write fails fast instead (it may have reached the server).
 * Only the API server turns it on — migrations may run long on purpose. */

/*
 * 6 s on Vercel. A long-running server (Render) gets 15 s: there a fresh pool needs a while (TLS to the pooler is
 * slow on a small CPU, and a just-woken instance opens all its sockets at once), and a short limit kept throwing
 * away pools that were only connecting.
 */
const QUERY_TIMEOUT_MS = serverless ? 6_000 : 15_000;
let watchdog = false;
/** When the current pool was made: a pool younger than QUERY_TIMEOUT_MS is not thrown away again. */
let poolBorn = Date.now();
/** When the database last answered anything (a row or an SQL error). */
let lastAnswer = 0;
/** A server error carries a five-character SQLSTATE; a broken connection does not. */
const fromServer = (e: unknown) => /^[0-9A-Z]{5}$/.test(String((e as { code?: unknown })?.code ?? ''));
/** True while the database is answering: a slow query then is queued or heavy, not stuck on a dead socket. */
export function dbAnsweredWithin(ms: number) {
  return Date.now() - lastAnswer < ms;
}
export function enableQueryWatchdog() {
  watchdog = true;
}

class QueryTimeout extends Error {
  constructor() {
    super('The database did not answer in time.');
    this.name = 'QueryTimeout';
  }
}

function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  // The losing promise may still reject later (the old pool closing); keep that quiet.
  promise.catch(() => undefined);
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new QueryTimeout()), ms);
    promise.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

const READ = /^\s*(select|with)\b/i;
const WRITE = /\b(insert|update|delete)\b/i;

function tracked<T>(promise: Promise<T>): Promise<T> {
  return promise.then(
    (v) => {
      lastAnswer = Date.now();
      return v;
    },
    (e: unknown) => {
      if (fromServer(e)) lastAnswer = Date.now();
      throw e;
    },
  );
}

async function guarded<T>(query: string, run: () => Promise<T>): Promise<T> {
  if (!watchdog) return tracked(run());
  const started = Date.now();
  const first = tracked(run());
  try {
    return await within(first, QUERY_TIMEOUT_MS);
  } catch (e) {
    if (!(e instanceof QueryTimeout)) throw e;
    snapshot();
    /*
     * Other queries were answered while this one waited: the pool is alive and only busy (a small CPU, a burst of
     * requests). Throwing it away then made things worse — every new pool has to open its sockets again — so keep
     * waiting for this answer instead.
     */
    if (lastAnswer > started) return first;
    // Nothing answered: the sockets are dead. The first query to notice replaces the pool, the rest use the new one.
    if (Date.now() - poolBorn > QUERY_TIMEOUT_MS) resetDb(`a query waited ${QUERY_TIMEOUT_MS / 1000}s`);
    if (READ.test(query) && !WRITE.test(query)) return within(tracked(run()), QUERY_TIMEOUT_MS);
    throw e;
  }
}

type Sql = ReturnType<typeof postgres>;

/**
 * What the rest of the code talks to: always the current pool, with the
 * watchdog around `unsafe` (every Drizzle query goes through it).
 */
const current = new Proxy(function sql() {} as unknown as Sql, {
  apply: (_t, _this, args: unknown[]) => (pool as unknown as (...a: unknown[]) => unknown)(...args),
  get(_t, prop) {
    if (prop === 'unsafe') {
      return (query: string, params?: unknown[], options?: unknown) => {
        const make = () => pool.unsafe(query, params as never, options as never);
        return {
          values: () => guarded(query, () => make().values() as Promise<unknown>),
          then: (ok?: (v: unknown) => unknown, fail?: (e: unknown) => unknown) => guarded(query, () => make() as Promise<unknown>).then(ok, fail),
          catch: (fail: (e: unknown) => unknown) => guarded(query, () => make() as Promise<unknown>).catch(fail),
        };
      };
    }
    const value = Reflect.get(pool, prop) as unknown;
    return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(pool) : value;
  },
});

export const db = drizzle(current, { schema, logger: false });
export const sqlClient = current;
export * as schema from './schema.js';
export type Db = typeof db;

/** Throws the pool away and starts a new one; old sockets are closed in the background. */
export function resetDb(reason: string) {
  const old = pool;
  pool = createClient();
  poolBorn = Date.now();
  if (!env.isProd) globalForDb.sql = pool;
  console.warn(`[db] new connection pool (${reason})`);
  // Queries still running on the old pool get time to finish.
  old.end({ timeout: 10 }).catch(() => undefined);
}
/*
 * A request that hangs asks for a fresh pool, but the swap waits until no
 * other request is running, so a healthy query is never cut off midway.
 */
let resetWanted: string | null = null;
export function requestDbReset(reason: string) {
  snapshot();
  // The database is answering: the request is slow, the pool is fine.
  if (watchdog && dbAnsweredWithin(QUERY_TIMEOUT_MS)) return;
  resetWanted = reason;
  if (inFlight === 0) {
    resetWanted = null;
    resetDb(reason);
  }
}

/*
 * Vercel freezes an idle instance; meanwhile the Supabase pooler drops its
 * sockets, and timers that would have noticed cannot run. The next request
 * would then wait on a dead socket until the 30 s limit. So after a quiet
 * spell, with nothing in flight, start from fresh connections.
 */
const IDLE_RESET_MS = 8_000;
let lastActivity = Date.now();
let inFlight = 0;

export function beginDbWork() {
  const now = Date.now();
  if (serverless && inFlight === 0 && now - lastActivity > IDLE_RESET_MS) resetDb(`idle ${Math.round((now - lastActivity) / 1000)}s`);
  inFlight += 1;
  lastActivity = now;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    inFlight = Math.max(0, inFlight - 1);
    lastActivity = Date.now();
    if (inFlight === 0 && resetWanted) {
      const why = resetWanted;
      resetWanted = null;
      resetDb(why);
    }
  };
}
