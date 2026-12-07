import { useMemo } from 'react';
import { ArrowRight, ExternalLink, Wifi } from 'lucide-react';
import { WEEKDAY_LONG, addDays, daysBetween, examFormLabel, fmtCountdown, fmtDayMonth, fmtRange, roomLongLabel, slotFor, timeState, weekdayIndex } from '@kaned/shared';
import { cn } from '@/lib/cn';
import { useTimetableRange } from './api';
import { RoomCode } from './ItemCard';
import { toItems, type CalItem } from './model';

type Now = { date: string; min: number };

/** "When" in words: now, later today, tomorrow, or the day and how far off. */
function whenText(it: CalItem, now: Now, live: boolean) {
  if (live) return { label: it.kind === 'exam' ? 'Đang thi' : 'Đang học', day: 'Hôm nay', away: `${fmtCountdown(it.end - now.min)} là xong` };
  const d = daysBetween(now.date, it.date);
  const day = d === 0 ? 'Hôm nay' : d === 1 ? 'Ngày mai' : `${WEEKDAY_LONG[weekdayIndex(it.date)]}, ${fmtDayMonth(it.date)}`;
  const away = d === 0 ? fmtCountdown(it.start - now.min) : d === 1 ? `${WEEKDAY_LONG[weekdayIndex(it.date)]}, ${fmtDayMonth(it.date)}` : `còn ${d} ngày`;
  return { label: it.kind === 'exam' ? 'Lịch thi tiếp theo' : 'Buổi học tiếp theo', day, away };
}

/**
 * The one thing a learner opens the page for: what runs now, or what comes next, with the way in. Looks three
 * weeks ahead, whatever week the calendar shows.
 */
export function NextUp({ now, onOpen }: { now: Now; onOpen: (it: CalItem) => void }) {
  const q = useTimetableRange(now.date, addDays(now.date, 20));
  const items = useMemo(() => (q.data ? toItems(q.data.sessions, q.data.exams, q.data.settings) : []), [q.data]);
  const live = items.find((x) => timeState(x.date, x.start, x.end, now).live);
  const it = live ?? items.find((x) => x.date > now.date || (x.date === now.date && x.start > now.min));
  if (!it || !q.data) return null;
  const w = whenText(it, now, Boolean(live));
  const slot = slotFor(it.start, it.end, q.data.settings.slots);
  const link = it.kind === 'class' && it.online ? it.session?.link : null;
  const tone = live ? 'live' : it.kind;
  return (
    <section className={cn('tt-up', `tone-${tone}`)} aria-label={w.label}>
      <div className="tt-up-when">
        <span className="tt-up-label">{w.label}</span>
        <b>{live ? fmtRange(it.start, it.end) : w.day}</b>
        <small>{w.away}</small>
      </div>
      <div className="tt-up-main">
        <div className="tt-up-title">
          {it.kind === 'exam' && <span className="tt-card-kind">Thi</span>}
          <b>{it.code}</b>
          <span>{it.title}</span>
        </div>
        <ul className="tt-up-meta">
          <li>
            {fmtRange(it.start, it.end)}
            {slot ? ` · Slot ${slot}` : ''}
          </li>
          <li className={cn(it.online && 'is-online')} title={it.room ? roomLongLabel(it.room) : undefined}>
            {it.online && <Wifi className="ic ic-xs" aria-hidden />}
            {it.room ? (
              it.online ? (
                'Online'
              ) : (
                <>
                  Phòng&nbsp;
                  <b className="tt-up-room">
                    <RoomCode room={it.room} />
                  </b>
                </>
              )
            ) : (
              'Chưa có phòng'
            )}
          </li>
          {it.session?.lecturer && <li>GV {it.session.lecturer.name ?? it.session.lecturer.code}</li>}
          {it.exam && <li>{[examFormLabel(it.exam.form), it.exam.examType].filter(Boolean).join(' · ')}</li>}
          {it.classCode && <li>Lớp {it.classCode}</li>}
        </ul>
      </div>
      <div className="tt-up-act">
        {link ? (
          <a className="btn btn-primary" href={link} target="_blank" rel="noreferrer">
            Vào học
            <ExternalLink className="ic ic-sm" aria-hidden />
          </a>
        ) : null}
        <button type="button" className={cn('btn', link ? 'btn-ghost' : 'btn-secondary')} onClick={() => onOpen(it)}>
          Chi tiết
          <ArrowRight className="ic ic-sm" aria-hidden />
        </button>
      </div>
    </section>
  );
}
