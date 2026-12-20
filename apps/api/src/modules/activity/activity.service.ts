import type { Request } from 'express';
import { and, desc, eq, gt, ilike, isNull, lt, sql } from 'drizzle-orm';
import type { StartViewDto, StartViewInput, TrackedKind } from '@kaned/shared';
import { db } from '../../db/index.js';
import { activitySessions, documents, eyeBreaks, pageViews, subjects, userEvents, users } from '../../db/schema.js';
import { seal, unseal } from '../../lib/seal.js';
import { parseUserAgent } from '../../lib/userAgent.js';
import { clientIp } from '../../lib/track.js';
import { onlineWhere } from '../../lib/online.js';

/** Silence longer than this ends a visit; the next page starts a new one. */
const VISIT_GAP_MS = 30 * 60 * 1000;
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
/** One check-in never adds more than this, whatever the client claims. */
const MAX_PING_SECONDS = 15 * 60;

const PAGE_LABELS: Array<[RegExp, string]> = [
  [/^\/app\/?$/, 'Tổng quan'],
  [/^\/app\/library\/?$/, 'Thư viện'],
  [/^\/app\/upload/, 'Tải lên tài liệu'],
  [/^\/app\/subjects\/?$/, 'Môn học & điều kiện'],
  [/^\/app\/tools\/gpa/, 'Tính GPA'],
  [/^\/app\/profile/, 'Hồ sơ của mình'],
  [/^\/app\/saved/, 'Tài liệu đã lưu'],
  [/^\/app\/settings/, 'Cài đặt tài khoản'],
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function labelFor(userId: string, kind: TrackedKind, path: string, entityId?: string | null) {
  if (kind === 'document' && entityId && UUID.test(entityId)) {
    const doc = await db.query.documents.findFirst({ where: eq(documents.id, entityId), columns: { title: true } });
    if (doc) return doc.title;
  }
  if (kind === 'subject' && entityId) {
    const me = await db.query.users.findFirst({ where: eq(users.id, userId), columns: { universityId: true } });
    const rows = await db.query.subjects.findMany({
      where: ilike(subjects.code, entityId.replace(/[%_]/g, '')),
      columns: { code: true, nameVi: true, universityId: true },
      limit: 5,
    });
    const hit = rows.find((r) => r.universityId === me?.universityId) ?? rows[0];
    if (hit) return `${hit.code} · ${hit.nameVi}`;
  }
  const [pathname, search = ''] = path.split('?');
  const base = PAGE_LABELS.find(([re]) => re.test(pathname))?.[1] ?? pathname;
  const q = new URLSearchParams(search).get('q');
  return q && base === 'Thư viện' ? `Thư viện · tìm “${q.slice(0, 60)}”` : base;
}

interface ViewToken {
  v: string;
  s: string;
  u: string;
}

/** Opens a page view, continuing the tab's visit or starting a new one. */
export async function startView(userId: string, input: StartViewInput, req: Request): Promise<StartViewDto> {
  const now = new Date();
  let session = await db.query.activitySessions.findFirst({
    where: and(
      eq(activitySessions.userId, userId),
      eq(activitySessions.clientId, input.clientId),
      gt(activitySessions.lastSeenAt, new Date(now.getTime() - VISIT_GAP_MS)),
    ),
    orderBy: desc(activitySessions.lastSeenAt),
    columns: { id: true },
  });

  if (!session) {
    const ua = req.get('user-agent') ?? '';
    const device = parseUserAgent(ua);
    [session] = await db
      .insert(activitySessions)
      .values({ userId, clientId: input.clientId, ip: clientIp(req), userAgent: ua.slice(0, 300), ...device })
      .returning({ id: activitySessions.id });
  } else {
    // A view whose last check-in got lost (closed laptop, dropped beacon) ends where it was last seen.
    await db
      .update(pageViews)
      .set({ endedAt: sql`${pageViews.lastPingAt}` })
      .where(and(eq(pageViews.sessionId, session.id), isNull(pageViews.endedAt)));
  }

  const [view] = await db
    .insert(pageViews)
    .values({
      sessionId: session.id,
      userId,
      path: input.path,
      kind: input.kind,
      entityId: input.entityId ?? null,
      label: await labelFor(userId, input.kind, input.path, input.entityId),
    })
    .returning({ id: pageViews.id });

  await Promise.all([
    db
      .update(activitySessions)
      .set({ pageCount: sql`${activitySessions.pageCount} + 1`, lastSeenAt: now })
      .where(eq(activitySessions.id, session.id)),
    db.update(users).set({ lastSeenAt: now }).where(eq(users.id, userId)),
  ]);

  return { viewId: view.id, token: seal('activity-view', { v: view.id, s: session.id, u: userId } satisfies ViewToken, TOKEN_TTL_MS) };
}

/**
 * A check-in from an open tab: adds the visible, non-idle seconds since the
 * last one and marks the person as here. The time is capped by the real time
 * that passed, so a client cannot inflate it.
 */
export async function ping(token: string, rawSeconds: unknown, final: boolean) {
  const t = unseal<ViewToken>('activity-view', token);
  if (!t) return false;
  const view = await db.query.pageViews.findFirst({
    where: eq(pageViews.id, t.v),
    columns: { lastPingAt: true, endedAt: true },
  });
  if (!view) return false;

  const now = new Date();
  const elapsed = (now.getTime() - view.lastPingAt.getTime()) / 1000;
  const claimed = Math.round(Number(rawSeconds) || 0);
  // A little slack for network delay on normal check-ins, none for rapid-fire ones,
  // so sending many pings can never add more time than really passed.
  const allowed = elapsed >= 10 ? elapsed + 3 : elapsed;
  const seconds = Math.floor(Math.max(0, Math.min(claimed, allowed, MAX_PING_SECONDS)));

  await Promise.all([
    db
      .update(pageViews)
      .set({
        seconds: sql`${pageViews.seconds} + ${seconds}`,
        lastPingAt: now,
        ...(final ? { endedAt: now } : view.endedAt ? { endedAt: null } : {}),
      })
      .where(eq(pageViews.id, t.v)),
    db
      .update(activitySessions)
      .set({ activeSeconds: sql`${activitySessions.activeSeconds} + ${seconds}`, lastSeenAt: now })
      .where(eq(activitySessions.id, t.s)),
    final ? Promise.resolve() : db.update(users).set({ lastSeenAt: now }).where(eq(users.id, t.u)),
  ]);
  return true;
}

/** Drops history older than the retention period (ACTIVITY_RETENTION_DAYS). */
export async function sweepActivity(retentionDays: number) {
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
  await db.delete(pageViews).where(lt(pageViews.startedAt, cutoff));
  await db.delete(activitySessions).where(lt(activitySessions.lastSeenAt, cutoff));
  await db.delete(userEvents).where(lt(userEvents.createdAt, cutoff));
}

/* ── Bảng xếp hạng thời gian học trong ngày ── */

const LB_TZ = 'Asia/Ho_Chi_Minh';
const dayStart = sql.raw(`(date_trunc('day', now() at time zone '${LB_TZ}') at time zone '${LB_TZ}')`);
const MIN_REAL = 3;
let lbCache: { at: number; rows: Array<{ userId: string; email: string; seconds: number }> } | null = null;

/** Keeps the start and end of the name before "@" (about half), hides the middle. */
export function maskEmail(email: string) {
  const [local = '', domain = ''] = email.split('@');
  if (local.length <= 3) return `${local.slice(0, 1)}***@${domain}`;
  const head = Math.min(5, Math.max(2, Math.ceil(local.length * 0.45)));
  const tail = local.length - head >= 4 ? 2 : local.length - head >= 2 ? 1 : 0;
  return `${local.slice(0, head)}***${tail ? local.slice(-tail) : ''}@${domain}`;
}

export async function leaderboard(userId: string) {
  // The board refreshes every 5 minutes; one's own numbers are live.
  if (!lbCache || Date.now() - lbCache.at > 5 * 60_000) {
    const rows = await db.execute<{ user_id: string; email: string; seconds: number }>(sql`
      select v.user_id, u.email, sum(v.seconds)::int as seconds
      from page_views v join users u on u.id = v.user_id
      where v.started_at >= ${dayStart} and u.banned_at is null
      group by v.user_id, u.email
      having sum(v.seconds) >= 60
      order by seconds desc
      limit 10`);
    lbCache = { at: Date.now(), rows: [...rows].map((r) => ({ userId: r.user_id, email: r.email, seconds: Number(r.seconds) })) };
  }
  const [mine] = [
    ...(await db.execute<{ today: number; yesterday: number }>(sql`
      select
        coalesce(sum(seconds) filter (where started_at >= ${dayStart}), 0)::int as today,
        coalesce(sum(seconds) filter (where started_at >= ${dayStart} - interval '1 day' and started_at < ${dayStart}), 0)::int as yesterday
      from page_views where user_id = ${userId} and started_at >= ${dayStart} - interval '1 day'`)),
  ];
  const days = [
    ...(await db.execute<{ d: string }>(sql`
      select to_char(started_at at time zone ${LB_TZ}, 'YYYY-MM-DD') as d
      from page_views where user_id = ${userId} and started_at >= now() - interval '120 days'
      group by 1 having sum(seconds) >= 60 order by 1 desc`)),
  ].map((r) => r.d);
  // Consecutive days up to today (or yesterday, if today has not started yet).
  let streak = 0;
  const day = (n: number) => new Date(Date.now() + 7 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10);
  for (let i = days[0] === day(0) ? 0 : 1; days.includes(day(i)); i++) streak++;
  const rows = lbCache.rows;
  const rank = rows.findIndex((r) => r.userId === userId);
  return {
    updatedAt: new Date(lbCache.at).toISOString(),
    nextUpdateAt: new Date(lbCache.at + 5 * 60_000).toISOString(),
    /** Shown only once enough people studied today. */
    show: rows.length >= MIN_REAL,
    learners: rows.length,
    top: rows.slice(0, 5).map((r, i) => ({ rank: i + 1, email: maskEmail(r.email), seconds: r.seconds, me: r.userId === userId })),
    me: {
      seconds: Number(mine?.today ?? 0),
      yesterday: Number(mine?.yesterday ?? 0),
      rank: rank >= 0 ? rank + 1 : null,
      streak,
    },
  };
}

/* ── Đang online: who is here now, with today's study time ── */

/** At most this many people are listed. */
export const ONLINE_LIST_MAX = 20;
const ONLINE_CACHE_MS = 30_000;
let onlineCache: { at: number; total: number; rows: Array<{ userId: string; email: string; seconds: number }> } | null = null;

/** Drops the cached online list (tests, or after a ban). */
export function resetOnlineCache() {
  onlineCache = null;
}

/**
 * People online now (same rule as the admin monitoring), banned accounts
 * excluded, with today's study seconds (same day boundary and time zone as the
 * leaderboard). Longest first, then by email; emails masked, no ids.
 */
export async function online(userId: string) {
  if (!onlineCache || Date.now() - onlineCache.at > ONLINE_CACHE_MS) {
    const rows = [
      ...(await db.execute<{ user_id: string; email: string; seconds: number; total: number }>(sql`
        select users.id as user_id, users.email, count(*) over ()::int as total,
          coalesce((select sum(v.seconds) from page_views v where v.user_id = users.id and v.started_at >= ${dayStart}), 0)::int as seconds
        from users
        where ${onlineWhere()} and users.banned_at is null and users.email is not null
        order by seconds desc, users.email asc
        limit ${ONLINE_LIST_MAX}`)),
    ];
    onlineCache = {
      at: Date.now(),
      total: Number(rows[0]?.total ?? 0),
      rows: rows.map((r) => ({ userId: r.user_id, email: r.email, seconds: Number(r.seconds) })),
    };
  }
  return {
    count: onlineCache.total,
    people: onlineCache.rows.map((r) => ({ email: maskEmail(r.email), seconds: r.seconds, me: r.userId === userId })),
  };
}

export async function logEye(userId: string, kind: 'shown' | 'rested' | 'snoozed') {
  await db.insert(eyeBreaks).values({ userId, kind });
}

/** A user's eye-break reminders in the last `days` days, newest first (at most 2000). */
export async function eyeHistory(userId: string, days: number) {
  const since = new Date(Date.now() - days * 86_400_000);
  const rows = await db
    .select({ kind: eyeBreaks.kind, at: eyeBreaks.at })
    .from(eyeBreaks)
    .where(and(eq(eyeBreaks.userId, userId), gt(eyeBreaks.at, since)))
    .orderBy(desc(eyeBreaks.at))
    .limit(2000);
  return { days, items: rows.map((r) => ({ kind: r.kind, at: r.at.toISOString() })) };
}

export async function setPlace(userId: string, input: { clientId: string; place: string; precise: boolean }) {
  const latest = await db.query.activitySessions.findFirst({
    where: and(eq(activitySessions.userId, userId), eq(activitySessions.clientId, input.clientId)),
    orderBy: desc(activitySessions.lastSeenAt),
    columns: { id: true, placePrecise: true },
  });
  // An exact fix is never overwritten by a network guess.
  if (!latest || (latest.placePrecise && !input.precise)) return;
  await db.update(activitySessions).set({ place: input.place, placePrecise: input.precise }).where(eq(activitySessions.id, latest.id));
}
