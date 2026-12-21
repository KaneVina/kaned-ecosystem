import type { Request, RequestHandler } from 'express';
import type { Role } from '@kaned/shared';
import { ApiError } from '../lib/errors.js';
import { verifyAccessToken } from '../lib/jwt.js';
import { accountFlags } from '../lib/banned.js';

export interface AuthUser {
  id: string;
  email: string;
  role: Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

function readToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7).trim();
  return null;
}

/** Only /api/auth/* (session, profile, the consent itself) is open to an account that has not accepted the terms. */
const consentFree = (req: Request) => /^\/api\/auth(\/|$|\?)/.test(req.originalUrl);
const consentRequired = () => new ApiError(403, 'CONSENT_REQUIRED', 'Hãy đọc và đồng ý với các lưu ý trước khi dùng Kaned.');
/** A student still verifying may call /auth/* (verification is /auth/verify) and read the list of schools. */
const verifyFree = (req: Request) => consentFree(req) || /^\/api\/catalog\/universities(\/?$|\?)/.test(req.originalUrl);
const verifyRequired = () => new ApiError(403, 'VERIFY_REQUIRED', 'Hãy xác thực tài khoản (mã số sinh viên và mã Kaned) trước khi dùng Kaned.');

/** Attaches req.user when a valid token is present, but never rejects (except an account still in onboarding). */
export const optionalAuth: RequestHandler = async (req, _res, next) => {
  const token = readToken(req);
  if (!token) return next();
  try {
    const payload = verifyAccessToken(token);
    const flags = await accountFlags();
    if (!flags.banned.has(payload.sub)) {
      if (flags.unconsented.has(payload.sub) && !consentFree(req)) return next(consentRequired());
      if (flags.unverified.has(payload.sub) && !verifyFree(req)) return next(verifyRequired());
      req.user = { id: payload.sub, email: payload.email, role: payload.role };
    }
  } catch {
    // An expired token on a public route is not an error; the client refreshes.
  }
  next();
};

export const requireAuth: RequestHandler = (req, _res, next) => {
  const token = readToken(req);
  if (!token) return next(ApiError.unauthorized());
  try {
    const payload = verifyAccessToken(token);
    req.user = { id: payload.sub, email: payload.email, role: payload.role };
  } catch {
    return next(new ApiError(401, 'TOKEN_EXPIRED', 'Your session expired. Please sign in again.'));
  }
  // Same cached lookup as the ban check: no extra query per request.
  accountFlags().then(
    (flags) => {
      if (flags.banned.has(req.user!.id)) return next(new ApiError(403, 'ACCOUNT_BANNED', 'Tài khoản này đã bị khoá.'));
      if (flags.unconsented.has(req.user!.id) && !consentFree(req)) return next(consentRequired());
      if (flags.unverified.has(req.user!.id) && !verifyFree(req)) return next(verifyRequired());
      next();
    },
    // Fail closed for onboarding: a lookup error does not let an unknown account through to the app.
    () => next(consentFree(req) ? undefined : new ApiError(503, 'UNAVAILABLE', 'Máy chủ đang bận, thử lại sau.')),
  );
};

export const requireRole =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) return next(ApiError.forbidden());
    next();
  };
