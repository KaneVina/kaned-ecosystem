import { useEffect, useRef } from 'react';
import { cn } from '@/lib/cn';
import { CountUp } from '@/components/ui/CountUp';

/*
 * The top three of today's board as a podium: the winner stands on the tall
 * middle block lifting a trophy while confetti bursts from it; second and
 * third wear silver and bronze medals. Motion is skipped for people who ask
 * for reduced motion.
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

function Step({ e }: { e: PodiumEntry }) {
  const m = Math.floor(e.seconds / 60);
  return (
    <div className={cn('pd-col', `is-${e.rank}`, e.me && 'is-me')}>
      <div className="pd-top">
        {e.rank === 1 ? <Champion /> : <MedalBadge rank={e.rank as 2 | 3} />}
        <div className="pd-who">
          <b title={e.email}>{e.email}</b>
          {e.me && <em>Bạn</em>}
        </div>
        <div className="pd-min">
          <CountUp value={m} /> <small>phút</small>
        </div>
      </div>
      <div className="pd-block">
        <span className="pd-num">{e.rank}</span>
      </div>
    </div>
  );
}

/** A figure lifting a gold cup over their head. */
function Champion() {
  return (
    <svg className="pd-champ" viewBox="0 0 120 150" aria-hidden>
      <defs>
        <linearGradient id="pd-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFE58A" />
          <stop offset=".45" stopColor="#FBBF24" />
          <stop offset="1" stopColor="#D97706" />
        </linearGradient>
        <linearGradient id="pd-shirt" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4F6EF7" />
          <stop offset="1" stopColor="#2547D0" />
        </linearGradient>
        <radialGradient id="pd-halo">
          <stop offset="0" stopColor="#FDE68A" stopOpacity=".85" />
          <stop offset="1" stopColor="#FDE68A" stopOpacity="0" />
        </radialGradient>
        <clipPath id="pd-cup-clip">
          <path d="M44 8h32v10c0 11-7 19-16 19s-16-8-16-19z" />
        </clipPath>
      </defs>
      <circle className="pd-halo" cx="60" cy="26" r="34" fill="url(#pd-halo)" />
      <g className="pd-body">
        {/* legs */}
        <path d="M52 112 L50 143" stroke="#1E2A4A" strokeWidth="9" strokeLinecap="round" />
        <ellipse cx="47" cy="146" rx="7" ry="3.5" fill="#111827" />
        <path d="M68 112 L70 143" stroke="#1E2A4A" strokeWidth="9" strokeLinecap="round" />
        <ellipse cx="73" cy="146" rx="7" ry="3.5" fill="#111827" />
        {/* torso */}
        <path d="M42 80c0-6 5-10 11-10h14c6 0 11 4 11 10v26c0 5-4 9-9 9H51c-5 0-9-4-9-9z" fill="url(#pd-shirt)" />
        <path d="M54 70l6 8 6-8" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="2" strokeLinejoin="round" />
        {/* arms up to the cup */}
        <g className="pd-arms">
          <path d="M45 78 Q36 60 45 40" fill="none" stroke="url(#pd-shirt)" strokeWidth="8" strokeLinecap="round" />
          <path d="M75 78 Q84 60 75 40" fill="none" stroke="url(#pd-shirt)" strokeWidth="8" strokeLinecap="round" />
          <circle cx="45" cy="38" r="5" fill="#F4C9A3" />
          <circle cx="75" cy="38" r="5" fill="#F4C9A3" />
          {/* the cup */}
          <g className="pd-cup">
            <path d="M44 12c-8 0-10 12 0 15" fill="none" stroke="url(#pd-gold)" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M76 12c8 0 10 12 0 15" fill="none" stroke="url(#pd-gold)" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M44 8h32v10c0 11-7 19-16 19s-16-8-16-19z" fill="url(#pd-gold)" />
            <g clipPath="url(#pd-cup-clip)">
              <rect className="pd-glint" x="30" y="0" width="7" height="44" fill="#fff" opacity=".55" transform="rotate(20 33 22)" />
            </g>
            <rect x="57" y="36" width="6" height="6" fill="#D97706" />
            <rect x="51" y="41" width="18" height="5" rx="1.5" fill="url(#pd-gold)" />
            <path d="M60 15l2 4 4.4.6-3.2 3 .8 4.4L60 25l-4 2 .8-4.4-3.2-3 4.4-.6z" fill="#fff" fillOpacity=".85" />
          </g>
        </g>
        {/* head */}
        <circle cx="60" cy="58" r="11" fill="#F4C9A3" />
        <path d="M49 56c0-8 5-12 11-12s11 4 11 12c-3-4-7-5-11-5s-8 1-11 5z" fill="#1E2A4A" />
        <path d="M55 61q5 4 10 0" fill="none" stroke="#7A4B2A" strokeWidth="1.6" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/** A silver or bronze medal on a ribbon. */
function MedalBadge({ rank }: { rank: 2 | 3 }) {
  const id = `pd-m${rank}`;
  const [a, b, c, rib1, rib2] =
    rank === 2 ? ['#F8FAFC', '#CBD5E1', '#94A3B8', '#4F6EF7', '#2547D0'] : ['#FBE1C6', '#E0A46F', '#B5652F', '#EF4444', '#B91C1C'];
  return (
    <svg className="pd-medal" viewBox="0 0 80 100" aria-hidden>
      <defs>
        <linearGradient id={`${id}-face`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset=".5" stopColor={b} />
          <stop offset="1" stopColor={c} />
        </linearGradient>
        <linearGradient id={`${id}-rim`} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={a} />
          <stop offset="1" stopColor={c} />
        </linearGradient>
        <clipPath id={`${id}-clip`}>
          <circle cx="40" cy="64" r="24" />
        </clipPath>
      </defs>
      <path d="M22 0h14l10 36H32z" fill={rib2} />
      <path d="M44 0h14L48 36H34z" fill={rib1} />
      <circle cx="40" cy="64" r="28" fill={`url(#${id}-rim)`} />
      <circle cx="40" cy="64" r="24" fill={`url(#${id}-face)`} />
      <circle cx="40" cy="64" r="19" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="1.5" strokeDasharray="2 3" />
      <g clipPath={`url(#${id}-clip)`}>
        <rect className="pd-glint" x="10" y="30" width="8" height="70" fill="#fff" opacity=".6" transform="rotate(25 14 64)" />
      </g>
      <text x="40" y="72" textAnchor="middle" fontSize="22" fontWeight="800" fill={c} style={{ fontFamily: 'inherit' }}>
        {rank}
      </text>
    </svg>
  );
}

/* ───────────────────────────── confetti ───────────────────────────── */

const COLORS = ['#FBBF24', '#F59E0B', '#4F6EF7', '#2547D0', '#22C55E', '#EF4444', '#EC4899', '#06B6D4'];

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
      const c = st.querySelector('.pd-cup')?.getBoundingClientRect();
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
