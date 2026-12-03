import { useEffect } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router-dom';

/** Links inside these areas open the next page as a circle growing from the click. */
const AREAS = 'header.nav, .menu-tools, .drawer';

type VT = { ready: Promise<void>; finished: Promise<void> };
type DocVT = Document & { startViewTransition?: (cb: () => void) => VT };

/**
 * Page change from the header, the tools menu and the phone drawer: the new page spreads out
 * from where you clicked while the old one settles back a touch, like a theme switch on modern sites.
 * Falls back to a plain navigation where the browser lacks View Transitions or motion is reduced.
 */
export function useRevealNav() {
  const navigate = useNavigate();
  useEffect(() => {
    const doc = document as DocVT;
    const onClick = (e: MouseEvent) => {
      if (!doc.startViewTransition || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || !a.closest(AREAS) || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const to = url.pathname + url.search + url.hash;
      if (to === window.location.pathname + window.location.search + window.location.hash) return;

      e.preventDefault();
      let x = e.clientX;
      let y = e.clientY;
      if (!x && !y) {
        // Keyboard: start from the link itself.
        const r = a.getBoundingClientRect();
        x = r.left + r.width / 2;
        y = r.top + r.height / 2;
      }
      const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
      const root = document.documentElement;
      root.classList.add('vt-reveal');
      const vt = doc.startViewTransition(() => {
        flushSync(() => navigate(to));
        window.scrollTo(0, 0);
      });
      vt.ready
        .then(() => {
          root.animate(
            { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
            { duration: 720, easing: 'cubic-bezier(.65, 0, .25, 1)', pseudoElement: '::view-transition-new(root)' },
          );
          root.animate(
            { transform: ['scale(1)', 'scale(.985)'], filter: ['brightness(1)', 'brightness(.92)'] },
            { duration: 720, easing: 'cubic-bezier(.65, 0, .25, 1)', pseudoElement: '::view-transition-old(root)' },
          );
        })
        .catch(() => undefined);
      vt.finished.finally(() => {
        // The page-in fade was held back during the reveal; don't let it replay afterwards.
        document.getElementById('app')?.classList.remove('page-in');
        root.classList.remove('vt-reveal');
      });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [navigate]);
}
