import { and, asc, desc, eq, inArray, isNull, lt, or } from 'drizzle-orm';
import {
  DEFAULT_REMINDER_PREFS,
  REMINDER_LEAD_MAX,
  addDays,
  reminderMinute,
  reminderText,
  vnInstant,
  vnNow,
  type PushDeviceInput,
  type PushStateDto,
  type ReminderItem,
  type ReminderPrefs,
} from '@kaned/shared';
import { db } from '../../db/index.js';
import { pushDevices, reminderPrefs, users } from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';
import { isoDay } from '../timetable/timetable.service.js';
import { daysOf } from './day.js';
import { isPushService, sendAll, vapidKeys, type PushMessage } from './push.js';

type PrefsRow = typeof reminderPrefs.$inferSelect;
const prefsOf = (r: PrefsRow | undefined): ReminderPrefs => (r ? { mode: r.mode, lead: r.lead, time: r.time, kinds: r.kinds } : DEFAULT_REMINDER_PREFS);
const wanted = (items: ReminderItem[] | undefined, p: ReminderPrefs) => (items ?? []).filter((it) => p.kinds.includes(it.kind === 'deadline' ? 'task' : it.kind));
const rowFor = async (userId: string) => (await db.select().from(reminderPrefs).where(eq(reminderPrefs.userId, userId)).limit(1))[0];

/** How far ahead the settings screen looks for the next day with something on it. */
const AHEAD_DAYS = 21;
const MAX_DEVICES = 10;

const messageFor = (day: string, items: ReminderItem[]): PushMessage => ({
  ...reminderText(items),
  tag: `kaned-day-${day}`,
  url: `/app/timetable?date=${day}`,
  join: items[0]?.link ?? null,
});

/* ─────────────────────────────── settings ─────────────────────────────── */

async function nextFor(userId: string, p: ReminderPrefs, lastDay: string | null, now: number) {
  const today = vnNow(now).date;
  const days = (await daysOf([userId], today, addDays(today, AHEAD_DAYS))).get(userId);
  let next: { at: number; day: string; items: ReminderItem[] } | null = null;
  for (const [day, all] of days ?? []) {
    const items = wanted(all, p);
    const min = reminderMinute(items, p);
    if (min === null || (lastDay && day <= lastDay)) continue;
    const at = vnInstant(day, min);
    if (at > now && (!next || at < next.at)) next = { at, day, items };
  }
  return next;
}

export async function state(userId: string, now = Date.now()): Promise<PushStateDto> {
  const [{ publicKey }, row, devices] = await Promise.all([
    vapidKeys(),
    rowFor(userId),
    db.select({ id: pushDevices.id, label: pushDevices.label, createdAt: pushDevices.createdAt }).from(pushDevices).where(eq(pushDevices.userId, userId)).orderBy(asc(pushDevices.createdAt)),
  ]);
  const prefs = prefsOf(row);
  const next = await nextFor(userId, prefs, isoDay(row?.lastDay), now);
  return {
    publicKey,
    prefs,
    devices: devices.map((d) => ({ ...d, createdAt: d.createdAt.toISOString() })),
    next: next && { at: new Date(next.at).toISOString(), ...reminderText(next.items) },
    now: new Date(now).toISOString(),
  };
}

/**
 * After a change made in the middle of a day: when that day has already begun, its notification is past and must not
 * go out now. When only the sending time has passed, it stays due and goes out at once, before the first event.
 */
async function settle(userId: string, now: number) {
  planned.at = 0;
  const { date, min } = vnNow(now);
  const row = await rowFor(userId);
  const items = wanted((await daysOf([userId], date, date)).get(userId)?.get(date), prefsOf(row));
  if (items.length && items[0]!.start <= min) await take([userId], date);
}

export async function savePrefs(userId: string, p: ReminderPrefs, now = Date.now()): Promise<PushStateDto> {
  await db.insert(reminderPrefs).values({ userId, ...p }).onConflictDoUpdate({ target: reminderPrefs.userId, set: { ...p, updatedAt: new Date() } });
  await settle(userId, now);
  return state(userId, now);
}

/** Registers a browser, or moves it to whoever is signed in on it now. */
export async function addDevice(userId: string, d: PushDeviceInput, now = Date.now()): Promise<{ id: string }> {
  if (!isPushService(d.endpoint)) throw ApiError.badRequest('Trình duyệt này dùng dịch vụ thông báo mà Kaned chưa hỗ trợ.');
  const values = { userId, p256dh: d.keys.p256dh, auth: d.keys.auth, label: d.label };
  const [row] = await db
    .insert(pushDevices)
    .values({ endpoint: d.endpoint, ...values })
    .onConflictDoUpdate({ target: pushDevices.endpoint, set: values })
    .returning({ id: pushDevices.id });
  await db.insert(reminderPrefs).values({ userId }).onConflictDoNothing();
  const old = await db.select({ id: pushDevices.id }).from(pushDevices).where(eq(pushDevices.userId, userId)).orderBy(desc(pushDevices.createdAt)).offset(MAX_DEVICES);
  if (old.length) await db.delete(pushDevices).where(inArray(pushDevices.id, old.map((o) => o.id)));
  await settle(userId, now);
  return { id: row!.id };
}

export async function removeDevice(userId: string, id: string) {
  await db.delete(pushDevices).where(and(eq(pushDevices.id, id), eq(pushDevices.userId, userId)));
}

/** With the sessions of an account ended, its devices stop hearing about it; the ones still in use register again. */
export async function forgetDevices(userId: string) {
  await db.delete(pushDevices).where(eq(pushDevices.userId, userId));
}

/** Shows on one device what the next notification will look like. */
export async function sendTest(userId: string, id: string, now = Date.now()): Promise<{ sent: boolean }> {
  const [device] = await db.select().from(pushDevices).where(and(eq(pushDevices.id, id), eq(pushDevices.userId, userId))).limit(1);
  if (!device) throw ApiError.notFound('Máy này chưa bật nhắc lịch.');
  const next = await nextFor(userId, prefsOf(await rowFor(userId)), null, now);
  const message: PushMessage = next
    ? { ...messageFor(next.day, next.items), tag: 'kaned-test' }
    : { title: 'Thông báo đã bật', body: 'Khi có lịch học, lịch thi hoặc nhiệm vụ, Kaned sẽ báo ở đây.', tag: 'kaned-test', url: '/app/timetable' };
  return { sent: (await sendAll([{ device, message, ttlSeconds: 300 }])) === 1 };
}

/* ─────────────────────────────── the clock ─────────────────────────────── */

interface Due {
  userId: string;
  day: string;
  at: number;
}
/** Who is due when, kept in memory and worked out again every few minutes, so timetable changes are picked up. */
const planned: { at: number; list: Due[] } = { at: 0, list: [] };
const PLAN_MS = 3 * 60_000;
const BATCH = 100;

/** Marks a day as dealt with and says who got it: with two servers running, only one of them does. */
async function take(userIds: string[], day: string): Promise<string[]> {
  const rows = await db
    .update(reminderPrefs)
    .set({ lastDay: day })
    .where(and(inArray(reminderPrefs.userId, userIds), or(isNull(reminderPrefs.lastDay), lt(reminderPrefs.lastDay, day))))
    .returning({ userId: reminderPrefs.userId });
  return rows.map((r) => r.userId);
}

/** Everyone with a device whose `day` has not been dealt with yet. */
const waiting = (day: string) =>
  db
    .selectDistinct({ prefs: reminderPrefs })
    .from(reminderPrefs)
    .innerJoin(pushDevices, eq(pushDevices.userId, reminderPrefs.userId))
    .innerJoin(users, and(eq(users.id, reminderPrefs.userId), isNull(users.bannedAt)))
    .where(or(isNull(reminderPrefs.lastDay), lt(reminderPrefs.lastDay, day)))
    .then((rows) => rows.map((r) => r.prefs));

async function plan(now: number) {
  const { date, min } = vnNow(now);
  // Late in the evening the early hours of tomorrow count too: an event at 00:10 is announced at 23:50.
  const days = min >= 1440 - REMINDER_LEAD_MAX - 5 ? [date, addDays(date, 1)] : [date];
  const people = await waiting(days.at(-1)!);
  const items = await daysOf(people.map((p) => p.userId), days[0]!, days.at(-1)!);
  planned.list = people.flatMap((p) =>
    days.flatMap((day) => {
      const minute = reminderMinute(wanted(items.get(p.userId)?.get(day), prefsOf(p)), prefsOf(p));
      const last = isoDay(p.lastDay);
      return minute === null || (last && last >= day) ? [] : [{ userId: p.userId, day, at: vnInstant(day, minute) }];
    }),
  );
  planned.at = now;
}

async function deliver(due: Due[], day: string, now: number): Promise<number> {
  const ids = due.map((d) => d.userId);
  // Read again at the moment of sending: a class moved or cancelled since the plan was made must not be announced.
  const [rows, items] = await Promise.all([db.select().from(reminderPrefs).where(inArray(reminderPrefs.userId, ids)), daysOf(ids, day, day)]);
  const ready = new Map<string, ReminderItem[]>();
  const over: string[] = [];
  for (const r of rows) {
    const p = prefsOf(r);
    const all = wanted(items.get(r.userId)?.get(day), p);
    const minute = reminderMinute(all, p);
    if (minute === null || vnInstant(day, minute) > now) continue;
    // Late (the server was away): only what is still to come.
    const left = all.filter((it) => vnInstant(day, it.start) > now);
    if (left.length) ready.set(r.userId, left);
    else over.push(r.userId);
  }
  if (over.length) await take(over, day);
  const mine = ready.size ? await take([...ready.keys()], day) : [];
  if (!mine.length) return 0;
  const devices = await db.select().from(pushDevices).where(inArray(pushDevices.userId, mine));
  return sendAll(
    devices.map((device) => {
      const list = ready.get(device.userId)!;
      // A phone that is off gets it when it is back, as long as something on the list is still ahead.
      return { device, message: messageFor(day, list), ttlSeconds: (vnInstant(day, list.at(-1)!.start) - now) / 1000 };
    }),
  );
}

let running = false;
/** Called every few seconds; touches the database only when a plan is old or something is due. Returns how many were sent. */
export async function tick(now = Date.now()): Promise<number> {
  if (running) return 0;
  running = true;
  try {
    if (Math.abs(now - planned.at) >= PLAN_MS) await plan(now);
    const due = planned.list.filter((d) => d.at <= now);
    if (!due.length) return 0;
    planned.list = planned.list.filter((d) => d.at > now);
    let sent = 0;
    for (const day of new Set(due.map((d) => d.day))) {
      const list = due.filter((d) => d.day === day);
      for (let i = 0; i < list.length; i += BATCH) sent += await deliver(list.slice(i, i + BATCH), day, now);
    }
    return sent;
  } finally {
    running = false;
  }
}
