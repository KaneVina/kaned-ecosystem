import { useEffect, useRef, type RefObject } from 'react';

/**
 * Kai and the pointer: when the pointer comes near the launcher, a thin electric arc reaches out from
 * Kai's antenna to the pointer, flickering, and Kai leans a little toward it (magnet). Very close,
 * the arc brightens and the pointer gets a small spark ring. Draws only while the pointer is near;
 * off on touch screens and with reduced motion.
 */
const REACH = 240;
const CLOSE = 110;

export function CursorLink({ target, active }: { target: RefObject<HTMLElement>; active: boolean }) {
  const svg = useRef<SVGSVGElement>(null);
  const arc = useRef<SVGPathElement>(null);
  const glow = useRef<SVGPathElement>(null);
  const ring = useRef<SVGCircleElement>(null);

  useEffect(() => {
    if (!active) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || (window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(any-pointer: fine)').matches)) return;
    let px = -1e4;
    let py = -1e4;
    let raf = 0;
    let lean = { x: 0, y: 0 };
    const hide = () => {
      svg.current?.classList.remove('is-on', 'is-close');
      const el = target.current;
      if (el) el.style.translate = '';
    };
    const frame = () => {
      raf = 0;
      const el = target.current;
      if (!el || !arc.current || !glow.current || !ring.current || !svg.current) return;
      const r = el.getBoundingClientRect();
      if (!r.width) return hide();
      const ax = r.left + r.width / 2;
      const ay = r.top + r.height * 0.12; // the antenna
      const dx = px - ax;
      const dy = py - ay;
      const dist = Math.hypot(dx, dy);
      const inside = px >= r.left && px <= r.right && py >= r.top && py <= r.bottom;
      if (dist > REACH || inside) {
        hide();
        return;
      }
      const k = 1 - dist / REACH; // 0 far → 1 near
      // Magnet: lean toward the pointer, at most 7 px.
      lean = { x: lean.x + ((dx / dist) * 7 * k - lean.x) * 0.25, y: lean.y + ((dy / dist) * 7 * k - lean.y) * 0.25 };
      el.style.translate = `${lean.x.toFixed(1)}px ${lean.y.toFixed(1)}px`;
      // A jagged bolt along the line, re-drawn every frame so it crackles.
      const n = Math.max(5, Math.round(dist / 22));
      const nx = -dy / dist;
      const ny = dx / dist;
      let d = `M${ax.toFixed(1)} ${ay.toFixed(1)}`;
      for (let i = 1; i < n; i++) {
        const t = i / n;
        const amp = (Math.random() - 0.5) * 16 * Math.sin(Math.PI * t) * (0.6 + k * 0.6);
        d += ` L${(ax + dx * t + nx * amp).toFixed(1)} ${(ay + dy * t + ny * amp).toFixed(1)}`;
      }
      d += ` L${px.toFixed(1)} ${py.toFixed(1)}`;
      arc.current.setAttribute('d', d);
      glow.current.setAttribute('d', d);
      ring.current.setAttribute('cx', String(px));
      ring.current.setAttribute('cy', String(py));
      svg.current.style.setProperty('--k', k.toFixed(2));
      svg.current.classList.add('is-on');
      svg.current.classList.toggle('is-close', dist < CLOSE);
      raf = requestAnimationFrame(frame);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      px = e.clientX;
      py = e.clientY;
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const onLeave = () => {
      px = py = -1e4;
      hide();
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('mouseleave', onLeave);
      hide();
    };
  }, [active, target]);

  return (
    <svg ref={svg} className="kai-link" aria-hidden>
      <defs>
        <filter id="kai-link-glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>
      <path ref={glow} className="kai-link-glow" filter="url(#kai-link-glow)" />
      <path ref={arc} className="kai-link-arc" />
      <circle ref={ring} className="kai-link-ring" r="9" />
    </svg>
  );
}
