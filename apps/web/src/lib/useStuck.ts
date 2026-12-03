import { useEffect, useRef, useState } from 'react';

/**
 * Keeps a bar visible while the page scrolls: once its slot passes under the site header the bar
 * is pinned there (fixed, same left and width as the slot), and the slot keeps its height so
 * nothing below jumps. Returns the slot ref, whether it is pinned, and the pinned box.
 */
export function useStuck<T extends HTMLElement>() {
  const slot = useRef<T>(null);
  const [box, setBox] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  useEffect(() => {
    let raf = 0;
    const measure = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = slot.current;
        if (!el) return;
        const header = document.querySelector<HTMLElement>('header.nav');
        const hs = header ? getComputedStyle(header) : null;
        const top = header && hs && (hs.position === 'sticky' || hs.position === 'fixed') ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
        const r = el.getBoundingClientRect();
        if (r.top < top + 8) setBox({ top: top + 8, left: r.left, width: r.width, height: r.height });
        else setBox(null);
      });
    };
    measure();
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, []);
  return { slot, stuck: box };
}
