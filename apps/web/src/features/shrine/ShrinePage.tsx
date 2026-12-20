import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Download, Flame, Music2, Play, RotateCcw, ScrollText, X } from 'lucide-react';
import '@fontsource/water-brush/index.css';
import '@fontsource/noto-serif-display/600.css';
import '@fontsource/noto-serif-display/700.css';
import { useAuth } from '@/providers/AuthProvider';
import { http } from '@/lib/api';
import { Temple, SLOTS, RAISE } from './Temple';
import { MistDefs, MistVeils, SKY_VEILS } from './Mist';
import { Peaks } from './Peaks';
import { Heavens, Seal } from './Heavens';
import { Fairy } from './Fairy';
import { LotusFrame } from './LotusFrame';
import { LotusLamps } from './LotusLamps';
import { drawFortune, GRADE_TONE, type Fortune } from './fortunes';
import { usePetals, useSmoke } from './fx';
import { AMBIENT_VIDEO, useShrineMusic } from './music';
import './shrine.css';

type Phase = 'idle' | 'rolling' | 'flying' | 'lit' | 'fairy' | 'fortune' | 'done';

interface Offering {
  fortune: Fortune;
  name: string;
  prayer: string;
  at: Date;
}

const COUNT = 'kd.shrine.count';
const STICK_BASE = 676;
const STICK_LEN = 88;
/** The whole compound on wider screens; on phones the main hall, with the side halls at the edges. */
const DESKTOP_VB = { x: -200, y: -40, w: 1600, h: 820 };
const PHONE_VB = { x: 10, y: -50, w: 1180, h: 1000 };

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
/** Resolves after `n` painted frames. */
const frames = (n: number) => new Promise<void>((r) => {
  const step = (k: number) => (k <= 0 ? r() : requestAnimationFrame(() => step(k - 1)));
  step(n);
});

function readCount() {
  try {
    return Number(localStorage.getItem(COUNT) ?? 0) || 0;
  } catch {
    return 0;
  }
}

/** "17:39 · Thứ Sáu, 11/12/2026" */
function stamp(d: Date) {
  const days = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())} · ${days[d.getDay()]}, ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** Points along a quadratic arc from a to b, bowing up by `lift` pixels. */
function arc(a: { x: number; y: number }, b: { x: number; y: number }, lift: number, n = 16) {
  const c = { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - lift };
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const u = 1 - t;
    return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y, t };
  });
}

/** Tiny star glints and gold dust in the upper sky, placed the same way every time: [x %, y %, size, delay, seconds]. */
const GLINTS = (() => {
  let seed = 20261214;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: 64 }, () => [r() * 100, r() * 58, 0.5 + r() * 1.3, r() * 6, 3 + r() * 4] as const);
})();

/** Threads of light drifting down the sky: [left %, top %, length px, seconds, delay]. */
const THREADS: Array<[number, number, number, number, number]> = [
  [62, 4, 260, 11, 0],
  [78, 12, 180, 14, -5],
  [18, 8, 220, 16, -9],
  [40, 2, 160, 12, -3],
  [90, 22, 140, 13, -7],
  [8, 26, 200, 18, -12],
];

export default function ShrinePage() {
  const { user } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const touched = useRef(false);
  const [prayer, setPrayer] = useState('');
  const [prayerError, setPrayerError] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  /*
   * Lighting the incense, in stages (see offer()), so no single frame does it all:
   *   1  the sticks appear and their tips catch fire (opacity and transform only), the flying clones fade out;
   *   2  two frames later the page is lit (sky bloom, Bát quái, pillar, rays, halo, moon);
   *   3  ~220 ms later the temple is lit (gilt, couplets, pearl, hall rays, tablet);
   *   4  ~600 ms after landing the ambient loops and SMIL resume, the petals thicken and, if needed, the page scrolls.
   * The fairy still comes 1300 ms after landing. Reduced motion goes straight to 4.
   */
  const [glow, setGlow] = useState(0);
  // The ambient loops (CSS and the mist's SMIL) hold still from the roll until the lighting has settled.
  const calm = phase === 'rolling' || phase === 'flying' || (phase === 'lit' && glow < 4);
  useEffect(() => {
    stage.current?.querySelectorAll('svg').forEach((el) => (calm ? el.pauseAnimations() : el.unpauseAnimations()));
  }, [calm]);
  const [offering, setOffering] = useState<Offering | null>(null);
  const [count, setCount] = useState(readCount);
  const [error, setError] = useState('');
  const [phone, setPhone] = useState(() => window.matchMedia('(max-width: 760px)').matches);
  const [fairyFrom, setFairyFrom] = useState({ x: 0, y: 0 });

  const stage = useRef<HTMLElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const smoke = useRef<HTMLCanvasElement>(null);
  const petals = useRef<HTMLCanvasElement>(null);
  const flights = useRef<HTMLDivElement>(null);
  const tray = useRef<HTMLDivElement>(null);
  const fairy = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const musicHost = useRef<HTMLDivElement>(null);
  const ambientHost = useRef<HTMLDivElement>(null);
  const run = useRef(0);

  const lit = phase === 'lit' || phase === 'fairy' || phase === 'fortune' || phase === 'done';
  // The temple's lit classes go on the svg directly, so the large drawing never re-renders for them.
  useLayoutEffect(() => {
    const s = svg.current;
    if (!s) return;
    s.classList.toggle('is-igniting', glow >= 1);
    s.classList.toggle('is-lit', glow >= 3);
  }, [glow]);
  const busy = phase !== 'idle' && phase !== 'done';
  const vb = phone ? PHONE_VB : DESKTOP_VB;
  const music = useShrineMusic(musicHost);
  // Before the offering the temple has its own song; the offering keeps its music as it was.
  const ambient = useShrineMusic(ambientHost, AMBIENT_VIDEO, 'Nhạc nền miếu');
  const ambientMuted = useRef(false);
  const startAmbient = ambient.start;
  const stopAmbient = ambient.stop;
  useEffect(() => {
    // the offering has begun: its own music takes over
    if (phase !== 'idle') stopAmbient();
  }, [phase, stopAmbient]);
  useEffect(() => {
    if (phase !== 'idle' || ambientMuted.current) return;
    startAmbient();
    // browsers allow sound only after the visitor touches the page: on the first tap or key make sure it plays,
    // without starting the song over when it already is (a tap into the form, a scroll on a phone)
    const first = () => {
      if (!ambientMuted.current) startAmbient(false);
    };
    window.addEventListener('pointerdown', first, { once: true });
    window.addEventListener('keydown', first, { once: true });
    return () => {
      window.removeEventListener('pointerdown', first);
      window.removeEventListener('keydown', first);
    };
  }, [phase, startAmbient]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 760px)');
    const on = () => setPhone(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // the account's name, until the visitor writes their own
  useEffect(() => {
    if (user?.name && !touched.current) setName(user.name);
  }, [user?.name]);

  // where the floor meets the sky, for the page's own ground and mountains
  useLayoutEffect(() => {
    const st = stage.current;
    const sc = scene.current;
    if (!st || !sc) return;
    const measure = () => {
      const a = st.getBoundingClientRect();
      const b = sc.getBoundingClientRect();
      const floor = b.top - a.top + (b.height * (668 - vb.y)) / vb.h;
      st.style.setProperty('--horizon', `${Math.round(floor)}px`);
      // the mountains are drawn in the temple's own units: their size and centre follow the temple's
      st.style.setProperty('--unit', String(b.width / vb.w));
      st.style.setProperty('--scene-cx', `${Math.round(b.left - a.left + (b.width * (600 - vb.x)) / vb.w)}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(st);
    ro.observe(sc);
    return () => ro.disconnect();
  }, [vb.y, vb.h]);

  usePetals(petals, glow >= 4);
  const tips = useCallback(() => {
    const c = smoke.current;
    const s = svg.current;
    if (!c || !s) return [];
    const box = c.getBoundingClientRect();
    return Array.from(s.querySelectorAll<SVGCircleElement>('.mq-tip')).map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top };
    });
  }, []);
  // Ready from the roll (canvas sized, sprite drawn, tips measured); it only starts to emit once lit.
  useSmoke(smoke, phase !== 'idle', lit, tips);

  // a new run cancels the timers of the one before
  useEffect(() => () => void (run.current += 1), []);

  const toScreen = (x: number, y: number) => {
    const s = svg.current!;
    const m = s.getScreenCTM()!;
    const pt = s.createSVGPoint();
    pt.x = x;
    pt.y = y;
    const p = pt.matrixTransform(m);
    return { x: p.x, y: p.y, k: m.a };
  };

  const fly = async (id: number) => {
    const layer = flights.current;
    const t = tray.current;
    const s = svg.current;
    if (!layer || !t || !s) return;
    const door = s.querySelector('.mq-bay rect')!.getBoundingClientRect();
    const doorAt = { x: door.left + door.width / 2, y: door.top + door.height * 0.55 };
    const lift = Math.max(120, window.innerHeight * 0.22);
    const anims: Animation[] = [];

    t.querySelectorAll<HTMLElement>('.mq-slip').forEach((slip, i) => {
      const r = slip.getBoundingClientRect();
      const clone = slip.cloneNode(true) as HTMLElement;
      clone.classList.add('mq-fly');
      Object.assign(clone.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      layer.appendChild(clone);
      const from = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      const pts = arc(from, doorAt, lift + i * 24);
      anims.push(
        clone.animate(
          pts.map((p) => ({
            transform: `translate(${p.x - from.x}px, ${p.y - from.y}px) rotate(${p.t * (200 + i * 60)}deg) scale(${1 - p.t * 0.7})`,
            opacity: p.t > 0.9 ? 1 - (p.t - 0.9) * 10 : 1,
          })),
          { duration: 1450, delay: i * 140, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'both' },
        ),
      );
    });

    t.querySelectorAll<HTMLElement>('.mq-tstick').forEach((stick, i) => {
      const r = stick.getBoundingClientRect();
      const base = toScreen(SLOTS[i]!, STICK_BASE);
      const h = STICK_LEN * base.k;
      const w = Math.max(2, 4.4 * base.k);
      const el = document.createElement('div');
      el.className = 'mq-fly mq-fly-stick';
      Object.assign(el.style, { left: '0px', top: '0px', width: `${w}px`, height: `${h}px` });
      layer.appendChild(el);
      const from = { x: r.left + r.width / 2, y: r.bottom };
      const s0 = r.height / h;
      const pts = arc(from, base, lift * 0.8 + (2 - i) * 18);
      const tilt = (i - 1) * 4;
      anims.push(
        el.animate(
          pts.map((p) => {
            const sc = s0 + (1 - s0) * p.t;
            const spin = Math.sin(p.t * Math.PI) * (i - 1 || 1) * 24 + tilt * p.t;
            return { transform: `translate(${p.x - w / 2}px, ${p.y - h}px) rotate(${spin}deg) scale(${sc})` };
          }),
          { duration: 1600, delay: 200 + i * 110, easing: 'cubic-bezier(.45,0,.2,1)', fill: 'both' },
        ),
      );
    });

    // the slips reach the door: a soft flash
    window.setTimeout(() => {
      if (run.current === id) s.classList.add('is-received');
    }, 1450);
    await Promise.all(anims.map((a) => a.finished.catch(() => undefined)));
    s.classList.remove('is-received');
  };

  /** The flying clones fade out over a few frames while the real sticks fade in (no pop). */
  const landClones = () => {
    flights.current?.querySelectorAll<HTMLElement>('.mq-fly').forEach((el) => {
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-out', fill: 'forwards', composite: 'replace' }).finished.then(
        () => el.remove(),
        () => undefined,
      );
    });
  };

  const fairyIn = () => {
    const el = fairy.current;
    const s = svg.current;
    if (!el || !s) return;
    const box = el.getBoundingClientRect();
    const roof = toScreen(600, (phone ? 150 : 120) - RAISE);
    const to = { x: roof.x, y: Math.max(box.height * 0.55 + 70, Math.min(roof.y, window.innerHeight * 0.34)) };
    setFairyFrom(to);
    if (reduced()) {
      el.animate([{ opacity: 0, transform: `translate(${to.x - box.width / 2}px, ${to.y - box.height / 2}px)` }, { opacity: 1, transform: `translate(${to.x - box.width / 2}px, ${to.y - box.height / 2}px)` }], { duration: 600, fill: 'forwards' });
      return;
    }
    const from = { x: window.innerWidth + box.width * 0.4, y: -box.height * 0.9 };
    const c = { x: window.innerWidth * (phone ? 0.85 : 0.72), y: to.y * 0.15 };
    const frames = Array.from({ length: 21 }, (_, i) => {
      const t = i / 20;
      const u = 1 - t;
      const x = u * u * from.x + 2 * u * t * c.x + t * t * to.x;
      const y = u * u * from.y + 2 * u * t * c.y + t * t * to.y;
      return {
        transform: `translate(${x - box.width / 2}px, ${y - box.height / 2}px) rotate(${(1 - t) * -14}deg) scale(${0.7 + t * 0.3})`,
        opacity: Math.min(1, t * 4),
      };
    });
    el.animate(frames, { duration: 2600, easing: 'cubic-bezier(.22,.8,.3,1)', fill: 'forwards' });
  };

  const fairyOut = () => {
    const el = fairy.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    el.animate(
      [
        { transform: `translate(${box.left}px, ${box.top}px)`, opacity: 1 },
        { transform: `translate(${box.left - window.innerWidth * 0.2}px, ${-box.height * 1.2}px) scale(.75)`, opacity: 0 },
      ],
      { duration: 2200, easing: 'cubic-bezier(.5,0,.7,.4)', fill: 'forwards' },
    );
  };

  const offer = async (e: FormEvent) => {
    e.preventDefault();
    const who = name.trim();
    const wish = prayer.trim();
    setError(who ? '' : 'Xin ghi khấn danh của bạn.');
    setPrayerError(wish ? '' : 'Xin ghi lời cầu nguyện.');
    if (!who || !wish) return;
    const id = ++run.current;
    const alive = () => run.current === id;
    const fortune = drawFortune();
    setOffering({ fortune, name: who, prayer: wish, at: new Date() });
    // kept on the server so the temple keepers can read the wishes; the ceremony never waits for it
    void http.post('/shrine/offerings', { name: who, prayer: wish, fortune: fortune.n, grade: fortune.grade }).catch(() => undefined);
    const next = count + 1;
    setCount(next);
    try {
      localStorage.setItem(COUNT, String(next));
    } catch {
      /* not kept */
    }

    // the ceremony happens at the temple: bring the page back up to it first
    if (window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
      await wait(reduced() ? 50 : 700);
    }
    if (!alive()) return;

    // the incense burns: the whole temple should be in view for the fairy (measured before the lighting frame)
    const temple = () => svg.current?.getBoundingClientRect();
    if (reduced()) {
      setGlow(4);
      setPhase('lit');
      if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'auto' });
      await wait(1300);
    } else {
      setPhase('rolling');
      await wait(650);
      if (!alive()) return;
      setPhase('flying');
      await fly(id);
      if (!alive()) return;
      const box = temple();
      const offView = window.scrollY > 0 && Boolean(box && (box.top < -4 || box.top > window.innerHeight * 0.3));
      const landed = performance.now();
      // 1: the tips catch fire, the clones fade out
      landClones();
      setGlow(1);
      setPhase('lit');
      await frames(2);
      if (!alive()) return;
      // 2: the page
      setGlow(2);
      await wait(220);
      if (!alive()) return;
      // 3: the temple
      setGlow(3);
      await wait(380);
      if (!alive()) return;
      // 4: the loops, the petals and the scroll
      setGlow(4);
      if (offView) window.scrollTo({ top: 0, behavior: 'smooth' });
      await wait(Math.max(0, 1300 - (performance.now() - landed)));
    }
    if (!alive()) return;
    setPhase('fairy');
    music.start();
    requestAnimationFrame(fairyIn);
    await wait(reduced() ? 900 : 2900);
    if (!alive()) return;
    setPhase('fortune');
    await wait(1600);
    if (!alive()) return;
    fairyOut();
  };

  const again = () => {
    run.current += 1;
    music.stop();
    flights.current?.replaceChildren();
    fairy.current?.getAnimations().forEach((a) => a.cancel());
    setGlow(0);
    setPhase('idle');
  };

  const save = async () => {
    if (!paper.current || !offering) return;
    const { toPng } = await import('html-to-image');
    const url = await toPng(paper.current, { pixelRatio: 2, cacheBust: true });
    const a = document.createElement('a');
    a.href = url;
    a.download = `que-xam-so-${offering.fortune.n}.png`;
    a.click();
  };

  const showFairy = phase === 'fairy' || phase === 'fortune';
  const templeBox = `${vb.x} ${vb.y} ${vb.w} ${vb.h}`;
  const raysAt = useMemo(() => ({ left: `${((600 - vb.x) / vb.w) * 100}%`, top: `${((74 - RAISE - vb.y) / vb.h) * 100}%` }), [vb]);
  // the moon sits behind the centre of the main roof: 200 units wide, its lowest quarter hidden by the ridge (y 98)
  const moonAt = useMemo(() => ({ left: `${((600 - vb.x) / vb.w) * 100}%`, top: `${((48 - vb.y) / vb.h) * 100}%`, width: `${(200 / vb.w) * 100}%` }), [vb]);
  // the Bát quái seal round the moon, and the pillar of light falling onto the main roof
  const sealAt = useMemo(
    () => ({ left: `${((600 - vb.x) / vb.w) * 100}%`, top: `${((48 - vb.y) / vb.h) * 100}%`, width: `${(620 / vb.w) * 100}%`, height: `${(620 / vb.h) * 100}%` }),
    [vb],
  );
  const pillarAt = useMemo(() => ({ left: `${((600 - vb.x) / vb.w) * 100}%`, height: `${((60 - RAISE - vb.y) / vb.h) * 100}%`, width: `${(150 / vb.w) * 100}%` }), [vb]);
  const offeringMusic = phase !== 'idle';
  const active = offeringMusic ? music : ambient;
  const musicOn = offeringMusic
    ? music.state !== 'failed' && (phase === 'fairy' || phase === 'fortune' || music.state === 'playing' || music.state === 'paused' || music.state === 'blocked')
    : ambient.state === 'playing' || ambient.state === 'paused' || ambient.state === 'blocked';
  const toggleMusic = () => {
    if (!offeringMusic) ambientMuted.current = ambient.state === 'playing';
    active.toggle();
  };

  return (
    <div className={`mq-page${glow >= 2 ? ' is-lit' : ''}`}>
      <header className="mq-top">
        <Link to={user ? '/app' : '/'} className="mq-back">
          <ArrowLeft className="ic ic-sm" />
          Kaned
        </Link>
        <span className="mq-top-mark">Văn Xương Miếu</span>
        {user ? (
          <span className="mq-top-user">{user.name}</span>
        ) : (
          <Link to="/login" className="mq-top-login">
            Đăng nhập
          </Link>
        )}
      </header>

      <main ref={stage} className={`mq-stage is-${phase}${calm ? ' is-calm' : ''}`}>
        <div className="mq-sky" aria-hidden>
          <div className="mq-sky-bloom" />
          <Heavens />
          <svg className="mq-glints" viewBox="0 0 100 100" preserveAspectRatio="none">
            {GLINTS.map(([x, y, k, d, t], i) => (
              <g key={i} transform={`translate(${x} ${y})`}>
                <path
                  className={i % 3 ? 'mq-glint' : 'mq-glint is-gold'}
                  d={`M0 ${-k * 0.42}L${k * 0.07} ${-k * 0.07}L${k * 0.24} 0L${k * 0.07} ${k * 0.07}L0 ${k * 0.42}L${-k * 0.07} ${k * 0.07}L${-k * 0.24} 0L${-k * 0.07} ${-k * 0.07}Z`}
                  style={{ animationDelay: `${-d}s`, animationDuration: `${t}s` }}
                />
              </g>
            ))}
          </svg>
          {THREADS.map(([x, y, len, dur, delay], i) => (
            <span key={i} className="mq-thread" style={{ left: `${x}%`, top: `${y}%`, width: len, animationDuration: `${dur}s`, animationDelay: `${delay}s` }} />
          ))}
          <Peaks />
          <svg className="mq-strata" viewBox="0 0 1440 600" preserveAspectRatio="xMidYMax slice">
            <defs>
              <MistDefs id="mqk" />
            </defs>
            <MistVeils id="mqk" veils={SKY_VEILS} still={reduced()} />
          </svg>
          <div className="mq-ground" />
        </div>

        <div className="mq-scene" ref={scene} style={{ aspectRatio: `${vb.w} / ${vb.h}` } as CSSProperties}>
          <Seal style={sealAt} />
          <div className="mq-pillar" style={pillarAt} aria-hidden />
          <div className="mq-moon" style={moonAt} aria-hidden />
          <div className="mq-rays" style={raysAt} aria-hidden />
          <div className="mq-halo" style={raysAt} aria-hidden />
          <Temple ref={svg} viewBox={templeBox} />
          <canvas ref={smoke} className="mq-smoke" aria-hidden />
        </div>

        <LotusLamps still={reduced()} />

        <aside className="mq-panel">
          {phase === 'done' && offering ? (
            <div className="mq-done">
              <p className="mq-eyebrow">Lá sớ đã được dâng</p>
              <p className="mq-done-line">
                Tín chủ <b>{offering.name}</b> đã thắp ba nén hương và dâng lời cầu nguyện.
              </p>
              <div className="mq-done-q">
                <span className="mq-done-n">Quẻ số {offering.fortune.n}</span>
                <span className="mq-grade" style={{ '--tone': GRADE_TONE[offering.fortune.grade] } as CSSProperties}>
                  {offering.fortune.grade}
                </span>
              </div>
              <p className="mq-done-advice">{offering.fortune.advice}</p>
              <div className="mq-done-actions">
                <button type="button" className="mq-btn mq-btn-ghost" onClick={() => setPhase('fortune')}>
                  <ScrollText className="ic ic-sm" />
                  Xem lại quẻ
                </button>
                <button type="button" className="mq-btn mq-btn-gold" onClick={again}>
                  <RotateCcw className="ic ic-sm" />
                  Dâng hương lần nữa
                </button>
              </div>
              <p className="mq-count">Bạn đã thắp hương {count} lần.</p>
            </div>
          ) : (
            <form className="mq-form" onSubmit={offer}>
              <div className="mq-form-head">
                <h1 className="mq-han" lang="zh-Hant" title="Nhất niệm kiền thành">
                  一念虔誠
                </h1>
                <p className="mq-vow">Một nén tâm hương, gửi trọn lòng thành.</p>
                <p className="mq-lede">Nguyện học hành tấn tới, công danh rộng mở.</p>
              </div>
              <div className="mq-form-body">
                <fieldset disabled={busy}>
                  <label className="mq-field">
                    <span>
                      Khấn danh{' '}
                      <i className="mq-field-han" lang="zh-Hant" title="Bẩm danh">
                        稟名
                      </i>
                    </span>
                    <input
                      value={name}
                      maxLength={60}
                      autoComplete="name"
                      placeholder="Ghi tên của bạn"
                      onChange={(e) => {
                        touched.current = true;
                        setName(e.target.value);
                        if (error) setError('');
                      }}
                      aria-invalid={!!error}
                    />
                    {error && <em className="mq-error">{error}</em>}
                  </label>
                  <label className="mq-field">
                    <span>
                      Cầu nguyện{' '}
                      <i className="mq-field-han" lang="zh-Hant" title="Kỳ nguyện">
                        祈願
                      </i>
                    </span>
                    <textarea
                      value={prayer}
                      maxLength={160}
                      rows={3}
                      aria-required="true"
                      placeholder="Ví dụ: Cầu cho kỳ thi này qua môn, điểm cao"
                      onChange={(e) => {
                        setPrayer(e.target.value);
                        if (prayerError) setPrayerError('');
                      }}
                      aria-invalid={!!prayerError}
                    />
                    {prayerError && <em className="mq-error">{prayerError}</em>}
                  </label>
                </fieldset>

                <div ref={tray} className={`mq-tray${phase === 'rolling' || phase === 'flying' ? ' is-rolled' : ''}${phase === 'flying' ? ' is-gone' : ''}${lit ? ' is-empty' : ''}`} aria-hidden>
                  <div className="mq-slips">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="mq-slip-cell">
                        <div className="mq-slip" style={{ '--i': i } as CSSProperties}>
                          <span className="mq-slip-head">Sớ</span>
                          <b>{name.trim() || 'Tín chủ'}</b>
                          <span className="mq-slip-text">{prayer.trim() || 'Cầu cho mùa thi được bình an, qua môn'}</span>
                          <i className="mq-slip-tie" />
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mq-holder">
                    {[0, 1, 2].map((i) => (
                      <span key={i} className="mq-tstick" style={{ '--i': i } as CSSProperties} />
                    ))}
                    <span className="mq-cup" />
                  </div>
              </div>
              </div>

              <button type="submit" className="mq-btn mq-btn-gold mq-submit" disabled={busy}>
                <Flame className="ic ic-sm" />
                {busy ? 'Đang dâng hương…' : 'Thắp hương cầu nguyện'}
              </button>
              <div className="mq-thanks">
                <p className="mq-thanks-han" lang="zh-Hant" title="Kính tạ Văn Xương Đế Quân">
                  敬謝文昌帝君
                </p>
                <p className="mq-thanks-vi">Văn Xương chứng giám, văn vận hưng long.</p>
              </div>
              {count > 0 && <p className="mq-count">Bạn đã thắp hương {count} lần.</p>}
            </form>
          )}
        </aside>
      </main>

      <canvas ref={petals} className="mq-petals" aria-hidden />
      <div ref={flights} className="mq-flights" aria-hidden />

      <div ref={fairy} className={`mq-fairy${showFairy ? ' is-on' : ''}`} aria-hidden>
        <div className="mq-fairy-bob">
          <Fairy holding={phase === 'fairy'} />
        </div>
      </div>

      {phase === 'fortune' && offering && (
        <div className="mq-modal" role="dialog" aria-modal="true" aria-label={`Quẻ số ${offering.fortune.n}`} onClick={(e) => e.target === e.currentTarget && setPhase('done')}>
          <div
            className="mq-card"
            style={{ '--fx': `${fairyFrom.x - window.innerWidth / 2}px`, '--fy': `${fairyFrom.y - window.innerHeight / 2}px` } as CSSProperties}
          >
            <button type="button" className="mq-card-x" aria-label="Đóng" onClick={() => setPhase('done')}>
              <X className="ic ic-sm" />
            </button>
            <LotusFrame />
            <span className="mq-roller mq-roller-top" />
            <div className="mq-paper-clip">
              <span className="mq-curl" aria-hidden />
              <div ref={paper} className="mq-paper">
                <p className="mq-paper-eyebrow">Quẻ xăm hôm nay</p>
                <div className="mq-paper-head">
                  <span className="mq-paper-n">Quẻ số {offering.fortune.n}</span>
                  <span className="mq-grade" style={{ '--tone': GRADE_TONE[offering.fortune.grade] } as CSSProperties}>
                    {offering.fortune.grade}
                  </span>
                </div>
                <div className="mq-verse">
                  {offering.fortune.han && (
                    <p className="mq-verse-han" lang="zh-Hant">
                      <span>{offering.fortune.han[0]}</span>
                      <span>{offering.fortune.han[1]}</span>
                    </p>
                  )}
                  <p>{offering.fortune.verse[0]}</p>
                  <p>{offering.fortune.verse[1]}</p>
                  <p className="mq-verse-src">— {offering.fortune.source}</p>
                </div>
                {offering.fortune.meaning && (
                  <p className="mq-meaning">
                    <b>Nghĩa</b> {offering.fortune.meaning}
                  </p>
                )}
                <div className="mq-rule">
                  <span />
                  ❖
                  <span />
                </div>
                <p className="mq-advice-label">Lời bàn</p>
                <p className="mq-advice">{offering.fortune.advice}</p>
                <dl className="mq-meta">
                  <div>
                    <dt>Khấn danh</dt>
                    <dd>{offering.name}</dd>
                  </div>
                  {offering.prayer && (
                    <div>
                      <dt>Cầu nguyện</dt>
                      <dd>{offering.prayer}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Thời gian</dt>
                    <dd>{stamp(offering.at)}</dd>
                  </div>
                </dl>
                <span className="mq-seal" aria-hidden>
                  KANED
                </span>
              </div>
              <span className="mq-roller mq-roller-bottom" />
            </div>
            <div className="mq-card-actions">
              <button type="button" className="mq-btn mq-btn-ghost" onClick={save}>
                <Download className="ic ic-sm" />
                Lưu quẻ
              </button>
              <button type="button" className="mq-btn mq-btn-gold" onClick={again}>
                <RotateCcw className="ic ic-sm" />
                Dâng hương lần nữa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* the player itself stays out of sight; only a small button to pause or resume */}
      <div ref={musicHost} className="mq-music-host" aria-hidden />
      <div ref={ambientHost} className="mq-music-host" aria-hidden />
      <button
        type="button"
        className={`mq-music${musicOn ? ' is-on' : ''}${active.state === 'playing' ? ' is-playing' : ''}${active.state === 'blocked' ? ' is-blocked' : ''}`}
        onClick={toggleMusic}
        onPointerDown={(e) => e.stopPropagation()}
        aria-label={active.state === 'playing' ? 'Tạm dừng nhạc' : 'Phát nhạc'}
        title={active.state === 'playing' ? 'Tạm dừng nhạc' : 'Phát nhạc'}
        tabIndex={musicOn ? 0 : -1}
      >
        {active.state === 'playing' ? <Music2 className="ic ic-sm" /> : <Play className="ic ic-sm" />}
      </button>
    </div>
  );
}
