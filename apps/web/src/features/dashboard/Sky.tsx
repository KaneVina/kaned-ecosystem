import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { fmtToday } from '@/lib/format';
import { cn } from '@/lib/cn';
import { reportPlace } from '@/lib/activity';
import { useSkyFx, useSkySnowEnabled } from '@/lib/skyFxPref';
import { SkyFx } from './SkyFx';
import './sky.css';

export function useNow(ms: number) {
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

type Place = { label: string; precise: boolean; at: number };
const PLACE_KEY = 'kaned.place.v2';
const PLACE_TTL = 6 * 3_600_000;

function readPlace(): Place | null {
  try {
    const p = JSON.parse(localStorage.getItem(PLACE_KEY) ?? 'null') as Place | null;
    return p && Date.now() - p.at < PLACE_TTL ? p : null;
  } catch {
    return null;
  }
}

const clean = (s?: string) => (s ?? '').replace(/^(Thành phố|Tỉnh|TP\.?)\s+/i, '').trim();

/** City from the browser: exact if the person has allowed location, otherwise approximate from the network. */
async function lookupPlace(coords?: GeolocationCoordinates): Promise<Place | null> {
  const q = new URLSearchParams({ localityLanguage: 'vi' });
  if (coords) {
    q.set('latitude', String(coords.latitude));
    q.set('longitude', String(coords.longitude));
  }
  const res = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?${q}`);
  if (!res.ok) return null;
  const d = (await res.json()) as { city?: string; locality?: string; principalSubdivision?: string; countryName?: string; countryCode?: string };
  // Province first: 'city' is often a ward (Hưng Phú, Tân Lộc) for Vietnamese addresses.
  const city = clean(d.principalSubdivision) || clean(d.city) || clean(d.locality);
  const country = d.countryCode === 'VN' ? 'Việt Nam' : d.countryName ?? '';
  const label = [city, country].filter(Boolean).join(', ');
  return label ? { label, precise: Boolean(coords), at: Date.now() } : null;
}

function usePlace() {
  const [place, setPlace] = useState<Place | null>(() => readPlace());
  const save = (p: Place | null) => {
    if (!p) return;
    setPlace(p);
    try {
      localStorage.setItem(PLACE_KEY, JSON.stringify(p));
      reportPlace();
    } catch {
      /* private mode */
    }
  };
  const precise = () =>
    new Promise<void>((resolve) => {
      if (!navigator.geolocation) return resolve();
      navigator.geolocation.getCurrentPosition(
        (pos) => void lookupPlace(pos.coords).then(save).finally(resolve),
        () => resolve(),
        { maximumAge: 30 * 60_000, timeout: 10_000 },
      );
    });
  useEffect(() => {
    if (place?.precise) return;
    let alive = true;
    (async () => {
      const state = await navigator.permissions?.query({ name: 'geolocation' }).then((r) => r.state).catch(() => 'prompt');
      if (!alive) return;
      // Ask the browser for location as the page opens; if it's refused, fall back to the network's city.
      if (state !== 'denied' && navigator.geolocation) {
        await precise();
        if (!alive) return;
      }
      if (!readPlace()) save(await lookupPlace().catch(() => null));
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { place, precise };
}

/** Flag, live clock, date and the city, all in one quiet line. */
export function DateClock() {
  const now = useNow(1000);
  const { place } = usePlace();
  return (
    <p className="dash-date">
      <VnFlag />
      <span className="dash-clock">
        {`${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}`.split('').map((c, i) =>
          // Each digit gets the same box, so a ticking second never nudges the rest of the line.
          c === ':' ? <span key={i} className="dc-colon">:</span> : <span key={i} className="dc-d">{c}</span>,
        )}
      </span>
      <span>{fmtToday(now)}</span>
      {place && (
        <>
          <span className="dash-sep" aria-hidden>
            |
          </span>
          <span className="dash-place" title={place.precise ? 'Theo vị trí trình duyệt' : 'Ước lượng theo mạng'}>
            {place.label}
          </span>
        </>
      )}
    </p>
  );
}

function VnFlag() {
  const star = useMemo(() => starPoints(15, 10, 6, 2.4), []);
  return (
    <svg className="vn-flag" viewBox="0 0 30 20" role="img" aria-label="Cờ Việt Nam">
      <rect width="30" height="20" rx="2.5" fill="#DA251D" />
      <polygon points={star} fill="#FFDD00" />
    </svg>
  );
}

function starPoints(cx: number, cy: number, R: number, r: number) {
  return Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 ? r : R;
    return `${(cx + d * Math.cos(a)).toFixed(2)},${(cy + d * Math.sin(a)).toFixed(2)}`;
  }).join(' ');
}

/* ── Sky ─────────────────────────────────────────────────────────── */

export type Phase = 'dawn' | 'day' | 'dusk' | 'night';
export type Weather = 'clear' | 'rain' | 'rainbow' | 'snow';

export function rand(seed: number) {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const SLOT = 20; // minutes
const rainy = (slot: number) => rand(slot * 7919) < 0.1;

/** Every 20 minutes the sky may change: now and then a shower, often followed by a rainbow. */
export function weatherAt(d: Date, h: number): Weather {
  const slot = Math.floor(d.getTime() / 60_000 / SLOT);
  const daylight = h >= 7 && h < 17;
  if (rainy(slot)) return 'rain';
  if (daylight && (rainy(slot - 1) || rand(slot * 104729) > 0.94)) return 'rainbow';
  return 'clear';
}

export function phaseOf(h: number): Phase {
  if (h >= 5 && h < 7.5) return 'dawn';
  if (h >= 7.5 && h < 16.5) return 'day';
  if (h >= 16.5 && h < 18.75) return 'dusk';
  return 'night';
}

export function starLevel(h: number) {
  if (h >= 22 || h < 4) return 1;
  if (h >= 19) return 0.55;
  if (h >= 18.5) return 0.25;
  if (h < 5.5) return 0.4;
  return 0;
}

/** `?sky=21.5` or `?sky=8,rain` previews another hour or weather; `snow` and `petals` turn those effects on. */
export function override(): { h?: number; w?: Weather; petals?: boolean } {
  const v = new URLSearchParams(window.location.search).get('sky');
  if (!v) return {};
  const [hs, ...rest] = v.split(',');
  const h = Number(hs);
  const w = rest.find((x): x is Weather => x === 'rain' || x === 'rainbow' || x === 'clear' || x === 'snow');
  return { h: Number.isFinite(h) ? ((h % 24) + 24) % 24 : undefined, w, petals: rest.includes('petals') || undefined };
}

// Fixed star field (x%, y%, size px, twinkle delay s), denser to the right.
export const STARS = Array.from({ length: 26 }, (_, i) => ({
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
  const fx = useSkyFx();
  const snowOn = useSkySnowEnabled();
  const base = o.w ?? weatherAt(now, h);
  const weather: Weather = !o.w && snowOn && base === 'clear' ? 'snow' : base;
  // Cherry blossom season (Feb to Apr, around Tết), or `?sky=…,petals`.
  const petals = Boolean(o.petals) || (now.getMonth() >= 1 && now.getMonth() <= 3);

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
      className={cn('sky', `is-${phase}`, `w-${weather}`, sunUp && 'sun-up', moonUp && 'moon-up', fx && 'has-fx')}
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
      {fx && <SkyFx phase={phase} weather={weather} stars={stars} petals={petals} />}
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

/**
 * The dashboard's time-of-day sky without the sun and moon: tint, drifting clouds, night stars.
 * Other page heads put their own living scene on top of it.
 */
export function SkyBackdrop({ children, className }: { children?: ReactNode; className?: string }) {
  const now = useNow(60_000);
  const o = useMemo(override, []);
  const h = o.h ?? now.getHours() + now.getMinutes() / 60;
  const phase = phaseOf(h);
  return (
    <div className={cn('sky sky-backdrop', `is-${phase}`, className)} style={{ ['--stars' as string]: starLevel(h) }} aria-hidden>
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
      </div>
      <div className="sky-clouds">
        <Cloud className="c1" />
        <Cloud className="c2" />
      </div>
      {children && (
        <div className="container sky-stage">
          <div className="sky-art">{children}</div>
        </div>
      )}
    </div>
  );
}
