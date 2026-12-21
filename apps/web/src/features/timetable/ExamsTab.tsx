import { useMemo, useState, type CSSProperties } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, CalendarClock, ChevronRight, FileCheck2 } from 'lucide-react';
import {
  DEFAULT_TIMETABLE_SETTINGS,
  TIME_STATES,
  TIME_STATE_LABELS,
  WEEKDAY_LONG,
  daysBetween,
  examFormLabel,
  examTypeLabel,
  fmtCountdown,
  fmtDate,
  fmtRange,
  timeState,
  weekdayIndex,
  type TimeState,
} from '@kaned/shared';
import { ErrorState } from '@/components/ui/Feedback';
import { cn } from '@/lib/cn';
import { toApiError } from '@/lib/api';
import { useMyExams } from './api';
import { RoomBadge, StateChip } from './ItemCard';
import { MyExamRoom } from './ExamRoom';
import { toItems, type CalItem } from './model';
import { Picker } from '@/components/ui/Picker';

type Now = { date: string; min: number };
type SortKey = 'date' | 'subject' | 'type' | 'grade';

const gradeIn = (date: string | null, today: string) => {
  if (!date) return null;
  const d = daysBetween(today, date);
  return d < 0 ? 'Đã công bố' : d === 0 ? 'Hôm nay' : `Còn ${d} ngày`;
};

/** Every exam of the learner's classes, sortable and filterable, with the next one called out. */
export function ExamsTab({ now, onOpen, narrow }: { now: Now; onOpen: (it: CalItem) => void; narrow: boolean }) {
  const q = useMyExams();
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'date', dir: 1 });
  const [subject, setSubject] = useState('');
  const [type, setType] = useState('');
  const [state, setState] = useState<TimeState | ''>('');
  const items = useMemo(() => (q.data ? toItems([], q.data, DEFAULT_TIMETABLE_SETTINGS) : []), [q.data]);
  const subjects = useMemo(() => [...new Set(items.map((i) => i.code))].sort(), [items]);
  const types = useMemo(() => [...new Set(items.map((i) => i.exam!.examType).filter(Boolean))].sort(), [items]);
  const next = useMemo(() => items.find((i) => timeState(i.date, i.start, i.end, now).state !== 'past' && !(i.date === now.date && now.min >= i.end)), [items, now]);

  const rows = useMemo(() => {
    const list = items.filter((i) => (!subject || i.code === subject) && (!type || i.exam!.examType === type) && (!state || timeState(i.date, i.start, i.end, now).state === state));
    const cmp: Record<SortKey, (a: CalItem, b: CalItem) => number> = {
      date: (a, b) => a.date.localeCompare(b.date) || a.start - b.start,
      subject: (a, b) => a.code.localeCompare(b.code) || a.date.localeCompare(b.date) || a.start - b.start,
      type: (a, b) => a.exam!.examType.localeCompare(b.exam!.examType) || a.date.localeCompare(b.date),
      grade: (a, b) => (a.exam!.gradeDate ?? '9999').localeCompare(b.exam!.gradeDate ?? '9999') || a.date.localeCompare(b.date),
    };
    return [...list].sort((a, b) => cmp[sort.key](a, b) * sort.dir);
  }, [items, subject, type, state, sort, now]);
  // Exams still to come first (soonest on top), then the ones already sat.
  const groups = useMemo(() => {
    const isPast = (it: CalItem) => timeState(it.date, it.start, it.end, now).state === 'past' && !timeState(it.date, it.start, it.end, now).live;
    return [
      { key: 'up', title: 'Sắp thi', rows: rows.filter((it) => !isPast(it)) },
      { key: 'past', title: 'Đã thi', rows: rows.filter(isPast).reverse() },
    ];
  }, [rows, now]);

  if (q.isError && !q.data) return <ErrorState description={toApiError(q.error).message} onRetry={() => void q.refetch()} />;
  if (!q.data)
    return (
      <div className="tt-skel" aria-busy="true" aria-label="Đang tải lịch thi">
        <div className="tt-skel-card" />
        <div className="tt-skel-card" />
        <div className="tt-skel-card" />
      </div>
    );
  if (!items.length)
    return (
      <div className="tt-blank">
        <FileCheck2 className="ic" aria-hidden />
        <h3>Chưa có lịch thi</h3>
        <p>Khi trường đăng lịch thi của lớp bạn, các buổi thi sẽ hiện ở đây, kèm phòng thi và ngày công bố điểm.</p>
      </div>
    );

  const head = (key: SortKey, label: string) => (
    <th scope="col" aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="tt-sort" onClick={() => setSort((s) => ({ key, dir: s.key === key ? ((-s.dir) as 1 | -1) : 1 }))}>
        {label}
        {sort.key === key ? sort.dir === 1 ? <ArrowUp className="ic ic-xs" aria-hidden /> : <ArrowDown className="ic ic-xs" aria-hidden /> : <ArrowUpDown className="ic ic-xs tt-sort-idle" aria-hidden />}
      </button>
    </th>
  );

  return (
    <div className="tt-exams">
      {next && <NextExam it={next} now={now} onOpen={onOpen} />}
      <div className="tt-exam-filters" role="group" aria-label="Lọc lịch thi">
        <label>
          <span>Môn</span>
          <Picker className="select select-sm" value={subject} onChange={(e) => setSubject(e.target.value)}>
            <option value="">Tất cả môn</option>
            {subjects.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Picker>
        </label>
        <label>
          <span>Loại thi</span>
          <Picker className="select select-sm" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Tất cả loại</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {examTypeLabel(t)} ({t})
              </option>
            ))}
          </Picker>
        </label>
        <label>
          <span>Trạng thái</span>
          <Picker className="select select-sm" value={state} onChange={(e) => setState(e.target.value as TimeState | '')}>
            <option value="">Mọi trạng thái</option>
            {TIME_STATES.map((s) => (
              <option key={s} value={s}>
                {TIME_STATE_LABELS[s]}
              </option>
            ))}
          </Picker>
        </label>
        <span className="tt-muted tt-exam-count" aria-live="polite">
          {rows.length} buổi thi
        </span>
      </div>

      {rows.length === 0 ? (
        <p className="tt-agenda-empty">Không có buổi thi nào khớp bộ lọc.</p>
      ) : (
        groups.map((g) =>
          g.rows.length === 0 ? null : (
            <section key={g.key} className={cn('tt-exam-sec', `is-${g.key}`)} aria-label={g.title}>
              <h3 className="tt-exam-sec-title">
                {g.title} <span>{g.rows.length}</span>
              </h3>
              {narrow ? (
                <ul className="tt-exam-cards">
                  {g.rows.map((it) => {
                    const c = countdown(it, now);
                    return (
                      <li key={it.id}>
                        <button type="button" className={cn('tt-exam-card', it === next && 'is-next', `is-${timeState(it.date, it.start, it.end, now).state}`)} style={{ '--h': it.hue } as CSSProperties} onClick={() => onOpen(it)}>
                          <span className="tt-exam-card-top">
                            <b>{it.code}</b>
                            <span className={cn('tt-count', `is-${c.tone}`)}>{c.text}</span>
                          </span>
                          <span className="tt-exam-card-when">
                            {WEEKDAY_LONG[weekdayIndex(it.date)]}, {fmtDate(it.date)} · {fmtRange(it.start, it.end)}
                          </span>
                          <span className="tt-exam-card-meta">
                            <MyExamRoom it={it} compact />
                            <span>{examFormLabel(it.exam!.form)}</span>
                            <span className="tt-type">{it.exam!.examType}</span>
                          </span>
                          {it.exam!.gradeDate && (
                            <span className="tt-muted">
                              Công bố điểm {fmtDate(it.exam!.gradeDate)} · {gradeIn(it.exam!.gradeDate, now.date)}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="tt-exam-wrap">
                  <table className="tt-exam-table">
                    <caption className="sr-only">{g.title}, sắp xếp được theo cột</caption>
                    <thead>
                      <tr>
                        {head('date', 'Ngày')}
                        <th scope="col">Giờ</th>
                        <th scope="col">{g.key === 'past' ? 'Đã thi' : 'Đếm ngược'}</th>
                        <th scope="col">Phòng</th>
                        {head('subject', 'Môn thi')}
                        <th scope="col">Hình thức</th>
                        {head('type', 'Loại thi')}
                        {head('grade', 'Công bố điểm')}
                        <th scope="col">Ghi chú</th>
                        <th scope="col">
                          <span className="sr-only">Chi tiết</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {g.rows.map((it) => {
                        const e = it.exam!;
                        const st = timeState(it.date, it.start, it.end, now);
                        const c = countdown(it, now);
                        return (
                          <tr key={it.id} className={cn(it === next && 'is-next', `is-${st.state}`, st.live && 'is-live')} style={{ '--h': it.hue } as CSSProperties} onClick={() => onOpen(it)}>
                            <th scope="row" className="tt-exam-date">
                              <b>{fmtDate(it.date)}</b>
                              <small>{WEEKDAY_LONG[weekdayIndex(it.date)]}</small>
                            </th>
                            <td className="tt-num">{fmtRange(it.start, it.end)}</td>
                            <td>
                              <span className={cn('tt-count', `is-${c.tone}`)}>{c.text}</span>
                            </td>
                            <td>
                              <MyExamRoom it={it} compact />
                            </td>
                            <td>
                              <b className="tt-exam-code">{it.code}</b>
                              <small className="tt-exam-name">{it.title}</small>
                            </td>
                            <td title={e.form}>{examFormLabel(e.form) || '—'}</td>
                            <td>
                              {e.examType ? (
                                <span className="tt-type" title={examTypeLabel(e.examType)}>
                                  {e.examType}
                                </span>
                              ) : (
                                '—'
                              )}
                              {e.examType && <small className="tt-exam-name">{examTypeLabel(e.examType)}</small>}
                            </td>
                            <td>
                              {e.gradeDate ? (
                                <>
                                  <span className="tt-num">{fmtDate(e.gradeDate)}</span>
                                  <small className={cn('tt-exam-name', daysBetween(now.date, e.gradeDate) >= 0 && 'is-due')}>{gradeIn(e.gradeDate, now.date)}</small>
                                </>
                              ) : (
                                <span className="tt-muted">—</span>
                              )}
                            </td>
                            <td className="tt-exam-note">{[e.attendanceNote, e.note].filter(Boolean).join(' · ') || <span className="tt-muted">—</span>}</td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-ghost btn-icon btn-sm"
                                aria-label={`Xem chi tiết buổi thi ${it.code} ngày ${fmtDate(it.date)}`}
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  onOpen(it);
                                }}
                              >
                                <ChevronRight className="ic ic-sm" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ),
        )
      )}
    </div>
  );
}

function NextExam({ it, now, onOpen }: { it: CalItem; now: Now; onOpen: (it: CalItem) => void }) {
  const st = timeState(it.date, it.start, it.end, now);
  return (
    <button type="button" className="tt-next" style={{ '--h': it.hue } as CSSProperties} onClick={() => onOpen(it)}>
      <span className="tt-next-ic" aria-hidden>
        <CalendarClock className="ic" />
      </span>
      <span className="tt-next-body">
        <small>Buổi thi gần nhất</small>
        <b>
          {it.code} · {examFormLabel(it.exam!.form)}
          {it.exam!.examType ? ` · ${it.exam!.examType}` : ''}
        </b>
        <span>
          {WEEKDAY_LONG[weekdayIndex(it.date)]}, {fmtDate(it.date)} · {fmtRange(it.start, it.end)} · {it.room ? it.room.code : 'chưa có phòng'}
        </span>
      </span>
      <span className="tt-next-count">{st.live ? 'Đang thi' : st.state === 'today' ? 'Hôm nay' : fmtCountdown(st.startsInMin)}</span>
    </button>
  );
}

/** How far off an exam is: "còn 4 ngày", "còn 2 giờ 10 phút", "Đang thi", or how long ago it was. */
function countdown(it: CalItem, now: { date: string; min: number }): { text: string; tone: 'soon' | 'later' | 'live' | 'past' } {
  const st = timeState(it.date, it.start, it.end, now);
  if (st.live) return { text: 'Đang thi', tone: 'live' };
  const d = daysBetween(now.date, it.date);
  if (d > 0 || (d === 0 && it.start > now.min)) {
    const mins = d * 1440 + it.start - now.min;
    return { text: fmtCountdown(mins), tone: mins <= 3 * 1440 ? 'soon' : 'later' };
  }
  const ago = -d;
  return { text: ago === 0 ? 'Hôm nay' : ago === 1 ? 'Hôm qua' : `${ago} ngày trước`, tone: 'past' };
}
