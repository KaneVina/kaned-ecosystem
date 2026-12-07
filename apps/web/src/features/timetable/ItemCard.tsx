import type { CSSProperties } from 'react';
import { CheckCircle2, ClipboardList, Clock, FileCheck2, Flag, MapPin, Radio, User, Wifi } from 'lucide-react';
import { TASK_STATUS_LABELS, TIME_STATE_LABELS, examFormLabel, fmtClock, fmtCountdown, fmtRange, isOverdue, roomLongLabel, timeState } from '@kaned/shared';
import { cn } from '@/lib/cn';
import type { CalItem } from './model';

type Now = { date: string; min: number };

/** A short spoken summary for a card, so screen readers get the state too (never colour alone). */
export function itemLabel(it: CalItem, now: Now) {
  if (it.task) return `Nhiệm vụ ${it.code}, ${it.taskWhen === 'deadline' ? 'hạn chót' : 'thời gian'} ${fmtClock(it.start)}: ${it.title}, ${TASK_STATUS_LABELS[it.task.status]}${isOverdue(it.task) ? ', quá hạn' : ''}`;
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
  if (it.task) return <TaskItemCard it={it} now={now} onOpen={onOpen} />;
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

/** A task on the calendar: its code, whether this is its time or its deadline, and its status. */
function TaskItemCard({ it, now, onOpen }: { it: CalItem; now: Now; onOpen: (it: CalItem) => void }) {
  const task = it.task!;
  const over = isOverdue(task);
  return (
    <button type="button" className={cn('tt-card is-task', task.status === 'DONE' && 'is-past', over && 'is-overdue')} onClick={() => onOpen(it)} aria-label={itemLabel(it, now)}>
      <span className="tt-card-top">
        <ClipboardList className="ic ic-xs tt-card-ic" aria-hidden />
        <b>{task.code}</b>
      </span>
      <span className="tt-card-time">
        {it.taskWhen === 'deadline' ? <Flag className="ic ic-xs" aria-hidden /> : <Clock className="ic ic-xs" aria-hidden />}
        {it.taskWhen === 'deadline' ? 'Hạn ' : ''}
        {fmtClock(it.start)}
      </span>
      <span className="tt-card-task">{task.content}</span>
      <span className="tt-card-foot">
        <span className={cn('tk-status is-sm', `is-${task.status.toLowerCase()}`)}>{TASK_STATUS_LABELS[task.status]}</span>
        {over && <span className="tk-overdue is-sm">Quá hạn</span>}
      </span>
    </button>
  );
}

/** One line in the month view. */
export function ItemChip({ it, now, onOpen }: { it: CalItem; now: Now; onOpen: (it: CalItem) => void }) {
  if (it.task)
    return (
      <button type="button" className={cn('tt-chip is-task', it.task.status === 'DONE' && 'is-past', isOverdue(it.task) && 'is-overdue')} onClick={() => onOpen(it)} aria-label={itemLabel(it, now)}>
        {it.taskWhen === 'deadline' ? <Flag className="ic ic-xs" aria-hidden /> : <span className="tt-diamond" aria-hidden />}
        <span className="tt-chip-time">{fmtClock(it.start)}</span>
        <span className="tt-chip-code">{it.code}</span>
      </button>
    );
  const t = timeState(it.date, it.start, it.end, now);
  return (
    <button type="button" className={cn('tt-chip', `is-${it.kind}`, `is-${t.state}`, t.live && 'is-live')} style={{ '--h': it.hue } as CSSProperties} onClick={() => onOpen(it)} aria-label={itemLabel(it, now)}>
      {it.kind === 'exam' ? <FileCheck2 className="ic ic-xs" aria-hidden /> : <span className="tt-dot" aria-hidden />}
      <span className="tt-chip-time">{fmtRange(it.start, it.end).slice(0, 5)}</span>
      <span className="tt-chip-code">{it.code}</span>
    </button>
  );
}
