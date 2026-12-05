import { useEffect, useState } from 'react';
import { NOTICE_KIND_LABELS, type NoticeKind } from '@kaned/shared';
import { cn } from '@/lib/cn';
import './notices.css';

/** Shared clock: one interval for every countdown on the page. */
const subs = new Set<(n: number) => void>();
let timer = 0;
function useNow(stepMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const f = (n: number) => setNow(n);
    subs.add(f);
    if (!timer) timer = window.setInterval(() => subs.forEach((s) => s(Date.now())), stepMs);
    return () => {
      subs.delete(f);
      if (!subs.size) {
        window.clearInterval(timer);
        timer = 0;
      }
    };
  }, [stepMs]);
  return now;
}

export function KindChip({ kind }: { kind: NoticeKind }) {
  return <span className={cn('nt-kind', `is-${kind.toLowerCase()}`)}>{NOTICE_KIND_LABELS[kind]}</span>;
}

export type Urgency = 'past' | 'today' | 'soon' | 'later';
export const urgencyOf = (deadline: string, now = Date.now()): Urgency => {
  const ms = new Date(deadline).getTime() - now;
  return ms <= 0 ? 'past' : ms < 86_400_000 ? 'today' : ms < 3 * 86_400_000 ? 'soon' : 'later';
};

const two = (n: number) => String(n).padStart(2, '0');

/** Live countdown to a deadline: days, hours, minutes and seconds, then "Đã hết hạn". */
export function Countdown({ deadline, compact }: { deadline: string; compact?: boolean }) {
  const now = useNow();
  const ms = new Date(deadline).getTime() - now;
  const u = urgencyOf(deadline, now);
  if (ms <= 0) {
    const ago = Math.floor(-ms / 86_400_000);
    return <span className="nt-cd is-past">{ago >= 1 ? `Hết hạn ${ago} ngày trước` : 'Đã hết hạn'}</span>;
  }
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86_400);
  const h = Math.floor((s % 86_400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (compact) {
    // Every digit in its own fixed box, so ticking seconds never shift the line.
    const digits = (t: string) => [...t].map((c, i) => (c === ':' ? <span key={i} className="cd-sep">:</span> : <span key={i} className="cd-d">{c}</span>));
    return (
      <span className={cn('nt-cd', `is-${u}`)} role="timer">
        {d > 0 && <span className="cd-days">{d} ngày </span>}
        {digits(`${two(h)}:${two(m)}:${two(sec)}`)}
      </span>
    );
  }
  return (
    <span className={cn('nt-cd is-full', `is-${u}`)} role="timer" aria-label={`Còn ${d} ngày ${h} giờ ${m} phút`}>
      {[
        [d, 'ngày'],
        [h, 'giờ'],
        [m, 'phút'],
        [sec, 'giây'],
      ].map(([v, l]) => (
        <span key={l as string} className="nt-cd-u">
          <b>{l === 'ngày' ? v : two(v as number)}</b>
          <small>{l}</small>
        </span>
      ))}
    </span>
  );
}

export const fmtDeadline = (iso: string) =>
  new Date(iso).toLocaleString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
