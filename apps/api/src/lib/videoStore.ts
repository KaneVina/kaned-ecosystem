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
function presign(
  method: 'GET' | 'PUT' | 'DELETE' | 'HEAD',
  key: string,
  expires: number,
  extra: Record<string, string> = {},
  now = new Date(),
  signedHeaders: Record<string, string> = {},
): string {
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
    'X-Amz-SignedHeaders': ['host', ...Object.keys(signedHeaders)].sort().join(';'),
  };
  const canonicalQuery = Object.keys(query)
    .sort()
    .map((k) => `${enc(k)}=${enc(query[k]!)}`)
    .join('&');
  const headerList = { host: url.host, ...signedHeaders };
  const names = Object.keys(headerList).sort();
  const canonical = [method, path, canonicalQuery, names.map((n) => `${n}:${headerList[n as keyof typeof headerList]}\n`).join(''), names.join(';'), 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', stamp, scope, sha256(canonical)].join('\n');
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${env.VIDEO_S3_SECRET_ACCESS_KEY}`, day), REGION), 's3'), 'aws4_request');
  const signature = crypto.createHmac('sha256', signingKey).update(toSign).digest('hex');
  return `${url.protocol}//${url.host}${path}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

let corsDone = false;

/**
 * Backblaze: set the bucket's CORS rules with its own API (b2_update_bucket). That needs no request signing,
 * only the key itself, and a rule there covers the S3 operations (s3_put, s3_get, s3_head) too.
 */
async function b2NativeCors(): Promise<void> {
  const origins = [...new Set([env.webUrl, ...env.corsOrigins].filter((o) => /^https?:\/\//.test(o)))];
  const fail = (why: string, wait = 10 * 60_000) => {
    corsRetryAt = Date.now() + wait;
    console.error('[videoStore] b2 CORS', why);
  };
  try {
    const basic = Buffer.from(`${env.VIDEO_S3_ACCESS_KEY_ID}:${env.VIDEO_S3_SECRET_ACCESS_KEY}`).toString('base64');
    const auth = await fetch('https://api.backblazeb2.com/b2api/v3/b2_authorize_account', {
      headers: { Authorization: `Basic ${basic}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!auth.ok) return fail(`authorize ${auth.status} ${(await auth.text()).slice(0, 300)}`);
    const a = (await auth.json()) as {
      accountId: string;
      authorizationToken: string;
      apiInfo: { storageApi: { apiUrl: string; allowed?: { buckets?: { id: string; name: string }[]; capabilities?: string[] } } };
    };
    const api = a.apiInfo.storageApi;
    const call = async (name: string, body: unknown) => {
      const r = await fetch(`${api.apiUrl}/b2api/v3/${name}`, {
        method: 'POST',
        headers: { Authorization: a.authorizationToken, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      });
      return { ok: r.ok, status: r.status, json: (await r.json().catch(() => ({}))) as Record<string, unknown> };
    };
    let bucketId = api.allowed?.buckets?.find((b) => b.name === env.VIDEO_S3_BUCKET)?.id;
    if (!bucketId) {
      const l = await call('b2_list_buckets', { accountId: a.accountId, bucketName: env.VIDEO_S3_BUCKET });
      bucketId = (l.json.buckets as { bucketId: string }[] | undefined)?.[0]?.bucketId;
    }
    if (!bucketId) return fail(`bucket ${env.VIDEO_S3_BUCKET} not found`);
    const u = await call('b2_update_bucket', {
      accountId: a.accountId,
      bucketId,
      corsRules: [
        {
          corsRuleName: 'kanedUploads',
          allowedOrigins: origins,
          allowedOperations: ['s3_put', 's3_get', 's3_head', 'b2_download_file_by_name', 'b2_download_file_by_id'],
          allowedHeaders: ['*'],
          maxAgeSeconds: 3600,
        },
      ],
    });
    if (u.ok) corsDone = true;
    else fail(`update ${u.status} ${JSON.stringify(u.json).slice(0, 300)} capabilities=${api.allowed?.capabilities?.join(',')}`);
  } catch (e) {
    fail(String(e), 60_000);
  }
}
let corsRetryAt = 0;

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

  /** Deletes for good and says whether the store accepted it (a missing object counts as gone). */
  async removeStrict(key: string): Promise<{ ok: boolean; reason?: string }> {
    const r = await fetch(presign('DELETE', key, 60), { method: 'DELETE', signal: AbortSignal.timeout(10_000) }).catch((e: Error) => e);
    if (r instanceof Error) return { ok: false, reason: r.message };
    return r.ok || r.status === 404 ? { ok: true } : { ok: false, reason: `kho video trả lỗi ${r.status}` };
  },

  /** Every object under a prefix (ListObjectsV2), for the old-file scan. */
  async list(prefix = 'videos/'): Promise<{ key: string; bytes: number; modified: string }[]> {
    const out: { key: string; bytes: number; modified: string }[] = [];
    let token: string | undefined;
    for (let page = 0; page < 50; page++) {
      const r = await fetch(presign('GET', '', 60, { 'list-type': '2', prefix, ...(token ? { 'continuation-token': token } : {}) }), { signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(`kho video trả lỗi ${r.status}`);
      const xml = await r.text();
      for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
        const pick = (tag: string) => new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(m[1]!)?.[1] ?? '';
        out.push({ key: pick('Key'), bytes: Number(pick('Size')) || 0, modified: pick('LastModified') });
      }
      token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? /<NextContinuationToken>([^<]*)</.exec(xml)?.[1] : undefined;
      if (!token) break;
    }
    return out;
  },

  async remove(key: string): Promise<void> {
    await fetch(presign('DELETE', key, 60), { method: 'DELETE', signal: AbortSignal.timeout(8000) }).catch(() => undefined);
  },

  /** Size in bytes, or null when the object is not there. */
  async size(key: string): Promise<number | null> {
    const r = await fetch(presign('HEAD', key, 60), { method: 'HEAD', signal: AbortSignal.timeout(8000) }).catch(() => null);
    return r?.ok ? Number(r.headers.get('content-length') ?? 0) : null;
  },

  /**
   * Lets the browser PUT/GET/HEAD straight to the bucket from the site's own address. Backblaze keeps its
   * own "S3" CORS rules, which only PutBucketCors sets, so the app does it itself the first time a video
   * is uploaded (and again after a restart). It never throws: a key without the permission just logs.
   */
  async ensureCors(): Promise<void> {
    if (corsDone || Date.now() < corsRetryAt) return;
    if (/backblazeb2\.com/i.test(endpoint)) return b2NativeCors();
    const origins = [...new Set([env.webUrl, ...env.corsOrigins].filter((o) => /^https?:\/\//.test(o)))];
    const rule = (m: string[]) =>
      `<CORSRule>${origins.map((o) => `<AllowedOrigin>${o}</AllowedOrigin>`).join('')}${m.map((x) => `<AllowedMethod>${x}</AllowedMethod>`).join('')}<AllowedHeader>*</AllowedHeader><ExposeHeader>ETag</ExposeHeader><MaxAgeSeconds>3600</MaxAgeSeconds></CORSRule>`;
    const body = `<?xml version="1.0" encoding="UTF-8"?><CORSConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/">${rule(['PUT', 'GET', 'HEAD'])}</CORSConfiguration>`;
    const md5 = crypto.createHash('md5').update(body).digest('base64');
    try {
      const r = await fetch(presign('PUT', '', 60, { cors: '' }, new Date(), { 'content-md5': md5 }), {
        method: 'PUT',
        headers: { 'Content-MD5': md5, 'Content-Type': 'application/xml' },
        body,
        signal: AbortSignal.timeout(8000),
      });
      if (r.ok) corsDone = true;
      else {
        corsRetryAt = Date.now() + 10 * 60_000;
        console.error('[videoStore] PutBucketCors', r.status, (await r.text()).slice(0, 300));
      }
    } catch (e) {
      corsRetryAt = Date.now() + 60_000;
      console.error('[videoStore] PutBucketCors failed', e);
    }
  },

  /** Exposed for tests: the signature of a fixed moment. */
  _presignAt: presign,
};
