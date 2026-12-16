import postgres from 'postgres';

/**
 * When the pool looks stuck, a one-off connection tells why, in the server log: whether a brand-new connection is
 * answered at all (through the same pooler, and through Supabase's session pooler on 5432 for comparison), and what
 * the database's sessions are doing (active, idle in transaction, waiting on IO or a lock). No query text, no data.
 */
const LIMIT_MS = 10_000;

function noLater<T>(p: Promise<T>): Promise<T> {
  return Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`no answer in ${LIMIT_MS / 1000}s`)), LIMIT_MS))]);
}

async function probe(url: string, ssl: 'require' | false, withSessions: boolean): Promise<string> {
  const t0 = Date.now();
  const c = postgres(url, { max: 1, connect_timeout: 8, idle_timeout: 1, max_lifetime: 30, prepare: false, ssl, onnotice: () => {} });
  try {
    await noLater(c`select 1`);
    const ms = Date.now() - t0;
    if (!withSessions) return `answered in ${ms}ms`;
    const rows = await noLater(c<{ state: string | null; wt: string | null; we: string | null; n: number; oldest: number | null }[]>`
      select state, wait_event_type as wt, wait_event as we, count(*)::int as n,
             max(extract(epoch from now() - coalesce(xact_start, state_change)))::int as oldest
      from pg_stat_activity where backend_type = 'client backend' group by 1, 2, 3 order by n desc limit 12`);
    const set = await noLater(c<{ name: string; setting: string }[]>`
      select name, setting from pg_settings where name in ('max_connections', 'idle_in_transaction_session_timeout', 'statement_timeout')`);
    const sessions = rows.map((r) => `${r.state ?? '?'}${r.wt ? `/${r.wt}:${r.we}` : ''} ×${r.n} (oldest ${r.oldest ?? 0}s)`).join(', ');
    return `answered in ${ms}ms · sessions: ${sessions} · ${set.map((s) => `${s.name}=${s.setting}`).join(' ')}`;
  } catch (e) {
    return `failed after ${Date.now() - t0}ms: ${(e as Error).message}`;
  } finally {
    c.end({ timeout: 1 }).catch(() => undefined);
  }
}

let lastRun = 0;

/** Logs one snapshot, at most once a minute. */
export function logDbSnapshot(url: string, ssl: 'require' | false) {
  if (Date.now() - lastRun < 60_000) return;
  lastRun = Date.now();
  void (async () => {
    const main = await probe(url, ssl, true);
    let session = '';
    try {
      const u = new URL(url);
      if (u.hostname.includes('pooler.supabase.com') && u.port === '6543') {
        u.port = '5432';
        session = ` | session pooler (5432): ${await probe(u.toString(), ssl, false)}`;
      }
    } catch {
      // not a URL we can vary
    }
    console.warn(`[db] snapshot: fresh connection ${main}${session}`);
  })();
}
