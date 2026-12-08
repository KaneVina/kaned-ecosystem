import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { WEEKDAY_LONG, WEEKDAY_SHORT, addDays, fmtDate, fmtDayMonth, holidayOn, timeState, weekdayIndex, type Holiday, type TimetableSettings } from '@kaned/shared';
import { cn } from '@/lib/cn';
import { ItemCard, ItemChip, itemLabel } from './ItemCard';
import { weekRows, type CalItem } from './model';

type Now = { date: string; min: number };

export function useIsNarrow(query = '(max-width: 719px)') {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setNarrow(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return narrow;
}

const byDay = (items: CalItem[]) => {
  const m = new Map<string, CalItem[]>();
  for (const it of items) m.set(it.date, [...(m.get(it.date) ?? []), it]);
  return m;
};

/**
 * Arrow keys move between days (left/right one day, up/down one week), Home/End to the week's ends,
 * Enter opens the day. Moving past the shown range moves the calendar with it.
 */
function useDayKeys(focusDate: string, setFocusDate: (d: string) => void, onOpenDay: (d: string) => void) {
  const moved = useRef(false);
  const onKeyDown = (e: KeyboardEvent<HTMLElement>, date: string) => {
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key in step) {
      e.preventDefault();
      moved.current = true;
      setFocusDate(addDays(date, step[e.key]));
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      moved.current = true;
      setFocusDate(addDays(date, e.key === 'Home' ? -weekdayIndex(date) : 6 - weekdayIndex(date)));
    } else if (e.key === 'Enter' || e.key === ' ') {
      if ((e.target as HTMLElement).dataset.date !== date) return;
      e.preventDefault();
      onOpenDay(date);
    }
  };
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    document.querySelector<HTMLElement>(`[data-date="${focusDate}"][data-roving]`)?.focus({ preventScroll: false });
  }, [focusDate]);
  return onKeyDown;
}

/* ─────────────────────────────── week (desktop) ─────────────────────────────── */

export function WeekView({
  days,
  items,
  settings,
  now,
  focusDate,
  setFocusDate,
  onOpen,
  onOpenDay,
}: {
  days: string[];
  items: CalItem[];
  settings: TimetableSettings;
  now: Now;
  focusDate: string;
  setFocusDate: (d: string) => void;
  onOpen: (it: CalItem) => void;
  onOpenDay: (d: string) => void;
}) {
  const { rows, rowOf } = useMemo(() => weekRows(items, settings), [items, settings]);
  const taskByDay = useMemo(() => byDay(items.filter((it) => it.kind === 'task')), [items]);
  const cells = useMemo(() => {
    const m = new Map<string, CalItem[]>();
    for (const it of items) {
      if (it.kind === 'task') continue;
      const k = `${rowOf(it)}|${it.date}`;
      m.set(k, [...(m.get(k) ?? []), it]);
    }
    return m;
  }, [items, rowOf]);
  const onKey = useDayKeys(focusDate, setFocusDate, onOpenDay);
  const nextOne = useMemo(() => nextKey(items, now), [items, now]);
  const todayIn = days.includes(now.date);
  // "Bây giờ" marks the row of what runs now today, or else the slot the clock is in.
  const nowRows = useMemo(() => {
    if (!todayIn) return new Set<string>();
    const live = items.filter((it) => it.date === now.date && now.min >= it.start && now.min < it.end).map(rowOf);
    if (live.length) return new Set(live);
    const slot = rows.find((r) => r.slot !== null && now.min >= r.start && now.min < r.end);
    return new Set(slot ? [slot.key] : []);
  }, [items, rows, rowOf, now, todayIn]);
  return (
    <div className="tt-week" role="table" aria-label={`Lịch tuần ${fmtDayMonth(days[0])} – ${fmtDayMonth(days[6])}`} aria-rowcount={rows.length + 1}>
      <div className="tt-week-row tt-week-head" role="row">
        <div className="tt-week-corner" role="columnheader">
          <span className="sr-only">Giờ</span>
        </div>
        {days.map((d) => (
          <div key={d} role="columnheader" className={cn('tt-dayhead', d === now.date && 'is-today', d < now.date && 'is-past', holidayOn(d, settings.holidays) && 'is-holiday')}>
            <button
              type="button"
              data-date={d}
              data-roving=""
              tabIndex={d === focusDate ? 0 : -1}
              onKeyDown={(e) => onKey(e, d)}
              onClick={() => onOpenDay(d)}
              onFocus={() => d !== focusDate && setFocusDate(d)}
              aria-label={`${WEEKDAY_LONG[weekdayIndex(d)]} ${fmtDayMonth(d)}${d === now.date ? ', hôm nay' : ''}${holidayOn(d, settings.holidays) ? `, nghỉ lễ ${holidayOn(d, settings.holidays)!.name}` : ''}`}
            >
              <span className="tt-dayhead-wd">{WEEKDAY_SHORT[weekdayIndex(d)]}</span>
              <span className="tt-dayhead-d">{fmtDayMonth(d)}</span>
              {holidayOn(d, settings.holidays) && (
                <span className="tt-holiday-tag" title={holidayOn(d, settings.holidays)!.name}>
                  {holidayOn(d, settings.holidays)!.name}
                </span>
              )}
            </button>
          </div>
        ))}
      </div>
      {taskByDay.size > 0 && (
        <div className="tt-week-row is-tasks" role="row">
          <div className="tt-rowhead" role="rowheader">
            <b>Nhiệm vụ</b>
          </div>
          {days.map((d) => (
            <div key={d} role="cell" className={cn('tt-cell is-taskcell', d === now.date && 'is-today', holidayOn(d, settings.holidays) && 'is-holiday')}>
              {(() => {
                const list = taskByDay.get(d) ?? [];
                const shown = list.length > 3 ? list.slice(0, 2) : list;
                return (
                  <>
                    {shown.map((it) => (
                      <ItemCard key={it.id} it={it} now={now} onOpen={onOpen} />
                    ))}
                    {list.length > shown.length && (
                      <button type="button" className="tt-more" onClick={() => onOpenDay(d)}>
                        +{list.length - shown.length} nhiệm vụ nữa
                      </button>
                    )}
                  </>
                );
              })()}
            </div>
          ))}
        </div>
      )}
      {rows.map((r) => {
        const nowRow = nowRows.has(r.key);
        return (
          <div key={r.key} className={cn('tt-week-row', nowRow && 'is-now-row')} role="row">
            <div className="tt-rowhead" role="rowheader" title={r.sub ?? undefined}>
              <b>{r.label}</b>
              {nowRow && <span className="tt-now-pill">Bây giờ</span>}
            </div>
            {days.map((d) => {
              const list = cells.get(`${r.key}|${d}`) ?? [];
              return (
                <div key={d} role="cell" className={cn('tt-cell', d === now.date && 'is-today', nowRow && d === now.date && 'is-now', holidayOn(d, settings.holidays) && 'is-holiday')}>
                  {list.length === 0 ? (
                    <span className="tt-empty-dash" aria-label="Trống">
                      –
                    </span>
                  ) : (
                    list.map((it) => <ItemCard key={`${it.kind}-${it.id}`} it={it} now={now} onOpen={onOpen} dense={list.length > 1} next={`${it.kind}-${it.id}` === nextOne} />)
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

/* ─────────────────────────────── month ─────────────────────────────── */

export function MonthView({
  days,
  month,
  items,
  now,
  focusDate,
  setFocusDate,
  onOpen,
  onOpenDay,
  compact,
  holidays,
}: {
  holidays?: Holiday[];
  days: string[];
  month: string;
  items: CalItem[];
  now: Now;
  focusDate: string;
  setFocusDate: (d: string) => void;
  onOpen: (it: CalItem) => void;
  onOpenDay: (d: string) => void;
  compact?: boolean;
}) {
  const map = useMemo(() => byDay(items), [items]);
  const onKey = useDayKeys(focusDate, setFocusDate, onOpenDay);
  const weeks: string[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  const MAX = 3;
  return (
    <div className={cn('tt-month', compact && 'is-compact')} role="grid" aria-label="Lịch tháng">
      <div className="tt-month-head" role="row">
        {WEEKDAY_SHORT.map((w, i) => (
          <div key={w} role="columnheader" className={cn(i >= 5 && 'is-weekend')}>
            <abbr title={WEEKDAY_LONG[i]}>{w}</abbr>
          </div>
        ))}
      </div>
      {weeks.map((w) => (
        <div key={w[0]} className="tt-month-row" role="row">
          {w.map((d) => {
            const list = map.get(d) ?? [];
            const out = d.slice(0, 7) !== month;
            const label = `${WEEKDAY_LONG[weekdayIndex(d)]} ${fmtDayMonth(d)}${d === now.date ? ', hôm nay' : ''}, ${list.length ? `${list.length} lịch` : 'không có lịch'}`;
            if (compact)
              return (
                <button
                  key={d}
                  type="button"
                  role="gridcell"
                  data-date={d}
                  data-roving=""
                  tabIndex={d === focusDate ? 0 : -1}
                  aria-selected={d === focusDate}
                  aria-label={label}
                  className={cn('tt-mday', out && 'is-out', d === now.date && 'is-today', d === focusDate && 'is-selected', d < now.date && 'is-past', holidayOn(d, holidays) && 'is-holiday')}
                  title={holidayOn(d, holidays)?.name}
                  onKeyDown={(e) => onKey(e, d)}
                  onClick={() => setFocusDate(d)}
                >
                  <span className="tt-mday-n">{Number(d.slice(8))}</span>
                  <span className="tt-mday-dots" aria-hidden>
                    {list.slice(0, 4).map((it) => (
                      <i key={`${it.kind}-${it.id}`} className={cn(`is-${it.kind}`)} style={{ '--h': it.hue } as React.CSSProperties} />
                    ))}
                  </span>
                </button>
              );
            return (
              <div key={d} role="gridcell" aria-label={label} className={cn('tt-mcell', out && 'is-out', d === now.date && 'is-today', d < now.date && 'is-past')}>
                <button type="button" className="tt-mcell-n" data-date={d} data-roving="" tabIndex={d === focusDate ? 0 : -1} onKeyDown={(e) => onKey(e, d)} onClick={() => onOpenDay(d)} onFocus={() => d !== focusDate && setFocusDate(d)} aria-label={label}>
                  {Number(d.slice(8))}
                </button>
                <div className="tt-mcell-list">
                  {list.slice(0, list.length > MAX ? MAX - 1 : MAX).map((it) => (
                    <ItemChip key={`${it.kind}-${it.id}`} it={it} now={now} onOpen={onOpen} />
                  ))}
                  {list.length > MAX && (
                    <button type="button" className="tt-more" onClick={() => onOpenDay(d)}>
                      +{list.length - MAX + 1} nữa
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/* ─────────────────────────────── phones ─────────────────────────────── */

/** A strip of the week's days with markers, and the chosen day's list under it. */
export function DayStrip({ days, items, now, focusDate, setFocusDate, onOpenDay, holidays }: { days: string[]; items: CalItem[]; now: Now; focusDate: string; setFocusDate: (d: string) => void; onOpenDay: (d: string) => void; holidays?: Holiday[] }) {
  const map = useMemo(() => byDay(items), [items]);
  const onKey = useDayKeys(focusDate, setFocusDate, onOpenDay);
  return (
    <div className="tt-strip" role="tablist" aria-label="Các ngày trong tuần">
      {days.map((d) => {
        const list = map.get(d) ?? [];
        return (
          <button
            key={d}
            type="button"
            role="tab"
            data-date={d}
            data-roving=""
            aria-selected={d === focusDate}
            tabIndex={d === focusDate ? 0 : -1}
            className={cn('tt-strip-day', d === now.date && 'is-today', d === focusDate && 'is-selected', d < now.date && 'is-past', holidayOn(d, holidays) && 'is-holiday')}
            onClick={() => setFocusDate(d)}
            onKeyDown={(e) => onKey(e, d)}
            aria-label={`${WEEKDAY_LONG[weekdayIndex(d)]} ${fmtDayMonth(d)}${d === now.date ? ', hôm nay' : ''}, ${list.length ? `${list.length} lịch` : 'không có lịch'}`}
          >
            <span className="tt-strip-wd">{WEEKDAY_SHORT[weekdayIndex(d)]}</span>
            <span className="tt-strip-n">{Number(d.slice(8))}</span>
            <span className="tt-mday-dots" aria-hidden>
              {list.slice(0, 3).map((it) => (
                <i key={`${it.kind}-${it.id}`} className={`is-${it.kind}`} style={{ '--h': it.hue } as React.CSSProperties} />
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** The chosen day's sessions as a list (phones), with the one running now first in view. */
export function Agenda({ date, items, now, onOpen, holidays }: { date: string; items: CalItem[]; now: Now; onOpen: (it: CalItem) => void; holidays?: Holiday[] }) {
  const list = items.filter((it) => it.date === date);
  const off = holidayOn(date, holidays);
  const nextOne = nextKey(items, now);
  return (
    <section className="tt-agenda-wrap" aria-label={`Lịch ${WEEKDAY_LONG[weekdayIndex(date)]} ${fmtDayMonth(date)}`}>
      <h3 className="tt-agenda-title">
        {WEEKDAY_LONG[weekdayIndex(date)]}, {fmtDayMonth(date)}
        {date === now.date && <span className="tt-today-pill">Hôm nay</span>}
      </h3>
      {off && <HolidayNote h={off} />}
      {list.length ? (
        <div className="tt-agenda">
          {list.map((it) => (
            <ItemCard key={`${it.kind}-${it.id}`} it={it} now={now} onOpen={onOpen} next={`${it.kind}-${it.id}` === nextOne} />
          ))}
        </div>
      ) : (
        <p className="tt-agenda-empty">Không có lịch trong ngày này.</p>
      )}
    </section>
  );
}

/** The first class or exam still to come (not running now): the one the grid marks "Tiếp theo". */
export function nextKey(items: CalItem[], now: Now): string | null {
  const it = items.find((x) => x.kind !== 'task' && (x.date > now.date || (x.date === now.date && x.start > now.min)));
  return it ? `${it.kind}-${it.id}` : null;
}

/** For the live region: what is running now or next today. */
export function nowSummary(items: CalItem[], now: Now) {
  const today = items.filter((it) => it.date === now.date);
  const live = today.find((it) => timeState(it.date, it.start, it.end, now).live);
  if (live) return `Đang diễn ra: ${itemLabel(live, now)}`;
  const next = today.find((it) => it.start > now.min);
  return next ? `Tiếp theo hôm nay: ${itemLabel(next, now)}` : '';
}

/** "Nghỉ lễ · Tết Âm lịch · 01/02 – 13/02" for a day the school is off. */
export function HolidayNote({ h }: { h: Holiday }) {
  return (
    <p className="tt-holiday-note">
      <b>Nghỉ lễ</b> {h.name}
      <small>{h.from === h.to ? fmtDate(h.from) : `${fmtDate(h.from)} – ${fmtDate(h.to)}`}</small>
    </p>
  );
}
