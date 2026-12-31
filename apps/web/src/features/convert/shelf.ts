import { useSyncExternalStore } from 'react';
import { TOOL_KEEP_MS, isExpired } from '@/lib/toolStore';

/*
 * What "Đổi định dạng tệp" made, kept in this browser for 3 days (lib/toolStore.ts), then deleted for good. Nothing
 * of it is ever sent to Kaned. Names and bytes are two stores, so listing never touches the files themselves.
 * Records belong to an account; signing out deletes that account's, as the next person may use the same machine.
 */

export interface Kept {
  id: string;
  owner: string;
  name: string;
  /** The file it was made from. */
  from: string;
  size: number;
  type: string;
  madeAt: number;
}

const DB = 'kaned-convert';
/** Set while something may be kept, so nobody else's browser gets an empty database. */
const FLAG = 'kaned.convert.kept';
const flag = (on?: boolean) => {
  try {
    if (on === undefined) return localStorage.getItem(FLAG) === '1';
    if (on) localStorage.setItem(FLAG, '1');
    else localStorage.removeItem(FLAG);
  } catch {
    /* storage blocked: then IndexedDB is too */
  }
  return false;
};

let opening: Promise<IDBDatabase> | null = null;
const db = () =>
  (opening ??= new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('about', { keyPath: 'id' });
      r.result.createObjectStore('bytes');
    };
    r.onerror = () => no(r.error);
    r.onsuccess = () => {
      const d = r.result;
      d.onversionchange = () => (d.close(), (opening = null));
      d.onclose = () => (opening = null);
      ok(d);
    };
  }).catch((e) => {
    opening = null;
    throw e;
  }));

/** Resolves once the change is on disk; a failure undoes all of it. */
async function change(work: (about: IDBObjectStore, bytes: IDBObjectStore) => void): Promise<void> {
  const t = (await db()).transaction(['about', 'bytes'], 'readwrite');
  await new Promise<void>((ok, no) => {
    t.oncomplete = () => ok();
    t.onabort = () => no(t.error ?? new Error('aborted'));
    work(t.objectStore('about'), t.objectStore('bytes'));
  });
}
async function read<T>(store: 'about' | 'bytes', ask: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const r = ask((await db()).transaction(store).objectStore(store));
  return new Promise((ok, no) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}

/* ── what the page sees: the owner's list, newest first ── */

let owner = '';
let list: Kept[] = [];
const watchers = new Set<() => void>();
const show = (next: Kept[]) => {
  list = next;
  watchers.forEach((w) => w());
};
/** Other tabs of this browser. */
const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('kaned-convert');
if (tabs) tabs.onmessage = () => void refresh();

async function refresh() {
  if (!owner || !flag()) return show([]);
  const all = await read<Kept[]>('about', (s) => s.getAll()).catch(() => []);
  show(all.filter((k) => k.owner === owner && !isExpired(k.madeAt)).sort((a, b) => b.madeAt - a.madeAt));
}
const changed = async () => {
  tabs?.postMessage(1);
  await refresh();
};

/** Whose files are shown. */
export function openShelf(id: string) {
  if (owner === id) return;
  owner = id;
  void sweepShelf();
}
export const useShelf = () =>
  useSyncExternalStore(
    (w) => {
      watchers.add(w);
      return () => void watchers.delete(w);
    },
    () => list,
  );

/** Keeps new files, all or none. False when this browser has no room or does not allow it: they must be saved now. */
export async function keep(who: string, files: { id: string; name: string; from: string; blob: Blob; madeAt: number }[]): Promise<boolean> {
  try {
    await change((about, bytes) => {
      for (const f of files) {
        about.put({ id: f.id, owner: who, name: f.name, from: f.from, size: f.blob.size, type: f.blob.type, madeAt: f.madeAt } satisfies Kept);
        bytes.put(f.blob, f.id);
      }
    });
    flag(true);
    await changed();
    return true;
  } catch (e) {
    console.warn('[convert] not kept', e);
    return false;
  }
}

/** The file itself, or null when it is gone (deleted in another tab, or by the browser to make room). */
export async function takeDown(k: Kept): Promise<File | null> {
  const b = await read<Blob | undefined>('bytes', (s) => s.get(k.id)).catch(() => undefined);
  return b ? new File([b], k.name, { type: k.type }) : null;
}

/** Deletes files for good. */
export async function discard(ids: string[]): Promise<void> {
  if (!ids.length || !flag()) return;
  await change((about, bytes) => ids.forEach((id) => (about.delete(id), bytes.delete(id))));
  await changed();
}

/** Deletes whatever has had its 3 days, whoever made it. Runs when Kaned opens and while it is open. */
export async function sweepShelf(): Promise<void> {
  if (!flag()) return show([]);
  const all = await read<Kept[]>('about', (s) => s.getAll()).catch(() => null);
  if (!all) return;
  const old = all.filter((k) => isExpired(k.madeAt));
  if (old.length) await change((about, bytes) => old.forEach((k) => (about.delete(k.id), bytes.delete(k.id)))).catch(() => undefined);
  if (old.length === all.length) flag(false);
  if (old.length) tabs?.postMessage(1);
  await refresh();
}

/** How many files the person would lose by signing out here. */
export async function countShelf(who: string): Promise<number> {
  if (!flag()) return 0;
  return (await read<Kept[]>('about', (s) => s.getAll()).catch(() => [])).filter((k) => k.owner === who && !isExpired(k.madeAt)).length;
}
/** Signing out: everything of this account leaves the machine. */
export async function emptyShelf(who: string): Promise<void> {
  owner = '';
  show([]);
  if (!flag()) return;
  const mine = (await read<Kept[]>('about', (s) => s.getAll()).catch(() => [])).filter((k) => k.owner === who);
  await change((about, bytes) => mine.forEach((k) => (about.delete(k.id), bytes.delete(k.id)))).catch(() => undefined);
  tabs?.postMessage(1);
}

const EVERY = 10 * 60_000;
/** From the first page on: old files go even if the tool is never opened again. */
export function watchShelf() {
  void sweepShelf();
  window.setInterval(() => void sweepShelf(), Math.min(EVERY, TOOL_KEEP_MS));
}
