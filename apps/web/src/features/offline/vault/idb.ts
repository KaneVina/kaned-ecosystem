import type { KeyRecord, Sealed } from './crypto';

/*
 * Where the vault keeps its (already encrypted) records. What someone reading the disk sees: an account id, how many
 * files there are and how big they are. No titles, no document ids, no file data.
 */

export interface HeadRecord extends Sealed {
  uid: string;
  /** recordName() of the document. */
  name: string;
  /** Which pieces belong to it. */
  blobId: string;
}

/** A small sealed record of its own, e.g. study progress waiting to be sent. */
export interface NoteRecord extends Sealed {
  uid: string;
  name: string;
}

export interface VaultStore {
  getKey(uid: string): Promise<KeyRecord | undefined>;
  putKey(rec: KeyRecord): Promise<void>;
  getProfile(uid: string): Promise<Sealed | undefined>;
  putProfile(uid: string, s: Sealed): Promise<void>;
  /** The account whose copies may be opened without signing in again. */
  getLast(): Promise<string | undefined>;
  setLast(uid: string | null): Promise<void>;
  heads(uid: string): Promise<HeadRecord[]>;
  getHead(uid: string, name: string): Promise<HeadRecord | undefined>;
  /** Writes the head and drops the pieces it replaces, together or not at all. */
  putHead(rec: HeadRecord, replaces?: string): Promise<void>;
  removeHead(uid: string, name: string, blobId: string): Promise<void>;
  notes(uid: string): Promise<NoteRecord[]>;
  getNote(uid: string, name: string): Promise<NoteRecord | undefined>;
  putNote(rec: NoteRecord): Promise<void>;
  removeNote(uid: string, name: string): Promise<void>;
  getPiece(blobId: string, index: number): Promise<ArrayBuffer | undefined>;
  putPiece(blobId: string, index: number, ct: ArrayBuffer): Promise<void>;
  dropPieces(blobId: string): Promise<void>;
  /** Deletes pieces no head points to (a save that was cut off). */
  dropOrphans(): Promise<void>;
  /** Forgets everything of one account. The keys go first: without them the rest is noise. */
  wipe(uid: string): Promise<void>;
}

const DB = 'kaned-vault';
const STORES = ['keys', 'profiles', 'heads', 'pieces', 'notes', 'prefs'] as const;
type StoreName = (typeof STORES)[number];

const done = <T,>(r: IDBRequest<T>) =>
  new Promise<T>((ok, no) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });

export function idbStore(): VaultStore {
  let opening: Promise<IDBDatabase> | null = null;
  const db = () =>
    (opening ??= new Promise<IDBDatabase>((ok, no) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => STORES.forEach((s) => r.result.createObjectStore(s));
      r.onerror = () => no(r.error);
      r.onsuccess = () => {
        const d = r.result;
        // Closed by the browser, or a newer version wants to upgrade: open again next time.
        d.onversionchange = () => (d.close(), (opening = null));
        d.onclose = () => (opening = null);
        ok(d);
      };
    }).catch((e) => {
      opening = null;
      throw e;
    }));

  /** Resolves only once the change is really on disk ("strict"), not merely queued. */
  async function write(stores: StoreName[], work: (t: IDBTransaction) => void | Promise<void>): Promise<void> {
    const t = (await db()).transaction(stores, 'readwrite', { durability: 'strict' });
    const end = new Promise<void>((ok, no) => {
      t.oncomplete = () => ok();
      t.onabort = t.onerror = () => no(t.error ?? new Error('IndexedDB'));
    });
    try {
      await work(t);
    } catch (e) {
      try {
        t.abort();
      } catch {
        /* already over */
      }
      await end.catch(() => undefined);
      throw e;
    }
    return end;
  }
  const read = async <T,>(store: StoreName, ask: (s: IDBObjectStore) => IDBRequest<T>) => done(ask((await db()).transaction(store).objectStore(store)));
  const all = (first: string) => IDBKeyRange.bound([first], [first, []]);

  return {
    getKey: (uid) => read('keys', (s) => s.get(uid)),
    putKey: (rec) => write(['keys'], (t) => void t.objectStore('keys').put(rec, rec.uid)),
    getProfile: (uid) => read('profiles', (s) => s.get(uid)),
    putProfile: (uid, p) => write(['profiles'], (t) => void t.objectStore('profiles').put(p, uid)),
    getLast: () => read('prefs', (s) => s.get('last')),
    setLast: (uid) => write(['prefs'], (t) => void (uid ? t.objectStore('prefs').put(uid, 'last') : t.objectStore('prefs').delete('last'))),
    heads: (uid) => read('heads', (s) => s.getAll(all(uid))),
    getHead: (uid, name) => read('heads', (s) => s.get([uid, name])),
    putHead: (rec, replaces) =>
      write(['heads', 'pieces'], (t) => {
        t.objectStore('heads').put(rec, [rec.uid, rec.name]);
        if (replaces && replaces !== rec.blobId) t.objectStore('pieces').delete(all(replaces));
      }),
    removeHead: (uid, name, blobId) =>
      write(['heads', 'pieces'], (t) => {
        t.objectStore('heads').delete([uid, name]);
        t.objectStore('pieces').delete(all(blobId));
      }),
    notes: (uid) => read('notes', (s) => s.getAll(all(uid))),
    getNote: (uid, name) => read('notes', (s) => s.get([uid, name])),
    putNote: (rec) => write(['notes'], (t) => void t.objectStore('notes').put(rec, [rec.uid, rec.name])),
    removeNote: (uid, name) => write(['notes'], (t) => void t.objectStore('notes').delete([uid, name])),
    getPiece: (blobId, i) => read('pieces', (s) => s.get([blobId, i])),
    putPiece: (blobId, i, ct) => write(['pieces'], (t) => void t.objectStore('pieces').put(ct, [blobId, i])),
    dropPieces: (blobId) => write(['pieces'], (t) => void t.objectStore('pieces').delete(all(blobId))),
    dropOrphans: () =>
      write(['heads', 'pieces'], async (t) => {
        const used = new Set((await done(t.objectStore('heads').getAll() as IDBRequest<HeadRecord[]>)).map((h) => h.blobId));
        for (const key of (await done(t.objectStore('pieces').getAllKeys())) as [string, number][]) if (!used.has(key[0])) t.objectStore('pieces').delete(key);
      }),
    wipe: async (uid) => {
      await write(['keys', 'profiles', 'prefs'], async (t) => {
        t.objectStore('keys').delete(uid);
        t.objectStore('profiles').delete(uid);
        if ((await done(t.objectStore('prefs').get('last'))) === uid) t.objectStore('prefs').delete('last');
      });
      await write(['heads', 'pieces', 'notes'], async (t) => {
        t.objectStore('notes').delete(all(uid));
        for (const h of await done(t.objectStore('heads').getAll(all(uid)) as IDBRequest<HeadRecord[]>)) t.objectStore('pieces').delete(all(h.blobId));
        t.objectStore('heads').delete(all(uid));
      });
    },
  };
}
