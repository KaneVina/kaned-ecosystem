import { addDays, fmtClock, roomLongLabel } from '@kaned/shared';
import type { CalItem } from '@/features/timetable/model';

/** The one line of the header about your timetable, and the fuller version the opened header shows. */
export interface NextUp {
  /** "25 phút nữa học", "Đang thi", "Mai 07:00 học" */
  lead: string;
  /** "PRJ301", or what a task is about */
  what: string;
  /** "BE-300" */
  room: string | null;
  title: string;
  sub: string;
  /** How much of the ring is filled, 0 to 1: the last hour before it starts, or what is left of it once it has. */
  ring: number;
  /** It starts within the hour: worth showing on every page. */
  soon: boolean;
  /** In the middle of the big ring: "25", "3h", "Mai" */
  badge: string;
  to: string;
}

/** From this many minutes before it starts, the line counts down instead of giving the hour. */
const COUNTDOWN = 60;
/** This close, the next thing matters more than the one going on. */
const TAKES_OVER = 15;

const verb = (it: CalItem) => (it.kind === 'class' ? 'học' : it.kind === 'exam' ? 'thi' : it.taskWhen === 'deadline' ? 'hết hạn' : 'có');
const name = (it: CalItem) => (it.kind === 'task' ? it.title : it.code);
const short = (min: number) => (min < 100 ? String(min) : `${Math.round(min / 60)}h`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (...parts: Array<string | null | false>) => parts.filter(Boolean).join(', ');

/** What to say now, from the timetable in date order: about to start, going on, later today, tomorrow; null when there is nothing. */
export function nextUp(items: CalItem[], now: { date: string; min: number }): NextUp | null {
  const today = items.filter((it) => it.date === now.date);
  const next = today.find((it) => it.start > now.min);
  const live = today.find((it) => it.kind !== 'task' && it.start <= now.min && now.min < it.end);
  const about = (it: CalItem) => ({ what: name(it), room: it.room?.code ?? null, to: `/app/timetable?date=${it.date}` });
  const place = (it: CalItem) => (it.room ? roomLongLabel(it.room) : null);
  const until = (it: CalItem) => it.end > it.start && `${verb(it)} đến ${fmtClock(it.end)}`;
  // A subject is known by its code; its full name belongs with the details.
  const full = (it: CalItem) => (it.kind === 'task' ? null : it.title);

  if (live && !(next && next.start - now.min <= TAKES_OVER)) {
    const left = live.end - now.min;
    return { ...about(live), lead: `Đang ${verb(live)}`, title: `Đang ${verb(live)} ${name(live)}`, sub: cap(list(place(live), `còn ${left} phút, đến ${fmtClock(live.end)}`)), ring: left / (live.end - live.start), soon: false, badge: short(left) };
  }
  if (next) {
    const wait = next.start - now.min;
    const soon = wait <= COUNTDOWN;
    const at = next.kind === 'task' ? `${name(next)}: ${verb(next) === 'có' ? '' : 'hết hạn '}lúc ${fmtClock(next.start)}` : `${name(next)} ${next.kind === 'exam' ? 'thi' : 'bắt đầu'} lúc ${fmtClock(next.start)}`;
    return {
      ...about(next),
      lead: soon ? `${wait} phút nữa ${verb(next)}` : `${fmtClock(next.start)} ${verb(next)}`,
      title: at,
      sub: cap(list(place(next), until(next)) || full(next) || 'Trong thời khoá biểu của bạn'),
      ring: soon ? wait / COUNTDOWN : 0,
      soon,
      badge: short(wait),
    };
  }
  const tomorrow = addDays(now.date, 1);
  const first = items.find((it) => it.date === tomorrow);
  if (!first) return null;
  return {
    ...about(first),
    lead: `Mai ${fmtClock(first.start)} ${verb(first)}`,
    title: first.kind === 'task' ? `${name(first)}: ngày mai lúc ${fmtClock(first.start)}` : `${name(first)} ngày mai lúc ${fmtClock(first.start)}`,
    sub: cap(list(place(first), until(first)) || full(first) || 'Trong thời khoá biểu của bạn'),
    ring: 0,
    soon: false,
    badge: 'Mai',
  };
}
