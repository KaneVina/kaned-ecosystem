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
    <section
      className="panel dk-panel dk-glance"
      aria-label="Tiến độ bộ đề"
      title="Đã thuộc: câu trả lời đúng ngay lần đầu (đoán hoặc đúng sau khi thử lại chưa tính). Tính cho cả bộ đề, không riêng lượt này."
    >
      <div className="dk-glance-top">
        <Ring value={pct} size={86} tone="violet">
          <b className="dk-glance-pct">
            <CountUp value={Math.round(pct)} />
            <small>%</small>
          </b>
          {/* Kept inside the ring however large the deck: the count on one short line, the words under it. */}
          <span className={cn('dk-glance-cap', `${all.ok}/${all.all}`.length > 7 && 'is-long', `${all.ok}/${all.all}`.length > 9 && 'is-longer')}>
            {all.ok}/{all.all}
          </span>
          <span className="dk-glance-sub">đã thuộc</span>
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

/**
 * An analogue clock of the time now. The second hand sweeps without stopping (a CSS turn started at the right
 * angle), the minute and hour hands move a little every second, so nothing jumps.
 */
function Clock() {
  const [now, setNow] = useState(() => new Date());
  // Where the second hand starts its endless turn: set once, the turn does the rest.
  const [start] = useState(() => {
    const d = new Date();
    return d.getSeconds() + d.getMilliseconds() / 1000;
  });
  useEffect(() => {
    let t = 0;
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
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return (
    <div className="dk-clock" role="timer" aria-label={`Bây giờ là ${now.getHours()} giờ ${now.getMinutes()} phút`} title={`${hh}:${mm}`}>
      <svg viewBox="0 0 100 100" aria-hidden>
        <defs>
          <radialGradient id="dk-clock-face" cx="50%" cy="38%" r="70%">
            <stop offset="0%" className="dk-clock-face-hi" />
            <stop offset="100%" className="dk-clock-face-lo" />
          </radialGradient>
        </defs>
        <circle className="dk-clock-rim" cx="50" cy="50" r="48" />
        <circle cx="50" cy="50" r="45" fill="url(#dk-clock-face)" className="dk-clock-face" />
        {Array.from({ length: 60 }, (_, i) =>
          i % 5 ? (
            <line key={i} className="dk-clock-tick" x1="50" y1="8.5" x2="50" y2="10.5" transform={`rotate(${i * 6} 50 50)`} />
          ) : (
            <line key={i} className={cn('dk-clock-tick is-main', i % 15 === 0 && 'is-quarter')} x1="50" y1="8" x2="50" y2={i % 15 === 0 ? 15 : 13} transform={`rotate(${i * 6} 50 50)`} />
          ),
        )}
        <text className="dk-clock-time" x="50" y="74" textAnchor="middle">
          {hh}:{mm}
        </text>
        <path className="dk-clock-h" d="M48.6 54 L49.3 27 Q50 25.5 50.7 27 L51.4 54 Z" style={{ transform: `rotate(${h * 30}deg)` }} />
        <path className="dk-clock-m" d="M49 55 L49.55 15 Q50 13.6 50.45 15 L51 55 Z" style={{ transform: `rotate(${mi * 6}deg)` }} />
        <g className="dk-clock-s" style={{ ['--from' as string]: `${start * 6}deg` }}>
          <line x1="50" y1="60" x2="50" y2="12" />
          <circle cx="50" cy="60" r="2" />
        </g>
        <circle className="dk-clock-hub" cx="50" cy="50" r="3" />
        <circle className="dk-clock-pin" cx="50" cy="50" r="1.1" />
      </svg>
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
  const H = 50;
  const padX = 8;
  const padY = 5;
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
                <circle className={cn('dk-chart-dot is-seen', at === i && 'is-on')} cx={x(i)} cy={y(r.seenp)} r={at === i ? 2.8 : 1.6} />
                <circle className={cn('dk-chart-dot is-ok', at === i && 'is-on')} cx={x(i)} cy={y(r.okp)} r={at === i ? 2.8 : 1.6} />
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
