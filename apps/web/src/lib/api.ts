import axios, { AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';
import type { ApiErrorBody, AuthResponse } from '@kaned/shared';

export const BASE_URL = import.meta.env.VITE_API_URL?.replace(/\/$/, '') ?? '';

/**
 * The access token lives in memory only. The refresh token is an httpOnly
 * cookie the browser sends on its own, so a page reload restores the session
 * without ever exposing a long-lived token to JavaScript.
 */
let accessToken: string | null = null;
let onSessionLost: ((blocked: boolean) => void) | null = null;
let onConsentNeeded: (() => void) | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}
export function getAccessToken() {
  return accessToken;
}
/** `blocked`: an admin locked the account, as opposed to a session that simply ended. */
export function onUnauthenticated(handler: (blocked: boolean) => void) {
  onSessionLost = handler;
}
/** Called when the API answers CONSENT_REQUIRED: the account must go (back) through /onboarding. */
export function onConsentRequired(handler: () => void) {
  onConsentNeeded = handler;
}

export const http: AxiosInstance = axios.create({
  baseURL: `${BASE_URL}/api`,
  withCredentials: true,
  timeout: 20_000,
});

/** A fresh Idempotency-Key. crypto.randomUUID needs a secure context, so there is a fallback. */
export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Pass a key you keep across retries of the same action (see useIdempotencyKey). */
export const withKey = (key: string) => ({ headers: { 'Idempotency-Key': key } });

const WRITE_METHODS = new Set(['post', 'put', 'patch', 'delete']);
// Session endpoints hand out tokens and are not replayed; everything else that writes is.
const SESSION_PATHS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'];

http.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  const method = (config.method ?? 'get').toLowerCase();
  const url = config.url ?? '';
  if (WRITE_METHODS.has(method) && !SESSION_PATHS.some((p) => url.startsWith(p)) && !config.headers['Idempotency-Key']) {
    // One key per request object: the 401 → refresh → retry path reuses it.
    config.headers['Idempotency-Key'] = newIdempotencyKey();
  }
  return config;
});

/**
 * A failure that says nothing about the session: no answer at all, or the server busy, waking up or deploying
 * (5xx, 429). Only a real "no" from /auth/refresh (401/403) signs the browser out.
 */
export function isTransient(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false;
  const status = error.response?.status;
  return !status || status >= 500 || status === 429;
}
/** Waits, but not past the moment the network comes back. */
const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener('online', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    window.addEventListener('online', done);
  });

/** POST /auth/refresh, asked again after each pause while the server is only busy. */
async function postRefresh(pauses: readonly number[]): Promise<AuthResponse> {
  for (let i = 0; ; i += 1) {
    try {
      const res = await axios.post<AuthResponse>(`${BASE_URL}/api/auth/refresh`, {}, { withCredentials: true, timeout: 30_000 });
      return res.data;
    } catch (e) {
      if (!isTransient(e) || i >= pauses.length) throw e;
      await pause(pauses[i]!);
    }
  }
}

type Refreshed = { token: string } | { signedOut: true } | { busy: unknown };
/** A single refresh is shared by every request that got a 401 at the same time. */
let refreshing: Promise<Refreshed> | null = null;

async function refreshAccessToken(): Promise<Refreshed> {
  refreshing ??= postRefresh([1000, 3000])
    .then((data): Refreshed => {
      accessToken = data.accessToken;
      return { token: data.accessToken };
    })
    .catch((e: unknown): Refreshed => {
      // The server could not answer: keep the session, this request just fails (and is retried like any other).
      if (isTransient(e)) return { busy: e };
      accessToken = null;
      return { signedOut: true };
    })
    .finally(() => {
      refreshing = null;
    });

  return refreshing;
}

http.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiErrorBody>) => {
    const original = error.config as InternalAxiosRequestConfig & { _retried?: boolean };
    const status = error.response?.status;
    const path = original?.url ?? '';

    const isAuthCall = path.includes('/auth/refresh') || path.includes('/auth/login');

    // The same Idempotency-Key is still being processed (a double click, or a
    // retry that overtook the first try). Wait as told and ask again: the
    // server then replays the first result instead of acting twice.
    const retries = (original as { _idemRetries?: number })._idemRetries ?? 0;
    if (status === 409 && error.response?.data?.error?.code === 'IDEMPOTENCY_KEY_IN_PROGRESS' && original && retries < 5) {
      (original as { _idemRetries?: number })._idemRetries = retries + 1;
      const after = Number(error.response.headers?.['retry-after']) || 1;
      await new Promise((r) => setTimeout(r, Math.min(after, 5) * 1000));
      return http(original);
    }

    // Blocked by an admin: drop the session; the sign-in page then shows why.
    if (status === 403 && error.response?.data?.error?.code === 'ACCOUNT_BANNED' && !isAuthCall) {
      accessToken = null;
      onSessionLost?.(true);
      return Promise.reject(toApiError(error));
    }

    // Signed in but the notes are not accepted (a new account, or a new version of them).
    // Or the account has verification left (school + student code, a Kaned code): the same refresh sends it to /verify.
    if (status === 403 && ['CONSENT_REQUIRED', 'VERIFY_REQUIRED'].includes(error.response?.data?.error?.code ?? '')) {
      onConsentNeeded?.();
      return Promise.reject(toApiError(error));
    }

    if (status === 401 && original && !original._retried && !isAuthCall) {
      original._retried = true;
      const got = await refreshAccessToken();
      if ('token' in got) {
        original.headers.Authorization = `Bearer ${got.token}`;
        return http(original);
      }
      if ('busy' in got) return Promise.reject(toApiError(got.busy));
      onSessionLost?.(false);
    }

    return Promise.reject(toApiError(error));
  },
);

export interface NormalisedApiError extends Error {
  status: number;
  code: string;
  fields?: Record<string, string>;
}

/** Everything that fails ends up as the same shape, so UI can trust it. */
export function toApiError(error: unknown): NormalisedApiError {
  // The response interceptor already normalised it; keep its status and field errors.
  if (!axios.isAxiosError(error) && error instanceof Error && typeof (error as Partial<NormalisedApiError>).status === 'number' && typeof (error as Partial<NormalisedApiError>).code === 'string')
    return error as NormalisedApiError;
  const err = new Error() as NormalisedApiError;

  if (axios.isAxiosError<ApiErrorBody>(error)) {
    const body = error.response?.data;
    err.status = error.response?.status ?? 0;
    err.code = body?.error?.code ?? (error.code === 'ECONNABORTED' ? 'TIMEOUT' : 'NETWORK');
    err.fields = body?.error?.fields;
    const detail = (body?.error as { detail?: string } | undefined)?.detail;
    err.message =
      (body?.error?.message ? `${body.error.message}${detail ? ` (${detail})` : ''}` : undefined) ??
      (err.status === 0
        ? 'Không kết nối được tới máy chủ. Kiểm tra xem API đã chạy chưa.'
        : 'Đã có lỗi xảy ra. Vui lòng thử lại.');
    return err;
  }

  err.status = 0;
  err.code = 'UNKNOWN';
  err.message = error instanceof Error ? error.message : 'Đã có lỗi xảy ra.';
  return err;
}

let bootstrapPromise: Promise<AuthResponse | null> | null = null;
let unreachable = false;
/** Why the last bootstrapSession() gave no session: true when the server never answered, false when it said no. */
export const serverUnreachable = () => unreachable;

/** Pauses between tries while the server cannot answer on page load: about two minutes in all, enough for a wake-up or a deploy. */
const BOOT_PAUSES = [1000, 2000, 3000, 5000, 8000, 10_000, 15_000, 15_000, 15_000, 15_000, 15_000, 15_000];

/**
 * Exchanges the refresh cookie for a session on page load. Refresh tokens
 * rotate, so two parallel calls would invalidate each other — React's
 * StrictMode double-mount alone is enough to cause that. Every caller
 * therefore shares one in-flight request. While the server is only busy or
 * waking up it is asked again, so a slow server never looks like a sign-out.
 */
export function bootstrapSession(): Promise<AuthResponse | null> {
  bootstrapPromise ??= postRefresh(BOOT_PAUSES)
    .then((data) => {
      accessToken = data.accessToken;
      unreachable = false;
      return data;
    })
    .catch((e: unknown) => {
      accessToken = null;
      unreachable = isTransient(e);
      return null;
    })
    .finally(() => {
      // Let a later sign-out / sign-in cycle bootstrap again.
      bootstrapPromise = null;
    });
  return bootstrapPromise;
}
