import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, ClipboardList, FileCheck2, Pencil, Filter, Plus, Search, SlidersHorizontal, Users, WifiOff, X } from 'lucide-react';
import { DEFAULT_TIMETABLE_SETTINGS, TIME_STATES, TIME_STATE_LABELS, addDays, fmtDate, fmtDayMonth, weekStart, type Holiday, type TimeState } from '@kaned/shared';
import { TextScramble } from '@/components/ui/TextScramble';
import { PageHead } from '@/components/ui/Panel';
import { Modal } from '@/components/ui/Modal';
import { ErrorState } from '@/components/ui/Feedback';
import { cn } from '@/lib/cn';
import { toApiError } from '@/lib/api';
import { useToast } from '@/providers/ToastProvider';
import { fmtDateTime } from '@/lib/format';
import { KeepTimetable } from '@/features/offline/OfflineButton';
import { ReminderButton } from '@/features/reminders/Reminders';
import { useKnownClasses, useMyClasses, useMyExams, useSaveMyClasses, useTimetableRange } from './api';
import { Agenda, DayStrip, HolidayNote, MonthView, WeekView, nowSummary, useIsNarrow } from './Calendar';
import { DayList, Drawer, ItemDetail, JoinButton } from './Drawer';
import { ExamsTab } from './ExamsTab';
import { useTaskDetail, useTaskGroups, useTaskTypes, useTasks, useTasksRange } from './tasks/api';
import { TaskDetail, TaskLink } from './tasks/TaskDetail';
import { TaskEditForm, TasksTab } from './tasks/TasksTab';
import {
  LAYERS,
  MONTHS_VI,
  applyFilters,
  filtersActive,
  filtersFromParams,
  filtersToParams,
  loadFilters,
  monthGrid,
  saveFilters,
  toItems,
  useNow,
  type CalItem,
  type Filters,
  type LayerKey,
} from './model';
import './timetable.css';

type View = 'week' | 'month';
type Tab = 'calendar' | 'exams' | 'tasks';
const TABS: Array<{ key: Tab; label: string; icon: typeof CalendarDays }> = [
  { key: 'calendar', label: 'Lịch', icon: CalendarDays },
  { key: 'exams', label: 'Lịch thi', icon: FileCheck2 },
  { key: 'tasks', label: 'Nhiệm vụ', icon: ClipboardList },
];
const isDate = (v: string | null): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)));

/** "Thời khoá biểu": the learner's week (or month) of classes, exams and tasks. */

const TIMETABLE_TITLES = ['Thời khoá biểu', 'Lịch thi', 'Nhiệm vụ'];
export default function TimetablePage() {
  const [params, setParams] = useSearchParams();
  const now = useNow();
  const narrow = useIsNarrow();
  const view: View = params.get('view') === 'month' ? 'month' : 'week';
  const tab: Tab = TABS.some((t) => t.key === params.get('tab')) ? (params.get('tab') as Tab) : 'calendar';
  const date = isDate(params.get('date')) ? params.get('date')! : now.date;
  const filters = useMemo(() => filtersFromParams(params, loadFilters()), [params]);

  const setParam = useCallback(
    (patch: Record<string, string | null>, replace = false) => {
      const next = new URLSearchParams(params);
      for (const [k, v] of Object.entries(patch)) v === null ? next.delete(k) : next.set(k, v);
      setParams(next, { replace });
    },
    [params, setParams],
  );
  const setFilters = (f: Filters) => {
    saveFilters(f);
    const next = new URLSearchParams(params);
    filtersToParams(f, next);
    setParams(next, { replace: true });
  };

  /* range shown and the ones around it */
  const range = useMemo(() => {
    if (view === 'week') {
      const from = weekStart(date);
      const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
      return {
        from,
        to: days[6],
        days,
        month: date.slice(0, 7),
        prev: [addDays(from, -7), addDays(from, -1)] as [string, string],
        next: [addDays(from, 7), addDays(from, 13)] as [string, string],
      };
    }
    const g = monthGrid(date);
    const prevM = monthGrid(addDays(`${g.month}-01`, -1));
    const nextM = monthGrid(addDays(g.last, 7));
    return {
      from: g.first,
      to: g.last,
      days: g.days,
      month: g.month,
      prev: [prevM.first, prevM.last] as [string, string],
      next: [nextM.first, nextM.last] as [string, string],
    };
  }, [view, date]);

  const classes = useMyClasses();
  const q = useTimetableRange(range.from, range.to, [range.prev, range.next]);
  const taskQ = useTasksRange(range.from, range.to);
  // Load the other tabs' data now, so switching to Lịch thi or Nhiệm vụ shows it at once.
  useTasks();
  useTaskGroups();
  useTaskTypes();
  useMyExams();
  const settings = q.data?.settings ?? DEFAULT_TIMETABLE_SETTINGS;
  const all = useMemo(() => (q.data ? toItems(q.data.sessions, q.data.exams, settings, taskQ.data ?? []) : []), [q.data, settings, taskQ.data]);
  const items = useMemo(() => applyFilters(all, filters, now), [all, filters, now]);
  const subjects = useMemo(() => [...new Set(all.map((i) => i.code))].sort(), [all]);

  /* moving around */
  const [dir, setDir] = useState<'next' | 'prev' | 'none'>('none');
  const go = (delta: number) => {
    setDir(delta > 0 ? 'next' : 'prev');
    const d =
      view === 'week'
        ? addDays(date, delta * 7)
        : (() => {
            const [y, m] = date.split('-').map(Number);
            const t = new Date(Date.UTC(y, m - 1 + delta, 1));
            return t.toISOString().slice(0, 10);
          })();
    setParam({ date: d });
  };
  const goToday = () => {
    setDir('none');
    setParam({ date: null });
  };
  const setFocusDate = (d: string) => {
    if (d < range.from || d > range.to) setDir(d < range.from ? 'prev' : 'next');
    setParam({ date: d === now.date ? null : d }, true);
  };
  const setView = (v: View) => setParam({ view: v === 'week' ? null : v });

  /* detail */
  const [openItem, setOpen] = useState<CalItem | null>(null);
  const [taskId, setTaskId] = useState<string | null>(null);
  // A task opens its own detail; classes and exams open theirs.
  const open = openItem && !openItem.task ? openItem : null;
  useEffect(() => {
    if (openItem?.task) {
      setTaskId(openItem.task.id);
      setOpen(null);
    }
  }, [openItem]);
  const [day, setDay] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  /* keyboard shortcuts: T today, W/M views, N/P or PageDown/PageUp next/previous */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (tab !== 'calendar' || t.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
      const k = e.key.toLowerCase();
      if (k === 't') goToday();
      else if (k === 'w') setView('week');
      else if (k === 'm') setView('month');
      else if (k === 'n' || e.key === 'PageDown') go(1);
      else if (k === 'p' || e.key === 'PageUp') go(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /* swipe on touch */
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swipe = {
    onTouchStart: (e: React.TouchEvent) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }),
    onTouchEnd: (e: React.TouchEvent) => {
      const s = touch.current;
      touch.current = null;
      if (!s) return;
      const dx = e.changedTouches[0].clientX - s.x;
      const dy = e.changedTouches[0].clientY - s.y;
      if (Math.abs(dx) > 60 && Math.abs(dy) < 50) go(dx < 0 ? 1 : -1);
    },
  };

  /* offline */
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', on);
    };
  }, []);

  const title =
    view === 'week'
      ? `${fmtDayMonth(range.days[0])} – ${fmtDate(range.days[6])}`
      : `${MONTHS_VI[Number(range.month.slice(5, 7)) - 1]}, ${range.month.slice(0, 4)}`;
  const relative = relativeLabel(view, view === 'month' ? `${range.month}-01` : range.from, now.date);
  const tally = tallyLabel(items.filter((i) => view === 'week' || i.date.slice(0, 7) === range.month));
  const counts = { class: 0, exam: 0, task: 0 } as Record<LayerKey, number>;
  for (const i of all) counts[i.kind as LayerKey] = (counts[i.kind as LayerKey] ?? 0) + 1;
  const showsToday = now.date >= range.from && now.date <= range.to && (view === 'week' || date.slice(0, 7) === now.date.slice(0, 7));
  const dayItems = day ? items.filter((i) => i.date === day) : [];
  const noClasses = classes.isSuccess && classes.data.length === 0;
  const dateInput = useRef<HTMLInputElement>(null);
  const live = nowSummary(items, now);

  return (
    <>
      <PageHead
        crumbs={[{ label: 'Tổng quan', to: '/app' }, { label: 'Thời khoá biểu' }]}
        title={<TextScramble words={TIMETABLE_TITLES} />}
        description="Lịch học, lịch thi và nhiệm vụ của các lớp bạn theo, cập nhật theo giờ Việt Nam."
        actions={
          <>
            <ReminderButton open={params.get('remind') === '1'} onOpen={() => setParam({ remind: '1' }, true)} onClose={() => setParam({ remind: null }, true)} />
            {Boolean(classes.data?.length) && <KeepTimetable />}
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPicking(true)}>
              <Users className="ic ic-sm" />
              Lớp của tôi{classes.data?.length ? `: ${classes.data.join(', ')}` : ''}
            </button>
          </>
        }
      />
      <div className="container tt-page">
        <div className="tt-tabs" role="tablist" aria-label="Thời khoá biểu">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`tt-tab-${t.key}`}
              aria-selected={tab === t.key}
              aria-controls={`tt-panel-${t.key}`}
              tabIndex={tab === t.key ? 0 : -1}
              onClick={() => setParam({ tab: t.key === 'calendar' ? null : t.key })}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                const i = TABS.findIndex((x) => x.key === tab);
                const n = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
                setParam({ tab: n.key === 'calendar' ? null : n.key });
                requestAnimationFrame(() => document.getElementById(`tt-tab-${n.key}`)?.focus());
              }}
            >
              <t.icon className="ic ic-sm" aria-hidden />
              {t.label}
            </button>
          ))}
        </div>

        {(q.data?.savedAt || (!online && q.data)) && (
          <p className="tt-offline" role="status">
            <WifiOff className="ic ic-sm" aria-hidden />
            {q.data?.savedAt ? `Đây là bản lưu lúc ${fmtDateTime(new Date(q.data.savedAt).toISOString())}. Thay đổi cần có mạng.` : 'Bạn đang offline. Lịch hiển thị là bản đã tải trước đó.'}
          </p>
        )}

        {tab === 'tasks' && (
          <div role="tabpanel" id="tt-panel-tasks" aria-labelledby="tt-tab-tasks">
            <TasksTab onOpen={setTaskId} narrow={narrow} />
          </div>
        )}
        {tab === 'exams' && (
          <div role="tabpanel" id="tt-panel-exams" aria-labelledby="tt-tab-exams">
            <ExamsTab now={now} onOpen={setOpen} narrow={narrow} />
          </div>
        )}
        {tab === 'calendar' && (
          <div role="tabpanel" id="tt-panel-calendar" aria-labelledby="tt-tab-calendar" className="tt-cal">
            <div className="tt-toolbar">
              <div className="tt-nav">
                <div className="tt-step" role="group" aria-label="Chuyển khoảng thời gian">
                  <button type="button" onClick={() => go(-1)} aria-label={view === 'week' ? 'Tuần trước' : 'Tháng trước'} title="Trước (P)">
                    <ChevronLeft className="ic ic-sm" />
                  </button>
                  <button type="button" className="tt-step-today" onClick={goToday} aria-pressed={showsToday} title="Hôm nay (T)">
                    Hôm nay
                  </button>
                  <button type="button" onClick={() => go(1)} aria-label={view === 'week' ? 'Tuần sau' : 'Tháng sau'} title="Sau (N)">
                    <ChevronRight className="ic ic-sm" />
                  </button>
                </div>
                <div className="tt-title">
                  <button
                    type="button"
                    className="tt-pick"
                    aria-label={`${title}. Chọn ngày`}
                    onClick={() => {
                      const el = dateInput.current;
                      if (!el) return;
                      try {
                        el.showPicker();
                      } catch {
                        el.focus();
                      }
                    }}
                  >
                    <h2 aria-live="polite">{title}</h2>
                    <CalendarDays className="ic ic-sm" aria-hidden />
                  </button>
                  <input
                    ref={dateInput}
                    type="date"
                    className="tt-date-input"
                    tabIndex={-1}
                    value={date}
                    aria-label="Đến ngày"
                    onChange={(e) => isDate(e.target.value) && setParam({ date: e.target.value === now.date ? null : e.target.value })}
                  />
                </div>
                <p className="tt-sum">
                  <b className={cn(relative.now && 'is-now')}>{relative.label}</b>
                  {q.data && tally && <span>{tally}</span>}
                </p>
              </div>
              <div className="tt-tools">
                <div className="seg" role="group" aria-label="Kiểu xem">
                  <button type="button" aria-pressed={view === 'week'} onClick={() => setView('week')} title="Tuần (W)">
                    Tuần
                  </button>
                  <button type="button" aria-pressed={view === 'month'} onClick={() => setView('month')} title="Tháng (M)">
                    Tháng
                  </button>
                </div>
                <button
                  type="button"
                  className={cn('btn btn-secondary btn-sm', filtersActive(filters) && 'tt-has-filter')}
                  aria-expanded={filtersOpen}
                  aria-controls="tt-filters"
                  onClick={() => setFiltersOpen((o) => !o)}
                >
                  <SlidersHorizontal className="ic ic-sm" />
                  Bộ lọc
                  {filtersActive(filters) && (
                    <span className="tt-count">
                      {filters.subjects.length + (filters.mode !== 'all' ? 1 : 0) + filters.states.length + (filters.layers.length !== 3 ? 1 : 0)}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {filtersOpen && <FilterPanel filters={filters} subjects={subjects} counts={counts} onChange={setFilters} />}

            <p className="sr-only" aria-live="polite">
              {live}
            </p>

            <div className="tt-stage" {...swipe}>
              {noClasses ? (
                <div className="tt-blank">
                  <CalendarDays className="ic" aria-hidden />
                  <h3>Chọn lớp để xem thời khoá biểu</h3>
                  <p>Thêm các lớp bạn đang học (ví dụ SE1903, EXE201_G03). Lịch học và lịch thi của lớp sẽ hiện ở đây.</p>
                  <button type="button" className="btn btn-primary" onClick={() => setPicking(true)}>
                    <Plus className="ic ic-sm" />
                    Chọn lớp của tôi
                  </button>
                </div>
              ) : q.isError && !q.data ? (
                <ErrorState description={toApiError(q.error).message} onRetry={() => void q.refetch()} />
              ) : !q.data ? (
                <CalendarSkeleton view={view} narrow={narrow} />
              ) : (
                <div key={`${view}-${range.from}`} className={cn('tt-anim', `is-${dir}`, q.isPlaceholderData && 'is-stale')} aria-busy={q.isFetching}>
                  {narrow ? (
                    <>
                      {view === 'week' ? (
                        <DayStrip days={range.days} items={items} now={now} focusDate={date} setFocusDate={setFocusDate} onOpenDay={setDay} holidays={settings.holidays} />
                      ) : (
                        <MonthView
                          holidays={settings.holidays}
                          compact
                          days={range.days}
                          month={range.month}
                          items={items}
                          now={now}
                          focusDate={date}
                          setFocusDate={setFocusDate}
                          onOpen={setOpen}
                          onOpenDay={setDay}
                        />
                      )}
                      <Agenda date={date} items={items} now={now} onOpen={setOpen} holidays={settings.holidays} />
                    </>
                  ) : view === 'week' ? (
                    items.length ? (
                      <WeekView
                        days={range.days}
                        items={items}
                        settings={settings}
                        now={now}
                        focusDate={date}
                        setFocusDate={setFocusDate}
                        onOpen={setOpen}
                        onOpenDay={setDay}
                      />
                    ) : (
                      <EmptyRange
                        filtered={filtersActive(filters) && all.length > 0}
                        onClear={() => setFilters({ layers: ['class', 'exam', 'task'], subjects: [], mode: 'all', states: [] })}
                        onNext={() => go(1)}
                        what="tuần"
                        holidays={(settings.holidays ?? []).filter((h) => h.to >= range.days[0] && h.from <= range.days[6])}
                      />
                    )
                  ) : (
                    <MonthView
                          holidays={settings.holidays}
                      days={range.days}
                      month={range.month}
                      items={items}
                      now={now}
                      focusDate={date}
                      setFocusDate={setFocusDate}
                      onOpen={setOpen}
                      onOpenDay={setDay}
                    />
                  )}
                </div>
              )}
            </div>
            <div className="tt-foot">
              <Legend />
              <span className="tt-keys" aria-hidden>
                <span><kbd>T</kbd> hôm nay</span>
                <span><kbd>N</kbd><kbd>P</kbd> sau, trước</span>
                <span><kbd>W</kbd><kbd>M</kbd> tuần, tháng</span>
              </span>
            </div>
          </div>
        )}
      </div>

      <Drawer
        open={Boolean(open)}
        onClose={() => setOpen(null)}
        label={open ? `${open.kind === 'exam' ? 'Lịch thi' : 'Buổi học'} ${open.code}` : ''}
        footer={open && open.kind === 'class' ? <JoinButton it={open} now={now} /> : undefined}
      >
        {open && <ItemDetail it={open} now={now} settings={settings} />}
      </Drawer>
      <Drawer open={Boolean(taskId)} onClose={() => setTaskId(null)} label="Nhiệm vụ" wide footer={taskId ? <TaskFooter id={taskId} /> : undefined}>
        {taskId && <TaskDetail id={taskId} />}
      </Drawer>
      <Drawer open={Boolean(day) && !open && !taskId} onClose={() => setDay(null)} label={day ? `Lịch ngày ${fmtDate(day)}` : ''}>
        {day && <DayList date={day} items={dayItems} now={now} onOpen={setOpen} />}
      </Drawer>
      <ClassPicker open={picking} onClose={() => setPicking(false)} current={classes.data ?? []} />
    </>
  );
}

function relativeLabel(view: View, from: string, today: string): { label: string; now: boolean } {
  const ms = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  if (view === 'week') {
    const n = Math.round((ms(weekStart(from)) - ms(weekStart(today))) / (7 * 864e5));
    if (n === 0) return { label: 'Tuần này', now: true };
    if (n === 1) return { label: 'Tuần sau', now: false };
    if (n === -1) return { label: 'Tuần trước', now: false };
    return { label: n > 0 ? `${n} tuần nữa` : `${-n} tuần trước`, now: false };
  }
  const n = (Number(from.slice(0, 4)) - Number(today.slice(0, 4))) * 12 + Number(from.slice(5, 7)) - Number(today.slice(5, 7));
  if (n === 0) return { label: 'Tháng này', now: true };
  if (n === 1) return { label: 'Tháng sau', now: false };
  if (n === -1) return { label: 'Tháng trước', now: false };
  return { label: n > 0 ? `${n} tháng nữa` : `${-n} tháng trước`, now: false };
}

/** "5 buổi học (1 online), 1 lịch thi, 2 nhiệm vụ": how full the shown week or month is. */
function tallyLabel(items: CalItem[]): string {
  const n = (k: LayerKey) => items.filter((i) => i.kind === k).length;
  const online = items.filter((i) => i.kind === 'class' && i.online).length;
  return [n('class') && `${n('class')} buổi học${online ? ` (${online} online)` : ''}`, n('exam') && `${n('exam')} lịch thi`, n('task') && `${n('task')} nhiệm vụ`].filter(Boolean).join(', ');
}

function FilterPanel({ filters, subjects, counts, onChange }: { filters: Filters; subjects: string[]; counts: Record<LayerKey, number>; onChange: (f: Filters) => void }) {
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  return (
    <div id="tt-filters" className="tt-filters" role="region" aria-label="Bộ lọc">
      <fieldset>
        <legend>Hiện trên lịch</legend>
        {LAYERS.map((l) => {
          const on = filters.layers.includes(l.key);
          return (
            <button
              key={l.key}
              type="button"
              className={cn('tt-layer', `is-${l.key}`)}
              aria-pressed={on}
              onClick={() => {
                const layers: LayerKey[] = on ? filters.layers.filter((x) => x !== l.key) : [...filters.layers, l.key];
                onChange({ ...filters, layers: layers.length ? layers : [l.key] });
              }}
            >
              <span className="tt-layer-dot" aria-hidden />
              {l.label}
              <span className="tt-layer-n">{counts[l.key] ?? 0}</span>
            </button>
          );
        })}
      </fieldset>
      <fieldset>
        <legend>
          <Filter className="ic ic-xs" aria-hidden /> Môn học
        </legend>
        {subjects.length ? (
          subjects.map((s) => (
            <button
              key={s}
              type="button"
              className="pill"
              aria-pressed={filters.subjects.includes(s)}
              onClick={() => onChange({ ...filters, subjects: toggle(filters.subjects, s) })}
            >
              {s}
            </button>
          ))
        ) : (
          <span className="tt-muted">Chưa có môn nào trong khoảng này.</span>
        )}
      </fieldset>
      <fieldset>
        <legend>Hình thức</legend>
        {(
          [
            ['all', 'Tất cả'],
            ['offline', 'Tại trường'],
            ['online', 'Online'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" className="pill" aria-pressed={filters.mode === k} onClick={() => onChange({ ...filters, mode: k })}>
            {label}
          </button>
        ))}
      </fieldset>
      <fieldset>
        <legend>Trạng thái</legend>
        {TIME_STATES.map((s: TimeState) => (
          <button
            key={s}
            type="button"
            className="pill"
            aria-pressed={filters.states.includes(s)}
            onClick={() => onChange({ ...filters, states: toggle(filters.states, s) })}
          >
            {TIME_STATE_LABELS[s]}
          </button>
        ))}
      </fieldset>
      {filtersActive(filters) && (
        <div className="tt-filters-foot">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange({ layers: ['class', 'exam', 'task'], subjects: [], mode: 'all', states: [] })}>
            <X className="ic ic-sm" />
            Xoá bộ lọc
          </button>
        </div>
      )}
    </div>
  );
}

function EmptyRange({ filtered, onClear, onNext, what, holidays = [] }: { filtered: boolean; onClear: () => void; onNext: () => void; what: string; holidays?: Holiday[] }) {
  return (
    <div className="tt-blank is-quiet">
      <CalendarDays className="ic" aria-hidden />
      {holidays.length > 0 && !filtered && (
        <div className="tt-blank-hol">
          {holidays.map((h) => (
            <HolidayNote key={h.from} h={h} />
          ))}
        </div>
      )}
      <h3>{filtered ? `Không có lịch nào khớp bộ lọc trong ${what} này` : `${what === 'tuần' ? 'Tuần' : 'Tháng'} này không có lịch`}</h3>
      <div className="tt-blank-acts">
        {filtered && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClear}>
            Xoá bộ lọc
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-sm" onClick={onNext}>
          Xem {what} sau
          <ChevronRight className="ic ic-sm" />
        </button>
      </div>
    </div>
  );
}

function Legend() {
  return (
    <ul className="tt-legend" aria-label="Chú thích màu">
      <li>
        <i className="tt-sw is-class" aria-hidden /> Lịch học
      </li>
      <li>
        <i className="tt-sw is-exam" aria-hidden /> Lịch thi
      </li>
      <li>
        <i className="tt-sw is-task" aria-hidden /> Nhiệm vụ
      </li>
      <li>
        <i className="tt-sw is-today" aria-hidden /> Hôm nay
      </li>
      <li>
        <i className="tt-sw is-past" aria-hidden /> Đã qua
      </li>
    </ul>
  );
}

function CalendarSkeleton({ view, narrow }: { view: View; narrow: boolean }) {
  if (narrow)
    return (
      <div className="tt-skel" aria-busy="true" aria-label="Đang tải lịch">
        <div className="tt-skel-strip" />
        <div className="tt-skel-card" />
        <div className="tt-skel-card" />
      </div>
    );
  return (
    <div className={cn('tt-skel', view === 'month' ? 'is-month' : 'is-week')} aria-busy="true" aria-label="Đang tải lịch">
      {Array.from({ length: view === 'month' ? 35 : 24 }, (_, i) => (
        <span key={i} style={{ '--i': i } as CSSProperties} />
      ))}
    </div>
  );
}

/** "Lớp của tôi": the classes whose timetable the learner follows. */
function ClassPicker({ open, onClose, current }: { open: boolean; onClose: () => void; current: string[] }) {
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string[]>(current);
  const known = useKnownClasses(q.trim(), open);
  const save = useSaveMyClasses();
  const toast = useToast();
  useEffect(() => {
    if (open) {
      setPicked(current);
      setQ('');
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const typed = q.trim().replace(/\s+/g, '').toUpperCase();
  const toggle = (c: string) => setPicked((l) => (l.includes(c) ? l.filter((x) => x !== c) : [...l, c].slice(0, 20)));
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Lớp của tôi"
      description="Chọn các lớp bạn đang học. Lịch học và lịch thi của các lớp này sẽ hiện trên thời khoá biểu."
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Huỷ
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={save.isPending}
            onClick={() =>
              save.mutate(picked, {
                onSuccess: () => (toast.success('Đã lưu lớp của bạn'), onClose()),
                onError: (e) => toast.error('Chưa lưu được', toApiError(e).message),
              })
            }
          >
            Lưu
          </button>
        </>
      }
    >
      <div className="tt-picker">
        <div className="tt-picked" aria-live="polite">
          {picked.length ? (
            picked.map((c) => (
              <button key={c} type="button" className="tt-picked-chip" onClick={() => toggle(c)} aria-label={`Bỏ lớp ${c}`}>
                {c}
                <X className="ic ic-xs" aria-hidden />
              </button>
            ))
          ) : (
            <span className="tt-muted">Chưa chọn lớp nào.</span>
          )}
        </div>
        <label className="tt-search">
          <Search className="ic ic-sm" aria-hidden />
          <span className="sr-only">Tìm lớp</span>
          <input className="input" placeholder="Tìm mã lớp, ví dụ SE1903" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <ul className="tt-options" role="listbox" aria-label="Các lớp có thời khoá biểu" aria-multiselectable="true">
          {typed && !known.data?.some((k) => k.classCode === typed) && (
            <li>
              <button type="button" role="option" aria-selected={picked.includes(typed)} onClick={() => toggle(typed)}>
                <b>{typed}</b>
                <small>Thêm lớp này (chưa có lịch nào)</small>
              </button>
            </li>
          )}
          {(known.data ?? []).map((k) => (
            <li key={k.classCode}>
              <button type="button" role="option" aria-selected={picked.includes(k.classCode)} onClick={() => toggle(k.classCode)}>
                <b>{k.classCode}</b>
                <small>{k.subjects.join(', ')}</small>
              </button>
            </li>
          ))}
          {known.isSuccess && !known.data.length && !typed && <li className="tt-muted">Trường của bạn chưa có thời khoá biểu nào.</li>}
        </ul>
      </div>
    </Modal>
  );
}

/** "Xem ngay" and, for leaders and deputies, "Sửa". */
function TaskFooter({ id }: { id: string }) {
  const { data } = useTaskDetail(id);
  const [editing, setEditing] = useState(false);
  if (!data) return null;
  const manage = data.myRole === 'LEADER' || data.myRole === 'DEPUTY';
  if (!data.link && !manage) return null;
  return (
    <>
      <TaskLink link={data.link} className="tt-join" />
      {manage && (
        <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
          <Pencil className="ic ic-sm" />
          Sửa
        </button>
      )}
      {editing && <TaskEditForm open={editing} onClose={() => setEditing(false)} task={data} />}
    </>
  );
}
