import { useCallback, useSyncExternalStore } from 'react';

/** The header in white or in black. White by default; the choice is kept on this device. */
export type BarTheme = 'dark' | 'light';
const KEY = 'kaned.bar';
const listeners = new Set<() => void>();

let picked: BarTheme = 'light';
try {
  if (window.localStorage.getItem(KEY) === 'dark') picked = 'dark';
} catch {
  /* storage unavailable: white */
}

// On a page that has gone dark (a video's light, see lib/ambientPref.ts) a white header would glare.
export const pageDark = () => document.documentElement.classList.contains('amb-page');

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  const watch = new MutationObserver(cb);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    picked = e.newValue === 'dark' ? 'dark' : 'light';
    cb();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(cb);
    watch.disconnect();
    window.removeEventListener('storage', onStorage);
  };
};

export function useBarTheme() {
  const theme = useSyncExternalStore<BarTheme>(
    subscribe,
    () => (pageDark() ? 'dark' : picked),
    () => 'light',
  );
  const setTheme = useCallback((next: BarTheme) => {
    picked = next;
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      /* storage unavailable: the choice lasts until reload */
    }
    listeners.forEach((l) => l());
  }, []);
  return [theme, setTheme] as const;
}
