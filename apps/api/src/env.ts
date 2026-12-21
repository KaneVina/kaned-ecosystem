import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  /**
   * How many proxies sit in front of the API, so req.ip (rate limits) is the visitor's address:
   * 1 on Vercel alone, 4 on Render behind Vercel's /api rewrite. Check with /api/meta/ip.
   */
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(1),
  /**
   * The API's own public address, called every 10 minutes so Render Free never puts it to sleep. Render sets
   * RENDER_EXTERNAL_URL by itself; KEEP_AWAKE_URL overrides it. Neither is set locally, so nothing runs there.
   */
  KEEP_AWAKE_URL: z.string().url().optional(),
  RENDER_EXTERNAL_URL: z.string().url().optional(),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required — copy .env.example to .env'),
  /** Leave unset to decide from the host: TLS for hosted Postgres, none locally. */
  DATABASE_SSL: z.enum(['require', 'disable']).optional(),
  /**
   * Which Supabase pooler to use when DATABASE_URL names the transaction pooler (port 6543). auto: the session
   * pooler (5432) on a long-running server, the transaction pooler on Vercel.
   */
  DATABASE_POOL_MODE: z.enum(['auto', 'session', 'transaction']).default('auto'),
  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 characters'),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).default(30),
  /** Where the web app lives; sign-in with a provider ends there. Defaults to the first CORS origin. */
  WEB_URL: z.string().url().optional(),
  /** Resend (https://resend.com) for sign-up codes. Without a key the code is printed to the server log. */
  RESEND_API_KEY: z.string().optional().default(''),
  /** Sender, e.g. "Kaned <no-reply@kaned.vn>"; needs a domain verified on Resend to reach everyone. */
  EMAIL_FROM: z.string().optional().default('Kaned <onboarding@resend.dev>'),
  /** The signature under every email. */
  EMAIL_SIGNER_NAME: z.string().optional().default('Đội ngũ Kaned'),
  EMAIL_SIGNER_TITLE: z.string().optional().default('Hỗ trợ sinh viên · Kaned Ecosystem'),
  /**
   * The API's address as the browser sees it, used to build provider callback
   * URLs. Defaults to WEB_URL, because in development the API is reached
   * through the Vite proxy at the same address.
   */
  API_PUBLIC_URL: z.string().url().optional(),
  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
  MICROSOFT_CLIENT_ID: z.string().optional().default(''),
  MICROSOFT_CLIENT_SECRET: z.string().optional().default(''),
  /** common = personal and work/school accounts; or a tenant id / domain to allow one school only. */
  MICROSOFT_TENANT: z.string().optional().default('common'),
  GITHUB_CLIENT_ID: z.string().optional().default(''),
  GITHUB_CLIENT_SECRET: z.string().optional().default(''),
  /** KaGit: read-only GitHub token (public repos) for higher API limits. Server-side only; never sent to the browser or logged. */
  GITHUB_TOKEN: z.string().optional().default(''),
  FACEBOOK_CLIENT_ID: z.string().optional().default(''),
  FACEBOOK_CLIENT_SECRET: z.string().optional().default(''),
  /** Days of page views, visits and history kept for the admin activity screens. */
  ACTIVITY_RETENTION_DAYS: z.coerce.number().int().min(7).max(3650).default(180),
  /** Tests only (NODE_ENV=test): send every provider to a local fake server. */
  OAUTH_TEST_SERVER: z.string().url().optional(),
  CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
  CLOUDINARY_API_KEY: z.string().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().optional().default(''),
  CLOUDINARY_FOLDER: z.string().optional().default('kaned/documents'),
  /** Video files go to an S3-compatible store (Backblaze B2, Cloudflare R2, ...), off Cloudinary's small quota. */
  VIDEO_S3_ENDPOINT: z.string().trim().optional().default(''),
  VIDEO_S3_REGION: z.string().trim().optional().default(''),
  VIDEO_S3_BUCKET: z.string().trim().optional().default(''),
  VIDEO_S3_ACCESS_KEY_ID: z.string().trim().optional().default(''),
  VIDEO_S3_SECRET_ACCESS_KEY: z.string().trim().optional().default(''),
  /** Virtual Exam Center. Set to false to switch the whole feature off. */
  VEC_ENABLED: z.enum(['true', 'false']).default('true'),
  /**
   * Kai's cloud model: any OpenAI-compatible chat API. The default address is Google Gemini's
   * (free key at https://aistudio.google.com/apikey). Without AI_API_KEY Kai keeps its offline answers.
   */
  AI_API_KEY: z.string().trim().optional().default(''),
  AI_BASE_URL: z.string().trim().url().default('https://generativelanguage.googleapis.com/v1beta/openai'),
  AI_MODEL: z.string().trim().min(1).default('gemini-flash-latest'),
  /** OpenAI's reasoning_effort (minimal, low, medium, high); empty sends none. Low keeps replies quick. */
  AI_REASONING: z.string().trim().optional().default('low'),
  /** Questions one person may ask the cloud model per day. */
  AI_DAILY_LIMIT: z.coerce.number().int().min(1).default(80),
  /** Secret for POST /api/vec/internal/tick, called by an external scheduler. Empty = endpoint off. */
  VEC_FINALIZER_SECRET: z.string().optional().default(''),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const lines = parsed.error.issues.map((i) => `  • ${i.path.join('.')}: ${i.message}`);
  console.error(`\nInvalid environment configuration:\n${lines.join('\n')}\n`);
  process.exit(1);
}

const raw = parsed.data;
const corsOrigins = raw.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);
const trimSlash = (u: string) => u.replace(/\/+$/, '');
const webUrl = trimSlash(raw.WEB_URL ?? corsOrigins[0] ?? 'http://localhost:5173');

export const env = {
  ...raw,
  isProd: raw.NODE_ENV === 'production',
  isDev: raw.NODE_ENV === 'development',
  vecEnabled: raw.VEC_ENABLED === 'true',
  aiEnabled: Boolean(raw.AI_API_KEY),
  aiBaseUrl: trimSlash(raw.AI_BASE_URL),
  corsOrigins,
  webUrl,
  apiPublicUrl: trimSlash(raw.API_PUBLIC_URL ?? webUrl),
  keepAwakeUrl: raw.KEEP_AWAKE_URL ?? raw.RENDER_EXTERNAL_URL,
  videoStoreEnabled: Boolean(raw.VIDEO_S3_ENDPOINT && raw.VIDEO_S3_ACCESS_KEY_ID && raw.VIDEO_S3_SECRET_ACCESS_KEY && raw.VIDEO_S3_BUCKET),
  cloudinaryEnabled: Boolean(
    raw.CLOUDINARY_CLOUD_NAME && raw.CLOUDINARY_API_KEY && raw.CLOUDINARY_API_SECRET,
  ),
};

export type Env = typeof env;
