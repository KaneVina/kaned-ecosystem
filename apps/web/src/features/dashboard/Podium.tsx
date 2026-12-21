import { useEffect, useRef } from 'react';
import { cn } from '@/lib/cn';
import { Crown } from 'lucide-react';
import { CountUp } from '@/components/ui/CountUp';
import { hueOf } from './studyTime';

/*
 * The top three of today's board as a podium: each person as an avatar ringed
 * in gold, silver or bronze over a block of their height, the winner crowned in
 * the middle with confetti bursting from them. Motion is skipped for people
 * who ask for reduced motion.
 */

export interface PodiumEntry {
  rank: number;
  email: string;
  seconds: number;
  me: boolean;
}

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Podium({ top }: { top: PodiumEntry[] }) {
  const [first, second, third] = [top[0], top[1], top[2]];
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useConfetti(stage, canvas, first?.email ?? '');

  return (
    <div className="pd" ref={stage}>
      <canvas ref={canvas} className="pd-confetti" aria-hidden />
      <div className="pd-row">
        {second && <Step e={second} />}
        {first && <Step e={first} />}
        {third && <Step e={third} />}
      </div>
    </div>
  );
}

const RANK_NAME = { 1: 'Hạng nhất', 2: 'Hạng nhì', 3: 'Hạng ba' } as const;

function Step({ e }: { e: PodiumEntry }) {
  const m = Math.floor(e.seconds / 60);
  const rank = e.rank as 1 | 2 | 3;
  return (
    <div className={cn('pd-col', `is-${rank}`, e.me && 'is-me')}>
      <div className="pd-top">
        <div className="pd-avatar" style={{ ['--h' as string]: hueOf(e.email) }} aria-hidden>
          {rank === 1 && <Crown className="pd-crown" />}
          <span className="pd-initial">{e.email.charAt(0).toUpperCase()}</span>
          <span className="pd-rank">{rank}</span>
        </div>
        <div className="pd-who">
          <b title={e.email}>{e.email}</b>
          {e.me && <em>Bạn</em>}
        </div>
        <div className="pd-min">
          <CountUp value={m} /> <small>phút</small>
        </div>
      </div>
      <div className="pd-block">
        <span className="pd-num">{RANK_NAME[rank]}</span>
      </div>
    </div>
  );
}

/* ───────────────────────────── confetti ───────────────────────────── */

// A restrained palette: gold, the brand blues and white.
const COLORS = ['#F5C451', '#E0A93A', '#FBE7B0', '#4F6EF7', '#2448D8', '#A9B9FF', '#FFFFFF'];

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  vr: number;
  w: number;
  h: number;
  c: string;
  life: number;
  max: number;
  round: boolean;
}

/** A burst from the winner's cup on arrival, then a light shower now and then. */
function useConfetti(stage: React.RefObject<HTMLDivElement>, canvas: React.RefObject<HTMLCanvasElement>, key: string) {
  useEffect(() => {
    const cv = canvas.current;
    const st = stage.current;
    if (!cv || !st || reduced()) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    let bits: Bit[] = [];
    let raf = 0;
    let visible = true;
    let W = 0;
    let H = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = () => {
      W = st.clientWidth;
      H = st.clientHeight;
      cv.width = W * dpr;
      cv.height = H * dpr;
      cv.style.width = `${W}px`;
      cv.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(st);

    const add = (n: number, from: () => [number, number], burst: boolean) => {
      for (let i = 0; i < n; i++) {
        const [x, y] = from();
        const a = burst ? -Math.PI / 2 + (Math.random() - 0.5) * 2.2 : Math.PI / 2;
        const sp = burst ? 4 + Math.random() * 6 : 0.6 + Math.random() * 1.2;
        bits.push({
          x,
          y,
          vx: Math.cos(a) * sp + (burst ? 0 : (Math.random() - 0.5) * 0.8),
          vy: Math.sin(a) * sp,
          r: Math.random() * Math.PI,
          vr: (Math.random() - 0.5) * 0.3,
          w: 5 + Math.random() * 5,
          h: 3 + Math.random() * 4,
          c: COLORS[(Math.random() * COLORS.length) | 0]!,
          life: 0,
          max: burst ? 140 + Math.random() * 60 : 220 + Math.random() * 80,
          round: Math.random() < 0.25,
        });
      }
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const cup = (): [number, number] => {
      const c = st.querySelector('.pd-col.is-1 .pd-avatar')?.getBoundingClientRect();
      const s = st.getBoundingClientRect();
      return c && c.width ? [c.left - s.left + c.width / 2 + (Math.random() - 0.5) * 12, c.top - s.top + 6] : [W / 2, H * 0.2];
    };
    const sky = (): [number, number] => [W * (0.15 + Math.random() * 0.7), -10 - Math.random() * 40];

    const tick = () => {
      ctx.clearRect(0, 0, W, H);
      bits = bits.filter((b) => b.life < b.max && b.y < H + 20);
      for (const b of bits) {
        b.life++;
        b.vy += 0.12;
        b.vx *= 0.985;
        b.vy *= 0.985;
        b.x += b.vx + Math.sin((b.life + b.w * 10) / 12) * 0.35;
        b.y += b.vy;
        b.r += b.vr;
        const fade = Math.min(1, (b.max - b.life) / 30);
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(b.x, b.y);
        ctx.rotate(b.r);
        ctx.fillStyle = b.c;
        if (b.round) {
          ctx.beginPath();
          ctx.arc(0, 0, b.h / 1.6, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Flip in 3D: the width breathes as it tumbles.
          ctx.scale(1, Math.abs(Math.cos(b.life / 7 + b.w)));
          ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
        }
        ctx.restore();
      }
      raf = bits.length ? requestAnimationFrame(tick) : 0;
    };

    const start = window.setTimeout(() => {
      add(70, cup, true);
      window.setTimeout(() => add(50, cup, true), 260);
      window.setTimeout(() => add(40, sky, false), 500);
    }, 650);
    const shower = window.setInterval(() => {
      if (visible && document.visibilityState === 'visible') add(22, sky, false);
    }, 9000);
    const io = new IntersectionObserver(([e]) => {
      visible = Boolean(e?.isIntersecting);
    });
    io.observe(st);
    // Click the winner for another burst.
    const again = (ev: Event) => {
      if ((ev.target as Element).closest('.pd-col.is-1')) add(60, cup, true);
    };
    st.addEventListener('click', again);

    return () => {
      window.clearTimeout(start);
      window.clearInterval(shower);
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      st.removeEventListener('click', again);
    };
  }, [stage, canvas, key]);
}
