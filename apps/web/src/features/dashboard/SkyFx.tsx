import { useEffect, useMemo, useRef } from 'react';
import { cn } from '@/lib/cn';
import { rand, type Phase, type Weather } from './Sky';

/**
 * Extra sky for the dashboard hero, layered over the existing sky: CSS layers (aurora, god rays,
 * petals, mist, snow, rainbow sparkle) and one canvas (shooting stars, fireflies, bubbles, sparkles,
 * constellation lines). Pointer work hangs off `.dash-head` and runs in a single rAF loop that
 * stops while the tab is hidden or the hero is off-screen.
 */
export interface SkyFxProps {
  phase: Phase;
  weather: Weather;
  /** 0–1, how many stars are out (starLevel). */
  stars: number;
  petals: boolean;
}

const PETALS = Array.from({ length: 12 }, (_, i) => ({
  x: 8 + rand(i * 23 + 1) * 90,
  s: 7 + Math.round(rand(i * 5 + 2) * 6),
  t: 9 + rand(i * 7 + 3) * 7,
  d: -rand(i * 11 + 4) * 14,
  w: (rand(i * 13 + 5) - 0.5) * 70,
}));
const FLAKES = Array.from({ length: 28 }, (_, i) => ({
  x: rand(i * 17 + 1) * 100,
  s: 2 + Math.round(rand(i * 3 + 2) * 3),
  t: 7 + rand(i * 5 + 3) * 6,
  d: -rand(i * 9 + 4) * 12,
  w: (rand(i * 7 + 5) - 0.5) * 40,
}));
// Sparkles that sit on the rainbow's arc (viewBox 200×100, centre 100,100, radius ≈ 73).
const RB_SPARKS = Array.from({ length: 8 }, (_, i) => {
  const a = Math.PI * (0.08 + (i / 7) * 0.84);
  return { x: ((100 + 73 * Math.cos(a)) / 200) * 100, y: ((100 - 73 * Math.sin(a)) / 100) * 100, d: rand(i * 31 + 7) * 4 };
});

type Spark = { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; tw: number };
type Fly = { x: number; y: number; a: number; sp: number; ph: number; f: number };
type Bubble = { x: number; y: number; r: number; vx: number; vy: number; ph: number; hue: number; back: number };
type Streak = { x: number; y: number; vx: number; vy: number; life: number; max: number; len: number };

export function SkyFx({ phase, weather, stars, petals }: SkyFxProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const night = phase === 'night';
  const dry = weather !== 'rain';
  const show = {
    aurora: night && dry,
    rays: (phase === 'dawn' || phase === 'dusk') && weather === 'clear',
    petals: petals && weather === 'clear',
    snow: weather === 'snow',
    fireflies: (phase === 'dusk' || night) && dry && weather !== 'snow',
    shoot: night && dry,
  };
  // The loop reads this each frame, so a change of phase or weather needs no restart.
  const cfg = useRef({ fireflies: false, shoot: false, stars: 0 });
  cfg.current = { fireflies: show.fireflies, shoot: show.shoot, stars };

  useEffect(() => {
    const root = rootRef.current;
    const cv = canvasRef.current;
    const ctx = cv?.getContext('2d');
    const sky = root?.parentElement as HTMLElement | null;
    if (!root || !cv || !ctx || !sky) return;
    const head = (sky.closest('.dash-head') as HTMLElement | null) ?? sky;
    const lite = () => window.matchMedia('(max-width: 760px)').matches || (navigator.hardwareConcurrency ?? 8) <= 4;

    let W = 0;
    let H = 0;
    let small = lite();
    const resize = () => {
      const r = sky.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = r.width;
      H = r.height;
      cv.width = Math.max(1, Math.round(W * dpr));
      cv.height = Math.max(1, Math.round(H * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      small = lite();
      starEls = Array.from(sky.querySelectorAll<HTMLElement>('.sky-stars i'));
    };
    let starEls: HTMLElement[] = [];

    // Pre-drawn glows, so each particle is one drawImage.
    const sprite = (rgb: string, size = 32) => {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d')!;
      const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      gr.addColorStop(0, `rgba(${rgb},1)`);
      gr.addColorStop(0.25, `rgba(${rgb},.55)`);
      gr.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = gr;
      g.fillRect(0, 0, size, size);
      return c;
    };
    const fireSpr = sprite('255,214,102');
    const sparkSpr = sprite('124,139,255');
    const glowSpr = sprite('150,165,255', 48);

    const ptr = { x: -9999, y: -9999, in: false, mouse: false, moved: 0 };
    const par = { tx: 0, ty: 0, x: 0, y: 0 };
    let over = false; // pointer is over the greeting
    let fade = 0; // constellation fade
    let lastSpark = 0;
    let onScreen = true;
    let raf = 0;
    let last = 0;
    let nextShoot = 3 + Math.random() * 5;
    let clock = 0;
    let boundsAt = 0;
    let sk = { left: 0, top: 0 };
    let hi: DOMRect | null = null;

    const sparks: Spark[] = [];
    const streaks: Streak[] = [];
    const flies: Fly[] = [];
    const bubbles: Bubble[] = [];
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);

    const spawnSpark = (x: number, y: number, speed = 10, life = rnd(0.7, 1.5), size = rnd(5, 9)) => {
      if (sparks.length >= (small ? 22 : 36)) sparks.shift();
      const a = Math.random() * Math.PI * 2;
      const v = Math.random() * speed;
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.3, life: 0, max: life, size, tw: Math.random() * 6 });
    };
    const seedFlies = () => {
      flies.length = 0;
      const n = small ? 5 : 9;
      for (let i = 0; i < n; i++) flies.push({ x: rnd(W * (small ? 0.5 : 0.3), W), y: rnd(H * (small ? 0.46 : 0.15), H * 0.95), a: rnd(0, 6.28), sp: rnd(6, 14), ph: rnd(0, 6.28), f: rnd(0.5, 1.1) });
    };
    const spawnBubble = (b: Bubble | null, first: boolean): Bubble => {
      const o = b ?? ({} as Bubble);
      o.r = rnd(9, 20);
      o.x = rnd(W * (small ? 0.5 : 0.35), W - 20);
      o.y = first ? rnd(H * 0.2, H) : H + o.r + 6;
      o.vx = 0;
      o.vy = -rnd(7, 16);
      o.ph = rnd(0, 6.28);
      o.hue = Math.floor(rnd(0, 3));
      o.back = 0;
      return o;
    };
    const seedBubbles = () => {
      bubbles.length = 0;
      const n = small ? 4 : 6;
      for (let i = 0; i < n; i++) bubbles.push(spawnBubble(null, true));
    };

    const pop = (b: Bubble) => {
      for (let i = 0; i < 7; i++) spawnSpark(b.x, b.y, 55, rnd(0.35, 0.7), rnd(4, 7));
      b.back = clock + rnd(2.5, 5);
      b.y = -999;
    };
    const interactive = (t: EventTarget | null) => t instanceof Element && Boolean(t.closest('a,button,input,select,textarea,label,summary,[role="button"],[role="tab"]'));

    const onMove = (e: PointerEvent) => {
      ptr.x = e.clientX;
      ptr.y = e.clientY;
      ptr.in = true;
      ptr.mouse = e.pointerType !== 'touch';
      ptr.moved = performance.now();
      if (ptr.mouse) {
        const r = head.getBoundingClientRect();
        par.tx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2));
        par.ty = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) * 2));
        if (performance.now() - lastSpark > 70) {
          lastSpark = performance.now();
          if (!small) spawnSpark(e.clientX - sk.left, e.clientY - sk.top, 16, rnd(0.5, 0.9), rnd(4, 7));
        }
      }
      kick();
    };
    const onLeave = () => {
      ptr.in = false;
      par.tx = 0;
      par.ty = 0;
      kick();
    };
    const onDown = (e: PointerEvent) => {
      if (interactive(e.target)) return;
      const x = e.clientX - sk.left;
      const y = e.clientY - sk.top;
      for (const b of bubbles) if (b.y > -900 && Math.hypot(b.x - x, b.y - y) < b.r + 8) pop(b);
    };

    const fresh = () => {
      const r = sky.getBoundingClientRect();
      sk = { left: r.left, top: r.top };
      const h1 = head.querySelector<HTMLElement>('.dash-hi');
      hi = h1 ? h1.getBoundingClientRect() : null;
    };

    const BUB = [
      ['190,160,255', '120,170,255'],
      ['120,190,255', '170,150,255'],
      ['255,160,220', '170,160,255'],
    ];

    const frame = (now: number) => {
      raf = 0;
      if (!onScreen || document.visibilityState !== 'visible') return;
      const dt = Math.min(0.05, (now - (last || now)) / 1000);
      last = now;
      clock += dt;
      if (now - boundsAt > 250 || ptr.in) {
        fresh();
        boundsAt = now;
      }
      const px = ptr.x - sk.left;
      const py = ptr.y - sk.top;
      over = ptr.in && ptr.mouse && Boolean(hi) && ptr.x >= hi!.left - 10 && ptr.x <= hi!.right + 10 && ptr.y >= hi!.top - 8 && ptr.y <= hi!.bottom + 8;

      // Parallax: only the two custom properties change; a settled value is not written again.
      const k = Math.min(1, dt * 5);
      const nx = par.x + (par.tx - par.x) * k;
      const ny = par.y + (par.ty - par.y) * k;
      if (Math.abs(nx - par.x) > 0.0005 || Math.abs(ny - par.y) > 0.0005) {
        par.x = nx;
        par.y = ny;
        sky.style.setProperty('--px', nx.toFixed(3));
        sky.style.setProperty('--py', ny.toFixed(3));
      }

      ctx.clearRect(0, 0, W, H);
      const c = cfg.current;

      // Shooting stars: now and then, never continuous.
      if (c.shoot) {
        nextShoot -= dt;
        if (nextShoot <= 0) {
          nextShoot = rnd(8, 20);
          const ang = rnd(0.35, 0.7);
          const sp = rnd(420, 640);
          streaks.push({ x: rnd(W * 0.45, W * 0.98), y: rnd(0, H * 0.3), vx: -Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 0, max: rnd(0.7, 1.1), len: rnd(60, 110) });
        }
      }
      for (let i = streaks.length - 1; i >= 0; i--) {
        const s = streaks[i];
        s.life += dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (s.life > s.max) {
          streaks.splice(i, 1);
          continue;
        }
        const a = Math.sin((s.life / s.max) * Math.PI);
        const m = Math.hypot(s.vx, s.vy);
        const tx = s.x - (s.vx / m) * s.len;
        const ty = s.y - (s.vy / m) * s.len;
        const g = ctx.createLinearGradient(s.x, s.y, tx, ty);
        g.addColorStop(0, `rgba(124,139,217,${0.9 * a})`);
        g.addColorStop(1, 'rgba(124,139,217,0)');
        ctx.strokeStyle = g;
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }

      // Constellations: stars near the pointer glow and join, then fade when it leaves.
      const want = c.stars > 0.05 && ptr.in && ptr.mouse ? 1 : 0;
      fade += (want - fade) * Math.min(1, dt * (want ? 6 : 3));
      if (fade > 0.01 && starEls.length) {
        const R = 170;
        const near: Array<{ x: number; y: number; w: number }> = [];
        for (const el of starEls) {
          const r = el.getBoundingClientRect();
          if (!r.width) continue;
          const x = r.left + r.width / 2 - sk.left;
          const y = r.top + r.height / 2 - sk.top;
          const d = Math.hypot(x - px, y - py);
          if (d < R) near.push({ x, y, w: 1 - d / R });
        }
        const A = fade * Math.min(1, c.stars * 1.4);
        ctx.lineWidth = 0.9;
        for (let i = 0; i < near.length; i++) {
          for (let j = i + 1; j < near.length; j++) {
            const d = Math.hypot(near[i].x - near[j].x, near[i].y - near[j].y);
            if (d > 140) continue;
            ctx.strokeStyle = `rgba(124,139,217,${Math.min(near[i].w, near[j].w) * 0.55 * A})`;
            ctx.beginPath();
            ctx.moveTo(near[i].x, near[i].y);
            ctx.lineTo(near[j].x, near[j].y);
            ctx.stroke();
          }
        }
        for (const n of near) {
          const sz = 14 + n.w * 22;
          ctx.globalAlpha = n.w * A;
          ctx.drawImage(glowSpr, n.x - sz / 2, n.y - sz / 2, sz, sz);
        }
        ctx.globalAlpha = 1;
      }

      // Fireflies: slow wander, soft blink, a pull towards the pointer while it is over the greeting.
      if (c.fireflies && !flies.length) seedFlies();
      if (!c.fireflies && flies.length) flies.length = 0;
      for (const f of flies) {
        f.a += Math.sin(clock * f.f + f.ph) * dt * 1.4;
        let vx = Math.cos(f.a) * f.sp;
        let vy = Math.sin(f.a) * f.sp;
        if (over) {
          const dx = px - f.x;
          const dy = py - f.y;
          const d = Math.hypot(dx, dy);
          if (d < 260 && d > 8) {
            vx += (dx / d) * 22;
            vy += (dy / d) * 22;
          }
        }
        f.x += vx * dt;
        f.y += vy * dt;
        if (f.x < W * 0.1 || f.x > W || f.y < H * 0.05 || f.y > H) f.a = Math.atan2(H * 0.55 - f.y, W * 0.7 - f.x);
        const blink = 0.3 + 0.7 * Math.pow(0.5 + 0.5 * Math.sin(clock * 1.6 + f.ph * 3), 2);
        ctx.globalAlpha = blink;
        ctx.drawImage(fireSpr, f.x - 8, f.y - 8, 16, 16);
      }
      ctx.globalAlpha = 1;

      // Bubbles: drift up, step away from the pointer, pop when it reaches them.
      for (const b of bubbles) {
        if (b.y < -900) {
          if (clock >= b.back) spawnBubble(b, false);
          continue;
        }
        b.vx *= 1 - Math.min(1, dt * 1.5);
        if (ptr.in && ptr.mouse) {
          const dx = b.x - px;
          const dy = b.y - py;
          const d = Math.hypot(dx, dy) || 1;
          if (d < b.r + 90) {
            const f = (1 - d / (b.r + 90)) * 160;
            b.vx += (dx / d) * f * dt;
            b.y += (dy / d) * f * dt * 0.5;
          }
          if (d < b.r * 0.75) {
            pop(b);
            continue;
          }
        }
        b.x += (b.vx + Math.sin(clock * 0.7 + b.ph) * 6) * dt;
        b.y += b.vy * dt;
        if (b.y < -b.r - 6) {
          spawnBubble(b, false);
          continue;
        }
        const [c1, c2] = BUB[b.hue];
        const g = ctx.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.1, b.x, b.y, b.r);
        g.addColorStop(0, 'rgba(255,255,255,.55)');
        g.addColorStop(0.55, `rgba(${c1},.14)`);
        g.addColorStop(1, `rgba(${c2},.32)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(${c2},.5)`;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.7)';
        ctx.beginPath();
        ctx.ellipse(b.x - b.r * 0.4, b.y - b.r * 0.45, b.r * 0.22, b.r * 0.12, -0.7, 0, Math.PI * 2);
        ctx.fill();
      }

      // Sparkles: random ones twinkle in and dissolve; a few follow the pointer.
      if (sparks.length < (small ? 6 : 10) && Math.random() < dt * 2.2) spawnSpark(rnd(W * 0.25, W), rnd(H * 0.05, H * 0.95), 6, rnd(1.2, 2.4), rnd(4, 8));
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life += dt;
        if (s.life >= s.max) {
          sparks.splice(i, 1);
          continue;
        }
        if (over) {
          const dx = px - s.x;
          const dy = py - s.y;
          const d = Math.hypot(dx, dy);
          if (d < 200 && d > 6) {
            s.vx += (dx / d) * 30 * dt;
            s.vy += (dy / d) * 30 * dt;
          }
        }
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        const t = s.life / s.max;
        ctx.globalAlpha = Math.sin(Math.PI * t) * (0.65 + 0.35 * Math.sin(clock * 14 + s.tw));
        const sz = s.size * (0.7 + 0.3 * Math.sin(Math.PI * t));
        ctx.drawImage(sparkSpr, s.x - sz, s.y - sz, sz * 2, sz * 2);
      }
      ctx.globalAlpha = 1;

      raf = requestAnimationFrame(frame);
    };

    function kick() {
      const run = onScreen && document.visibilityState === 'visible';
      root!.classList.toggle('is-paused', !run);
      if (run && !raf) {
        last = 0;
        raf = requestAnimationFrame(frame);
      }
    }

    resize();
    seedBubbles();
    const ro = new ResizeObserver(() => {
      resize();
      seedBubbles();
      if (flies.length) seedFlies();
    });
    ro.observe(sky);
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      kick();
    });
    io.observe(head);
    head.addEventListener('pointermove', onMove, { passive: true });
    head.addEventListener('pointerleave', onLeave, { passive: true });
    head.addEventListener('pointercancel', onLeave, { passive: true });
    head.addEventListener('pointerdown', onDown, { passive: true });
    document.addEventListener('visibilitychange', kick);
    kick();
    return () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      ro.disconnect();
      io.disconnect();
      head.removeEventListener('pointermove', onMove);
      head.removeEventListener('pointerleave', onLeave);
      head.removeEventListener('pointercancel', onLeave);
      head.removeEventListener('pointerdown', onDown);
      document.removeEventListener('visibilitychange', kick);
      sky.style.removeProperty('--px');
      sky.style.removeProperty('--py');
    };
  }, []);

  const petalStyle = useMemo(() => PETALS.map((p) => ({ left: `${p.x}%`, width: p.s, height: p.s * 0.72, animationDuration: `${p.t}s`, animationDelay: `${p.d}s`, ['--w' as string]: `${p.w}px` })), []);
  const flakeStyle = useMemo(() => FLAKES.map((p) => ({ left: `${p.x}%`, width: p.s, height: p.s, animationDuration: `${p.t}s`, animationDelay: `${p.d}s`, ['--w' as string]: `${p.w}px` })), []);

  return (
    <div className="fx" ref={rootRef} aria-hidden>
      {show.aurora && (
        <div className="fx-aurora">
          <i className="a1" />
          <i className="a2" />
          <i className="a3" />
        </div>
      )}
      {show.rays && (
        <div className="fx-rays-wrap">
          <i className="fx-rays" />
        </div>
      )}
      <div className={cn('fx-mist', phase === 'dawn' && 'is-strong')}>
        <i />
        <i />
      </div>
      {show.petals && (
        <div className="fx-petals">
          {petalStyle.map((s, i) => (
            <i key={i} style={s} />
          ))}
        </div>
      )}
      {show.snow && (
        <div className="fx-snow">
          {flakeStyle.map((s, i) => (
            <i key={i} style={s} />
          ))}
        </div>
      )}
      <div className="fx-rbs">
        {RB_SPARKS.map((s, i) => (
          <i key={i} style={{ left: `${s.x}%`, top: `${s.y}%`, animationDelay: `${s.d}s` }} />
        ))}
      </div>
      <canvas ref={canvasRef} className="fx-canvas" />
    </div>
  );
}
