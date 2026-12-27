import { createHash, createHmac } from 'node:crypto';
import { createWriteStream, mkdtempSync, rmSync } from 'node:fs';
import { open, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { eq, inArray, sql } from 'drizzle-orm';
import { MAX_VIDEO_BYTES, OFFLINE_PIECE_BYTES, canKeepOffline, type OfflineManifestDto, type OfflineStatusDto } from '@kaned/shared';
import { db } from '../../db/index.js';
import { documents } from '../../db/schema.js';
import { env } from '../../env.js';
import { documentPolicy } from '../../lib/dto.js';
import { ApiError } from '../../lib/errors.js';
import { storage } from '../../lib/storage.js';
import { canOpen } from '../../lib/visibility.js';
import { assertDownloadable, type Viewer } from './documents.service.js';

/*
 * Files for offline use. The file is read from storage once, written to a temporary file and hashed on the way
 * (whole file and every piece), then handed out piece by piece. So:
 *
 *  - the browser gets SHA-256 sums from Kaned, not from the storage host, and can prove each piece is right;
 *  - no response is larger than a host allows, and a dropped connection costs one piece, not the whole file;
 *  - a 100 MB video never sits in this server's memory;
 *  - the storage address never reaches the browser.
 *
 * Every piece is checked against the document's rules again: access withdrawn half way stops the download.
 */

const HOLD_MS = 15 * 60_000;
const HOLD_BYTES = 400 * 1024 * 1024;
const FETCH_MS = 120_000;
/** Answer "still preparing" well before the request ceiling in app.ts. */
const WAIT_MS = 12_000;
const MAX_JOBS = 3;

interface Held {
  file: string;
  bytes: number;
  sha256: string;
  pieces: string[];
  at: number;
}
const held = new Map<string, Held>();
const jobs = new Map<string, Promise<Held>>();

let dir: string | null = null;
let seq = 0;
function tempFile() {
  if (!dir) {
    dir = mkdtempSync(join(tmpdir(), 'kaned-offline-'));
    const made = dir;
    process.once('exit', () => rmSync(made, { recursive: true, force: true }));
    setInterval(() => sweep(), 60_000).unref();
  }
  return join(dir, String(++seq));
}

function drop(key: string) {
  const h = held.get(key);
  if (!h) return;
  held.delete(key);
  void rm(h.file, { force: true }).catch(() => undefined);
}

/** Forgets files nobody asked for lately, and the oldest ones when space runs out. */
function sweep(room = 0) {
  for (const [key, h] of held) if (Date.now() - h.at > HOLD_MS) drop(key);
  let total = room + [...held.values()].reduce((n, h) => n + h.bytes, 0);
  for (const [key, h] of [...held].sort((a, b) => a[1].at - b[1].at)) {
    if (total <= HOLD_BYTES) break;
    total -= h.bytes;
    drop(key);
  }
}

type FileRow = { id: string; format: string; fileUrl: string; filePublicId: string | null };

/** Names the stored file without giving its address away. */
export const fingerprintOf = (row: FileRow) =>
  createHmac('sha256', `offline:${env.JWT_ACCESS_SECRET}`).update(`${row.id}\n${row.filePublicId ?? ''}\n${row.fileUrl}`).digest('hex').slice(0, 40);

/** Only Kaned's own storage is ever read: a document row must not be able to point this server anywhere else. */
export function isOwnStorage(address: string): boolean {
  let u: URL;
  try {
    u = new URL(address);
  } catch {
    return false;
  }
  if (!env.isProd && /^(localhost|127\.0\.0\.1)$/.test(u.hostname)) return true;
  if (u.protocol !== 'https:') return false;
  if (u.hostname === 'cloudinary.com' || u.hostname.endsWith('.cloudinary.com')) return true;
  return Boolean(env.VIDEO_S3_ENDPOINT) && u.host === new URL(env.VIDEO_S3_ENDPOINT).host;
}

const storageDown = () => new ApiError(502, 'STORAGE_ERROR', 'Kho tệp chưa trả đủ tệp. Hãy thử lại sau ít phút.');

/** Follows redirects by hand, so each hop is checked too. */
async function fetchOwn(address: string, signal: AbortSignal): Promise<Response> {
  let url = address;
  for (let hop = 0; hop < 4; hop++) {
    if (!isOwnStorage(url)) throw ApiError.badRequest('Tệp này không nằm trong kho của Kaned nên chưa lưu ngoại tuyến được.');
    const r = await fetch(url, { redirect: 'manual', signal, headers: { 'accept-encoding': 'identity' } });
    const next = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
    if (!next) return r;
    void r.body?.cancel();
    url = new URL(next, url).toString();
  }
  throw storageDown();
}

async function load(row: FileRow): Promise<Held> {
  const file = tempFile();
  try {
    const r = await fetchOwn(storage.deliveryUrl(row), AbortSignal.timeout(FETCH_MS));
    if (!r.ok || !r.body) throw storageDown();
    const said = r.headers.get('content-encoding') ? 0 : Number(r.headers.get('content-length') || 0);
    if (said > MAX_VIDEO_BYTES) throw ApiError.tooLarge('Tệp quá lớn để lưu ngoại tuyến.');
    sweep(said);

    const whole = createHash('sha256');
    let piece = createHash('sha256');
    let inPiece = 0;
    let bytes = 0;
    const pieces: string[] = [];
    await pipeline(
      Readable.fromWeb(r.body as never),
      async function* (source: AsyncIterable<Buffer>) {
        for await (const chunk of source) {
          bytes += chunk.length;
          if (bytes > MAX_VIDEO_BYTES) throw ApiError.tooLarge('Tệp quá lớn để lưu ngoại tuyến.');
          whole.update(chunk);
          for (let at = 0; at < chunk.length; ) {
            const part = chunk.subarray(at, at + OFFLINE_PIECE_BYTES - inPiece);
            piece.update(part);
            at += part.length;
            inPiece += part.length;
            if (inPiece === OFFLINE_PIECE_BYTES) {
              pieces.push(piece.digest('hex'));
              piece = createHash('sha256');
              inPiece = 0;
            }
          }
          yield chunk;
        }
      },
      createWriteStream(file, { mode: 0o600 }),
    );
    if (inPiece) pieces.push(piece.digest('hex'));
    // An empty or cut-short file must never be passed on as the real one.
    if (!bytes || (said && bytes !== said)) throw storageDown();
    return { file, bytes, sha256: whole.digest('hex'), pieces, at: Date.now() };
  } catch (e) {
    void rm(file, { force: true }).catch(() => undefined);
    if (e instanceof ApiError) throw e;
    console.warn(`  [offline] ${row.id}: ${(e as Error).message}`);
    throw storageDown();
  }
}

/** The file, ready to hand out; null while it is still on its way from storage. */
async function ready(row: FileRow): Promise<Held | null> {
  const key = fingerprintOf(row);
  const have = held.get(key);
  if (have) {
    have.at = Date.now();
    return have;
  }
  let job = jobs.get(key);
  if (!job) {
    if (jobs.size >= MAX_JOBS) return null;
    job = load(row)
      .then((h) => {
        held.set(key, h);
        return h;
      })
      .finally(() => jobs.delete(key));
    // The caller below may have stopped waiting by the time it fails.
    job.catch(() => undefined);
    jobs.set(key, job);
  }
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), WAIT_MS);
  });
  try {
    return await Promise.race([job, late]);
  } finally {
    clearTimeout(timer);
  }
}

const extOf = (row: FileRow) => {
  const from = (row.filePublicId || '').split('/').pop() || '';
  const m = /\.([a-z0-9]{2,8})$/i.exec(from) ?? /\.([a-z0-9]{2,8})(?:$|[?#])/i.exec(row.fileUrl.split('/').pop() ?? '');
  return (m?.[1] ?? (row.format === 'VIDEO' ? 'mp4' : row.format)).toLowerCase();
};

async function allowed(id: string, viewer: Viewer) {
  const doc = await assertDownloadable(id, viewer);
  if (!canKeepOffline(doc.format)) throw ApiError.badRequest('Tài liệu dạng liên kết không có tệp để lưu ngoại tuyến.');
  return doc;
}

/** What the browser needs to fetch and check the file. Null: still preparing, ask again. */
export async function offlineManifest(id: string, viewer: Viewer, options: { count: boolean }): Promise<OfflineManifestDto | null> {
  const doc = await allowed(id, viewer);
  const h = await ready(doc);
  if (!h) return null;
  if (options.count) await db.update(documents).set({ downloads: sql`${documents.downloads} + 1` }).where(eq(documents.id, id));
  return {
    id: doc.id,
    title: doc.title,
    format: doc.format,
    ext: extOf(doc),
    version: doc.version,
    internal: doc.internal,
    bytes: h.bytes,
    pieceBytes: OFFLINE_PIECE_BYTES,
    pieces: h.pieces,
    sha256: h.sha256,
    fingerprint: fingerprintOf(doc),
  };
}

/** One piece of the file named by `fingerprint`. Null: still preparing (the server restarted in between). */
export async function offlinePiece(id: string, n: number, fingerprint: string, viewer: Viewer): Promise<Buffer | null> {
  const doc = await allowed(id, viewer);
  if (fingerprintOf(doc) !== fingerprint) throw ApiError.conflict('Tài liệu vừa có tệp mới. Hãy lưu lại bản mới.');
  const h = await ready(doc);
  if (!h) return null;
  if (!Number.isInteger(n) || n < 0 || n >= h.pieces.length) throw ApiError.badRequest('Phần tệp không hợp lệ.');
  const from = n * OFFLINE_PIECE_BYTES;
  const buf = Buffer.alloc(Math.min(OFFLINE_PIECE_BYTES, h.bytes - from));
  const f = await open(h.file, 'r');
  try {
    let got = 0;
    while (got < buf.length) {
      const { bytesRead } = await f.read(buf, got, buf.length - got, from + got);
      if (!bytesRead) throw storageDown();
      got += bytesRead;
    }
  } finally {
    await f.close();
  }
  return buf;
}

/** Whether copies already on a device are still current and still allowed. `known` maps a document to its copy's fingerprint. */
export async function offlineStatus(known: Map<string, string>, viewer: NonNullable<Viewer>): Promise<OfflineStatusDto> {
  const ids = [...known.keys()];
  if (!ids.length) return { items: [] };
  const rows = await db.query.documents.findMany({
    where: inArray(documents.id, ids),
    columns: { id: true, format: true, fileUrl: true, filePublicId: true, status: true, visibility: true, uploaderId: true, internal: true, allowDownload: true, allowShare: true },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const items: OfflineStatusDto['items'] = [];
  for (const id of ids) {
    const row = byId.get(id);
    if (!row || row.status === 'REMOVED') {
      items.push({ id, state: 'gone' });
      continue;
    }
    const manager = viewer.id === row.uploaderId || viewer.role === 'ADMIN';
    const may = (await canOpen('document', row, viewer)) && (documentPolicy(row).allowDownload || manager);
    items.push({ id, state: !may ? 'revoked' : fingerprintOf(row) === known.get(id) ? 'same' : 'changed' });
  }
  return { items };
}
