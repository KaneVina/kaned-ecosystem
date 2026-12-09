import { useEffect, useMemo, useRef, useState } from 'react';
import type { DeckProgress } from '@kaned/shared';
import { CountUp } from '@/components/ui/CountUp';
import { cn } from '@/lib/cn';
import { fmtInt } from '@/lib/format';
import { countsOf, type DeckModel } from './model';
import { Ring } from './parts';

/**
 * Beside practice, under the question map: how much of the deck is known (ring), the time (clock), how far
 * each chapter has been studied and learnt (two lines), and each chapter's known / to-review bar. It stays
 * faint until pointed at, so the question keeps the attention.
 */
export function StudyStats({ m, state, srs }: { m: DeckModel; state: DeckProgress; srs: boolean }) {
  const all = useMemo(() => countsOf(m, state, srs), [m, state, srs]);
  const rows = useMemo(
    () =>
      m.chapters
        .map((ch) => ({ ch, k: countsOf(m, state, srs, ch.n) }))
        .filter((r) => r.k.all > 0)
        .map((r) => ({
          ...r,
          label: r.ch.pe ? 'PE' : r.ch.n ? `C${r.ch.n}` : '–',
          name: r.ch.pe && r.ch.name === 'PE' ? 'Thi thực hành (PE)' : r.ch.name,
          seenp: (r.k.seen / r.k.all) * 100,
          okp: (r.k.ok / r.k.all) * 100,
          badp: (r.k.bad / r.k.all) * 100,
        })),
    [m, state, srs],
  );
  const pct = all.all ? (all.ok / all.all) * 100 : 0;

  return (
    <section className="panel dk-panel dk-glance" aria-label="Tiến độ bộ đề">
      <div className="dk-glance-top">
        <Ring value={pct} size={112} tone="violet">
          <b className="dk-glance-pct">
            <CountUp value={Math.round(pct)} />
            <small>%</small>
          </b>
          <span className="dk-glance-cap">
            {fmtInt(all.ok)} / {fmtInt(all.all)} câu
          </span>
        </Ring>
        <span className="dk-glance-sep" aria-hidden />
        <Clock />
      </div>

      {rows.length > 1 && <ChapterChart rows={rows} />}

      {rows.length > 0 && (
        <ul className="dk-glance-list">
          {rows.map((r) => (
            <li key={r.ch.n} title={r.name}>
              <div className="dk-glance-name">
                <span className={cn('dk-glance-n', r.ch.pe && 'is-pe')}>{r.label}</span>
                <span className="clamp-1">{r.name}</span>
              </div>
              <div className="dk-bar" role="img" aria-label={`${Math.round(r.okp)}% đã thuộc, ${r.k.bad} câu cần ôn`}>
                <i className="is-ok" style={{ width: `${r.okp}%` }} />
                <i className="is-bad" style={{ width: `${r.badp}%` }} />
              </div>
              <div className="dk-lbar-cap">
                <span>{Math.round(r.okp)}% đã thuộc</span>
                {r.k.bad > 0 && <span className="is-bad">{fmtInt(r.k.bad)} cần ôn</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** An analogue clock of the time now, with the time and day in words beneath. */
function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let t = 0;
    // Tick on the second, not some time after it.
    const tick = () => {
      setNow(new Date());
      t = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
    };
    t = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
    return () => window.clearTimeout(t);
  }, []);
  const s = now.getSeconds();
  const mi = now.getMinutes() + s / 60;
  const h = (now.getHours() % 12) + mi / 60;
  const days = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
  return (
    <div className="dk-clock" role="timer" aria-label={`Bây giờ là ${now.getHours()} giờ ${now.getMinutes()} phút`}>
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle className="dk-clock-face" cx="50" cy="50" r="46" />
        {Array.from({ length: 12 }, (_, i) => (
          <line key={i} className={cn('dk-clock-tick', i % 3 === 0 && 'is-main')} x1="50" y1={i % 3 === 0 ? 9 : 10} x2="50" y2={i % 3 === 0 ? 17 : 14} transform={`rotate(${i * 30} 50 50)`} />
        ))}
        <line className="dk-clock-h" x1="50" y1="50" x2="50" y2="28" style={{ transform: `rotate(${h * 30}deg)` }} />
        <line className="dk-clock-m" x1="50" y1="50" x2="50" y2="17" style={{ transform: `rotate(${mi * 6}deg)` }} />
        <line className="dk-clock-s" x1="50" y1="57" x2="50" y2="13" style={{ transform: `rotate(${s * 6}deg)` }} />
        <circle className="dk-clock-hub" cx="50" cy="50" r="2.6" />
      </svg>
      <b>
        {String(now.getHours()).padStart(2, '0')}:{String(now.getMinutes()).padStart(2, '0')}
      </b>
      <small>
        {days[now.getDay()]}, {now.getDate()}/{now.getMonth() + 1}
      </small>
    </div>
  );
}

type Row = { ch: { n: number }; label: string; name: string; seenp: number; okp: number };

/** Two lines across the chapters: share of questions studied, and share learnt. Pointing at a chapter names it. */
function ChapterChart({ rows }: { rows: Row[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 92;
  const padX = 8;
  const padY = 8;
  const x = (i: number) => padX + (rows.length === 1 ? (w - padX * 2) / 2 : (i * (w - padX * 2)) / (rows.length - 1));
  const y = (v: number) => padY + ((100 - v) / 100) * (H - padY * 2);
  const path = (key: 'seenp' | 'okp') => rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(r[key]).toFixed(1)}`).join(' ');
  const area = `${path('okp')} L${x(rows.length - 1).toFixed(1)} ${H - padY} L${x(0).toFixed(1)} ${H - padY} Z`;
  const cur = at != null ? rows[at] : null;

  return (
    <div className="dk-chart">
      <div className="dk-chart-head">
        {cur ? (
          <span className="dk-chart-now">
            <b>{cur.label}</b> {Math.round(cur.seenp)}% đã học · {Math.round(cur.okp)}% đã thuộc
          </span>
        ) : (
          <span className="dk-chart-legend">
            <span><i className="is-seen" />Đã học</span>
            <span><i className="is-ok" />Đã thuộc</span>
          </span>
        )}
      </div>
      <div className="dk-chart-plot" ref={box} onMouseLeave={() => setAt(null)}>
        {w > 0 && (
          <svg width={w} height={H} role="img" aria-label="Tỉ lệ đã học và đã thuộc theo chương">
            <defs>
              <linearGradient id="dk-chart-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--green)" stopOpacity=".28" />
                <stop offset="100%" stopColor="var(--green)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0, 50, 100].map((v) => (
              <line key={v} className="dk-chart-grid" x1={padX} x2={w - padX} y1={y(v)} y2={y(v)} />
            ))}
            <path d={area} fill="url(#dk-chart-fill)" />
            <path className="dk-chart-line is-seen" d={path('seenp')} />
            <path className="dk-chart-line is-ok" d={path('okp')} />
            {at != null && <line className="dk-chart-cursor" x1={x(at)} x2={x(at)} y1={padY} y2={H - padY} />}
            {rows.map((r, i) => (
              <g key={r.ch.n}>
                <circle className={cn('dk-chart-dot is-seen', at === i && 'is-on')} cx={x(i)} cy={y(r.seenp)} r={at === i ? 3.6 : 2.4} />
                <circle className={cn('dk-chart-dot is-ok', at === i && 'is-on')} cx={x(i)} cy={y(r.okp)} r={at === i ? 3.6 : 2.4} />
                <rect
                  x={x(i) - (w - padX * 2) / Math.max(1, rows.length - 1) / 2}
                  width={(w - padX * 2) / Math.max(1, rows.length - 1)}
                  y={0}
                  height={H}
                  fill="transparent"
                  onMouseEnter={() => setAt(i)}
                />
              </g>
            ))}
          </svg>
        )}
      </div>
      <div className="dk-chart-x" aria-hidden>
        {rows.map((r, i) => {
          // Too many chapters for every label: every other one, plus the one pointed at.
          const crowded = w / rows.length < 28;
          if (crowded && i % 2 && at !== i && i !== rows.length - 1) return null;
          return (
            <span key={r.ch.n} className={cn(at === i && 'is-on')} style={{ left: w ? x(i) : 0 }}>
              {r.label}
            </span>
          );
        })}
      </div>
    </div>
  );
}
