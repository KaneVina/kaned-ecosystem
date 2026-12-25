import type { CSSProperties } from 'react';
import { CheckCircle2, Clock, FileCheck2, Flag, MapPin, User, Users, Video, Wifi } from 'lucide-react';
import type { RoomInfo } from '@kaned/shared';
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
  const state = TIME_STATE_LABELS[t.state];
  return `${what}, ${fmtRange(it.start, it.end)}, ${where}, ${state}${t.state === 'soon' ? `, ${fmtCountdown(t.startsInMin)}` : ''}`;
}

export function StateChip({ it, now, size = 'md', showLater }: { it: CalItem; now: Now; size?: 'sm' | 'md'; showLater?: boolean }) {
  const t = timeState(it.date, it.start, it.end, now);
  if (t.state === 'soon')
    return (
      <span className={cn('tt-state is-soon', size === 'sm' && 'is-sm')}>
        <Clock className="ic ic-xs" aria-hidden />
        Sắp tới{size === 'md' ? `, ${fmtCountdown(t.startsInMin)}` : ''}
      </span>
    );
  if (t.state === 'today')
    return (
      <span className={cn('tt-state is-today', size === 'sm' && 'is-sm')}>
        <Clock className="ic ic-xs" aria-hidden />
        Hôm nay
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

/** The colour goes by the day, never by the clock: a class of today is green from morning to night. */
export function dayTone(it: CalItem, now: Now): 'past' | 'today' | 'class' | 'exam' | 'task' {
  if (it.date < now.date) return 'past';
  return it.kind === 'class' && it.date === now.date ? 'today' : it.kind;
}

/** Each building keeps one colour, so A502 and G502 never look alike at a glance. */
const BUILDING_HUES: Record<string, string> = { A: '#d9480f', B: '#7048e8', G: '#0c8599', D: '#c2255c', F: '#2b8a3e', C: '#1971c2', E: '#e67700', H: '#5f3dc4' };
export function buildingColour(prefix: string): string {
  const k = prefix.toUpperCase();
  if (BUILDING_HUES[k]) return BUILDING_HUES[k];
  const list = Object.values(BUILDING_HUES);
  return list[k.charCodeAt(0) % list.length];
}

/** "A502" with the building letter in that building's colour; a room without a known building stays plain. */
export function RoomCode({ room }: { room: RoomInfo }) {
  const prefix = room.building?.prefix;
  if (!prefix || !room.code.toUpperCase().startsWith(prefix.toUpperCase())) return <>{room.code}</>;
  return (
    <>
      <span className="tt-bld" style={{ '--b': buildingColour(prefix) } as CSSProperties}>
        {room.code.slice(0, prefix.length)}
      </span>
      {room.code.slice(prefix.length)}
    </>
  );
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
      <RoomCode room={it.room} />
    </span>
  );
}

/**
 * A class session or an exam in the week grid or the day list. Read in one order everywhere: what and where on the first
 * line, then when, who and which class, each on its own line with its icon. The fill says what it is and when: blue a class, red an
 * exam, green the classes of today (all day long), grey the days gone by. An online class that is not over carries its join button.
 */
export function ItemCard({ it, now, onOpen, dense }: { it: CalItem; now: Now; onOpen: (it: CalItem) => void; dense?: boolean; next?: boolean }) {
  if (it.task) return <TaskItemCard it={it} now={now} onOpen={onOpen} />;
  const t = timeState(it.date, it.start, it.end, now);
  const over = t.state === 'past';
  const tone = dayTone(it, now);
  const joinable = it.kind === 'class' && it.online && !over;
  const link = joinable ? it.session?.link : null;
  const who = it.exam ? `Thi${it.exam.examType ? ` ${it.exam.examType}` : ''}` : it.session?.lecturer?.code;
  return (
    <div className={cn('tt-card', `is-${it.kind}`, `tone-${tone}`, `is-${t.state}`, dense && 'is-dense')}>
      <button type="button" className="tt-card-hit" onClick={() => onOpen(it)} aria-label={itemLabel(it, now)} />
      <span className="tt-card-top" aria-hidden>
        <b>{it.code}</b>
        {it.room ? (
          <span className={cn('tt-mode', it.online && 'is-online')} title={roomLongLabel(it.room)}>
            {it.online ? 'Online' : <RoomCode room={it.room} />}
          </span>
        ) : (
          <span className="tt-mode is-none" title="Chưa có phòng">
            Chưa có phòng
          </span>
        )}
      </span>
      <span className="tt-card-rows" aria-hidden>
        <span className="tt-card-time">
          <Clock className="ic" />
          {fmtRange(it.start, it.end)}
        </span>
        {!dense && who && (
          <span className={cn(it.kind === 'exam' && 'is-kind')}>
            {it.kind === 'exam' ? <FileCheck2 className="ic" /> : <User className="ic" />}
            <span>{who}</span>
          </span>
        )}
        {!dense && it.classCode && (
          <span>
            <Users className="ic" />
            <span>{it.classCode}</span>
          </span>
        )}
      </span>
      {joinable &&
        !dense &&
        (link ? (
          <a className="tt-card-join" href={link} target="_blank" rel="noreferrer" aria-label={`Vào lớp online ${it.code} (mở link trong tab mới)`}>
            <Video className="ic" aria-hidden />
            Vào lớp
          </a>
        ) : (
          <span className="tt-card-join is-off" title="Giảng viên chưa có link vào học" aria-hidden>
            Chưa có link
          </span>
        ))}
    </div>
  );
}

/** A task on the calendar: its code, whether this is its time or its deadline, and what it is. */
function TaskItemCard({ it, now, onOpen }: { it: CalItem; now: Now; onOpen: (it: CalItem) => void }) {
  const task = it.task!;
  const over = isOverdue(task);
  const tone = task.status === 'DONE' ? 'past' : over ? 'late' : 'task';
  return (
    <div className={cn('tt-card is-task', `tone-${tone}`, task.status === 'DONE' && 'is-past', over && 'is-overdue')}>
      <button type="button" className="tt-card-hit" onClick={() => onOpen(it)} aria-label={itemLabel(it, now)} />
      <span className="tt-card-top" aria-hidden>
        <b>{task.code}</b>
        <span className="tt-card-cls">
          {it.taskWhen === 'deadline' ? 'Hạn ' : ''}
          {fmtClock(it.start)}
        </span>
      </span>
      <span className="tt-card-task" aria-hidden>
        {task.content}
      </span>
      {(over || task.status === 'DONE') && (
        <span className="tt-card-now" aria-hidden>
          {over ? 'Quá hạn' : TASK_STATUS_LABELS[task.status]}
        </span>
      )}
    </div>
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
    <button type="button" className={cn('tt-chip', `is-${it.kind}`, `is-${t.state}`, dayTone(it, now) === 'today' && 'is-now')} style={{ '--h': it.hue } as CSSProperties} onClick={() => onOpen(it)} aria-label={itemLabel(it, now)}>
      {it.kind === 'exam' ? <FileCheck2 className="ic ic-xs" aria-hidden /> : <span className="tt-dot" aria-hidden />}
      <span className="tt-chip-time">{fmtRange(it.start, it.end).slice(0, 5)}</span>
      <span className="tt-chip-code">{it.code}</span>
    </button>
  );
}
