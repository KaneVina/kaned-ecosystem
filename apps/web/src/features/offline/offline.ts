import { useSyncExternalStore } from 'react';
import {
  OFFLINE_DAYS,
  OFFLINE_PIECE_BYTES,
  type CurrentUserDto,
  type DocumentSummaryDto,
  type OfflineCopyState,
  type OfflineManifestDto,
  type OfflinePreparingDto,
  type OfflineStatusDto,
} from '@kaned/shared';
import { http, type NormalisedApiError } from '@/lib/api';
import { VaultError, sha256 } from './vault/crypto';
import { idbStore } from './vault/idb';
import { changePass, createVault, openVault, type About, type FetchPiece, type OfflineFile, type OnShare, type Vault } from './vault/vault';

/*
 * Offline documents, for the rest of the app: one vault per account (features/offline/vault), filled from
 * /api/documents/:id/offline, opened without the server for OFFLINE_DAYS after the last contact with it.
 */

export type { OfflineFile };
export interface Job {
  kind: 'save' | 'open' | 'verify' | 'repair';
  share: number;
}
export interface OfflineState {
  supported: boolean;
  /** none: nothing saved by this account here · damaged: the key record itself no longer opens */
  phase: 'loading' | 'none' | 'locked' | 'open' | 'damaged';
  mode: 'device' | 'pass' | null;
  files: OfflineFile[];
  /** Records whose description no longer opens; they can only be deleted. */
  broken: number;
  /** Files found damaged and not repaired yet. */
  bad: Record<string, true>;
  jobs: Record<string, Job>;
  /** What the server last said about each copy. */
  remote: Record<string, OfflineCopyState>;
}

const supported = typeof indexedDB !== 'undefined' && typeof crypto !== 'undefined' && Boolean(crypto.subtle);
const empty: Omit<OfflineState, 'supported'> = { phase: 'none', mode: null, files: [], broken: 0, bad: {}, jobs: {}, remote: {} };
let state: OfflineState = { supported, ...empty, phase: supported ? 'loading' : 'none' };
const listeners = new Set<() => void>();
const set = (s: Partial<OfflineState>) => {
  state = { ...state, ...s };
  listeners.forEach((l) => l());
};
export const useOffline = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );

const store = idbStore();
let vault: Vault | null = null;
const drop = () => {
  vault?.close();
  vault = null;
};
let me: CurrentUserDto | null = null;
/** The server confirmed this session (attach), as opposed to one opened from the saved profile (resume). */
let live = false;

/* Other tabs of the same browser share the vault. */
const channel = supported && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('kaned-offline') : null;
if (channel)
  channel.onmessage = (e: MessageEvent<'files' | 'keys'>) => {
    if (e.data === 'files') return void refresh();
    drop();
    set({ ...empty });
    if (me) void open(me);
  };

async function refresh() {
  if (!vault) return;
  const { files, broken } = await vault.list();
  set({ phase: 'open', files, broken: broken.length });
}

/* ───────────────────────────── the account, without the server ───────────────────────────── */

interface Profile {
  user: CurrentUserDto;
  /** The last time the server confirmed this session. */
  at: number;
}
const DAY = 86_400_000;
/** Too long without the server, or the device's clock was turned back. */
const expired = (p: Profile) => Date.now() - p.at > OFFLINE_DAYS * DAY || p.at - Date.now() > DAY;

/** Only what the offline screens need; contact details stay on the server. */
const slim = (u: CurrentUserDto): CurrentUserDto => ({ ...u, phone: null, birthDate: null, secondaryEmail: null, bio: null, stats: undefined });

async function remember() {
  // Only contact with the server restarts the clock of OFFLINE_DAYS.
  if (!live || !me || !vault || vault.uid !== me.id) return;
  await vault.saveProfile({ user: slim(me), at: Date.now() } satisfies Profile);
  await store.setLast(me.id);
}

export type Resumed = { state: 'open'; user: CurrentUserDto } | { state: 'none' | 'locked' | 'expired' | 'damaged' };

/* ───────────────────────────── downloading ───────────────────────────── */

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const transient = (e: unknown) => {
  const s = (e as Partial<NormalisedApiError>)?.status;
  return s === 0 || s === 429 || (s ?? 400) >= 500;
};

/** Asks again while the server is busy. A whole class behind one address can use up its requests for a minute (429). */
export async function patient<T>(ask: () => Promise<T>): Promise<T> {
  for (const wait of [1500, 5000, 15_000, 35_000]) {
    try {
      return await ask();
    } catch (e) {
      if (!transient(e) || !navigator.onLine) throw e;
      await pause(wait);
    }
  }
  return ask();
}

async function getManifest(id: string, repair: boolean): Promise<OfflineManifestDto> {
  // The server may need a while to fetch a large file from storage first.
  for (let tries = 0; tries < 60; tries++) {
    const r = await patient(() => http.get<OfflineManifestDto | OfflinePreparingDto>(`/documents/${id}/offline`, { params: repair ? { repair: 1 } : undefined, timeout: 40_000 }));
    if (!('preparing' in r.data)) return r.data;
    await pause(2000);
  }
  throw new Error('Máy chủ chuẩn bị tệp quá lâu. Hãy thử lại sau.');
}

/** One piece, asked for again when the connection drops or the bytes do not match. */
const fetcher =
  (m: OfflineManifestDto): FetchPiece =>
  async (i) => {
    for (let tries = 0; ; tries++) {
      try {
        const r = await http.get<ArrayBuffer>(`/documents/${m.id}/offline/${i}`, { params: { f: m.fingerprint }, responseType: 'arraybuffer', timeout: 120_000 });
        if (r.status === 200) {
          if ((await sha256(r.data)) === m.pieces[i]) return r.data;
          if (tries >= 3) throw new VaultError('TRANSFER');
        } else if (tries >= 30) throw new Error('Máy chủ chuẩn bị tệp quá lâu. Hãy thử lại sau.');
      } catch (e) {
        if ((e as Partial<NormalisedApiError>).status === 409) throw new Error('Tài liệu vừa có tệp mới. Hãy lưu lại.');
        if (!transient(e) || tries >= 5) throw e;
        if ((e as Partial<NormalisedApiError>).status === 429) await pause(12_000);
      }
      await pause(Math.min(8000, 600 * 2 ** Math.min(tries, 4)));
    }
  };

/** Saves hold this lock together; clearing leftovers waits until nobody saves, in any tab. */
const LOCK = 'kaned-offline-save';
const saving = <T,>(work: () => Promise<T>): Promise<T> => (navigator.locks ? (navigator.locks.request(LOCK, { mode: 'shared' }, work) as Promise<T>) : work());
const tidy = () => navigator.locks?.request(LOCK, { ifAvailable: true }, async (l) => void (l && (await store.dropOrphans()))).catch(() => undefined);

async function job<T>(id: string, kind: Job['kind'], work: (onShare: (n: number) => void) => Promise<T>): Promise<T> {
  if (state.jobs[id]) throw new Error('Tài liệu này đang được xử lý, chờ một chút nhé.');
  const put = (share: number) => set({ jobs: { ...state.jobs, [id]: { kind, share } } });
  put(0);
  try {
    return await work(put);
  } finally {
    const { [id]: _done, ...rest } = state.jobs;
    set({ jobs: rest });
  }
}
const need = () => {
  if (!vault) throw new VaultError(state.phase === 'damaged' ? 'TAMPERED' : 'LOCKED');
  return vault;
};
const markBad = (id: string, bad: boolean) => {
  const { [id]: _was, ...rest } = state.bad;
  set({ bad: bad ? { ...rest, [id]: true } : rest });
};
const isTampered = (e: unknown) => e instanceof VaultError && e.code === 'TAMPERED';

async function put(m: OfflineManifestDto, about: About, fetchPiece: FetchPiece, onShare?: OnShare) {
  const v = need();
  const room = await navigator.storage?.estimate?.().catch(() => null);
  if (room?.quota && room.usage !== undefined && room.quota - room.usage < m.bytes * 1.05) throw new VaultError('QUOTA');
  await saving(() => v.save(m, about, fetchPiece, onShare));
  markBad(m.id, false);
  set({ remote: { ...state.remote, [m.id]: 'same' } });
  await refresh();
  channel?.postMessage('files');
}
async function fill(id: string, subject: OfflineFile['subject'], onShare: OnShare) {
  const m = await getManifest(id, false);
  await put(m, { subject }, fetcher(m), onShare);
}

/** Decks and the timetable know how to fetch themselves again (decks.ts, timetable.ts). */
type Kind = NonNullable<OfflineFile['kind']>;
const sources: Partial<Record<Kind, (f: OfflineFile, onShare: OnShare) => Promise<void>>> = {};
const again = (f: OfflineFile, onShare: OnShare) => (f.kind ? sources[f.kind]!(f, onShare) : fill(f.id, f.subject, onShare));

async function ensureVault() {
  if (vault || state.phase !== 'none' || !me) return;
  vault = await createVault(store, me.id);
  set({ mode: 'device', phase: 'open' });
  await remember();
  // Ask the browser not to clear the files when the disk gets full.
  void navigator.storage?.persist?.().catch(() => undefined);
}

/** Fetches the damaged pieces again; the whole file when it has been replaced on the server. */
async function mend(id: string, bad: number[], onShare: (n: number) => void) {
  const v = need();
  const file = await v.get(id);
  if (!file) throw new VaultError('NOT_FOUND');
  if (file.kind) return again(file, onShare);
  const m = await getManifest(id, true);
  if (m.fingerprint !== file.fingerprint || m.sha256 !== file.sha256) await fill(id, file.subject, onShare);
  else await saving(() => v.repair(id, bad, fetcher(m)));
  markBad(id, false);
}

async function open(user: CurrentUserDto) {
  try {
    const rec = await store.getKey(user.id);
    if (me?.id !== user.id) return;
    if (!rec) return set({ phase: 'none' });
    if (!vault) {
      if (rec.mode === 'pass') {
        await store.setLast(user.id);
        return set({ phase: 'locked', mode: 'pass' });
      }
      vault = await openVault(store, user.id);
    }
    set({ mode: rec.mode });
    await refresh();
    await remember();
  } catch (e) {
    set({ phase: isTampered(e) ? 'damaged' : 'none' });
  }
}

export interface Opened {
  file: OfflineFile;
  blob: Blob;
  /** Damage was found and put right from the server just now. */
  repaired: boolean;
}
const opening = new Map<string, Promise<Opened>>();

let hiddenAt = 0;
if (supported)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') hiddenAt = Date.now();
    // Left alone for a quarter of an hour: the passphrase is asked for again.
    else if (state.mode === 'pass' && state.phase === 'open' && !Object.keys(state.jobs).length && Date.now() - hiddenAt > 15 * 60_000) offline.lock();
  });

export const offline = {
  get: () => state,

  /** A signed-in account: opens its vault if it has one and notes that the server knows it. */
  async attach(user: CurrentUserDto): Promise<void> {
    if (!supported) return;
    if (me?.id !== user.id) {
      drop();
      set({ ...empty, phase: 'loading' });
    }
    me = user;
    live = true;
    await open(user);
    void tidy();
  },

  /** Whether there is a saved profile here at all, locked or not. */
  async resumable(): Promise<boolean> {
    if (!supported) return false;
    return Boolean(await store.getLast().catch(() => undefined));
  },

  /** Opens the last account's vault without the server. A wrong passphrase throws. */
  async resume(pass?: string): Promise<Resumed> {
    if (!supported) return { state: 'none' };
    let opened: Vault | null;
    try {
      const uid = await store.getLast();
      opened = uid ? await openVault(store, uid, pass) : null;
      const p = opened && (await opened.profile<Profile>());
      if (!opened || !p) return { state: 'none' };
      if (expired(p)) return { state: 'expired' };
      vault = opened;
      me = p.user;
      live = false;
      set({ mode: (await store.getKey(p.user.id))!.mode });
      await refresh();
      return { state: 'open', user: p.user };
    } catch (e) {
      if (e instanceof VaultError && e.code === 'LOCKED') return { state: 'locked' };
      if (isTampered(e)) return { state: 'damaged' };
      if (e instanceof VaultError) throw e;
      return { state: 'none' };
    }
  },

  async unlock(pass: string): Promise<void> {
    if (!me) throw new VaultError('LOCKED');
    vault = await openVault(store, me.id, pass);
    await refresh();
    await remember();
  },
  lock() {
    drop();
    set({ phase: 'locked', files: [], broken: 0, bad: {}, remote: {} });
  },

  /** Sets, changes (needs the current one) or removes (null) the passphrase. */
  async setPass(current: string | undefined, next: string | null): Promise<void> {
    if (!me) throw new VaultError('LOCKED');
    await changePass(store, me.id, current, next);
    set({ mode: next === null ? 'device' : 'pass' });
    channel?.postMessage('keys');
  },

  async save(doc: Pick<DocumentSummaryDto, 'id' | 'subject'>): Promise<void> {
    if (!supported) throw new VaultError('UNSUPPORTED');
    await job(doc.id, 'save', async (onShare) => {
      await ensureVault();
      await fill(doc.id, { code: doc.subject.code, name: doc.subject.nameVi }, onShare);
    });
  },
  /** Fetches the current file for a copy that is out of date. */
  update: (f: OfflineFile) => job(f.id, 'save', (onShare) => again(f, onShare)),

  /* ── what decks.ts and timetable.ts are built on ── */

  /** The open vault, if any. */
  vault: () => vault,
  /** Settles once it is known whether this account has a vault, and it is open or locked. */
  ready: () =>
    new Promise<void>((resolve) => {
      if (state.phase !== 'loading') return resolve();
      const done = () => {
        if (state.phase === 'loading') return;
        listeners.delete(done);
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => (listeners.delete(done), resolve()), 3000);
      listeners.add(done);
    }),
  /** The server confirmed this session, and there is a network. */
  reachable: () => live && navigator.onLine,
  source(kind: Kind, fetchAgain: (f: OfflineFile, onShare: OnShare) => Promise<void>) {
    sources[kind] = fetchAgain;
  },
  /** Runs a first save under its own progress bar, making the vault when this is the first thing kept. */
  async keep(id: string, work: (onShare: OnShare) => Promise<void>): Promise<void> {
    if (!supported) throw new VaultError('UNSUPPORTED');
    await job(id, 'save', async (onShare) => {
      await ensureVault();
      await work(onShare);
    });
  },
  /** Stores a value as a sealed, checked record like any file. */
  async putJson(id: string, about: About & { title: string; fingerprint: string }, value: unknown, onShare?: OnShare): Promise<void> {
    const { title, fingerprint, ...rest } = about;
    const all = new TextEncoder().encode(JSON.stringify(value));
    const cut = (i: number) => all.slice(i * OFFLINE_PIECE_BYTES, (i + 1) * OFFLINE_PIECE_BYTES).buffer;
    const pieces = await Promise.all(Array.from({ length: Math.ceil(all.length / OFFLINE_PIECE_BYTES) }, (_, i) => sha256(cut(i))));
    const m: OfflineManifestDto = { id, title, format: 'JSON', ext: 'json', version: null, internal: false, bytes: all.length, pieceBytes: OFFLINE_PIECE_BYTES, pieces, sha256: await sha256(all), fingerprint };
    await put(m, rest, async (i) => cut(i), onShare);
  },
  /** The value back, or null when it is not kept here. Damage is an error, never a wrong value. */
  async readJson<T>(id: string): Promise<{ value: T; file: OfflineFile } | null> {
    if (!vault || !(await vault.get(id))) return null;
    try {
      const { file, parts } = await vault.read(id);
      return { value: JSON.parse(await new Blob(parts).text()) as T, file };
    } catch (e) {
      if (isTampered(e)) markBad(id, true);
      throw e;
    }
  },
  setRemote: (id: string, s: OfflineCopyState) => set({ remote: { ...state.remote, [id]: s } }),

  /** The file, proven whole. Damage is repaired from the server when there is one; otherwise it does not open. */
  open(id: string): Promise<Opened> {
    const running = opening.get(id);
    if (running) return running;
    const p = job(id, 'open', async (onShare): Promise<Opened> => {
      const v = need();
      const take = async (repaired: boolean) => {
        const { file, parts } = await v.read(id, onShare);
        return { file, blob: new Blob(parts, { type: MIME[file.ext] ?? 'application/octet-stream' }), repaired };
      };
      try {
        return await take(false);
      } catch (e) {
        if (!isTampered(e)) throw e;
        markBad(id, true);
        if (!navigator.onLine) throw e;
        await mend(id, await v.verify(id), onShare);
        return take(true);
      }
    }).finally(() => opening.delete(id));
    opening.set(id, p);
    return p;
  },

  /** Checks every piece of every file, repairing what it can. */
  async verifyAll(): Promise<{ whole: number; repaired: number; damaged: number }> {
    const out = { whole: 0, repaired: 0, damaged: 0 };
    for (const f of state.files) {
      if (state.jobs[f.id]) continue;
      const bad = await job(f.id, 'verify', (onShare) => need().verify(f.id, onShare));
      if (!bad.length) {
        markBad(f.id, false);
        out.whole++;
        continue;
      }
      markBad(f.id, true);
      const mended = navigator.onLine && (await job(f.id, 'repair', (onShare) => mend(f.id, bad, onShare)).then(() => true, () => false));
      out[mended ? 'repaired' : 'damaged']++;
    }
    await refresh();
    return out;
  },

  async remove(id: string): Promise<void> {
    await need().remove(id);
    markBad(id, false);
    await refresh();
    channel?.postMessage('files');
  },
  async removeBroken(): Promise<void> {
    const v = need();
    for (const h of (await v.list()).broken) await v.removeRecord(h);
    await refresh();
  },

  /** Asks the server about the copies here. Those this account may no longer keep are deleted; returns their titles. */
  async sync(): Promise<string[]> {
    const files = state.files.filter((f) => !f.kind);
    if (!vault || !files.length || !navigator.onLine) return [];
    const remote: OfflineState['remote'] = {};
    for (let i = 0; i < files.length; i += 50) {
      const ids = files.slice(i, i + 50).map((f) => `${f.id}:${f.fingerprint}`).join(',');
      const { data } = await http.get<OfflineStatusDto>('/documents/offline/status', { params: { ids } });
      for (const x of data.items) remote[x.id] = x.state;
    }
    const revoked = files.filter((f) => remote[f.id] === 'revoked');
    for (const f of revoked) await vault?.remove(f.id);
    set({ remote: { ...state.remote, ...remote } });
    if (revoked.length) {
      await refresh();
      channel?.postMessage('files');
    }
    return revoked.map((f) => f.title);
  },

  /** Deletes the keys, then the files, of this account on this device. */
  async wipe(): Promise<void> {
    const uid = me?.id;
    drop();
    set({ ...empty });
    if (uid) await store.wipe(uid);
    channel?.postMessage('keys');
  },

  /**
   * Signed out by the person: copies only a passphrase can open may stay, the rest are deleted, so the next person at
   * this device finds nothing.
   */
  async signOut(): Promise<void> {
    if (!supported) return;
    const keep = state.mode === 'pass';
    if (keep) {
      drop();
      set({ ...empty });
      await store.setLast(null).catch(() => undefined);
    } else await offline.wipe().catch(() => undefined);
    me = null;
  },

  /** The server ended the session (expired, revoked, blocked): no more opening without signing in. */
  async sessionEnded(blocked: boolean): Promise<void> {
    if (!supported) return;
    const uid = me?.id ?? (await store.getLast().catch(() => undefined));
    drop();
    me = null;
    set({ ...empty });
    if (blocked && uid) await store.wipe(uid).catch(() => undefined);
    else await store.setLast(null).catch(() => undefined);
  },
};

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  html: 'text/html',
  htm: 'text/html',
  md: 'text/markdown',
  markdown: 'text/markdown',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
};
