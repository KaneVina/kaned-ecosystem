import { useEffect, type RefObject } from 'react';
import { useSkyFx } from '@/lib/skyFxPref';

/**
 * A soft glow follows the pointer behind the greeting, and the name lights up as it gets close.
 * Only custom properties and data attributes on the h1 change; the text, the Typewriter and the
 * layout are never touched. One rAF loop, asleep once the values settle.
 */
export function useHeadingFx(ref: RefObject<HTMLElement>) {
  const on = useSkyFx();
  useEffect(() => {
    const el = ref.current;
    if (!el || !on) return;
    el.dataset.fx = '1';
    let raf = 0;
    let tx = 0;
    let ty = 0;
    let tLit = 0;
    let cx = 0;
    let cy = 0;
    let lit = 0;
    let near = 0;
    let tNear = 0;
    let px = -1;
    let py = -1;
    let hasPtr = false;

    const step = () => {
      raf = 0;
      const k = 0.2;
      cx += (tx - cx) * k;
      cy += (ty - cy) * k;
      lit += (tLit - lit) * 0.12;
      if (hasPtr) {
        const name = el.querySelector<HTMLElement>('.hi-name');
        if (name) {
          const r = name.getBoundingClientRect();
          const d = Math.hypot(px - (r.left + r.width / 2), py - (r.top + r.height / 2));
          tNear = Math.max(0, 1 - d / 170);
        }
      } else tNear = 0;
      near += (tNear - near) * 0.15;
      el.style.setProperty('--mx', `${cx.toFixed(1)}px`);
      el.style.setProperty('--my', `${cy.toFixed(1)}px`);
      el.style.setProperty('--lit', lit.toFixed(3));
      el.style.setProperty('--near', near.toFixed(3));
      if (near > 0.01) el.dataset.near = '1';
      else delete el.dataset.near;
      const settled = Math.abs(tx - cx) < 0.3 && Math.abs(ty - cy) < 0.3 && Math.abs(tLit - lit) < 0.01 && Math.abs(tNear - near) < 0.01;
      if (!settled) raf = requestAnimationFrame(step);
    };
    const wake = () => {
      if (!raf && document.visibilityState === 'visible') raf = requestAnimationFrame(step);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const r = el.getBoundingClientRect();
      tx = e.clientX - r.left;
      ty = e.clientY - r.top;
      px = e.clientX;
      py = e.clientY;
      hasPtr = true;
      const over = e.clientX >= r.left - 14 && e.clientX <= r.right + 14 && e.clientY >= r.top - 8 && e.clientY <= r.bottom + 8;
      tLit = over ? 1 : 0;
      wake();
    };
    const head = el.closest('.dash-head') ?? el;
    const onLeave = () => {
      hasPtr = false;
      tLit = 0;
      wake();
    };
    head.addEventListener('pointermove', onMove as EventListener, { passive: true });
    head.addEventListener('pointerleave', onLeave, { passive: true });

    // The faint sweep rests while the tab is hidden or the greeting is out of view.
    let visible = true;
    const sync = () => {
      el.dataset.fx = visible && document.visibilityState === 'visible' ? '1' : '0';
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      sync();
    });
    io.observe(el);
    document.addEventListener('visibilitychange', sync);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      head.removeEventListener('pointermove', onMove as EventListener);
      head.removeEventListener('pointerleave', onLeave);
      io.disconnect();
      document.removeEventListener('visibilitychange', sync);
      delete el.dataset.fx;
      delete el.dataset.near;
      ['--mx', '--my', '--lit', '--near'].forEach((p) => el.style.removeProperty(p));
    };
  }, [on, ref]);
}
