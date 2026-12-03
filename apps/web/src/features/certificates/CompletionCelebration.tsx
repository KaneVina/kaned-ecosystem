import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Award, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { CertificateDto, CertificateKind } from '@kaned/shared';
import { CertificateFrame } from './Certificate';
import { CertificateViewer } from './CertificateViewer';
import { LEAVES, STEM } from './laurel';

/*
 * Shown once when a learner gets every question of a deck right: fireworks
 * and confetti, a gold emblem, and the two certificates they just earned.
 */
export function CompletionCelebration({ created, items, onClose }: { created: CertificateKind[]; items: CertificateDto[]; onClose: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const [view, setView] = useState<number | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const first = items.find((c) => c.kind === 'completion') ?? items[0]!;
  const expertOnly = !created.includes('completion');
  const hasExpert = items.some((c) => c.kind === 'expert');
  const ordered = [...items].sort((a, b) => (a.kind === 'completion' ? -1 : 1) - (b.kind === 'completion' ? -1 : 1));
  const done = () => {
    setLeaving(true);
    window.setTimeout(onClose, 420);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && view === null && done();
    window.addEventListener('keydown', k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', k);
      document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);
  useShow(canvas);
  // Fit the whole card in one screen: the certificate preview gives up height first.
  const [vh, setVh] = useState(() => window.innerHeight);
  useEffect(() => {
    const on = () => setVh(window.innerHeight);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  // Whatever is left over is closed by zooming the card out a little.
  const cardRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);
  const fitRef = useRef(1);
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const measure = () => {
      const natural = el.getBoundingClientRect().height / fitRef.current;
      const next = Math.min(1, Math.max(0.6, (window.innerHeight - 24) / natural));
      if (Math.abs(next - fitRef.current) > 0.01) {
        fitRef.current = next;
        setFit(next);
      }
    };
    measure();
    // Measure again once the entrance animation (which scales the card) has finished.
    const late = window.setTimeout(measure, 950);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.clearTimeout(late);
      window.removeEventListener('resize', measure);
    };
  }, []);
  const certW = Math.round(Math.max(140, Math.min(260, (vh - (vh < 860 ? 540 : 680)) / 0.707)));

  return createPortal(
    <div className={`cc ${leaving ? 'is-leaving' : ''}`} role="dialog" aria-modal="true" aria-labelledby="cc-title">
      <canvas ref={canvas} className="cc-sky" aria-hidden />
      <div className="cc-card" ref={cardRef} style={{ zoom: fit }}>
        <button type="button" className="cc-x" aria-label="Đóng" onClick={done}>
          <X className="ic ic-sm" />
        </button>
        <div className="cc-stage" aria-hidden>
          <div className="cc-rays" />
          <div className="cc-ring" />
          <svg className="cc-laurel" viewBox="0 0 220 200">
            {[false, true].map((flip) => (
              <g key={String(flip)} transform={flip ? 'translate(220 0) scale(-1 1)' : undefined}>
                <path d={STEM} fill="none" stroke="url(#cc-g)" strokeWidth="3.4" strokeLinecap="round" />
                {LEAVES.map((l, i) => (
                  <ellipse key={i} className="cc-leaf" style={{ animationDelay: `${0.5 + (i >> 1) * 0.07}s` }} cx={l.x} cy={l.y} rx="12" ry="5" transform={`rotate(${l.a} ${l.x} ${l.y})`} fill="url(#cc-g)" />
                ))}
              </g>
            ))}
            <defs>
              <linearGradient id="cc-g" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#FFF1B8" />
                <stop offset=".5" stopColor="#E8BE4A" />
                <stop offset="1" stopColor="#A67412" />
              </linearGradient>
            </defs>
          </svg>
          <div className="cc-medal">
            <Award className="cc-medal-ic" />
            <b>{first.subjectCode}</b>
          </div>
        </div>
        <p className="cc-kicker">{expertOnly ? 'Đã qua môn' : 'Hoàn thành 100%'}</p>
        <h2 id="cc-title" className="cc-title">
          {expertOnly ? `Chuyên gia ${first.subjectCode}` : `Bạn đã chinh phục ${first.subjectCode}`}
        </h2>
        <p className="cc-text">
          {expertOnly ? (
            <>
              Bạn đã hoàn thành khoá luyện đề và qua môn <b>{first.subjectName}</b>. Kaned trân trọng trao bạn <b>Chứng chỉ chuyên gia {first.subjectCode}</b>.
            </>
          ) : (
            <>
              Đúng toàn bộ <b>{first.questionCount} câu</b> trong <b>{first.chapterCount} chương</b> của khoá luyện đề {first.subjectName}.{' '}
              {hasExpert ? 'Bạn cũng đã qua môn, nên nhận luôn Chứng chỉ chuyên gia.' : 'Kaned trân trọng trao bạn Giấy chứng nhận hoàn thành.'}
            </>
          )}
        </p>
        <div className="cc-certs">
          {ordered.map((c, k) => (
            <button key={c.id} type="button" className="cc-cert" style={{ animationDelay: `${1 + k * 0.18}s` }} onClick={() => setView(k)}>
              <CertificateFrame c={c} width={certW} />
              <span>{c.kind === 'expert' ? 'Chứng chỉ chuyên gia' : 'Giấy chứng nhận hoàn thành'}</span>
            </button>
          ))}
        </div>
        {!hasExpert && (
          <p className="cc-note">
            Qua môn {first.subjectCode} (điểm và điều kiện qua môn ở mục Môn học) để nhận thêm <b>Chứng chỉ chuyên gia {first.subjectCode}</b>.
          </p>
        )}
        <div className="cc-actions">
          <button type="button" className="cc-btn" onClick={() => setView(0)}>
            Xem và tải chứng nhận
          </button>
          <Link to="/app/profile?tab=certs" className="cc-link" onClick={done}>
            Đã lưu trong Hồ sơ của bạn
          </Link>
        </div>
      </div>
      <CertificateViewer items={ordered} start={view ?? 0} open={view !== null} onClose={() => setView(null)} />
    </div>,
    document.body,
  );
}

/* Fireworks bursting over the page, then confetti from both bottom corners. */
const COLORS = ['#FCD34D', '#F59E0B', '#FFF3B0', '#60A5FA', '#A5B4FC', '#F472B6', '#34D399', '#ffffff'];
function useShow(ref: React.RefObject<HTMLCanvasElement>) {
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
    type P = { x: number; y: number; vx: number; vy: number; c: string; t: number; max: number; kind: 'spark' | 'paper'; r: number; vr: number; w: number; h: number };
    let ps: P[] = [];
    let raf = 0;
    const spark = (x: number, y: number) => {
      const c = COLORS[(Math.random() * COLORS.length) | 0]!;
      const n = 70;
      for (let i = 0; i < n; i++) {
        const a = (Math.PI * 2 * i) / n + Math.random() * 0.1;
        const s = 2.2 + Math.random() * 3.4;
        ps.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, c: Math.random() < 0.2 ? '#FFF8E1' : c, t: 0, max: 60 + Math.random() * 30, kind: 'spark', r: 0, vr: 0, w: 2.2, h: 2.2 });
      }
    };
    const paper = (x: number, y: number, angle: number, n: number, sp: number) => {
      for (let i = 0; i < n; i++) {
        const a = angle + (Math.random() - 0.5) * 0.7;
        const s = sp * (0.55 + Math.random() * 0.6);
        ps.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, c: COLORS[(Math.random() * COLORS.length) | 0]!, t: 0, max: 220 + Math.random() * 120, kind: 'paper', r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.35, w: 6 + Math.random() * 6, h: 3 + Math.random() * 5 });
      }
    };
    const tick = () => {
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, W, H);
      ps = ps.filter((p) => p.t < p.max && p.y < H + 30);
      for (const p of ps) {
        p.t++;
        if (p.kind === 'spark') {
          p.vy += 0.045;
          p.vx *= 0.975;
          p.vy *= 0.975;
          p.x += p.vx;
          p.y += p.vy;
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = Math.max(0, 1 - p.t / p.max);
          ctx.fillStyle = p.c;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 1.9, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha *= 0.35;
          ctx.beginPath();
          ctx.arc(p.x - p.vx * 2, p.y - p.vy * 2, 1.4, 0, Math.PI * 2);
          ctx.fill();
        } else {
          p.vy += 0.16;
          p.vx *= 0.985;
          p.vy *= 0.985;
          p.x += p.vx + Math.sin((p.t + p.w * 9) / 11) * 0.5;
          p.y += p.vy;
          p.r += p.vr;
          ctx.globalCompositeOperation = 'source-over';
          ctx.save();
          ctx.globalAlpha = Math.min(1, (p.max - p.t) / 40);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.r);
          ctx.fillStyle = p.c;
          ctx.scale(1, Math.abs(Math.cos(p.t / 6 + p.w)));
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
      raf = ps.length ? requestAnimationFrame(tick) : 0;
    };
    const go = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const timers: number[] = [];
    const at = (ms: number, f: () => void) => timers.push(window.setTimeout(() => (f(), go()), ms));
    const sp = Math.max(14, Math.min(22, H / 38));
    at(300, () => {
      paper(0, H, -Math.PI / 3.2, 110, sp);
      paper(W, H, -Math.PI + Math.PI / 3.2, 110, sp);
    });
    [500, 900, 1300, 1700, 2200, 2700, 3300, 3900, 4600].forEach((ms, i) =>
      at(ms, () => spark(W * (0.15 + ((i * 0.37) % 0.7)), H * (0.12 + ((i * 0.23) % 0.3)))),
    );
    at(2000, () => {
      for (let i = 0; i < 80; i++) paper(Math.random() * W, -20, Math.PI / 2, 1, 2);
    });
    return () => {
      timers.forEach(clearTimeout);
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', size);
    };
  }, [ref]);
}
