import type { OfflineManifestDto } from '@kaned/shared';
import {
  VaultError,
  fileKey,
  openJson,
  openPiece,
  randomBytes,
  recordName,
  rootKeys,
  sealJson,
  sealPiece,
  sha256,
  toHex,
  unwrapRoot,
  wrapForDevice,
  wrapForPass,
  type PieceAt,
  type RootKeys,
} from './crypto';
import type { HeadRecord, VaultStore } from './idb';

/** What the vault remembers about a file, sealed as a whole. */
export interface OfflineFile extends OfflineManifestDto {
  subject: { code: string; name: string } | null;
  /** Not a document: a practice deck or the timetable, kept as JSON. Its sums are made on this device when it arrives. */
  kind?: 'deck' | 'timetable';
  /** What is inside, in a few words ("1.024 câu"). */
  info?: string;
  blobId: string;
  salt: string;
  savedAt: number;
  /** The last time every piece was opened and matched. */
  verifiedAt: number;
}
export type About = Pick<OfflineFile, 'subject' | 'kind' | 'info'>;
export type FetchPiece = (index: number) => Promise<ArrayBuffer>;
export type OnShare = (share: number) => void;

/** Runs `work` for 0..count-1, a few at a time; the first failure stops the rest. */
async function each(count: number, atOnce: number, work: (i: number) => Promise<void>) {
  let next = 0;
  let failed = false;
  const run = async () => {
    while (next < count && !failed) {
      const i = next++;
      try {
        await work(i);
      } catch (e) {
        failed = true;
        throw e;
      }
    }
  };
  const all = await Promise.allSettled(Array.from({ length: Math.min(atOnce, count) }, run));
  const bad = all.find((r) => r.status === 'rejected');
  if (bad) throw (bad as PromiseRejectedResult).reason;
}

const quota = (e: unknown) => ((e as { name?: string } | null)?.name === 'QuotaExceededError' ? new VaultError('QUOTA') : e);
const place = (uid: string, f: Pick<OfflineFile, 'blobId'>, count: number, bytes: number, index: number): PieceAt => ({ uid, blobId: f.blobId, index, count, bytes });

/** The encrypted files of one account on this device, open. Made by openVault() or createVault(). */
export class Vault {
  constructor(
    private readonly store: VaultStore,
    private readonly keys: RootKeys,
  ) {}

  get uid() {
    return this.keys.uid;
  }

  private closed = false;
  /** Locked, wiped or signed out: a save still on its way must not write anything more. */
  close() {
    this.closed = true;
  }

  /** Every readable file, newest first, and the names of records that no longer open. */
  async list(): Promise<{ files: OfflineFile[]; broken: HeadRecord[] }> {
    const files: OfflineFile[] = [];
    const broken: HeadRecord[] = [];
    for (const h of await this.store.heads(this.uid)) {
      try {
        files.push(await this.readHead(h));
      } catch {
        broken.push(h);
      }
    }
    return { files: files.sort((a, b) => b.savedAt - a.savedAt), broken };
  }

  private async readHead(h: HeadRecord): Promise<OfflineFile> {
    const f = await openJson<OfflineFile>(this.keys, `head/${h.name}`, h);
    // A head moved to another document's place, or pointed at other pieces.
    if (f.blobId !== h.blobId || (await recordName(this.keys, f.id)) !== h.name) throw new VaultError('TAMPERED');
    return f;
  }

  async get(docId: string): Promise<OfflineFile | null> {
    const h = await this.store.getHead(this.uid, await recordName(this.keys, docId));
    return h ? this.readHead(h) : null;
  }

  private async writeHead(f: OfflineFile, replaces?: string) {
    if (this.closed) throw new VaultError('LOCKED');
    const name = await recordName(this.keys, f.id);
    await this.store.putHead({ uid: this.uid, name, blobId: f.blobId, ...(await sealJson(this.keys, `head/${name}`, f)) }, replaces);
  }

  /**
   * Fetches, checks, encrypts and stores a file, then reads it all back from disk. The new copy takes the old one's
   * place in a single step at the very end, so a crash or a full disk leaves what was there before.
   */
  async save(m: OfflineManifestDto, about: About, fetchPiece: FetchPiece, onShare?: OnShare): Promise<OfflineFile> {
    const n = m.pieces.length;
    if (!n || n !== Math.ceil(m.bytes / m.pieceBytes)) throw new VaultError('TRANSFER');
    const f: OfflineFile = { ...m, ...about, blobId: toHex(randomBytes(16)), salt: toHex(randomBytes(32)), savedAt: Date.now(), verifiedAt: Date.now() };
    const key = await fileKey(this.keys, f.blobId, f.salt);
    const old = await this.store.getHead(this.uid, await recordName(this.keys, f.id));
    let finished = 0;
    try {
      await each(n, 3, async (i) => {
        await this.putPiece(key, f, i, fetchPiece);
        onShare?.(++finished / n);
      });
      await this.writeHead(f, old?.blobId);
    } catch (e) {
      await this.store.dropPieces(f.blobId).catch(() => undefined);
      throw quota(e);
    }
    return f;
  }

  private async putPiece(key: CryptoKey, f: OfflineFile, i: number, fetchPiece: FetchPiece) {
    const data = await fetchPiece(i);
    if (this.closed) throw new VaultError('LOCKED');
    // Sealing the same position twice under one key is only safe for the very same bytes, which this guarantees.
    if ((await sha256(data)) !== f.pieces[i]) throw new VaultError('TRANSFER');
    const at = place(this.uid, f, f.pieces.length, f.bytes, i);
    await this.store.putPiece(f.blobId, i, await sealPiece(key, at, data));
    const back = await this.store.getPiece(f.blobId, i);
    if (!back) throw new VaultError('TAMPERED');
    await openPiece(key, at, back, f.pieces[i]!);
  }

  private async takePiece(key: CryptoKey, f: OfflineFile, i: number): Promise<ArrayBuffer> {
    const ct = await this.store.getPiece(f.blobId, i);
    if (!ct) throw new VaultError('TAMPERED');
    return openPiece(key, place(this.uid, f, f.pieces.length, f.bytes, i), ct, f.pieces[i]!);
  }

  /** The whole file, or an error: nothing is handed out until every piece has been proven right. */
  async read(docId: string, onShare?: OnShare): Promise<{ file: OfflineFile; parts: ArrayBuffer[] }> {
    const file = await this.get(docId);
    if (!file) throw new VaultError('NOT_FOUND');
    const key = await fileKey(this.keys, file.blobId, file.salt);
    const parts: ArrayBuffer[] = new Array(file.pieces.length);
    let finished = 0;
    await each(parts.length, 3, async (i) => {
      parts[i] = await this.takePiece(key, file, i);
      onShare?.(++finished / parts.length);
    });
    if (parts.reduce((s, p) => s + p.byteLength, 0) !== file.bytes) throw new VaultError('TAMPERED');
    return { file, parts };
  }

  /** Checks every piece; returns the positions that are damaged or missing (none: the file is whole). */
  async verify(docId: string, onShare?: OnShare): Promise<number[]> {
    const f = await this.get(docId);
    if (!f) throw new VaultError('NOT_FOUND');
    const key = await fileKey(this.keys, f.blobId, f.salt);
    const bad: number[] = [];
    let finished = 0;
    await each(f.pieces.length, 3, async (i) => {
      await this.takePiece(key, f, i).catch((e) => {
        if (!(e instanceof VaultError)) throw e;
        bad.push(i);
      });
      onShare?.(++finished / f.pieces.length);
    });
    if (!bad.length) await this.writeHead({ ...f, verifiedAt: Date.now() });
    return bad.sort((a, b) => a - b);
  }

  /** Replaces only the damaged pieces with fresh ones from the server. */
  async repair(docId: string, bad: number[], fetchPiece: FetchPiece): Promise<void> {
    const f = await this.get(docId);
    if (!f) throw new VaultError('NOT_FOUND');
    const key = await fileKey(this.keys, f.blobId, f.salt);
    try {
      await each(bad.length, 3, (k) => this.putPiece(key, f, bad[k]!, fetchPiece));
      await this.writeHead({ ...f, verifiedAt: Date.now() });
    } catch (e) {
      throw quota(e);
    }
  }

  async remove(docId: string) {
    const name = await recordName(this.keys, docId);
    const h = await this.store.getHead(this.uid, name);
    if (h) await this.store.removeHead(this.uid, name, h.blobId);
  }
  removeRecord = (h: HeadRecord) => this.store.removeHead(h.uid, h.name, h.blobId);

  /* Small records of their own. */
  async putNote(name: string, value: unknown) {
    const id = await recordName(this.keys, `note/${name}`);
    const sealed = await sealJson(this.keys, `note/${id}`, { name, value });
    if (this.closed) throw new VaultError('LOCKED');
    await this.store.putNote({ uid: this.uid, name: id, ...sealed });
  }
  async getNote<T>(name: string): Promise<T | null> {
    const id = await recordName(this.keys, `note/${name}`);
    const rec = await this.store.getNote(this.uid, id);
    return rec ? (await openJson<{ value: T }>(this.keys, `note/${id}`, rec)).value : null;
  }
  async removeNote(name: string) {
    await this.store.removeNote(this.uid, await recordName(this.keys, `note/${name}`));
  }
  /** Every note that still opens. */
  async notes<T>(): Promise<{ name: string; value: T }[]> {
    const out: { name: string; value: T }[] = [];
    for (const rec of await this.store.notes(this.uid)) {
      const note = await openJson<{ name: string; value: T }>(this.keys, `note/${rec.name}`, rec).catch(() => null);
      if (note) out.push(note);
    }
    return out;
  }

  /* The account, kept so the app can open without the server. */
  async saveProfile(profile: unknown) {
    await this.store.putProfile(this.uid, await sealJson(this.keys, 'profile', profile));
  }
  async profile<T>(): Promise<T | null> {
    const s = await this.store.getProfile(this.uid);
    return s ? openJson<T>(this.keys, 'profile', s) : null;
  }
}

/** A new vault, opened by this browser alone until a passphrase is set. */
export async function createVault(store: VaultStore, uid: string): Promise<Vault> {
  const raw = randomBytes(32);
  await store.putKey(await wrapForDevice(raw, uid));
  return new Vault(store, await rootKeys(raw, uid));
}

/** Opens the account's vault; null when it has none. A vault with a passphrase needs it (LOCKED / WRONG_PASS). */
export async function openVault(store: VaultStore, uid: string, pass?: string): Promise<Vault | null> {
  const rec = await store.getKey(uid);
  if (!rec) return null;
  return new Vault(store, await rootKeys(await unwrapRoot(rec, pass), uid));
}

/** Sets, changes or (null) removes the passphrase. The files stay as they are: only the wrapping of the root changes. */
export async function changePass(store: VaultStore, uid: string, current: string | undefined, next: string | null): Promise<void> {
  const rec = await store.getKey(uid);
  if (!rec) throw new VaultError('NOT_FOUND');
  const raw = await unwrapRoot(rec, current);
  await store.putKey(next === null ? await wrapForDevice(raw, uid) : await wrapForPass(raw, uid, next));
  raw.fill(0);
}
