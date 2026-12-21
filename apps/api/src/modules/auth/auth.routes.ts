import { Router, type Request, type Response } from 'express';
import { loginSchema, otpStartSchema, otpVerifySchema, registerSchema, setPasswordSchema, updateProfileSchema, verifyCodeSchema,
  claimStudentSchema, verifyStudentSchema } from '@kaned/shared';
import { validateBody } from '../../middleware/validate.js';
import { idempotent } from '../../middleware/idempotency.js';
import { requireAuth } from '../../middleware/auth.js';
import { authLimiter, oauthLimiter } from '../../middleware/rateLimit.js';
import { clearRefreshCookie, REFRESH_COOKIE, setRefreshCookie } from '../../lib/cookies.js';
import { env } from '../../env.js';
import * as service from './auth.service.js';
import * as otp from './otp.service.js';
import { ApiError } from '../../lib/errors.js';
import * as oauth from './oauth/oauth.service.js';
import { updateProfile } from '../users/users.service.js';
import { trackEvent } from '../../lib/track.js';
import { markUnconsented, markUnverified } from '../../lib/banned.js';
import * as consent from './consent.service.js';
import * as verify from './verify.service.js';
import { z } from 'zod';

export const authRouter = Router();

/** What the client needs to know before it renders the sign-in screen. */
authRouter.get('/config', (_req, res) => {
  res.json(oauth.authConfig());
});

/** Sign-up step 1: send a six-digit code to the address. */
authRouter.post('/register/start', authLimiter, validateBody(otpStartSchema), async (req, res) => {
  const email = String(req.body.email).toLowerCase();
  const taken = Boolean(await service.findByEmail(email));
  if (taken) throw ApiError.conflict('Email này đã có tài khoản.', { email: 'Email này đã đăng ký, hãy đăng nhập.' });
  res.json(await otp.sendOtp(email, 'signup', req.body.name));
});

/** Sign-up step 2: the code, traded for a pass to the last step. */
authRouter.post('/register/verify', authLimiter, validateBody(otpVerifySchema), async (req, res) => {
  const email = await otp.checkOtp(req.body.email, 'signup', req.body.code);
  res.json({ signupToken: otp.signupToken(email) });
});

/** For a signed-in account whose address is not proven yet. */
authRouter.post('/verify-email/start', requireAuth, authLimiter, async (req, res) => {
  const me = await service.currentUser(req.user!.id);
  if (me.emailVerified) return void res.json({ verified: true });
  res.json(await otp.sendOtp(me.email, 'verify', me.name));
});
authRouter.post('/verify-email/confirm', requireAuth, authLimiter, async (req, res) => {
  const me = await service.currentUser(req.user!.id);
  const code = String(req.body?.code ?? '');
  if (!/^\d{6}$/.test(code)) throw ApiError.badRequest('Mã gồm 6 chữ số.', { code: 'Mã gồm 6 chữ số.' });
  await otp.checkOtp(me.email, 'verify', code);
  await otp.markVerified(me.id);
  res.json({ user: await service.currentUser(me.id) });
});

authRouter.post('/register', authLimiter, validateBody(registerSchema), async (req, res) => {
  const session = await service.register(req.body, req.headers['user-agent']);
  // A new account starts in onboarding: gated until it accepts the terms.
  markUnconsented(session.user.id);
  markUnverified(session.user.id);
  setRefreshCookie(res, session.refreshToken, session.refreshExpiresAt);
  void trackEvent(session.user.id, 'sign_up', { method: 'password' }, req);
  res.status(201).json({ user: session.user, accessToken: session.accessToken });
});

authRouter.post('/login', authLimiter, validateBody(loginSchema), async (req, res) => {
  const session = await service.login(req.body.email, req.body.password, req.headers['user-agent']);
  setRefreshCookie(res, session.refreshToken, session.refreshExpiresAt);
  void trackEvent(session.user.id, 'sign_in', { method: 'password' }, req);
  res.json({ user: session.user, accessToken: session.accessToken });
});

/* ───────────────────── sign-in with an outside account ───────────────────── */

function stateCookie(res: Response, value: string | null) {
  const options = {
    httpOnly: true,
    secure: env.isProd,
    // Lax still travels on the provider's top-level redirect back to us.
    sameSite: 'lax' as const,
    path: oauth.STATE_COOKIE_PATH,
  };
  if (value) res.cookie(oauth.STATE_COOKIE, value, { ...options, maxAge: oauth.STATE_TTL_MS });
  else res.clearCookie(oauth.STATE_COOKIE, options);
}

authRouter.get('/oauth/:provider/start', oauthLimiter, (req, res) => {
  const result = oauth.startFlow(req.params.provider, req.query);
  if (result.cookie) stateCookie(res, result.cookie);
  res.set('Cache-Control', 'no-store');
  res.redirect(302, result.redirect);
});

authRouter.get('/oauth/:provider/callback', oauthLimiter, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  // One sign-in, one state: the cookie is spent whatever happens.
  stateCookie(res, null);
  try {
    const result = await oauth.completeFlow(req.params.provider, req.query, req.cookies?.[oauth.STATE_COOKIE]);
    if (result.signInUserId) {
      if (result.created) {
        markUnconsented(result.signInUserId);
        markUnverified(result.signInUserId);
      }
      const session = await service.issueSession(result.signInUserId, req.headers['user-agent']);
      setRefreshCookie(res, session.refreshToken, session.refreshExpiresAt);
      void trackEvent(result.signInUserId, result.created ? 'sign_up' : 'sign_in', { method: result.provider }, req);
    }
    if (result.linkedUserId) void trackEvent(result.linkedUserId, 'provider_link', { provider: result.provider }, req);
    res.redirect(302, result.redirect);
  } catch (err) {
    // The browser came here on a redirect: send it back to a page that says what happened, never raw JSON.
    if (err instanceof ApiError && err.code === 'ACCOUNT_BANNED') {
      res.redirect(302, oauth.failedReturn('account_banned', req.params.provider, err.fields?.reason));
      return;
    }
    console.error('[oauth] callback failed', err);
    res.redirect(302, oauth.failedReturn('sign_in_failed', req.params.provider));
  }
});

/** Starts linking a provider to the signed-in account (see oauth.service). */
authRouter.post('/oauth/:provider/link', requireAuth, (req, res) => {
  res.json({ url: oauth.linkTicketUrl(req.user!.id, req.params.provider, req.body?.next) });
});

authRouter.get('/security', requireAuth, async (req, res) => {
  res.json(await oauth.accountSecurity(req.user!.id));
});

authRouter.delete('/identities/:provider', requireAuth, idempotent(), async (req, res) => {
  const security = await oauth.unlinkIdentity(req.user!.id, req.params.provider);
  void trackEvent(req.user!.id, 'provider_unlink', { provider: req.params.provider }, req);
  res.json(security);
});

authRouter.post(
  '/password',
  requireAuth,
  authLimiter,
  idempotent({ redact: ['currentPassword', 'newPassword'] }),
  validateBody(setPasswordSchema),
  async (req, res) => {
    const { hadPassword } = await service.setPassword(req.user!.id, req.body);
    // A new password signs out every other device; this one stays signed in.
    if (hadPassword) await oauth.revokeOtherSessions(req.user!.id, req.cookies?.[REFRESH_COOKIE]);
    void trackEvent(req.user!.id, 'password_change', { first: !hadPassword }, req);
    res.json(await oauth.accountSecurity(req.user!.id));
  },
);

/* ─────────────────────────────── sessions ─────────────────────────────── */

authRouter.post('/refresh', async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  const session = await service.refreshSession(token, req.headers['user-agent']);
  setRefreshCookie(res, session.refreshToken, session.refreshExpiresAt);
  res.json({ user: session.user, accessToken: session.accessToken });
});

authRouter.post('/logout', async (req, res) => {
  const userId = await service.revokeSession(req.cookies?.[REFRESH_COOKIE]);
  void trackEvent(userId, 'sign_out', {}, req);
  clearRefreshCookie(res);
  res.status(204).end();
});

/* ─────────────────────────────── onboarding consent ─────────────────────────────── */

authRouter.post('/consent', requireAuth, validateBody(z.object({ version: z.string().trim().min(1).max(16) })), async (req, res) => {
  const user = await consent.accept(req.user!.id, req.body.version);
  void trackEvent(req.user!.id, 'consent_accepted', { version: req.body.version }, req);
  res.json({ user });
});

authRouter.post('/consent/decline', requireAuth, async (req, res) => {
  const out = await consent.decline(req.user!.id);
  void trackEvent(out.deleted ? null : req.user!.id, 'consent_declined', { deleted: out.deleted }, req);
  // Either way this browser is signed out.
  await service.revokeSession(req.cookies?.[REFRESH_COOKIE]);
  clearRefreshCookie(res);
  res.json(out);
});

authRouter.post('/welcome-seen', requireAuth, async (req, res) => {
  res.json({ user: await consent.welcomeSeen(req.user!.id) });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  res.json(await service.currentUser(req.user!.id));
});

authRouter.patch('/me', requireAuth, idempotent(), validateBody(updateProfileSchema), async (req, res) => {
  const out = await updateProfile(req.user!.id, req.body);
  void trackEvent(req.user!.id, 'profile_update', { fields: Object.keys(req.body).slice(0, 30) }, req);
  res.json(out);
});

/* ─────────────────────────────── two-step verification ─────────────────────────────── */

/** Every verification attempt goes to the activity log, failed ones too (who tried which student code). */
async function logged<T>(req: Request, step: string, extra: Record<string, unknown>, run: () => Promise<T>): Promise<T> {
  try {
    const out = await run();
    void trackEvent(req.user!.id, 'verify', { step, ok: true, ...extra }, req);
    return out;
  } catch (e) {
    void trackEvent(req.user!.id, 'verify', { step, ok: false, error: (e as { code?: string }).code ?? 'ERROR', ...extra }, req);
    throw e;
  }
}

/** Step 1: school and student code, checked against the school's roster. */
authRouter.post('/verify/student', requireAuth, validateBody(verifyStudentSchema), async (req, res) => {
  res.json({ user: await logged(req, 'student', { studentCode: req.body.studentCode }, () => verify.verifyStudent(req.user!.id, req.body)) });
});

/** The student code is verified on another account: move it here with a code made on that account. */
authRouter.post('/verify/claim', requireAuth, validateBody(claimStudentSchema), async (req, res) => {
  res.json({ user: await logged(req, 'claim', { studentCode: req.body.studentCode, code: req.body.code }, () => verify.claimStudent(req.user!.id, req.body)) });
});

/** Step 2: a 5-character Kaned code from a member or an admin. */
authRouter.post('/verify/code', requireAuth, validateBody(verifyCodeSchema), async (req, res) => {
  res.json({ user: await logged(req, 'code', { code: req.body.code }, () => verify.useCode(req.user!.id, req.body.code)) });
});

/** The member's own code (profile): the one still open, and how many joined with their codes. */
authRouter.get('/verify/invite', requireAuth, async (req, res) => {
  res.json(await verify.myInvite(req.user!.id));
});

/** A new code for a friend, valid 5 minutes; the previous one stops working. */
authRouter.post('/verify/invite', requireAuth, async (req, res) => {
  res.status(201).json(await logged(req, 'invite_code', {}, () => verify.myCode(req.user!.id)));
});
