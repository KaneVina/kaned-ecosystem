import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

/*
 * Shown once when the learner reaches first place on today's board. Closing
 * it keeps it closed while they stay first; dropping out of first place and
 * winning it back (or a new day) shows it again.
 */

const KEY = 'kaned.rank1.seen';
const today = () => new Date().toLocaleDateString('sv-SE');
const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
const write = (v: string | null) => {
  try {
    if (v) localStorage.setItem(KEY, v);
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: the modal may show again, which is harmless */
  }
};

export function useRankOne(rank: number | null | undefined, show: boolean) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!show || rank == null) return;
    if (rank !== 1) {
      write(null);
      return;
    }
    if (read() !== today()) setOpen(true);
  }, [rank, show]);
  const close = () => {
    write(today());
    setOpen(false);
  };
  return { open, close };
}

export function RankOneModal({ minutes, lead, onClose }: { minutes: number; lead: number | null; onClose: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = () => {
    setLeaving(true);
    window.setTimeout(onClose, 380);
  };
  useEffect(() => {
    btn.current?.focus({ preventScroll: true });
    const k = (e: KeyboardEvent) => e.key === 'Escape' && done();
    window.addEventListener('keydown', k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', k);
      document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useCannons(canvas);

  return createPortal(
    <div className={`r1 ${leaving ? 'is-leaving' : ''}`} role="dialog" aria-modal="true" aria-labelledby="r1-title" onClick={(e) => e.target === e.currentTarget && done()}>
      <canvas ref={canvas} className="r1-confetti" aria-hidden />
      <div className="r1-card">
        <button type="button" className="r1-x" aria-label="Đóng" onClick={done}>
          <X className="ic ic-sm" />
        </button>
        <div className="r1-stage" aria-hidden>
          <div className="r1-rays" />
          <div className="r1-glow" />
          {Array.from({ length: 9 }, (_, i) => (
            <i key={i} className="r1-spark" style={{ ['--i' as string]: i }} />
          ))}
          <svg className="r1-cup" viewBox="0 0 120 130">
            <defs>
              <linearGradient id="r1-gold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#FFF3B0" />
                <stop offset=".35" stopColor="#FCD34D" />
                <stop offset=".7" stopColor="#F59E0B" />
                <stop offset="1" stopColor="#B45309" />
              </linearGradient>
              <linearGradient id="r1-gold2" x1="1" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#FDE68A" />
                <stop offset="1" stopColor="#92400E" />
              </linearGradient>
              <clipPath id="r1-clip">
                <path d="M30 10h60v24c0 22-13 38-30 38S30 56 30 34z" />
              </clipPath>
            </defs>
            <path d="M30 18c-17 0-19 26 2 30" fill="none" stroke="url(#r1-gold2)" strokeWidth="6" strokeLinecap="round" />
            <path d="M90 18c17 0 19 26-2 30" fill="none" stroke="url(#r1-gold2)" strokeWidth="6" strokeLinecap="round" />
            <path d="M30 10h60v24c0 22-13 38-30 38S30 56 30 34z" fill="url(#r1-gold)" />
            <g clipPath="url(#r1-clip)">
              <rect className="r1-glint" x="20" y="-10" width="14" height="100" fill="#fff" opacity=".55" />
            </g>
            <path d="M60 22l4.7 9.5 10.5 1.5-7.6 7.4 1.8 10.4L60 45.9l-9.4 4.9 1.8-10.4-7.6-7.4 10.5-1.5z" fill="#fff" fillOpacity=".9" />
            <path d="M54 71h12l3 16H51z" fill="url(#r1-gold2)" />
            <rect x="40" y="86" width="40" height="10" rx="3" fill="url(#r1-gold)" />
            <rect x="34" y="96" width="52" height="16" rx="4" fill="#1F2A44" />
            <rect x="34" y="96" width="52" height="16" rx="4" fill="none" stroke="url(#r1-gold)" strokeWidth="1.5" />
            <text x="60" y="108" textAnchor="middle" fontSize="9" fontWeight="800" letterSpacing="1.5" fill="#FCD34D">
              TOP 1
            </text>
          </svg>
        </div>
        <p className="r1-kicker">Bảng xếp hạng hôm nay</p>
        <h2 id="r1-title" className="r1-title">Bạn đang dẫn đầu!</h2>
        <p className="r1-text">
          <b>{minutes} phút</b> học hôm nay đưa bạn lên hạng 1
          {lead != null && lead > 0 ? (
            <>
              , hơn người thứ hai <b>{lead} phút</b>.
            </>
          ) : (
            '.'
          )}{' '}
          Giữ nhịp này để ở lại trên đỉnh nhé.
        </p>
        <button ref={btn} type="button" className="r1-btn" onClick={done}>
          Tiếp tục giữ vững
        </button>
      </div>
    </div>,
    document.body,
  );
}

/* Confetti fired from both bottom corners, then a soft fall from the top. */
const COLORS = ['#FCD34D', '#F59E0B', '#FFF3B0', '#4F6EF7', '#A5B4FC', '#F472B6', '#34D399', '#ffffff'];
function useCannons(ref: React.RefObject<HTMLCanvasElement>) {
  useEffect(() => {
    const cv = ref.current;
    if (!cv || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let W = 0;
    let H = 0;
    const size = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      cv.width = W * dpr;
      cv.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    window.addEventListener('resize', size);
    type Bit = { x: number; y: number; vx: number; vy: number; r: number; vr: number; w: number; h: number; c: string; t: number; max: number; round: boolean };
    let bits: Bit[] = [];
    let raf = 0;
    const fire = (x: number, y: number, angle: number, spread: number, n: number, speed: number) => {
      for (let i = 0; i < n; i++) {
        const a = angle + (Math.random() - 0.5) * spread;
        const s = speed * (0.55 + Math.random() * 0.6);
        bits.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          r: Math.random() * 6,
          vr: (Math.random() - 0.5) * 0.35,
          w: 6 + Math.random() * 6,
          h: 3 + Math.random() * 5,
          c: COLORS[(Math.random() * COLORS.length) | 0]!,
          t: 0,
          max: 200 + Math.random() * 120,
          round: Math.random() < 0.2,
        });
      }
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const tick = () => {
      ctx.clearRect(0, 0, W, H);
      bits = bits.filter((b) => b.t < b.max && b.y < H + 30);
      for (const b of bits) {
        b.t++;
        b.vy += 0.16;
        b.vx *= 0.985;
        b.vy *= 0.985;
        b.x += b.vx + Math.sin((b.t + b.w * 9) / 11) * 0.5;
        b.y += b.vy;
        b.r += b.vr;
        ctx.save();
        ctx.globalAlpha = Math.min(1, (b.max - b.t) / 40);
        ctx.translate(b.x, b.y);
        ctx.rotate(b.r);
        ctx.fillStyle = b.c;
        if (b.round) {
          ctx.beginPath();
          ctx.arc(0, 0, b.h / 1.5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.scale(1, Math.abs(Math.cos(b.t / 6 + b.w)));
          ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
        }
        ctx.restore();
      }
      raf = bits.length ? requestAnimationFrame(tick) : 0;
    };
    const sp = Math.max(14, Math.min(22, H / 38));
    const t = [
      window.setTimeout(() => {
        fire(0, H, -Math.PI / 3.2, 0.7, 90, sp);
        fire(W, H, -Math.PI + Math.PI / 3.2, 0.7, 90, sp);
      }, 350),
      window.setTimeout(() => {
        fire(0, H * 0.85, -Math.PI / 2.8, 0.6, 60, sp * 0.9);
        fire(W, H * 0.85, -Math.PI + Math.PI / 2.8, 0.6, 60, sp * 0.9);
      }, 900),
      window.setTimeout(() => {
        for (let i = 0; i < 70; i++) fire(Math.random() * W, -20, Math.PI / 2, 0.4, 1, 2);
      }, 1500),
    ];
    return () => {
      t.forEach(clearTimeout);
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', size);
    };
  }, [ref]);
}
