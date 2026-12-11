import { useEffect, useRef, type RefObject } from 'react';

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Size a canvas to its box at the screen's density (at most 2x). */
function fit(canvas: HTMLCanvasElement) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const { width, height } = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(width * dpr));
  const h = Math.max(1, Math.round(height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return { dpr, width, height };
}

/** A frame loop that sleeps while the tab is in the background. */
function loop(step: (dt: number) => void) {
  let raf = 0;
  let last = performance.now();
  const tick = (now: number) => {
    const dt = Math.min(48, now - last) / 16.67;
    last = now;
    step(dt);
    raf = requestAnimationFrame(tick);
  };
  const onVis = () => {
    cancelAnimationFrame(raf);
    if (!document.hidden) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
  };
  raf = requestAnimationFrame(tick);
  document.addEventListener('visibilitychange', onVis);
  return () => {
    cancelAnimationFrame(raf);
    document.removeEventListener('visibilitychange', onVis);
  };
}

/** Pre-drawn petals in a few pinks, so each frame only stamps images. */
function petalSprites() {
  const tones = [
    ['#FFFFFF', '#FFC9D8', '#F27BA2'],
    ['#FFF4F7', '#FFB3C9', '#E35F8D'],
    ['#FFFFFF', '#FFD9E3', '#F59AB6'],
  ];
  return tones.map(([a, b, c]) => {
    const s = document.createElement('canvas');
    s.width = 40;
    s.height = 48;
    const g = s.getContext('2d')!;
    const grad = g.createRadialGradient(20, 34, 2, 20, 26, 26);
    grad.addColorStop(0, a!);
    grad.addColorStop(0.5, b!);
    grad.addColorStop(1, c!);
    g.fillStyle = grad;
    g.beginPath();
    // a petal: round at the top with the little notch, narrow at the base
    g.moveTo(20, 46);
    g.bezierCurveTo(2, 34, 2, 8, 14, 4);
    g.quadraticCurveTo(18, 3, 20, 9);
    g.quadraticCurveTo(22, 3, 26, 4);
    g.bezierCurveTo(38, 8, 38, 34, 20, 46);
    g.fill();
    return s;
  });
}

interface Petal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  spin: number;
  flip: number;
  flipV: number;
  size: number;
  sway: number;
  phase: number;
  kind: number;
}

/**
 * Peach petals drifting across the whole page. `dense` raises how many fall, smoothly: the
 * extra petals come in over a few seconds rather than all at once.
 */
export function usePetals(ref: RefObject<HTMLCanvasElement | null>, dense: boolean) {
  const target = useRef(0);
  target.current = dense ? 1 : 0;
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const sprites = petalSprites();
    const calm = reduced();
    const petals: Petal[] = [];
    let level = 0;
    let size = fit(canvas);
    const onResize = () => (size = fit(canvas));
    window.addEventListener('resize', onResize);

    const spawn = (anywhere: boolean): Petal => ({
      x: rnd(-0.1, 1.05) * size.width,
      y: anywhere ? rnd(0, size.height) : rnd(-60, -14),
      vx: rnd(0.25, 0.9),
      vy: rnd(0.45, 1.1),
      r: rnd(0, Math.PI * 2),
      spin: rnd(-0.03, 0.03),
      flip: rnd(0, Math.PI * 2),
      flipV: rnd(0.02, 0.06),
      size: rnd(0.32, 0.62) * (size.width < 600 ? 0.8 : 1),
      sway: rnd(0.4, 1.3),
      phase: rnd(0, Math.PI * 2),
      kind: Math.floor(rnd(0, sprites.length)),
    });
    const base = () => (calm ? 8 : size.width < 600 ? 16 : 28);
    const extra = () => (calm ? 10 : size.width < 600 ? 44 : 90);
    for (let i = 0; i < base(); i++) petals.push(spawn(true));

    let t = 0;
    const stop = loop((dt) => {
      t += dt;
      level += (target.current - level) * 0.012 * dt;
      const want = Math.round(base() + extra() * level);
      if (petals.length < want && Math.random() < 0.35 * dt) petals.push(spawn(false));
      ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
      ctx.clearRect(0, 0, size.width, size.height);
      const speed = calm ? 0.5 : 1;
      for (let i = petals.length - 1; i >= 0; i--) {
        const p = petals[i]!;
        p.x += (p.vx + Math.sin(t * 0.02 + p.phase) * p.sway) * dt * speed;
        p.y += p.vy * dt * speed;
        p.r += p.spin * dt;
        p.flip += p.flipV * dt;
        if (p.y > size.height + 40 || p.x > size.width + 60) {
          if (petals.length > want) petals.splice(i, 1);
          else Object.assign(p, spawn(false));
          continue;
        }
        const s = sprites[p.kind]!;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.scale(p.size * (0.25 + Math.abs(Math.cos(p.flip)) * 0.75), p.size);
        ctx.globalAlpha = 0.92;
        ctx.drawImage(s, -20, -24);
        ctx.restore();
      }
    });
    return () => {
      stop();
      window.removeEventListener('resize', onResize);
    };
  }, [ref]);
}

interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  grow: number;
  life: number;
  age: number;
  phase: number;
  ember: boolean;
}

/**
 * Smoke rising from the burning tips, thick and slow, with a few sparks. `tips` gives the
 * tips' positions in the canvas's own pixels; it is asked again every second so a resize or a
 * scroll stays in step.
 */
export function useSmoke(ref: RefObject<HTMLCanvasElement | null>, on: boolean, tips: () => Array<{ x: number; y: number }>) {
  const tipsRef = useRef(tips);
  tipsRef.current = tips;
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !on) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const calm = reduced();
    let size = fit(canvas);
    let points = tipsRef.current();
    const refresh = window.setInterval(() => {
      size = fit(canvas);
      points = tipsRef.current();
    }, 1000);
    const onResize = () => {
      size = fit(canvas);
      points = tipsRef.current();
    };
    window.addEventListener('resize', onResize);

    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = 64;
    const sg = sprite.getContext('2d')!;
    const grad = sg.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(236,232,244,.5)');
    grad.addColorStop(0.5, 'rgba(210,204,224,.2)');
    grad.addColorStop(1, 'rgba(200,194,214,0)');
    sg.fillStyle = grad;
    sg.fillRect(0, 0, 64, 64);

    const scale = () => Math.max(0.45, Math.min(1.2, size.width / 900));
    const puffs: Puff[] = [];
    let t = 0;
    const started = performance.now();
    const stop = loop((dt) => {
      t += dt;
      const k = scale();
      const ramp = Math.min(1, (performance.now() - started) / 1600);
      points.forEach((p, j) => {
        let n = (calm ? 0.6 : 2.2) * ramp * dt;
        while (n > 0) {
          if (Math.random() < Math.min(1, n)) {
            puffs.push({
              x: p.x + rnd(-0.8, 0.8),
              y: p.y - 3,
              vx: rnd(-0.05, 0.05),
              vy: -rnd(1.05, 1.45) * k,
              r: rnd(1.6, 2.6) * k,
              grow: rnd(0.09, 0.15) * k,
              life: rnd(200, 290),
              age: 0,
              phase: j * 2.1,
              ember: false,
            });
          }
          n -= 1;
        }
        if (!calm && Math.random() < 0.05 * dt) {
          puffs.push({ x: p.x, y: p.y, vx: rnd(-0.4, 0.4), vy: -rnd(0.6, 1.2), r: rnd(1, 1.8) * k, grow: 0, life: rnd(40, 80), age: 0, phase: 0, ember: true });
        }
      });
      ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
      ctx.clearRect(0, 0, size.width, size.height);
      for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i]!;
        p.age += dt;
        if (p.age >= p.life) {
          puffs.splice(i, 1);
          continue;
        }
        const f = p.age / p.life;
        if (p.ember) {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          ctx.globalAlpha = 1 - f;
          ctx.fillStyle = '#FFC266';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        // each stick's stream rises in one wavy line that loosens and spreads as it climbs
        p.x += (p.vx + Math.sin(t * 0.022 + p.y * 0.018 * (1 / k) + p.phase) * (0.25 + f * 1.1) * k) * dt + 0.12 * f * dt;
        p.y += p.vy * (1 - f * 0.45) * dt;
        p.r += p.grow * dt;
        const a = f < 0.08 ? f / 0.08 : 1 - (f - 0.08) / 0.92;
        ctx.globalAlpha = Math.max(0, a) * 0.5;
        ctx.drawImage(sprite, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      }
      ctx.globalAlpha = 1;
    });
    return () => {
      stop();
      window.clearInterval(refresh);
      window.removeEventListener('resize', onResize);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [ref, on]);
}
