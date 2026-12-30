import { useSyncExternalStore } from 'react';

/** Something the header shows while it lasts, whatever page you are on: a file on its way up, then how it ended. */
export type Live = { kind: 'up'; name: string; pct: number } | { kind: 'done'; text: string };

let now: Live | null = null;
let timer = 0;
const listeners = new Set<() => void>();
const set = (next: Live | null) => {
  window.clearTimeout(timer);
  now = next;
  listeners.forEach((l) => l());
};

export const live = {
  uploading: (name: string, pct: number) => set({ kind: 'up', name, pct }),
  /** Says how it ended for a moment, then leaves. */
  done: (text: string) => {
    set({ kind: 'done', text });
    timer = window.setTimeout(() => set(null), 3200);
  },
  clear: () => set(null),
};

export const useLive = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => now,
    () => null,
  );
