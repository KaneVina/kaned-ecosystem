import { useEffect, useRef, useState } from 'react';
import { DEFAULT_REMINDER_PREFS, fmtClock, reminderMinute, reminderText, type ReminderItem } from '@kaned/shared';
import { cn } from '@/lib/cn';

/* Three days that begin at different times. When the phone rings and what it says come from the real reminder rules. */
const it = (kind: ReminderItem['kind'], h: number, m: number, name: string, place: string | null = null): ReminderItem => ({ kind, start: h * 60 + m, end: h * 60 + m, name, detail: null, place, placeLong: null, link: null });
const DAYS = (
  [
    ['Thứ Hai', [it('class', 7, 0, 'PRN212', 'A506'), it('class', 9, 30, 'SWP391', 'B203'), it('deadline', 23, 59, 'nộp Lab 3')]],
    ['Thứ Ba', [it('task', 4, 0, 'Ôn thi MAS291'), it('exam', 9, 30, 'MAS291', 'B105')]],
    ['Thứ Tư', [it('class', 12, 30, 'SWP391', 'B203'), it('task', 20, 0, 'Họp nhóm đồ án')]],
  ] as [string, ReminderItem[]][]
).map(([day, items]) => ({ day, at: reminderMinute(items, DEFAULT_REMINDER_PREFS) ?? 0, note: reminderText(items) }));

/** away: below the edge. asleep: dark, the clock barely lit. lit: the reminder is on. dark: going back to sleep. */
type Scene = { day: number; phase: 'away' | 'asleep' | 'lit' | 'dark' };
const RISE = 1500; // the phone comes up, asleep
const SHOW = 3600; // a reminder stays long enough to be read
const FADE = 380; // the screen goes dark; the next day begins behind it
const SLEEP = 1300;
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The phone in the install block: it comes up asleep, buzzes, lights up and the day's reminder lands; then the next day.
 * It plays through once and rests on the last day, and starts over when the block is scrolled back to.
 */
export function InstallPhone() {
  const ref = useRef<HTMLDivElement>(null);
  const [{ day, phase }, setScene] = useState<Scene>(() => ({ day: 0, phase: still() ? 'lit' : 'away' }));

  useEffect(() => {
    if (!ref.current || still()) return;
    let timers: number[] = [];
    let playing = false;
    const play = () => {
      let t = 0;
      const then = (wait: number, scene: Scene) => {
        t += wait;
        timers.push(window.setTimeout(() => setScene(scene), t));
      };
      then(0, { day: 0, phase: 'asleep' });
      DAYS.forEach((_, i) => {
        if (i > 0) {
          then(SHOW, { day: i - 1, phase: 'dark' });
          then(FADE, { day: i, phase: 'asleep' });
        }
        then(i ? SLEEP : RISE, { day: i, phase: 'lit' });
      });
    };
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (!playing && entry.intersectionRatio >= 0.5) {
          playing = true;
          play();
        } else if (playing && !entry.isIntersecting) {
          playing = false;
          timers.forEach(clearTimeout);
          timers = [];
          setScene({ day: 0, phase: 'away' });
        }
      },
      { threshold: [0, 0.5] },
    );
    io.observe(ref.current);
    return () => {
      io.disconnect();
      timers.forEach(clearTimeout);
    };
  }, []);

  const now = DAYS[day]!;
  return (
    <div className={cn('sf-app-phone', `is-${phase}`)} ref={ref} aria-hidden>
      <div className="sf-rise">
        <div className="sf-phone">
          <div className="sf-screen">
            <span className="sf-day">{now.day}</span>
            <span className="sf-clock">{fmtClock(now.at)}</span>
            <div className="sf-note-in">
              <img src="/icons/icon-192.png" alt="" width={28} height={28} />
              <div>
                <b>{now.note.title}</b>
                <p>{now.note.body}</p>
              </div>
            </div>
            <div className="sf-asleep">
              <div key={day}>
                <span className="sf-day">{now.day}</span>
                <span className="sf-clock">{fmtClock(now.at - 1)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
