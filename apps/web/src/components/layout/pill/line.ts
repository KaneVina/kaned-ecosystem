import { useEffect, useSyncExternalStore } from 'react';

/** What the page itself has to say in the header instead of the clock: "Câu 12/50", with the ring showing how far along. */
export interface HeaderLine {
  text: string;
  strong: string;
  /** 0 to 1. */
  ring: number;
}

let page: HeaderLine | null = null;
let job: HeaderLine | null = null;
const listeners = new Set<() => void>();
const same = (a: HeaderLine | null, b: HeaderLine | null) => a === b || (a && b && a.text === b.text && a.strong === b.strong && a.ring === b.ring);
const tell = () => listeners.forEach((l) => l());

/** For work that goes on whatever page is open. */
export const headerJob = (next: HeaderLine | null) => {
  if (same(job, next)) return;
  job = next;
  tell();
};

/** A page that has something better to show than the time calls this; leaving the page takes it back. */
export function useHeaderLine(line: HeaderLine | null) {
  const { text = '', strong = '', ring = 0 } = line ?? {};
  const on = Boolean(line);
  useEffect(() => {
    if (!on) return;
    page = { text, strong, ring };
    tell();
    return () => {
      page = null;
      tell();
    };
  }, [on, text, strong, ring]);
}

/** The open page first, then work under way. */
export const useToldLine = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    () => page ?? job,
    () => null,
  );
