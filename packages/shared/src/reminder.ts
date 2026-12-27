/**
 * "Nhắc lịch mỗi ngày": one notification a day with everything on it. When it is sent and what it says is decided
 * here, so the server that sends it and the settings screen that previews it can never disagree.
 * Every time is a minute of a Vietnam day (Kaned's clock), whatever the phone's own time zone.
 */
import { z } from 'zod';
import { fmtClock } from './timetable.js';

export const REMINDER_LEAD = 20;
export const REMINDER_LEADS = [5, 10, 15, 20, 30, 45, 60, 90, 120] as const;
/** The longest lead: from this long before midnight, tomorrow's first event may already be due. */
export const REMINDER_LEAD_MAX = 120;
/** A day that opens with a deadline is announced by this time: 20 minutes before a deadline is too late to act. */
export const REMINDER_DEADLINE_BY = 8 * 60;

export const REMINDER_KINDS = ['class', 'exam', 'task'] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];

export const reminderPrefsSchema = z.object({
  /** lead: some minutes before the day's first event. time: the same time every day. */
  mode: z.enum(['lead', 'time']),
  lead: z.number().int().min(REMINDER_LEADS[0]).max(REMINDER_LEAD_MAX),
  time: z.number().int().min(0).max(1439),
  kinds: z.array(z.enum(REMINDER_KINDS)).min(1, 'Chọn ít nhất một loại lịch.').max(REMINDER_KINDS.length),
});
export type ReminderPrefs = z.output<typeof reminderPrefsSchema>;
export const DEFAULT_REMINDER_PREFS: ReminderPrefs = { mode: 'lead', lead: REMINDER_LEAD, time: 6 * 60, kinds: [...REMINDER_KINDS] };

const b64url = (min: number, max: number) => z.string().regex(/^[A-Za-z0-9_-]+={0,2}$/).min(min).max(max);
export const pushDeviceSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: b64url(80, 100), auth: b64url(16, 40) }),
  /** "iPhone", "Android · Chrome": how the person recognises it in the list. */
  label: z.string().trim().min(1).max(60),
});
export type PushDeviceInput = z.output<typeof pushDeviceSchema>;

export interface ReminderItem {
  kind: 'class' | 'exam' | 'task' | 'deadline';
  start: number;
  end: number;
  /** Subject code, or what the task is. */
  name: string;
  /** Subject name, or the task's group. */
  detail: string | null;
  /** "A506", "Online" */
  place: string | null;
  /** "Toà Alpha, Tầng 5, Phòng 06" */
  placeLong: string | null;
  /** Where an online class is joined. */
  link: string | null;
}

export interface ReminderText {
  title: string;
  body: string;
}
export interface PushStateDto {
  publicKey: string;
  prefs: ReminderPrefs;
  devices: Array<{ id: string; label: string; createdAt: string }>;
  /** The next notification exactly as it will arrive, or null when nothing is scheduled in the coming weeks. */
  next: (ReminderText & { at: string }) | null;
  /** The server's clock, which is the one that counts. */
  now: string;
}

/** In the order of the day; what starts together goes class, exam, task, deadline. */
const ORDER: Record<ReminderItem['kind'], number> = { class: 0, exam: 1, task: 2, deadline: 3 };
export const sortReminderItems = (items: ReminderItem[]): ReminderItem[] => [...items].sort((a, b) => a.start - b.start || ORDER[a.kind] - ORDER[b.kind]);

/**
 * When the day's notification goes out, in minutes from that day's midnight; below 0 is the evening before
 * (an event at 00:10). Null for a day with nothing on it. `items` in the order of the day.
 */
export function reminderMinute(items: ReminderItem[], prefs: ReminderPrefs): number | null {
  const first = items[0];
  if (!first) return null;
  // A fixed time never comes after the first event: on such a day it moves up to 20 minutes before it.
  if (prefs.mode === 'time') return Math.min(prefs.time, first.start - REMINDER_LEAD);
  const before = first.start - prefs.lead;
  return first.kind === 'deadline' ? Math.min(before, REMINDER_DEADLINE_BY) : before;
}

/** Longer than this and a line wraps on a phone, which breaks the column of times. */
const LINE = 38;
const ROWS = 6;
const VERB: Record<ReminderItem['kind'], string> = { class: 'Học ', exam: 'Thi ', task: '', deadline: 'Hạn chót: ' };

/** "07:00 Học PRN212 · A506": time, what, where, always in that order. */
export function reminderLine(it: ReminderItem): string {
  const head = `${fmtClock(it.start)} ${VERB[it.kind]}`;
  const tail = it.place ? ` · ${it.place}` : '';
  const room = LINE - head.length - tail.length;
  const chars = [...it.name];
  return head + (chars.length > room ? `${chars.slice(0, room - 1).join('').trimEnd()}…` : it.name) + tail;
}

/**
 * The notification reads like the day itself: the first event is the bold title, each later one is a line below it,
 * times down the left. With a single event the lines say more about it instead.
 */
export function reminderText(items: ReminderItem[]): ReminderText {
  const [first, ...rest] = items;
  if (!first) return { title: 'Hôm nay không có lịch', body: '' };
  const title = reminderLine(first);
  if (!rest.length) {
    const timed = first.end > first.start;
    const about = [first.detail, timed ? `đến ${fmtClock(first.end)}` : null].filter(Boolean).join(', ');
    return { title, body: [about, first.placeLong].filter(Boolean).join('\n') };
  }
  const shown = rest.length > ROWS ? rest.slice(0, ROWS - 1) : rest;
  const more = rest.length - shown.length;
  return { title, body: [...shown.map(reminderLine), ...(more ? [`và ${more} việc nữa`] : [])].join('\n') };
}
