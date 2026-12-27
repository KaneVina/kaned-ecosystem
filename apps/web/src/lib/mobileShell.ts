import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';

/*
 * The phone layout of the signed-in shell (Instagram-like): a header with only the logo that slides away
 * while you read down and comes back as soon as you scroll up, and a floating tab bar at the bottom.
 *
 * It applies on phones, and in the installed app (PWA) on touch tablets. Keep this query in step with
 * the one in styles/mobile-shell.css: CSS cannot read it from here.
 */
export const MOBILE_SHELL_QUERY = '(max-width: 767px), (display-mode: standalone) and (pointer: coarse) and (max-width: 1024px)';

const media = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(MOBILE_SHELL_QUERY) : null);
const subscribe = (cb: () => void) => {
  const m = media();
  m?.addEventListener('change', cb);
  return () => m?.removeEventListener('change', cb);
};

/** True while the phone layout is on. */
export function useMobileShell() {
  return useSyncExternalStore(
    subscribe,
    () => media()?.matches ?? false,
    () => false,
  );
}

/** How far the page must scroll before the header may leave, and how much travel either way flips it. */
const TOP = 72;
const DOWN = 10;
const UP = 28;

/**
 * Tucks the phone header away on the way down and brings it back on the way up, by toggling
 * `nav-tucked` on <html>; the CSS slides the header and moves sticky bars up into its place.
 * The header always shows near the top of the page, while the page is locked under a sheet or dialog,
 * and while focus is inside it.
 */
export function useTuckingNav(enabled: boolean) {
  useEffect(() => {
    const root = document.documentElement;
    if (!enabled) {
      root.classList.remove('nav-tucked');
      return;
    }
    let last = Math.max(0, window.scrollY);
    let travel = 0;
    let tucked = root.classList.contains('nav-tucked');
    let raf = 0;
    const set = (on: boolean) => {
      if (on === tucked) return;
      tucked = on;
      root.classList.toggle('nav-tucked', on);
    };
    const tick = () => {
      raf = 0;
      const y = window.scrollY;
      const max = root.scrollHeight - window.innerHeight;
      // Rubber-band past either end (iOS) says nothing about the reader's direction.
      if (y < 0 || y > max + 1) return;
      const dy = y - last;
      last = y;
      if (document.body.classList.contains('no-scroll')) return;
      if (document.querySelector('header.nav')?.contains(document.activeElement)) return set(false);
      if (y < TOP) {
        travel = 0;
        return set(false);
      }
      if (dy > 0) {
        travel = travel > 0 ? travel + dy : dy;
        if (travel > DOWN) set(true);
      } else if (dy < 0) {
        travel = travel < 0 ? travel + dy : dy;
        if (travel < -UP) set(false);
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const onFocus = (e: FocusEvent) => {
      if ((e.target as Element | null)?.closest?.('header.nav')) set(false);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('focusin', onFocus);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('focusin', onFocus);
      root.classList.remove('nav-tucked');
    };
  }, [enabled]);
}

/**
 * The browser and installed-app status bar takes the header's colour on phones, as in native apps,
 * instead of a cobalt band above a white header; dark (ambient) pages get a dark bar. Restored on leaving.
 */
export function useShellThemeColor(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) return;
    const before = meta.content;
    const root = document.documentElement;
    const apply = () => {
      const dark = root.classList.contains('amb-page') || root.dataset.theme === 'dark';
      const want = dark ? '#0F0F10' : '#FFFFFF';
      if (meta.content !== want) meta.content = want;
    };
    apply();
    const watch = new MutationObserver(apply);
    watch.observe(root, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    return () => {
      watch.disconnect();
      meta.content = before;
    };
  }, [enabled]);
}

/** What pages inside the shell can ask of it. */
export interface ShellApi {
  /** Open the phone account sheet (profile, notifications, saved, sign out). */
  openAccount: () => void;
  /** Open the phone tools sheet. */
  openTools: () => void;
}

export const ShellContext = createContext<ShellApi | null>(null);
export const useShell = () => useContext(ShellContext);

/** Bars fixed to the bottom of the screen on phones: the tab bar, and the bars some pages stack on it (document actions, the vote editor). */
const BOTTOM_BARS = '.tabbar, .dp-mobilebar, .vt-ed-bar';
/** Bars that stick to the bottom of their page (next / previous in practice, a tool's output): Kai keeps clear of where they stick. */
const STICKY_BARS = '.dk-min .dk-qfoot, .bt-out, .vec-submitbar';

/**
 * Pixels the phone tab bar (and any bar stacked on it) takes up at the bottom of the screen, 0 without
 * them, so things that float in a corner (Kai) can sit above.
 */
export function useTabbarFloor(pathname: string) {
  const mobile = useMobileShell();
  const [floor, setFloor] = useState(0);
  useEffect(() => {
    if (!mobile) {
      setFloor(0);
      return;
    }
    let raf = 0;
    const measure = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        let top = window.innerHeight;
        document.querySelectorAll<HTMLElement>(BOTTOM_BARS).forEach((bar) => {
          const r = bar.getBoundingClientRect();
          if (r.height > 0 && getComputedStyle(bar).position === 'fixed') top = Math.min(top, r.top);
        });
        const stuckAt = top;
        document.querySelectorAll<HTMLElement>(STICKY_BARS).forEach((bar) => {
          if (bar.offsetHeight > 0 && getComputedStyle(bar).position === 'sticky') top = Math.min(top, stuckAt - bar.offsetHeight);
        });
        setFloor(Math.max(0, Math.round(window.innerHeight - top)));
      });
    };
    measure();
    // A page's own bar mounts a moment after the route changes.
    const later = window.setTimeout(measure, 600);
    const latest = window.setTimeout(measure, 1800);
    window.addEventListener('resize', measure);
    // Exam mode hides the tab bar; the class on <html> says when.
    const watch = new MutationObserver(measure);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(later);
      window.clearTimeout(latest);
      window.removeEventListener('resize', measure);
      watch.disconnect();
    };
  }, [mobile, pathname]);
  return floor;
}
