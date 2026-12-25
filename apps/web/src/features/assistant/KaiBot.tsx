import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import type { Mood } from './brain';
import { forks, jag, reducedMotion, rnd, strike, type Pt } from './bolt';

export type BotMood = Mood | 'sleep' | 'listen';

/**
 * Kai: a cobalt robot with Kaned's lightning bolt for an antenna and an edge-lit glass screen for
 * a face. The face is an LED display: block eyes cut by scan lines, a mouth of straight segments
 * that turns into a sound wave when it talks or listens. It blinks, follows the pointer with its
 * eyes, changes face with its mood, and every few seconds a bolt of lightning cracks through it, like the bolt that
 * runs through the KANED logo.
 *
 * zap: strike now and then by itself. zapKey: strike whenever it changes (a new answer).
 * onZap: called as a strike starts, so the frame around Kai can join in.
 */
export function KaiBot({
  mood = 'idle',
  size = 56,
  track = true,
  zap = false,
  zapKey,
  onZap,
  className,
}: {
  mood?: BotMood;
  size?: number;
  track?: boolean;
  zap?: boolean;
  zapKey?: number;
  onZap?: () => void;
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const root = useRef<SVGSVGElement>(null);
  const eyes = useRef<SVGGElement>(null);
  const zapG = useRef<SVGGElement>(null);
  const busy = useRef(false);
  const onZapRef = useRef(onZap);
  onZapRef.current = onZap;
  const [blink, setBlink] = useState(false);
  const [charged, setCharged] = useState(false);

  // Blink at random, sometimes twice.
  useEffect(() => {
    if (mood === 'sleep' || reducedMotion()) return;
    let t: ReturnType<typeof setTimeout>;
    const loop = () => {
      t = setTimeout(() => {
        setBlink(true);
        setTimeout(() => setBlink(false), 150);
        if (Math.random() < 0.22) setTimeout(() => (setBlink(true), setTimeout(() => setBlink(false), 140)), 300);
        loop();
      }, 2200 + Math.random() * 4200);
    };
    loop();
    return () => clearTimeout(t);
  }, [mood]);

  // Eyes follow the pointer (a few pixels, eased).
  useEffect(() => {
    if (!track || reducedMotion()) return;
    let raf = 0;
    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;
    const step = () => {
      cx += (tx - cx) * 0.22;
      cy += (ty - cy) * 0.22;
      eyes.current?.setAttribute('transform', `translate(${cx.toFixed(2)} ${cy.toFixed(2)})`);
      raf = Math.abs(tx - cx) + Math.abs(ty - cy) > 0.02 ? requestAnimationFrame(step) : 0;
    };
    const onMove = (e: PointerEvent) => {
      const el = root.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / 260);
      tx = (dx / d) * 2.6 * k;
      ty = (dy / d) * 1.9 * k;
      if (!raf) raf = requestAnimationFrame(step);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(raf);
    };
  }, [track]);

  /** One bolt: from the antenna tip, down into the shell, zigzagging across the visor and out past an ear. */
  const fire = useCallback(() => {
    const g = zapG.current;
    if (!g || busy.current || reducedMotion() || mood === 'sleep') return;
    busy.current = true;
    const ltr = Math.random() < 0.5;
    const xs = ltr ? [15, 25, 39, 50] : [50, 39, 25, 15];
    const way: Pt[] = [
      [32 + rnd(-1, 1), -4],
      [32 + rnd(-2, 2), 10],
      [xs[0]!, rnd(21, 27)],
      [xs[1]!, rnd(36, 45)],
      [xs[2]!, rnd(21, 28)],
      [xs[3]!, rnd(37, 45)],
      [ltr ? 61 : 3, rnd(30, 36)],
      [ltr ? 72 : -8, rnd(26, 40)],
    ];
    const main = jag(way, 0.2, 2);
    setCharged(true);
    onZapRef.current?.();
    void strike(g, main, { run: 620, branches: forks(main, Math.random() < 0.6 ? 2 : 1, 11), widths: { glow: 4.6, core: 1.8, hot: 0.75 }, filter: `url(#kz${uid})` }).then(() => {
      busy.current = false;
    });
    setTimeout(() => setCharged(false), 760);
  }, [mood, uid]);

  // Now and then, while Kai is on screen and the tab is in front.
  useEffect(() => {
    if (!zap || reducedMotion()) return;
    let seen = true;
    let t: ReturnType<typeof setTimeout>;
    const io = new IntersectionObserver(([e]) => {
      seen = Boolean(e?.isIntersecting);
    });
    if (root.current) io.observe(root.current);
    const loop = (wait: number) => {
      t = setTimeout(() => {
        if (seen && !document.hidden) fire();
        loop(rnd(5600, 9000));
      }, wait);
    };
    loop(rnd(1400, 2800));
    return () => {
      clearTimeout(t);
      io.disconnect();
    };
  }, [zap, fire]);

  // And right away when told to (a new answer arrived).
  const firstKey = useRef(zapKey);
  useEffect(() => {
    if (zapKey === undefined || zapKey === firstKey.current) return;
    fire();
  }, [zapKey, fire]);

  const happy = mood === 'happy' || mood === 'wave';
  const closed = mood === 'sleep';
  return (
    <svg
      ref={root}
      className={cn('kai-bot', `is-${mood}`, blink && 'is-blink', charged && 'is-charged', className)}
      width={size}
      height={size}
      viewBox="-6 -8 76 78"
      role="img"
      aria-label="Kai"
    >
      <defs>
        <linearGradient id={`kh${uid}`} x1="0" y1="0" x2=".85" y2="1">
          <stop offset="0" stopColor="#5A80FF" />
          <stop offset=".45" stopColor="#2448D8" />
          <stop offset="1" stopColor="#0F2270" />
        </linearGradient>
        <linearGradient id={`kf${uid}`} x1="0" y1="0" x2=".4" y2="1">
          <stop offset="0" stopColor="#0E1A4A" />
          <stop offset=".5" stopColor="#070D2B" />
          <stop offset="1" stopColor="#030617" />
        </linearGradient>
        <linearGradient id={`kr${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7FF0FF" />
          <stop offset=".45" stopColor="#3E7BFF" stopOpacity=".55" />
          <stop offset="1" stopColor="#7FE3FF" stopOpacity=".95" />
        </linearGradient>
        <linearGradient id={`ks${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7FE3FF" stopOpacity="0" />
          <stop offset=".85" stopColor="#7FE3FF" stopOpacity=".22" />
          <stop offset="1" stopColor="#C9F6FF" stopOpacity=".5" />
        </linearGradient>
        <linearGradient id={`ke${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F4FDFF" />
          <stop offset=".5" stopColor="#8DEBFF" />
          <stop offset="1" stopColor="#2FC4FF" />
        </linearGradient>
        <radialGradient id={`kc${uid}`} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#7FE3FF" stopOpacity=".55" />
          <stop offset="1" stopColor="#7FE3FF" stopOpacity="0" />
        </radialGradient>
        <pattern id={`kp${uid}`} width="2.2" height="2.2" patternUnits="userSpaceOnUse">
          <rect x=".7" y=".7" width=".8" height=".8" fill="#7FA8FF" opacity=".16" />
        </pattern>
        {/* the dark lines between LED rows */}
        <pattern id={`kl${uid}`} width="10" height="2.4" patternUnits="userSpaceOnUse" y="27">
          <rect width="10" height="2.4" fill="#fff" />
          <rect y="1.95" width="10" height=".45" fill="#000" opacity=".72" />
        </pattern>
        <mask id={`km${uid}`} maskUnits="userSpaceOnUse" x="8" y="16" width="48" height="36">
          <rect x="8" y="16" width="48" height="36" fill={`url(#kl${uid})`} />
        </mask>
        <clipPath id={`kv${uid}`}>
          <rect x="10.6" y="18.6" width="42.8" height="30" rx="10.5" />
        </clipPath>
        <filter id={`kg${uid}`} x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="1.3" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id={`kz${uid}`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="1.6" />
        </filter>
      </defs>

      {/* energy behind Kai, bright for a beat when lightning hits */}
      <circle className="kai-aura" cx="32" cy="32" r="34" fill={`url(#kc${uid})`} />

      <g className="kai-body">
        {/* antenna: Kaned's bolt on a mast with a node */}
        <g className="kai-antenna">
          <path d="M32 12 V4.5" stroke="#0F2270" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="32" cy="5" r="1.6" fill="#7FE3FF" className="kai-node" />
          <path className="kai-bolt" d="M34.6 -6.2 L28.6 1.6 H32.4 L30.2 7.8 L36.4 -0.2 H32.6 Z" fill="#FFB547" stroke="#E08A00" strokeWidth=".6" strokeLinejoin="round" filter={`url(#kg${uid})`} />
        </g>
        {/* ear modules with level LEDs */}
        <rect x="0.5" y="23.5" width="8" height="18" rx="3.5" fill="#0F2270" />
        <rect x="55.5" y="23.5" width="8" height="18" rx="3.5" fill="#0F2270" />
        {[0, 1, 2].map((i) => (
          <g key={i} className="kai-led" style={{ animationDelay: `${i * 0.18}s` }}>
            <rect x="3" y={27.2 + i * 4} width="3" height="2.2" rx="1" fill="#7FE3FF" />
            <rect x="58" y={27.2 + i * 4} width="3" height="2.2" rx="1" fill="#7FE3FF" />
          </g>
        ))}
        {/* shell */}
        <rect x="6" y="11" width="52" height="44" rx="16" fill={`url(#kh${uid})`} />
        <rect x="6.6" y="11.6" width="50.8" height="42.8" rx="15.4" fill="none" stroke="rgba(255,255,255,.22)" strokeWidth=".9" />
        <path d="M17 15.2 Q32 11.4 47 15.2" stroke="rgba(255,255,255,.5)" strokeWidth="1.8" strokeLinecap="round" fill="none" />
        {/* chin: a speaker grille */}
        <g fill="#0A1A5C" opacity=".75">
          <rect x="26" y="50.8" width="3.2" height="1.2" rx=".6" />
          <rect x="30.4" y="50.8" width="3.2" height="1.2" rx=".6" />
          <rect x="34.8" y="50.8" width="3.2" height="1.2" rx=".6" />
        </g>
        {/* screen: edge-lit black glass over an LED matrix, with a scan line */}
        <rect x="9.4" y="17.4" width="45.2" height="32.4" rx="11.7" fill="#0A1650" />
        <rect x="10.6" y="18.6" width="42.8" height="30" rx="10.5" fill={`url(#kf${uid})`} />
        <g clipPath={`url(#kv${uid})`}>
          <rect x="10.6" y="18.6" width="42.8" height="30" fill={`url(#kp${uid})`} />
          <rect className="kai-scan" x="10.6" y="12" width="42.8" height="7" fill={`url(#ks${uid})`} />
          <rect className="kai-flash" x="10.6" y="18.6" width="42.8" height="30" fill="#9FEFFF" opacity="0" />
          <path d="M10 18 H31 L21 49 H10 Z" fill="#fff" opacity=".045" />
        </g>
        <rect className="kai-rim" x="10.6" y="18.6" width="42.8" height="30" rx="10.5" fill="none" stroke={`url(#kr${uid})`} strokeWidth="1.1" />

        <g ref={eyes} className="kai-eyes">
          <g mask={`url(#km${uid})`}>
            {closed ? (
              <g fill="#4FA8E8">
                <rect x="20" y="33.2" width="8" height="1.7" rx=".5" />
                <rect x="36" y="33.2" width="8" height="1.7" rx=".5" />
              </g>
            ) : happy ? (
              <g stroke={`url(#ke${uid})`} strokeWidth="2.9" strokeLinejoin="miter" strokeLinecap="butt" fill="none" filter={`url(#kg${uid})`}>
                <path d="M19.4 35.4 L24 29.6 L28.6 35.4" />
                <path d="M35.4 35.4 L40 29.6 L44.6 35.4" />
              </g>
            ) : (
              <g className="kai-eye-pair" filter={`url(#kg${uid})`} fill={`url(#ke${uid})`}>
                {mood === 'sorry' ? (
                  <>
                    <path className="kai-eye" d="M20 31.6 L28 28.4 V37 H20 Z" />
                    <path className="kai-eye" d="M44 31.6 L36 28.4 V37 H44 Z" />
                  </>
                ) : (
                  <>
                    <path className="kai-eye" d="M21.8 27.2 H28 V35.2 L26.2 37 H20 V29 Z" />
                    <path className="kai-eye" d="M42.2 27.2 H36 V35.2 L37.8 37 H44 V29 Z" />
                  </>
                )}
              </g>
            )}
          </g>
        </g>

        {/* mouth: straight LED segments; a sound wave while it talks or listens */}
        {mood === 'talk' || mood === 'listen' ? (
          <g className="kai-eq" fill="#7FE3FF">
            {[2.2, 4.2, 5.4, 4.2, 2.2].map((h, i) => (
              <rect key={i} x={26.4 + i * 2.4} y={42.4 - h / 2} width="1.5" height={h} rx=".4" style={{ animationDelay: `${i * -0.13}s` }} />
            ))}
          </g>
        ) : mood === 'think' ? (
          <g className="kai-seg" fill="#7FE3FF">
            {[0, 1, 2].map((i) => (
              <rect key={i} x={27.2 + i * 3.4} y="41.5" width="2.6" height="1.7" rx=".4" style={{ animationDelay: `${i * 0.18}s` }} />
            ))}
          </g>
        ) : (
          <path
            d={mood === 'sorry' ? 'M27.6 43.4 L29.6 41.4 H34.4 L36.4 43.4' : closed ? 'M29.4 42.4 H34.6' : happy ? 'M25.8 40.6 L28.8 43.6 H35.2 L38.2 40.6' : 'M27.6 41.2 L29.4 43 H34.6 L36.4 41.2'}
            stroke={closed ? '#4FA8E8' : '#7FE3FF'}
            strokeWidth="1.7"
            strokeLinejoin="miter"
            fill="none"
          />
        )}

        {/* waving hand */}
        {mood === 'wave' && (
          <g className="kai-hand">
            <path d="M56 50 Q62 47 63 41" stroke="#0F2270" strokeWidth="3.2" strokeLinecap="round" fill="none" />
            <circle cx="63.4" cy="39.2" r="3.6" fill="#2448D8" stroke="#0F2270" strokeWidth="1" />
          </g>
        )}
      </g>

      {/* the lightning lives above everything */}
      <g ref={zapG} className="kai-zap" />

      {mood === 'think' && (
        <g className="kai-dots" fill="#2448D8">
          <circle cx="55" cy="6" r="2" />
          <circle cx="61" cy="1" r="2.4" />
          <circle cx="67.5" cy="-4" r="2.8" />
        </g>
      )}
      {mood === 'sleep' && (
        <g className="kai-z" fill="#2448D8" fontFamily="Arial Black, Arial, sans-serif" fontWeight="900">
          <text x="54" y="8" fontSize="9">z</text>
          <text x="61" y="0" fontSize="7">z</text>
        </g>
      )}
      {mood === 'listen' && (
        <g className="kai-waves" stroke="#2448D8" strokeWidth="1.8" fill="none" strokeLinecap="round">
          <path d="M-2 26 Q-5 32.5 -2 39" />
          <path d="M66 26 Q69 32.5 66 39" />
        </g>
      )}
    </svg>
  );
}
