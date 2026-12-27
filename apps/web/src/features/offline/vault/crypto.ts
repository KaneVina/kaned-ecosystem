/*
 * The cryptography of the offline vault. Everything here is a pure function over WebCrypto (plus Argon2id for the
 * optional passphrase), so it runs the same in the browser and in the tests.
 *
 *   root      32 random bytes, one per account on this device. Never stored in the clear: wrapped by a key the browser
 *             will not export (mode "device") or by a key made from the passphrase with Argon2id (mode "pass").
 *   head key  HKDF-SHA-512(root) → AES-256-GCM. Seals each file's description, so not even titles can be read.
 *   file key  HKDF-SHA-512(root, 32 random bytes) → AES-256-GCM. A new one every time a file is saved, so the
 *             counter nonces below can never repeat under one key.
 *   piece     AES-256-GCM with the account, file, position, count and size as additional data: a changed bit, a piece
 *             moved, swapped with another file's, dropped or added all fail to open.
 *
 * On top of that every piece is compared with the SHA-256 the server gave for it, before storing and after opening.
 */

export type VaultErrorCode = 'TAMPERED' | 'WRONG_PASS' | 'LOCKED' | 'TRANSFER' | 'QUOTA' | 'UNSUPPORTED' | 'NOT_FOUND';

const MESSAGES: Record<VaultErrorCode, string> = {
  TAMPERED: 'Dữ liệu trên máy đã bị hỏng hoặc bị sửa, nên Kaned không mở.',
  WRONG_PASS: 'Mật khẩu kho không đúng.',
  LOCKED: 'Kho ngoại tuyến đang khoá.',
  TRANSFER: 'Tệp tải về không khớp mã kiểm tra của máy chủ. Hãy thử lại.',
  QUOTA: 'Máy không còn đủ chỗ trống cho tệp này.',
  UNSUPPORTED: 'Trình duyệt này không hỗ trợ lưu ngoại tuyến có mã hoá.',
  NOT_FOUND: 'Tài liệu này chưa được lưu trên máy.',
};

export class VaultError extends Error {
  readonly code: VaultErrorCode;
  constructor(code: VaultErrorCode, message = MESSAGES[code]) {
    super(message);
    this.name = 'VaultError';
    this.code = code;
  }
}

type Bytes = Uint8Array<ArrayBuffer>;
export interface Sealed {
  iv: Bytes;
  ct: ArrayBuffer;
}

const FORMAT = 'kaned-vault/1';
const enc = new TextEncoder();
const dec = new TextDecoder();
/** Additional data and key labels. Parts are ids, numbers and fixed words, so "|" cannot be smuggled in. */
const label = (...parts: (string | number)[]) => enc.encode([FORMAT, ...parts].join('|'));

export const randomBytes = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));
export const toHex = (b: ArrayBuffer | Uint8Array) => Array.from(b instanceof Uint8Array ? b : new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
export const fromHex = (s: string): Bytes => Uint8Array.from(s.match(/../g) ?? [], (x) => parseInt(x, 16));
export const sha256 = async (data: BufferSource) => toHex(await crypto.subtle.digest('SHA-256', data));

const AES = { name: 'AES-GCM', length: 256 } as const;

async function seal(key: CryptoKey, iv: Bytes, aad: Bytes, data: BufferSource): Promise<ArrayBuffer> {
  return crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, key, data);
}
async function unseal(key: CryptoKey, iv: Bytes, aad: Bytes, ct: BufferSource, code: VaultErrorCode = 'TAMPERED'): Promise<ArrayBuffer> {
  try {
    return await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, key, ct);
  } catch {
    throw new VaultError(code);
  }
}

/* ───────────────────────────── keys made from the root ───────────────────────────── */

export interface RootKeys {
  uid: string;
  root: CryptoKey;
  head: CryptoKey;
  name: CryptoKey;
}

/** Turns the root bytes into keys the browser will not give back, and wipes the bytes. */
export async function rootKeys(raw: Bytes, uid: string): Promise<RootKeys> {
  const root = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey']);
  raw.fill(0);
  const hkdf = (purpose: string) => ({ name: 'HKDF', hash: 'SHA-512', salt: new Uint8Array(0), info: label(purpose, uid) });
  const [head, name] = await Promise.all([
    crypto.subtle.deriveKey(hkdf('head'), root, AES, false, ['encrypt', 'decrypt']),
    crypto.subtle.deriveKey(hkdf('name'), root, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']),
  ]);
  return { uid, root, head, name };
}

export const fileKey = (k: RootKeys, blobId: string, salt: string) =>
  crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-512', salt: fromHex(salt), info: label('file', k.uid, blobId) }, k.root, AES, false, ['encrypt', 'decrypt']);

/** The name a document's record is stored under: says nothing about which document it is. */
export const recordName = async (k: RootKeys, docId: string) => toHex(await crypto.subtle.sign('HMAC', k.name, label('doc', docId)));

/* ───────────────────────────── descriptions ───────────────────────────── */

export async function sealJson(k: RootKeys, place: string, value: unknown): Promise<Sealed> {
  const iv = randomBytes(12);
  return { iv, ct: await seal(k.head, iv, label('json', k.uid, place), enc.encode(JSON.stringify(value))) };
}
export async function openJson<T>(k: RootKeys, place: string, s: Sealed): Promise<T> {
  return JSON.parse(dec.decode(await unseal(k.head, s.iv, label('json', k.uid, place), s.ct))) as T;
}

/* ───────────────────────────── pieces ───────────────────────────── */

export interface PieceAt {
  uid: string;
  blobId: string;
  index: number;
  count: number;
  bytes: number;
}
const pieceNonce = (index: number) => {
  const iv = new Uint8Array(12);
  new DataView(iv.buffer).setUint32(8, index);
  return iv;
};
const pieceLabel = (p: PieceAt) => label('piece', p.uid, p.blobId, p.index, p.count, p.bytes);

export const sealPiece = (key: CryptoKey, at: PieceAt, data: BufferSource) => seal(key, pieceNonce(at.index), pieceLabel(at), data);

/** Opens a piece and proves it is the one the server described. */
export async function openPiece(key: CryptoKey, at: PieceAt, ct: BufferSource, sum: string): Promise<ArrayBuffer> {
  const data = await unseal(key, pieceNonce(at.index), pieceLabel(at), ct);
  if ((await sha256(data)) !== sum) throw new VaultError('TAMPERED');
  return data;
}

/* ───────────────────────────── wrapping the root ───────────────────────────── */

export interface KdfParams {
  alg: 'argon2id';
  /** KiB */
  memory: number;
  passes: number;
  salt: string;
}
interface KeyRecordBase extends Sealed {
  uid: string;
  createdAt: number;
}
export type KeyRecord = (KeyRecordBase & { mode: 'device'; key: CryptoKey }) | (KeyRecordBase & { mode: 'pass'; kdf: KdfParams });

/** 64 MiB, 3 passes: above OWASP's minimum, about half a second on a phone. */
const KDF = { alg: 'argon2id', memory: 64 * 1024, passes: 3 } as const;

export const PASS_MIN = 10;

async function passKey(pass: string, kdf: KdfParams, usage: KeyUsage): Promise<CryptoKey> {
  const { argon2id } = await import('hash-wasm');
  // Vietnamese letters can be typed as one or several code points; both must give the same key.
  const raw = await argon2id({
    password: pass.normalize('NFKC'),
    salt: fromHex(kdf.salt),
    parallelism: 1,
    iterations: kdf.passes,
    memorySize: kdf.memory,
    hashLength: 32,
    outputType: 'binary',
  });
  const own = new Uint8Array(raw);
  const key = await crypto.subtle.importKey('raw', own, 'AES-GCM', false, [usage]);
  raw.fill(0);
  own.fill(0);
  return key;
}

const wrapLabel = (uid: string, mode: string, kdf?: KdfParams) => label('root', uid, mode, ...(kdf ? [kdf.alg, kdf.memory, kdf.passes, kdf.salt] : []));

export async function wrapForDevice(raw: Bytes, uid: string): Promise<KeyRecord> {
  const key = await crypto.subtle.generateKey(AES, false, ['encrypt', 'decrypt']);
  const iv = randomBytes(12);
  return { uid, mode: 'device', key, iv, ct: await seal(key, iv, wrapLabel(uid, 'device'), raw), createdAt: Date.now() };
}

export async function wrapForPass(raw: Bytes, uid: string, pass: string): Promise<KeyRecord> {
  const kdf: KdfParams = { ...KDF, salt: toHex(randomBytes(16)) };
  const iv = randomBytes(12);
  const key = await passKey(pass, kdf, 'encrypt');
  return { uid, mode: 'pass', kdf, iv, ct: await seal(key, iv, wrapLabel(uid, 'pass', kdf), raw), createdAt: Date.now() };
}

/** The root bytes; the caller hands them to rootKeys() (which wipes them) or wraps them again. */
export async function unwrapRoot(rec: KeyRecord, pass?: string): Promise<Bytes> {
  if (rec.mode === 'device') return new Uint8Array(await unseal(rec.key, rec.iv, wrapLabel(rec.uid, 'device'), rec.ct));
  if (pass === undefined) throw new VaultError('LOCKED');
  return new Uint8Array(await unseal(await passKey(pass, rec.kdf, 'decrypt'), rec.iv, wrapLabel(rec.uid, 'pass', rec.kdf), rec.ct, 'WRONG_PASS'));
}
