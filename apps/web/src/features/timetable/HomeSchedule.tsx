import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronRight, ExternalLink, User } from 'lucide-react';
import { WEEKDAY_LONG, WEEKDAY_SHORT, addDays, holidayOn, fmtClock, fmtDate, fmtDayMonth, fmtRange, roomLongLabel, timeState, weekStart, weekdayIndex } from '@kaned/shared';
import { cn } from '@/lib/cn';
import { useMyClasses, useTimetableRange } from './api';
import { useTasksRange } from './tasks/api';
import { RoomCode } from './ItemCard';
import { HolidayNote } from './Calendar';
import { toItems, useNow, type CalItem } from './model';
import './timetable.css';

/**
 * The home page's schedule: the chosen day as a list on the left, this week's seven days on the right. It
 * opens on today and moves to the new day by itself after midnight; picking another day shows that day.
 */
export function HomeSchedule() {
  const now = useNow();
  const classes = useMyClasses();
  const from = weekStart(now.date);
  const to = addDays(from, 6);
  const q = useTimetableRange(from, to);
  const tasks = useTasksRange(from, to);
  const [picked, setPicked] = useState<string | null>(null);
  // A new day starts on that day again.
  useEffect(() => setPicked(null), [now.date]);
  const day = picked ?? now.date;
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const items = useMemo(() => (q.data ? toItems(q.data.sessions, q.data.exams, q.data.settings, tasks.data ?? []) : []), [q.data, tasks.data]);
  const list = items.filter((it) => it.date === day);
  const noClasses = classes.data && classes.data.length === 0;
  const holidays = q.data?.settings.holidays;
  const off = holidayOn(day, holidays);

  return (
    <section className="hs tt-scope" aria-labelledby="hs-title">
      <header className="hs-head">
        <div>
          <h2 id="hs-title">Lịch học</h2>
          <p>
            {day === now.date ? 'Hôm nay, ' : ''}
            {WEEKDAY_LONG[weekdayIndex(day)]} {fmtDate(day)}
          </p>
        </div>
        <Link className="link" to={`/app/timetable?date=${day}`}>
          Mở thời khoá biểu
          <ChevronRight className="ic ic-sm" />
        </Link>
      </header>

      {noClasses ? (
        <div className="hs-empty">
          <CalendarDays className="ic" aria-hidden />
          <p>Chọn lớp bạn học để xem lịch ở đây.</p>
          <Link className="btn btn-secondary btn-sm" to="/app/timetable">
            Chọn lớp của tôi
          </Link>
        </div>
      ) : (
        <div className="hs-body">
          <div className="hs-day" aria-live="polite">
            {off && <HolidayNote h={off} />}
            {q.isLoading ? (
              <div className="hs-skel" aria-busy="true" />
            ) : list.length ? (
              <ul className="hs-list">
                {list.map((it) => (
                  <DayRow key={`${it.kind}-${it.id}`} it={it} now={now} />
                ))}
              </ul>
            ) : (
              !off && <p className="hs-none">{day === now.date ? 'Hôm nay không có lịch.' : 'Ngày này không có lịch.'}</p>
            )}
          </div>

          <ol className="hs-week" aria-label="Tuần này">
            {days.map((d) => {
              const its = items.filter((it) => it.date === d);
              const n = (k: CalItem['kind']) => its.filter((it) => it.kind === k).length;
              return (
                <li key={d}>
                  <button type="button" className={cn('hs-wd', d === now.date && 'is-today', d === day && 'is-on', d < now.date && 'is-past', holidayOn(d, holidays) && 'is-holiday')} aria-pressed={d === day} onClick={() => setPicked(d)}>
                    <span className="hs-wd-name">{WEEKDAY_SHORT[weekdayIndex(d)]}</span>
                    <span className="hs-wd-date">{fmtDayMonth(d)}</span>
                    <span className="hs-wd-sum">
                      {holidayOn(d, holidays) && its.length === 0 ? (
                        <span className="is-holiday">Nghỉ lễ</span>
                      ) : its.length === 0 ? (
                        <span className="hs-wd-free">Trống</span>
                      ) : (
                        <>
                          {n('class') > 0 && <span className="is-class">{n('class')} buổi học</span>}
                          {n('exam') > 0 && <span className="is-exam">{n('exam')} thi</span>}
                          {n('task') > 0 && <span className="is-task">{n('task')} nhiệm vụ</span>}
                        </>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}

function DayRow({ it, now }: { it: CalItem; now: ReturnType<typeof useNow> }) {
  const t = timeState(it.date, it.start, it.end, now);
  const tone = it.task ? (t.state === 'past' ? 'past' : 'task') : t.live ? 'live' : t.state === 'past' ? 'past' : it.kind;
  const link = it.kind === 'class' && it.online && t.state !== 'past' ? it.session?.link : null;
  return (
    <li className={cn('hs-row', `tone-${tone}`)}>
      <span className="hs-time">
        {it.task ? (
          <>
            <b>{fmtClock(it.start)}</b>
            <small>{it.taskWhen === 'deadline' ? 'Hạn chót' : 'Bắt đầu'}</small>
          </>
        ) : (
          <>
            <b>{fmtClock(it.start)}</b>
            <small>{fmtClock(it.end)}</small>
          </>
        )}
      </span>
      <span className="hs-main">
        <span className="hs-title">
          {it.kind === 'exam' && <span className="tt-card-kind">Thi</span>}
          <b>{it.code}</b>
          <span>{it.title}</span>
        </span>
        <span className="hs-meta">
          {t.live && <span className="hs-live">{it.kind === 'exam' ? 'Đang thi' : 'Đang học'}</span>}
          {it.session?.lecturer && (
            <span>
              <User className="ic ic-xs" aria-hidden />
              {it.session.lecturer.code}
            </span>
          )}
          {it.classCode && <span>{it.classCode}</span>}
          {it.task && <span>{it.task.group.name}</span>}
          {!it.task && !it.room && <span className="is-none">Chưa có phòng</span>}
          {it.kind !== 'task' && <span className="sr-only">{fmtRange(it.start, it.end)}</span>}
        </span>
      </span>
      <span className="hs-where">
        {it.room && !it.online && (
          <span className="tt-mode" title={roomLongLabel(it.room)}>
            <RoomCode room={it.room} />
          </span>
        )}
        {link ? (
          <a className="tt-card-join hs-join" href={link} target="_blank" rel="noreferrer" aria-label={`Vào học online ${it.code} (mở link trong tab mới)`}>
            Online
            <ExternalLink className="ic ic-xs" aria-hidden />
          </a>
        ) : it.online && !it.task ? (
          <span className="hs-online">Online</span>
        ) : null}
      </span>
    </li>
  );
}
