import { useEffect, useMemo, useState } from 'react';
import { fmtToday } from '@/lib/format';
import { cn } from '@/lib/cn';
import './sky.css';

function useNow(ms: number) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // Line ticks up with the wall clock rather than drifting from mount time.
    let id: number;
    const tick = () => {
      setNow(new Date());
      id = window.setTimeout(tick, ms - (Date.now() % ms) + 5);
    };
    id = window.setTimeout(tick, ms - (Date.now() % ms) + 5);
    return () => window.clearTimeout(id);
  }, [ms]);
  return now;
}

const two = (n: number) => String(n).padStart(2, '0');

/** Today's date with a live clock and a small waving flag. */
export function DateClock() {
  const now = useNow(1000);
  return (
    <p className="dash-date">
      <VnFlag />
      <span>{fmtToday(now)}</span>
      <span className="dash-clock" aria-hidden>
        {two(now.getHours())}:{two(now.getMinutes())}
        <span className="dash-sec">:{two(now.getSeconds())}</span>
      </span>
    </p>
  );
}

function starPoints(cx: number, cy: number, R: number, r: number) {
  return Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 ? r : R;
    return `${(cx + d * Math.cos(a)).toFixed(2)},${(cy + d * Math.sin(a)).toFixed(2)}`;
  }).join(' ');
}

const FLAG_A = 'M3 1.5C10 0 14 3 21 1.5S30 0.3 33 1.7L33 19.7C30 18.5 28 20.9 21 19.5S10 18 3 19.5Z';
const FLAG_B = 'M3 1.5C10 3 14 0 21 1.5S30 2.7 33 1.3L33 19.3C30 20.7 28 18.1 21 19.5S10 21 3 19.5Z';

function VnFlag() {
  const star = useMemo(() => starPoints(17.5, 10.5, 5.4, 2.15), []);
  return (
    <svg className="vn-flag" viewBox="0 0 34 26" role="img" aria-label="Cờ Việt Nam">
      <defs>
        <linearGradient id="vnf-sheen" x1="0" x2="1" spreadMethod="repeat" gradientUnits="objectBoundingBox">
          <stop offset="0" stopColor="#000" stopOpacity=".14" />
          <stop offset=".5" stopColor="#fff" stopOpacity=".16" />
          <stop offset="1" stopColor="#000" stopOpacity=".14" />
          <animateTransform attributeName="gradientTransform" type="translate" values="0 0;-1 0" dur="2.4s" repeatCount="indefinite" />
        </linearGradient>
      </defs>
      <rect x="0.6" y="0.5" width="1.6" height="25" rx=".8" fill="#98A2B3" />
      <circle cx="1.4" cy="1" r="1.3" fill="#F2B13B" />
      <path d={FLAG_A} fill="#DA251D">
        <animate attributeName="d" values={`${FLAG_A};${FLAG_B};${FLAG_A}`} dur="2.4s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1" />
      </path>
      <polygon points={star} fill="#FFDD00">
        <animateTransform attributeName="transform" type="translate" values="0 0;0 .5;0 0" dur="2.4s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1" />
      </polygon>
      <path d={FLAG_A} fill="url(#vnf-sheen)">
        <animate attributeName="d" values={`${FLAG_A};${FLAG_B};${FLAG_A}`} dur="2.4s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1" />
      </path>
    </svg>
  );
}

/* ── Sky ─────────────────────────────────────────────────────────── */

type Phase = 'dawn' | 'day' | 'dusk' | 'night';
type Weather = 'clear' | 'rain' | 'rainbow';

function rand(seed: number) {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const SLOT = 20; // minutes
const rainy = (slot: number) => rand(slot * 7919) < 0.1;

/** Every 20 minutes the sky may change: now and then a shower, often followed by a rainbow. */
function weatherAt(d: Date, h: number): Weather {
  const slot = Math.floor(d.getTime() / 60_000 / SLOT);
  const daylight = h >= 7 && h < 17;
  if (rainy(slot)) return 'rain';
  if (daylight && (rainy(slot - 1) || rand(slot * 104729) > 0.94)) return 'rainbow';
  return 'clear';
}

function phaseOf(h: number): Phase {
  if (h >= 5 && h < 7.5) return 'dawn';
  if (h >= 7.5 && h < 16.5) return 'day';
  if (h >= 16.5 && h < 18.75) return 'dusk';
  return 'night';
}

function starLevel(h: number) {
  if (h >= 22 || h < 4) return 1;
  if (h >= 19) return 0.55;
  if (h >= 18.5) return 0.25;
  if (h < 5.5) return 0.4;
  return 0;
}

/** `?sky=21.5` or `?sky=8,rain` previews another hour or weather. */
function override(): { h?: number; w?: Weather } {
  const v = new URLSearchParams(window.location.search).get('sky');
  if (!v) return {};
  const [hs, ws] = v.split(',');
  const h = Number(hs);
  return { h: Number.isFinite(h) ? ((h % 24) + 24) % 24 : undefined, w: ws === 'rain' || ws === 'rainbow' || ws === 'clear' ? ws : undefined };
}

// Fixed star field (x%, y%, size px, twinkle delay s), denser to the right.
const STARS = Array.from({ length: 26 }, (_, i) => ({
  x: 38 + rand(i * 31 + 1) * 60,
  y: 6 + rand(i * 17 + 3) * 58,
  s: 3 + Math.round(rand(i * 13 + 5) * 5),
  d: +(rand(i * 7 + 2) * 4).toFixed(2),
  warm: rand(i * 5 + 9) > 0.7,
  faint: i % 3 === 0,
}));

const DROPS = Array.from({ length: 36 }, (_, i) => ({
  x: rand(i * 11 + 4) * 100,
  d: +(rand(i * 3 + 8) * 1.2).toFixed(2),
  l: 14 + Math.round(rand(i * 19 + 6) * 10),
}));

export function SkyScene() {
  const now = useNow(30_000);
  const o = useMemo(override, []);
  const h = o.h ?? now.getHours() + now.getMinutes() / 60;
  const phase = phaseOf(h);
  const weather = o.w ?? weatherAt(now, h);

  const sunT = (h - 5.5) / 13; // 5:30 → 18:30
  const sunUp = sunT >= -0.02 && sunT <= 1.02;
  const moonH = h >= 18 ? h - 18 : h + 6; // 18:00 → 06:00
  const moonT = moonH / 12;
  const moonUp = moonT >= 0 && moonT <= 1;
  const arc = (t: number) => ({ x: 62 + 34 * t, lift: Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, t)))) });
  const sun = arc(sunT);
  const moon = arc(moonT);
  const stars = starLevel(h);

  return (
    <div
      className={cn('sky', `is-${phase}`, `w-${weather}`, sunUp && 'sun-up', moonUp && 'moon-up')}
      style={{
        ['--sx' as string]: sun.x,
        ['--sl' as string]: sun.lift,
        ['--mx' as string]: moon.x,
        ['--ml' as string]: moon.lift,
        ['--stars' as string]: stars,
      }}
      aria-hidden
    >
      {(['dawn', 'day', 'dusk', 'night'] as const).map((p) => (
        <div key={p} className={cn('sky-tint', `t-${p}`, phase === p && 'is-on')} />
      ))}
      <div className="sky-stars">
        {STARS.map((s, i) => (
          <i
            key={i}
            className={cn(s.warm && 'is-warm', s.faint && 'is-faint')}
            style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s * 2, height: s.s * 2, animationDelay: `${s.d}s` }}
          />
        ))}
        <span className="sky-shoot" />
      </div>

      <svg className="sky-rainbow" viewBox="0 0 200 100" preserveAspectRatio="xMidYMax meet">
        {['#F97066', '#FDB022', '#FDE272', '#47CD89', '#53B1FD', '#9E77ED'].map((c, i) => (
          <path key={c} d={`M${12 + i * 6} 100A${88 - i * 6} ${88 - i * 6} 0 0 1 ${188 - i * 6} 100`} stroke={c} strokeWidth="5.5" fill="none" pathLength={100} />
        ))}
      </svg>

      <div className="sky-arc">
        <div className="sky-haze" />
        <div className="sky-sun">
          <span className="sky-rays" />
          <span className="sky-core" />
        </div>
        <div className="sky-moon">
          <span className="sky-moon-body" />
        </div>
      </div>

      <div className="sky-clouds">
        <Cloud className="c1" />
        <Cloud className="c2" />
        <Cloud className="c3" />
      </div>

      <div className="sky-rain">
        <Cloud className="rain-cloud" />
        <Cloud className="rain-cloud rc2" />
        <div className="sky-drops">
          {DROPS.map((d, i) => (
            <i key={i} style={{ left: `${d.x}%`, height: d.l, animationDelay: `${d.d}s` }} />
          ))}
        </div>
      </div>
    </div>
  );
}

function Cloud({ className }: { className?: string }) {
  return (
    <svg className={cn('sky-cloud', className)} viewBox="0 0 120 56">
      <path d="M26 50a18 18 0 0 1-2-35.9A24 24 0 0 1 69 9.5 19 19 0 0 1 99 22a14 14 0 0 1-3 28z" />
    </svg>
  );
}
