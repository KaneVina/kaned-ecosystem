import { useCallback, useEffect, useSyncExternalStore } from 'react';

const KEY = 'kaned.ambient';
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

/** Whether videos get the soft light around them ("Ánh sáng nền"). On by default; saved on this device. */
export function useAmbient() {
  const on = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      window.addEventListener('storage', cb);
      return () => {
        listeners.delete(cb);
        window.removeEventListener('storage', cb);
      };
    },
    read,
    () => true,
  );
  const set = useCallback((v: boolean) => {
    try {
      window.localStorage.setItem(KEY, v ? 'on' : 'off');
    } catch {
      /* storage unavailable: the choice lasts until reload */
    }
    listeners.forEach((l) => l());
  }, []);
  return [on, set] as const;
}

let pageUsers = 0;

/**
 * While a video is on a document page with "Ánh sáng nền" on, the whole page goes dark like YouTube's
 * ambient mode, so the light around the video spreads over the page instead of staying inside its box.
 */
export function useAmbientPage(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    pageUsers += 1;
    root.classList.add('amb-page');
    return () => {
      pageUsers = Math.max(0, pageUsers - 1);
      if (!pageUsers) root.classList.remove('amb-page');
    };
  }, [active]);
}
