import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronRight, ExternalLink, User, Users } from 'lucide-react';
import { WEEKDAY_LONG, WEEKDAY_SHORT, addDays, holidayOn, fmtClock, fmtDayMonth, fmtRange, roomLongLabel, timeState, weekStart, weekdayIndex } from '@kaned/shared';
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

  const nOf = (its: CalItem[], k: CalItem['kind']) => its.filter((it) => it.kind === k).length;
  // Where "now" falls in today's list: before the first thing that has not started yet.
  const nowAt = day === now.date ? list.findIndex((it) => it.kind !== 'task' && it.start > now.min) : -1;

  const aside = (where: 'top' | 'in') => (
    <div className={cn('hs2-aside', `is-${where}`)}>
      {list.length > 0 && (
        <ul className="hs2-sum" aria-label="Trong ngày">
          {nOf(list, 'class') > 0 && <li className="is-class">{nOf(list, 'class')} buổi học</li>}
          {nOf(list, 'exam') > 0 && <li className="is-exam">{nOf(list, 'exam')} buổi thi</li>}
          {nOf(list, 'task') > 0 && <li className="is-task">{nOf(list, 'task')} nhiệm vụ</li>}
        </ul>
      )}
      <Link className="hs2-open" to={`/app/timetable?date=${day}`}>
        Mở thời khoá biểu
        <ChevronRight className="ic ic-sm" />
      </Link>
    </div>
  );

  return (
    <section className="hs2 tt-scope" aria-labelledby="hs-title">
      {/* A folder: the week sits on a tab that runs into the sheet below in one smooth curve. */}
      <div className="hs2-top">
        <div className="hs2-tab">
          <h2 id="hs-title">Lịch học trong tuần của bạn</h2>
          <ol className="hs2-ribbon" aria-label="Các ngày trong tuần">
            {days.map((d) => {
              const its = items.filter((it) => it.date === d);
              const hol = holidayOn(d, holidays);
              return (
                <li key={d}>
                  <button
                    type="button"
                    className={cn('hs2-day', d === now.date && 'is-today', d === day && 'is-on', d < now.date && 'is-past', hol && 'is-holiday')}
                    aria-pressed={d === day}
                    aria-label={`${WEEKDAY_LONG[weekdayIndex(d)]} ${fmtDayMonth(d)}${d === now.date ? ', hôm nay' : ''}${hol ? `, nghỉ lễ ${hol.name}` : its.length ? `, ${its.length} lịch` : ', trống'}`}
                    onClick={() => setPicked(d)}
                  >
                    <small>{WEEKDAY_SHORT[weekdayIndex(d)]}</small>
                    <b>{d.slice(8)}</b>
                    <span className="hs2-dots" aria-hidden>
                      {nOf(its, 'class') > 0 && <i className="is-class" />}
                      {nOf(its, 'exam') > 0 && <i className="is-exam" />}
                      {nOf(its, 'task') > 0 && <i className="is-task" />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
        {/* Right of the tab the sheet starts halfway down: one smooth curve, then the day's counts and the timetable link. */}
        <div className="hs2-rcol">
          <svg className="hs2-curve" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <path d="M-4 0H0C50 0 50 100 100 100V102H-4Z" />
          </svg>
          <div className="hs2-rbody">{aside('top')}</div>
        </div>
      </div>

      <div className="hs2-sheet">
      {aside('in')}
      {noClasses ? (
        <div className="hs-empty">
          <CalendarDays className="ic" aria-hidden />
          <p>Chọn lớp bạn học để xem lịch ở đây.</p>
          <Link className="btn btn-secondary btn-sm" to="/app/timetable">
            Chọn lớp của tôi
          </Link>
        </div>
      ) : (
        <div className="hs2-body" aria-live="polite">
          {off && <HolidayNote h={off} />}
          {q.isLoading ? (
            <div className="hs-skel" aria-busy="true" />
          ) : list.length ? (
            <ol className="hs2-line">
              {list.map((it, i) => (
                <Fragment key={`${it.kind}-${it.id}`}>
                  {i === nowAt && (
                    <li className="hs2-now" aria-label={`Bây giờ ${fmtClock(now.min)}`}>
                      <span>{fmtClock(now.min)}</span>
                    </li>
                  )}
                  <DayRow it={it} now={now} />
                </Fragment>
              ))}
            </ol>
          ) : (
            !off && <p className="hs-none">{day === now.date ? 'Hôm nay không có lịch. Nghỉ ngơi thôi.' : 'Ngày này không có lịch.'}</p>
          )}
        </div>
      )}
      </div>
    </section>
  );
}

function DayRow({ it, now }: { it: CalItem; now: ReturnType<typeof useNow> }) {
  const t = timeState(it.date, it.start, it.end, now);
  const tone = it.task ? (t.state === 'past' ? 'past' : 'task') : t.live ? 'live' : t.state === 'past' ? 'past' : it.kind;
  const link = it.kind === 'class' && it.online && t.state !== 'past' ? it.session?.link : null;
  return (
    <li className={cn('hs2-item', `tone-${tone}`)}>
      <span className="hs2-time">
        <b>{fmtClock(it.start)}</b>
        <small>{it.task ? (it.taskWhen === 'deadline' ? 'hạn chót' : 'bắt đầu') : fmtClock(it.end)}</small>
      </span>
      <span className="hs2-rail" aria-hidden />
      <div className="hs2-card">
        <div className="hs2-card-main">
          <span className="hs2-card-title">
            {it.kind === 'exam' && <span className="tt-card-kind">Thi</span>}
            <b>{it.code}</b>
            <span>{it.title}</span>
          </span>
          <span className="hs2-card-meta">
            {t.live && <span className="hs-live">{it.kind === 'exam' ? 'Đang thi' : 'Đang học'}</span>}
            {it.session?.lecturer && (
              <span>
                <User className="ic ic-xs" aria-hidden />
                {it.session.lecturer.code}
              </span>
            )}
            {it.classCode && (
              <span>
                <Users className="ic ic-xs" aria-hidden />
                {it.classCode}
              </span>
            )}
            {it.task && <span>{it.task.group.name}</span>}
            {it.kind !== 'task' && <span className="sr-only">{fmtRange(it.start, it.end)}</span>}
          </span>
        </div>
        <span className="hs2-where">
          {it.room && !it.online ? (
            <span className="tt-mode" title={roomLongLabel(it.room)}>
              <RoomCode room={it.room} />
            </span>
          ) : !it.task && !it.room ? (
            <span className="hs2-noroom">Chưa có phòng</span>
          ) : null}
          {it.online && !it.task && (link ? (
            <a className="tt-card-join hs-join" href={link} target="_blank" rel="noreferrer" aria-label={`Vào học online ${it.code} (mở link trong tab mới)`}>
              Online
              <ExternalLink className="ic ic-xs" aria-hidden />
            </a>
          ) : (
            <span className="tt-card-join is-off hs-join" title="Giảng viên chưa có link vào học">
              Online
            </span>
          ))}
        </span>
      </div>
    </li>
  );
}
