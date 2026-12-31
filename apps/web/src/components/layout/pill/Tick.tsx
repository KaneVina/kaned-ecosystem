import { useEffect, useState, useSyncExternalStore } from 'react';
import { Eye } from 'lucide-react';
import { cn } from '@/lib/cn';
import { eyeStore, limitMs } from '@/features/assistant/eyeBreak';

/*
 * The parts of the header that change by themselves. Each keeps its own beat, so a second going by redraws a few
 * letters and not the header.
 */

/** Vietnam time, as everywhere in Kaned: "07:21:05", or "07:21" where seconds would only distract. */
const time = (seconds: boolean) => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(11, seconds ? 19 : 16);
export function Clock({ seconds = false }: { seconds?: boolean }) {
  const [now, setNow] = useState(() => time(seconds));
  useEffect(() => {
    let t = 0;
    const tick = () => {
      setNow(time(seconds));
      t = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 5); // on the second, never drifting
    };
    tick();
    return () => window.clearTimeout(t);
  }, [seconds]);
  return <time className="pz-clock">{now}</time>;
}

/** What is left before Kai asks for an eye break, 1 to 0 in steps the ring can show; -1 when the reminder is off. */
const eyesLeft = () => {
  const { cfg, focusMs } = eyeStore.get();
  return cfg.on ? Math.round((1 - Math.min(1, focusMs / limitMs(cfg))) * 400) / 400 : -1;
};
const minutesLeft = () => {
  const { cfg, focusMs } = eyeStore.get();
  return cfg.on ? Math.max(1, Math.ceil((limitMs(cfg) - focusMs) / 60_000)) : 0;
};
const never = () => () => undefined;
const zero = () => 0;

export const eyeWords = () => (minutesLeft() ? `Nghỉ mắt sau ${minutesLeft()} phút học` : '');
export function EyeNote() {
  const min = useSyncExternalStore(eyeStore.subscribe, minutesLeft);
  if (!min) return null;
  return (
    <span className="pz-eye">
      <Eye className="ic ic-xs" aria-hidden /> Nghỉ mắt sau {min} phút học
    </span>
  );
}

/** The ring that travels with the pill: a countdown, how far along, an upload, or a tick; with `eyes`, the time to the next eye break. */
export function Ring({ value, done, badge, eyes }: { value: number; done: boolean; badge: string; eyes: boolean }) {
  const left = useSyncExternalStore(eyes ? eyeStore.subscribe : never, eyes ? eyesLeft : zero);
  const v = eyes ? left : value;
  return (
    <span className={cn('pz-ring', done && 'is-done', eyes && 'is-eyes', v < 0 && 'is-off')} aria-hidden>
      <svg viewBox="0 0 36 36" fill="none" strokeWidth="4">
        <circle className="pz-ring-track" cx="18" cy="18" r="15" />
        {/* A dash of no length still paints its round caps, so an empty ring has none. */}
        <circle className="pz-ring-value" cx="18" cy="18" r="15" strokeLinecap={v > 0 || done ? 'round' : 'butt'} strokeDasharray="94.3" strokeDashoffset={done ? 0 : 94.3 * (1 - Math.min(1, Math.max(0, v)))} transform="rotate(-90 18 18)" />
        <path className="pz-ring-tick" d="m12 18.5 4 4 8-8.5" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="19" strokeDashoffset={done ? 0 : 19.5} />
      </svg>
      <Eye className="pz-ring-eye" strokeWidth={2.4} />
      <b>{eyes ? '' : badge}</b>
    </span>
  );
}
