import { useCallback, useSyncExternalStore } from 'react';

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
