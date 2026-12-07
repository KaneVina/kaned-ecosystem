import crypto from 'node:crypto';
import { env } from '../env.js';

/**
 * Video files live on any S3-compatible store (Backblaze B2, Cloudflare R2, ...), reached with signed
 * (presigned) addresses: no SDK, so the function stays small. Everything else stays on Cloudinary.
 * A document row marks a video in this store by a filePublicId that starts with "vs:".
 */
export const STORE_PREFIX = 'vs:';
const REGION = env.VIDEO_S3_REGION || 'auto';

const endpoint = env.VIDEO_S3_ENDPOINT.replace(/\/+$/, '');
const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const hmac = (key: crypto.BinaryLike, s: string) => crypto.createHmac('sha256', key).update(s).digest();
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** SigV4 query-string signature for one object (path style: /bucket/key). */
function presign(method: 'GET' | 'PUT' | 'DELETE' | 'HEAD', key: string, expires: number, extra: Record<string, string> = {}, now = new Date()): string {
  const url = new URL(endpoint);
  const stamp = now.toISOString().replace(/[:-]|\.\d{3}/g, ''); // 20260101T000000Z
  const day = stamp.slice(0, 8);
  const scope = `${day}/${REGION}/s3/aws4_request`;
  const path = `${url.pathname.replace(/\/$/, '')}/${enc(env.VIDEO_S3_BUCKET)}/${key.split('/').map(enc).join('/')}`;
  const query: Record<string, string> = {
    ...extra,
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${env.VIDEO_S3_ACCESS_KEY_ID}/${scope}`,
    'X-Amz-Date': stamp,
    'X-Amz-Expires': String(Math.min(Math.max(1, Math.floor(expires)), 7 * 24 * 3600)),
    'X-Amz-SignedHeaders': 'host',
  };
  const canonicalQuery = Object.keys(query)
    .sort()
    .map((k) => `${enc(k)}=${enc(query[k]!)}`)
    .join('&');
  const canonical = [method, path, canonicalQuery, `host:${url.host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', stamp, scope, sha256(canonical)].join('\n');
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${env.VIDEO_S3_SECRET_ACCESS_KEY}`, day), REGION), 's3'), 'aws4_request');
  const signature = crypto.createHmac('sha256', signingKey).update(toSign).digest('hex');
  return `${url.protocol}//${url.host}${path}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

const VIDEO_TYPES: Record<string, string> = { mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' };
export const videoContentType = (filename: string) => VIDEO_TYPES[(filename.split('.').pop() ?? '').toLowerCase()] ?? 'video/mp4';

export const videoStore = {
  enabled: env.videoStoreEnabled,
  isKey: (publicId?: string | null): publicId is string => Boolean(publicId?.startsWith(STORE_PREFIX)),
  keyOf: (publicId: string) => publicId.slice(STORE_PREFIX.length),

  /** A new object name under the uploader's folder. */
  newKey(userId: string, filename: string): string {
    const ext = (filename.split('.').pop() ?? 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'mp4';
    return `videos/${userId}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  },

  /** Where the browser PUTs the file itself, straight to the store (valid for an hour). */
  uploadUrl: (key: string) => presign('PUT', key, 3600),

  /** The object's plain address (not readable without a signature; stored as the document's fileUrl). */
  objectUrl: (key: string) => `${endpoint}/${enc(env.VIDEO_S3_BUCKET)}/${key.split('/').map(enc).join('/')}`,

  /** A temporary link to read the file; video players seek with byte ranges, which the store serves. */
  readUrl(key: string, options: { attachment?: boolean; filename?: string; expires?: number } = {}): string {
    const name = (options.filename || key.split('/').pop() || 'video').replace(/[^\w.\- ]+/g, '_');
    return presign('GET', key, options.expires ?? 12 * 3600, {
      'response-content-type': videoContentType(key),
      'response-content-disposition': options.attachment ? `attachment; filename="${name}"` : 'inline',
    });
  },

  async remove(key: string): Promise<void> {
    await fetch(presign('DELETE', key, 60), { method: 'DELETE', signal: AbortSignal.timeout(8000) }).catch(() => undefined);
  },

  /** Size in bytes, or null when the object is not there. */
  async size(key: string): Promise<number | null> {
    const r = await fetch(presign('HEAD', key, 60), { method: 'HEAD', signal: AbortSignal.timeout(8000) }).catch(() => null);
    return r?.ok ? Number(r.headers.get('content-length') ?? 0) : null;
  },

  /** Exposed for tests: the signature of a fixed moment. */
  _presignAt: presign,
};
