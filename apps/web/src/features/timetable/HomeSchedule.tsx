import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, CalendarDays, ChevronRight, ExternalLink, PenLine, User, Users } from 'lucide-react';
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

  // The next class or exam this week, or the one going on now.
  const next = items
    .filter((it) => it.kind !== 'task' && (it.date > now.date || (it.date === now.date && it.end > now.min)))
    .sort((a, b) => (a.date === b.date ? a.start - b.start : a.date < b.date ? -1 : 1))[0];

  const aside = (where: 'top' | 'in') => (
    <div className={cn('hs2-aside', `is-${where}`)}>
      <NextUp it={next} now={now} onPick={setPicked} />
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
        <svg className="hs2-curve" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <path d="M-4 0H0C55 0 45 100 100 100V101H-4Z" />
        </svg>
        {aside('top')}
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

const dayGap = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

function waitText(min: number) {
  if (min < 60) return `${Math.max(1, min)} phút`;
  if (min < 24 * 60) {
    const h = Math.floor(min / 60);
    const m = min % 60;
    return m ? `${h} giờ ${m} phút` : `${h} giờ`;
  }
  const d = Math.floor(min / (24 * 60));
  const h = Math.floor((min % (24 * 60)) / 60);
  return h ? `${d} ngày ${h} giờ` : `${d} ngày`;
}

/**
 * Beside the week: what comes next and how long until it starts, or how far along the one
 * going on now is. Pressing it opens that day in the list below.
 */
function NextUp({ it, now, onPick }: { it: CalItem | undefined; now: ReturnType<typeof useNow>; onPick: (d: string) => void }) {
  if (!it) {
    return (
      <div className="hs2-next is-none">
        <span className="hs2-next-ic" aria-hidden>
          <CalendarDays className="ic ic-sm" />
        </span>
        <span className="hs2-next-txt">
          <small>Tiếp theo</small>
          <b>Tuần này không còn lịch nào</b>
        </span>
      </div>
    );
  }
  const gap = dayGap(now.date, it.date);
  const live = gap === 0 && it.start <= now.min;
  const wait = gap * 24 * 60 + it.start - now.min;
  const left = it.end - now.min;
  const pct = live ? Math.min(100, Math.max(0, ((now.min - it.start) / Math.max(1, it.end - it.start)) * 100)) : 0;
  const when = gap === 0 ? 'Hôm nay' : gap === 1 ? 'Ngày mai' : `${WEEKDAY_SHORT[weekdayIndex(it.date)]} ${fmtDayMonth(it.date)}`;
  return (
    <button type="button" className={cn('hs2-next', `is-${it.kind}`, live && 'is-live')} onClick={() => onPick(it.date)} aria-label={`${live ? 'Đang diễn ra' : 'Tiếp theo'}: ${it.kind === 'exam' ? 'thi ' : ''}${it.code} ${when} lúc ${fmtClock(it.start)}${live ? `, còn ${waitText(left)}` : `, còn ${waitText(wait)}`}`}>
      <span className="hs2-next-ic" aria-hidden>
        {it.kind === 'exam' ? <PenLine className="ic ic-sm" /> : <BookOpen className="ic ic-sm" />}
      </span>
      <span className="hs2-next-txt">
        <small>
          {live ? (it.kind === 'exam' ? 'Đang thi' : 'Đang học') : 'Tiếp theo'} · <em>còn {waitText(live ? left : wait)}</em>
        </small>
        <b>
          {it.kind === 'exam' && <span className="tt-card-kind">Thi</span>}
          {it.code}
          <span className="hs2-next-when">
            {live ? `${fmtClock(it.start)}–${fmtClock(it.end)}` : `${when}, ${fmtClock(it.start)}`}
            {it.online ? ' · Online' : it.room ? (
              <>
                {' · '}
                <RoomCode room={it.room} />
              </>
            ) : null}
          </span>
        </b>
        {live && (
          <i className="hs2-next-bar" aria-hidden>
            <i style={{ width: `${pct}%` }} />
          </i>
        )}
      </span>
    </button>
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
