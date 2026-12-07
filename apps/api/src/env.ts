import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required — copy .env.example to .env'),
  /** Leave unset to decide from the host: TLS for hosted Postgres, none locally. */
  DATABASE_SSL: z.enum(['require', 'disable']).optional(),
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
  /** Cloudflare R2 holds video files (free egress), so they stay off Cloudinary's small quota. */
  R2_ACCOUNT_ID: z.string().optional().default(''),
  R2_ACCESS_KEY_ID: z.string().optional().default(''),
  R2_SECRET_ACCESS_KEY: z.string().optional().default(''),
  R2_BUCKET: z.string().optional().default(''),
  /** Tests only: a local S3-compatible server instead of https://<account>.r2.cloudflarestorage.com. */
  R2_ENDPOINT: z.string().optional().default(''),
  /** Virtual Exam Center. Set to false to switch the whole feature off. */
  VEC_ENABLED: z.enum(['true', 'false']).default('true'),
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
  corsOrigins,
  webUrl,
  apiPublicUrl: trimSlash(raw.API_PUBLIC_URL ?? webUrl),
  r2Enabled: Boolean(raw.R2_ACCESS_KEY_ID && raw.R2_SECRET_ACCESS_KEY && raw.R2_BUCKET && (raw.R2_ACCOUNT_ID || raw.R2_ENDPOINT)),
  cloudinaryEnabled: Boolean(
    raw.CLOUDINARY_CLOUD_NAME && raw.CLOUDINARY_API_KEY && raw.CLOUDINARY_API_SECRET,
  ),
};

export type Env = typeof env;
