import { useSyncExternalStore } from 'react';
import type { Family, Options, TargetId } from './formats';
import type { Out } from './engine/types';
import type { Item, Job } from './useConvert';

/** One value outside React: work under way can go on changing it while no page shows it. */
class Cell<T> {
  private watchers = new Set<() => void>();
  constructor(public value: T) {}
  set = (v: T | ((old: T) => T)) => {
    const next = typeof v === 'function' ? (v as (old: T) => T)(this.value) : v;
    if (next === this.value) return;
    this.value = next;
    this.watchers.forEach((w) => w());
  };
  get = () => this.value;
  watch = (w: () => void) => {
    this.watchers.add(w);
    return () => void this.watchers.delete(w);
  };
}
export const useCell = <T>(c: Cell<T>): T => useSyncExternalStore(c.watch, c.get);

/** Everything one converter has on it: the files, what is chosen, the work under way and what it made. */
export const newDesk = () => ({
  items: new Cell<Item[]>([]),
  tab: new Cell<Family | null>(null),
  face: new Cell<0 | 1>(0),
  picks: new Cell<Partial<Record<Family, TargetId>>>({}),
  opts: new Cell<Record<string, Partial<Options>>>({}),
  job: new Cell<Job | null>(null),
  notes: new Cell<string[]>([]),
  /** What the last run made, for the button in the middle of the ring. */
  fresh: new Cell<{ family: Family; to: TargetId; list: Out[]; bad: number } | null>(null),
  abort: null as AbortController | null,
  /** Ending early keeps the words heard so far; `can` is true once there are some. */
  early: { can: false, asked: false },
});
export type Desk = ReturnType<typeof newDesk>;

/** Ends the work and lets go of every file. */
export function clearDesk(d: Desk) {
  d.abort?.abort();
  for (const i of d.items.value) if (i.url) URL.revokeObjectURL(i.url);
  d.items.set([]);
  d.fresh.set(null);
}

/**
 * The desk of "Đổi định dạng tệp" stays as it is while the person looks at other pages, so an hour of video is not
 * started over because of a look at the timetable. It belongs to one person: signing out clears it.
 */
let kept: { owner: string; desk: Desk } | null = null;
export function keptDesk(owner: string): Desk {
  if (kept?.owner !== owner) {
    if (kept) clearDesk(kept.desk);
    kept = { owner, desk: newDesk() };
  }
  return kept.desk;
}
addEventListener('kaned:signout', () => {
  if (kept) clearDesk(kept.desk);
  kept = null;
});

