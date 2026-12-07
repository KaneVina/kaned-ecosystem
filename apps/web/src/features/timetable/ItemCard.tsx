import type { CSSProperties } from 'react';
import { CheckCircle2, Clock, FileCheck2, MapPin, Radio, User, Wifi } from 'lucide-react';
import { TIME_STATE_LABELS, examFormLabel, fmtCountdown, fmtRange, roomLongLabel, timeState } from '@kaned/shared';
import { cn } from '@/lib/cn';
import type { CalItem } from './model';

type Now = { date: string; min: number };

/** A short spoken summary for a card, so screen readers get the state too (never colour alone). */
export function itemLabel(it: CalItem, now: Now) {
  const t = timeState(it.date, it.start, it.end, now);
  const what = it.kind === 'exam' ? `Lịch thi ${it.code}` : `Buổi học ${it.code}${it.classCode ? ` lớp ${it.classCode}` : ''}`;
  const where = it.room ? roomLongLabel(it.room) : 'chưa có phòng';
  const state = t.live ? (it.kind === 'exam' ? 'đang thi' : 'đang học') : TIME_STATE_LABELS[t.state];
  return `${what}, ${fmtRange(it.start, it.end)}, ${where}, ${state}${t.state === 'soon' ? `, ${fmtCountdown(t.startsInMin)}` : ''}`;
}

export function StateChip({ it, now, size = 'md', showLater }: { it: CalItem; now: Now; size?: 'sm' | 'md'; showLater?: boolean }) {
  const t = timeState(it.date, it.start, it.end, now);
  if (t.live)
    return (
      <span className={cn('tt-state is-live', size === 'sm' && 'is-sm')}>
        <Radio className="ic ic-xs" aria-hidden />
        {it.kind === 'exam' ? 'Đang thi' : 'Đang học'}
      </span>
    );
  if (t.state === 'soon')
    return (
      <span className={cn('tt-state is-soon', size === 'sm' && 'is-sm')}>
        <Clock className="ic ic-xs" aria-hidden />
        Sắp tới{size === 'md' ? ` · ${fmtCountdown(t.startsInMin)}` : ''}
      </span>
    );
  if (t.state === 'today')
    return (
      <span className={cn('tt-state is-today', size === 'sm' && 'is-sm')}>
        <Clock className="ic ic-xs" aria-hidden />
        {now.min >= it.end ? 'Hôm nay · đã xong' : 'Hôm nay'}
      </span>
    );
  if (t.state === 'past')
    return (
      <span className={cn('tt-state is-past', size === 'sm' && 'is-sm')}>
        <CheckCircle2 className="ic ic-xs" aria-hidden />
        Đã qua
      </span>
    );
  return size === 'md' || showLater ? <span className={cn('tt-state is-later', size === 'sm' && 'is-sm')}>{size === 'sm' ? 'Chưa tới' : TIME_STATE_LABELS.later}</span> : null;
}

export function RoomBadge({ it }: { it: CalItem }) {
  if (!it.room)
    return (
      <span className="tt-room is-none">
        <MapPin className="ic ic-xs" aria-hidden />
        Chưa có phòng
      </span>
    );
  if (it.room.online)
    return (
      <span className="tt-room is-online" title={roomLongLabel(it.room)}>
        <Wifi className="ic ic-xs" aria-hidden />
        Online
      </span>
    );
  return (
    <span className="tt-room" title={roomLongLabel(it.room)}>
      <MapPin className="ic ic-xs" aria-hidden />
      {it.room.code}
    </span>
  );
}

/** A class session or an exam in the week grid or the day list. */
export function ItemCard({ it, now, onOpen, dense }: { it: CalItem; now: Now; onOpen: (it: CalItem) => void; dense?: boolean }) {
  const t = timeState(it.date, it.start, it.end, now);
  const progress = t.live ? Math.min(100, Math.max(0, ((now.min - it.start) / (it.end - it.start)) * 100)) : 0;
  return (
    <button
      type="button"
      className={cn('tt-card', `is-${it.kind}`, `is-${t.state}`, t.live && 'is-live', dense && 'is-dense')}
      style={{ '--h': it.hue } as CSSProperties}
      onClick={() => onOpen(it)}
      aria-label={itemLabel(it, now)}
    >
      <span className="tt-card-top">
        {it.kind === 'exam' && <FileCheck2 className="ic ic-xs tt-card-ic" aria-hidden />}
        <b>{it.code}</b>
        {it.classCode && <span className="tt-card-cls">{it.classCode}</span>}
      </span>
      <span className="tt-card-time">
        <Clock className="ic ic-xs" aria-hidden />
        {fmtRange(it.start, it.end)}
      </span>
      {!dense && (
        <span className="tt-card-meta">
          <RoomBadge it={it} />
          {it.session?.lecturer && (
            <span className="tt-lect">
              <User className="ic ic-xs" aria-hidden />
              {it.session.lecturer.code}
            </span>
          )}
          {it.exam && <span className="tt-lect">{examFormLabel(it.exam.form)}{it.exam.examType ? ` · ${it.exam.examType}` : ''}</span>}
        </span>
      )}
      <span className="tt-card-foot">
        {it.kind === 'exam' && <span className="tt-tag">Lịch thi</span>}
        <StateChip it={it} now={now} size="sm" />
      </span>
      {t.live && (
        <span className="tt-progress" aria-hidden>
          <span style={{ width: `${progress}%` }} />
        </span>
      )}
    </button>
  );
}

/** One line in the month view. */
export function ItemChip({ it, now, onOpen }: { it: CalItem; now: Now; onOpen: (it: CalItem) => void }) {
  const t = timeState(it.date, it.start, it.end, now);
  return (
    <button type="button" className={cn('tt-chip', `is-${it.kind}`, `is-${t.state}`, t.live && 'is-live')} style={{ '--h': it.hue } as CSSProperties} onClick={() => onOpen(it)} aria-label={itemLabel(it, now)}>
      {it.kind === 'exam' ? <FileCheck2 className="ic ic-xs" aria-hidden /> : <span className="tt-dot" aria-hidden />}
      <span className="tt-chip-time">{fmtRange(it.start, it.end).slice(0, 5)}</span>
      <span className="tt-chip-code">{it.code}</span>
    </button>
  );
}
