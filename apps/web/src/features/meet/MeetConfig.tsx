import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, CalendarRange, ChevronLeft, ChevronRight, Eraser, Lock, MapPin, Plus, RotateCcw } from 'lucide-react';
import { MEET_MAX_DAYS, MEET_WEEKDAYS, cleanSlots, dayLabel, fmtDur, fmtMin, gridRows, sortDays, type MeetDay, type VoteMeetConfig } from '@kaned/shared';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { cn } from '@/lib/cn';
import { useToast } from '@/providers/ToastProvider';
import { TIME_OPTIONS, colsOf, has, setCells, sizeOf, toMap, toSlots } from './model';
import { TimeGrid, type PaintTool } from './TimeGrid';
import './meet.css';
import { Picker } from '@/components/ui/Picker';

const DURATIONS = [30, 45, 60, 90, 120, 180];
const PLACES = ['Google Meet', 'Microsoft Teams', 'Discord', 'Thư viện', 'Phòng tự học'];

interface Draft {
  location: string;
  mode: 'WEEKLY' | 'DATES';
  weekdays: string[];
  dates: string[];
  start: number;
  end: number;
  custom: Record<string, { start: number; end: number }>;
  slotMin: 15 | 30 | 60;
  durationMin: number;
  blocked: Record<string, number[]>;
  blockedLabel: string;
}

export const freshMeetConfig = (): VoteMeetConfig => ({
  mode: 'WEEKLY',
  days: ['mon', 'tue', 'wed', 'thu', 'fri'].map((key) => ({ key, start: 18 * 60, end: 22 * 60 })),
  slotMin: 30,
  durationMin: 60,
  blocked: {},
  blockedLabel: 'Lịch học',
  location: '',
});

const fromConfig = (e: VoteMeetConfig): Draft => {
  const keys = e.days.map((d) => d.key);
  const start = e.days.length ? Math.min(...e.days.map((d) => d.start)) : 18 * 60;
  const end = e.days.length ? Math.max(...e.days.map((d) => d.end)) : 22 * 60;
  const custom: Draft['custom'] = {};
  for (const d of e.days) if (d.start !== start || d.end !== end) custom[d.key] = { start: d.start, end: d.end };
  return {
    location: e.location ?? '',
    mode: e.mode,
    weekdays: e.mode === 'WEEKLY' ? keys : ['mon', 'tue', 'wed', 'thu', 'fri'],
    dates: e.mode === 'DATES' ? keys : [],
    start,
    end,
    custom,
    slotMin: e.slotMin as Draft['slotMin'],
    durationMin: e.durationMin,
    blocked: e.blocked ?? {},
    blockedLabel: e.blockedLabel ?? 'Lịch học',
  };
};

const todayIso = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

/**
 * The "Chọn thời gian họp" question's grid: days (a usual week or dates), hours, cell size, meeting length and
 * the times nobody can meet. Same controls as the old "Hẹn họp nhóm" page. `locked`: votes exist, only the
 * place and the label may change.
 */
export function MeetConfigEditor({ value, onChange, locked = false, idPrefix }: { value: VoteMeetConfig; onChange: (v: VoteMeetConfig) => void; locked?: boolean; idPrefix: string }) {
  const toast = useToast();
  const [d, setD] = useState<Draft>(() => fromConfig(value));
  const [tool, setTool] = useState<PaintTool>('blocked');
  const [quick, setQuick] = useState({ start: 7 * 60 + 30, end: 9 * 60 + 50, days: [] as string[] });
  const [month, setMonth] = useState(() => (value.mode === 'DATES' && value.days[0] ? value.days[0].key.slice(0, 7) : todayIso().slice(0, 7)));
  const patch = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const keys = d.mode === 'WEEKLY' ? MEET_WEEKDAYS.map((w) => w.key).filter((k) => d.weekdays.includes(k)) : [...d.dates].sort();
  const days: MeetDay[] = useMemo(
    () => sortDays(keys.map((k) => ({ key: k, start: d.custom[k]?.start ?? d.start, end: d.custom[k]?.end ?? d.end }))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [keys.join(','), d.start, d.end, d.custom],
  );
  const snap = (m: number) => Math.round(m / d.slotMin) * d.slotMin;
  const valid = days.filter((x) => x.end > x.start);
  const blocked = useMemo(() => cleanSlots(d.blocked, valid, d.slotMin), [d.blocked, valid, d.slotMin]);
  const blockedMap = useMemo(() => toMap(blocked), [blocked]);
  const blockedCount = sizeOf(blockedMap);
  const cols = colsOf(valid);
  const rows = gridRows(valid, d.slotMin);

  useEffect(() => {
    onChange({ mode: d.mode, days, slotMin: d.slotMin, durationMin: d.durationMin, blocked, blockedLabel: d.blockedLabel, location: d.location });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, days, blocked]);

  const toggleDay = (k: string) => patch({ weekdays: d.weekdays.includes(k) ? d.weekdays.filter((x) => x !== k) : [...d.weekdays, k] });
  const toggleDate = (k: string) => {
    if (d.dates.includes(k)) patch({ dates: d.dates.filter((x) => x !== k) });
    else if (d.dates.length < MEET_MAX_DAYS) patch({ dates: [...d.dates, k] });
    else toast.info(`Tối đa ${MEET_MAX_DAYS} ngày`);
  };
  const setDayTime = (k: string, which: 'start' | 'end', v: number) => {
    const cur = d.custom[k] ?? { start: d.start, end: d.end };
    patch({ custom: { ...d.custom, [k]: { ...cur, [which]: v } } });
  };
  const paintBlocked = (cells: Array<[string, number]>, to: string | null) => patch({ blocked: toSlots(setCells(blockedMap, cells, to === 'blocked')) });
  const addQuick = () => {
    const target = quick.days.length ? quick.days : keys;
    const cells: Array<[string, number]> = [];
    for (const k of target) for (let m = snap(quick.start); m < quick.end; m += d.slotMin) cells.push([k, m]);
    patch({ blocked: toSlots(setCells(blockedMap, cells, true)) });
  };

  return (
    <div className="mt-cfg">
      <Field label="Địa điểm / hình thức">
        <Input icon={<MapPin className="ic" />} value={d.location} onChange={(e) => patch({ location: e.target.value })} maxLength={200} placeholder="Google Meet, phòng tự học…" />
      </Field>
      <div className="mt-chips">
        {PLACES.map((x) => (
          <button key={x} type="button" className={cn('mt-chip', d.location === x && 'is-on')} onClick={() => patch({ location: d.location === x ? '' : x })}>
            {x}
          </button>
        ))}
      </div>
      {locked && <p className="mt-sub">Đã có người bình chọn nên ngày, giờ và độ dài ô không đổi được nữa.</p>}
      <fieldset disabled={locked} className="mt-fieldset">
        <h4 className="mt-cfg-h">Ngày có thể họp</h4>
        <div className="mt-seg" role="tablist">
          <button type="button" role="tab" aria-selected={d.mode === 'WEEKLY'} className={cn(d.mode === 'WEEKLY' && 'is-on')} onClick={() => patch({ mode: 'WEEKLY' })}>
            <CalendarRange className="ic ic-sm" /> Ngày trong tuần
          </button>
          <button type="button" role="tab" aria-selected={d.mode === 'DATES'} className={cn(d.mode === 'DATES' && 'is-on')} onClick={() => patch({ mode: 'DATES' })}>
            <CalendarDays className="ic ic-sm" /> Ngày cụ thể
          </button>
        </div>
        {d.mode === 'WEEKLY' ? (
          <>
            <div className="mt-week" role="group" aria-label="Chọn thứ">
              {MEET_WEEKDAYS.map((w) => (
                <button key={w.key} type="button" aria-pressed={d.weekdays.includes(w.key)} className={cn('mt-wd', d.weekdays.includes(w.key) && 'is-on')} onClick={() => toggleDay(w.key)}>
                  <b>{w.short}</b>
                  <small>{w.long.replace('Thứ ', '')}</small>
                </button>
              ))}
            </div>
            <div className="mt-presets">
              <button type="button" onClick={() => patch({ weekdays: ['mon', 'tue', 'wed', 'thu', 'fri'] })}>T2 – T6</button>
              <button type="button" onClick={() => patch({ weekdays: ['sat', 'sun'] })}>Cuối tuần</button>
              <button type="button" onClick={() => patch({ weekdays: MEET_WEEKDAYS.map((w) => w.key) })}>Cả tuần</button>
            </div>
          </>
        ) : (
          <MiniCalendar month={month} setMonth={setMonth} picked={d.dates} onToggle={toggleDate} />
        )}

        <h4 className="mt-cfg-h">Khung giờ trong ngày</h4>
        <div className="mt-time-row">
          <Field label="Từ">
            <TimeSelect id={`${idPrefix}-from`} value={d.start} step={d.slotMin} onChange={(v) => patch({ start: v })} />
          </Field>
          <span className="mt-dash">–</span>
          <Field label="Đến">
            <TimeSelect id={`${idPrefix}-to`} value={d.end} step={d.slotMin} onChange={(v) => patch({ end: v })} min={d.start + d.slotMin} />
          </Field>
          <Field label="Độ dài mỗi ô">
            <div className="mt-seg is-sm">
              {([15, 30, 60] as const).map((s) => (
                <button key={s} type="button" className={cn(d.slotMin === s && 'is-on')} onClick={() => patch({ slotMin: s, start: Math.round(d.start / s) * s, end: Math.round(d.end / s) * s, durationMin: Math.max(s, Math.round(d.durationMin / s) * s), custom: {} })}>
                  {s}′
                </button>
              ))}
            </div>
          </Field>
        </div>
        {days.length > 0 && (
          <details className="mt-perday" open={Object.keys(d.custom).length > 0}>
            <summary>
              Mỗi ngày một khung giờ khác {Object.keys(d.custom).length > 0 && <small>{Object.keys(d.custom).length} ngày đặt riêng</small>}
            </summary>
            <ul>
              {days.map((x) => {
                const l = dayLabel(x.key);
                const own = Boolean(d.custom[x.key]);
                return (
                  <li key={x.key} className={cn(own && 'is-own', x.end <= x.start && 'is-bad')}>
                    <span className="mt-perday-day">
                      <b>{l.short}</b>
                      {l.date ?? l.long}
                    </span>
                    <TimeSelect value={x.start} step={d.slotMin} onChange={(v) => setDayTime(x.key, 'start', v)} />
                    <span className="mt-dash">–</span>
                    <TimeSelect value={x.end} step={d.slotMin} onChange={(v) => setDayTime(x.key, 'end', v)} />
                    {own && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm btn-icon"
                        title="Dùng khung chung"
                        aria-label="Dùng khung chung"
                        onClick={() => {
                          const c = { ...d.custom };
                          delete c[x.key];
                          patch({ custom: c });
                        }}
                      >
                        <RotateCcw className="ic ic-sm" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </details>
        )}
        <Field label="Cuộc họp kéo dài">
          <div className="mt-chips">
            {DURATIONS.filter((m) => m % d.slotMin === 0).map((m) => (
              <button key={m} type="button" className={cn('mt-chip', d.durationMin === m && 'is-on')} onClick={() => patch({ durationMin: m })}>
                {fmtDur(m)}
              </button>
            ))}
          </div>
        </Field>

        <h4 className="mt-cfg-h">Giờ tuyệt đối không họp được</h4>
        <p className="mt-sub">Đánh dấu giờ cả nhóm có lịch học. Các ô này bị khoá và không được đề xuất.</p>
        <div className="mt-quick">
          <Field label="Nhãn">
            <Input value={d.blockedLabel} onChange={(e) => patch({ blockedLabel: e.target.value })} maxLength={60} placeholder="Lịch học" />
          </Field>
          <Field label="Từ">
            <TimeSelect value={quick.start} step={5} onChange={(v) => setQuick((q) => ({ ...q, start: v }))} />
          </Field>
          <Field label="Đến">
            <TimeSelect value={quick.end} step={5} onChange={(v) => setQuick((q) => ({ ...q, end: v }))} />
          </Field>
          <div className="mt-quick-days">
            {keys.map((k) => (
              <button key={k} type="button" className={cn('mt-chip is-sm', quick.days.includes(k) && 'is-on')} onClick={() => setQuick((q) => ({ ...q, days: q.days.includes(k) ? q.days.filter((x) => x !== k) : [...q.days, k] }))}>
                {dayLabel(k).short}
                {dayLabel(k).date ? ` ${dayLabel(k).date}` : ''}
              </button>
            ))}
          </div>
          <Button size="sm" variant="secondary" icon={<Plus className="ic ic-sm" />} onClick={addQuick} disabled={!keys.length || quick.end <= quick.start}>
            Chặn {quick.days.length ? `${quick.days.length} ngày` : 'mọi ngày'}
          </Button>
        </div>
        {cols.length > 0 ? (
          <>
            <div className="mt-tools">
              <div className="mt-seg is-sm">
                <button type="button" className={cn(tool === 'blocked' && 'is-on')} onClick={() => setTool('blocked')}>
                  <Lock className="ic ic-sm" /> Tô giờ bận
                </button>
                <button type="button" className={cn(tool === 'erase' && 'is-on')} onClick={() => setTool('erase')}>
                  <Eraser className="ic ic-sm" /> Xoá
                </button>
              </div>
              <span className="mt-tools-info">{blockedCount ? `${blockedCount} ô · ${fmtDur(blockedCount * d.slotMin)}` : 'Kéo để tô · Shift + click ô cuối để tô cả vùng'}</span>
              {blockedCount > 0 && (
                <button type="button" className="mt-textbtn" onClick={() => patch({ blocked: {} })}>
                  Xoá hết
                </button>
              )}
            </div>
            <div className="mt-gridwrap">
              <TimeGrid label="Giờ không thể họp" variant="paint" readOnly={locked} cols={cols} rows={rows} slotMin={d.slotMin} tool={tool} stateOf={(day, m) => (has(blockedMap, day, m) ? 'blocked' : null)} onPaint={paintBlocked} />
            </div>
          </>
        ) : (
          <p className="mt-empty-note">Chọn ngày và khung giờ ở trên để hiện lưới.</p>
        )}
      </fieldset>
    </div>
  );
}

function TimeSelect({ value, step, onChange, min = 0, id }: { value: number; step: number; onChange: (v: number) => void; min?: number; id?: string }) {
  const opts = TIME_OPTIONS(step).filter((m) => m >= min || m === value);
  return (
    <Picker id={id} className="input mt-time" value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {opts.map((m) => <option key={m} value={m}>{m === 1440 ? '24:00' : fmtMin(m)}</option>)}
    </Picker>
  );
}

/** A month to tick dates on (up to MEET_MAX_DAYS), past days disabled. */
function MiniCalendar({ month, setMonth, picked, onToggle }: { month: string; setMonth: (m: string) => void; picked: string[]; onToggle: (d: string) => void }) {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const today = todayIso();
  const go = (delta: number) => {
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    setMonth(d.toISOString().slice(0, 7));
  };
  const cells: Array<string | null> = [...Array(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
  return (
    <div className="mt-cal">
      <div className="mt-cal-head">
        <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => go(-1)} disabled={month <= today.slice(0, 7)} aria-label="Tháng trước"><ChevronLeft className="ic ic-sm" /></button>
        <b>Tháng {m}, {y}</b>
        <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => go(1)} aria-label="Tháng sau"><ChevronRight className="ic ic-sm" /></button>
      </div>
      <div className="mt-cal-grid">
        {MEET_WEEKDAYS.map((w) => <span key={w.key} className="mt-cal-wd">{w.short}</span>)}
        {cells.map((c, i) =>
          c ? (
            <button key={c} type="button" disabled={c < today} aria-pressed={picked.includes(c)} className={cn('mt-cal-d', picked.includes(c) && 'is-on', c === today && 'is-today')} onClick={() => onToggle(c)}>
              {Number(c.slice(8))}
            </button>
          ) : (
            <span key={`e${i}`} />
          ),
        )}
      </div>
      <p className="mt-cal-foot">{picked.length ? `Đã chọn ${picked.length} ngày` : 'Chạm vào các ngày có thể họp'}{picked.length >= MEET_MAX_DAYS ? ` (tối đa ${MEET_MAX_DAYS})` : ''}</p>
    </div>
  );
}
