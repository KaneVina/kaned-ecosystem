import { Router, type Request, type RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { voteAddOptionSchema, voteClaimSchema, voteFinalSchema, voteInputSchema, voteJoinSchema, voteResponseBodySchema } from '@kaned/shared';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import * as votes from './votes.service.js';

/** /api/votes — Biểu quyết cộng đồng. */
export const votesRouter = Router();

const wrap =
  (fn: (req: Request) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    res.set('Cache-Control', 'no-store').json(await fn(req));
  };
const slug = (r: Request) => String(r.params.slug).slice(0, 16);
const id = (r: Request) => String(r.params.id);
/** Old "Hẹn họp nhóm" pages sent x-meet-token: still accepted. */
const token = (r: Request) => (r.get('x-vote-token') || r.get('x-meet-token') || undefined)?.slice(0, 64);
const viewer = (r: Request): votes.Viewer => ({ userId: r.user?.id, role: r.user?.role, token: token(r) });
const limited = { standardHeaders: 'draft-7' as const, legacyHeaders: false, message: { error: { code: 'RATE_LIMITED', message: 'Quá nhiều yêu cầu, thử lại sau ít phút.' } } };

const pollLimiter = rateLimit({ windowMs: 60_000, limit: 2400, ...limited });
const joinLimiter = rateLimit({ windowMs: 10 * 60_000, limit: 120, ...limited });
// Votes and claims: by address and by browser token (or account), so one device cannot hammer a vote.
const voteByIp = rateLimit({ windowMs: 60_000, limit: 120, keyGenerator: (r) => `vote-ip:${r.ip}`, ...limited });
const voteByToken = rateLimit({ windowMs: 60_000, limit: 20, keyGenerator: (r) => `vote-t:${r.user?.id ?? token(r) ?? r.ip}`, ...limited });
const remindLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 10, keyGenerator: (r) => `remind:${r.user?.id ?? r.ip}`, ...limited });
const pinSchema = z.object({ pin: z.string().regex(/^\d{4}$/, 'Mã PIN gồm 4 số.') });

/* ── everyone with the link, signed in or not ── */
votesRouter.get('/s/:slug', optionalAuth, wrap((r) => votes.publicState(slug(r), viewer(r))));
votesRouter.get('/s/:slug/poll', pollLimiter, optionalAuth, wrap((r) => votes.poll(slug(r), Number(r.query.v) || 0, viewer(r))));
votesRouter.post('/s/:slug/join', joinLimiter, optionalAuth, validateBody(voteJoinSchema), wrap((r) => votes.join(slug(r), r.body, viewer(r))));
votesRouter.put('/s/:slug/response', voteByIp, optionalAuth, voteByToken, validateBody(voteResponseBodySchema), wrap((r) => votes.respond(slug(r), r.body.answers, viewer(r))));
votesRouter.delete('/s/:slug/response', voteByIp, optionalAuth, voteByToken, wrap((r) => votes.withdraw(slug(r), viewer(r))));
votesRouter.post('/s/:slug/options', voteByIp, optionalAuth, voteByToken, validateBody(voteAddOptionSchema), wrap((r) => votes.addOption(slug(r), r.body, viewer(r))));
votesRouter.post('/s/:slug/claim', joinLimiter, optionalAuth, voteByToken, validateBody(voteClaimSchema), wrap((r) => votes.claim(slug(r), r.body, viewer(r))));
votesRouter.put('/s/:slug/me/pin', joinLimiter, optionalAuth, validateBody(pinSchema), wrap((r) => votes.setPin(slug(r), r.body.pin, viewer(r))));

/* ── the creator (ownership checked on every action) ── */
votesRouter.use(requireAuth);
votesRouter.get('/', wrap((r) => votes.listFor(viewer(r))));
votesRouter.post('/', validateBody(voteInputSchema), wrap((r) => votes.create(viewer(r), r.body)));
votesRouter.get('/:id', wrap((r) => votes.getForEdit(id(r), viewer(r))));
votesRouter.put('/:id', validateBody(voteInputSchema), wrap((r) => votes.update(id(r), viewer(r), r.body)));
votesRouter.delete('/:id', wrap((r) => votes.remove(id(r), viewer(r))));
votesRouter.post('/:id/duplicate', wrap((r) => votes.duplicate(id(r), viewer(r))));
votesRouter.post('/:id/close', wrap((r) => votes.close(id(r), viewer(r))));
votesRouter.post('/:id/reopen', validateBody(z.object({ deadline: z.string().datetime({ offset: true }).nullable().optional() })), wrap((r) => votes.reopen(id(r), viewer(r), r.body.deadline)));
votesRouter.post('/:id/final', validateBody(voteFinalSchema), wrap((r) => votes.confirmTime(id(r), viewer(r), r.body)));
votesRouter.delete('/:id/final/:qid', wrap((r) => votes.unconfirmTime(id(r), viewer(r), String(r.params.qid))));
votesRouter.post('/:id/remind', remindLimiter, wrap((r) => votes.remind(id(r), viewer(r))));
votesRouter.delete('/:id/claims/:qid/:entry', wrap((r) => votes.releaseClaim(id(r), viewer(r), String(r.params.qid), String(r.params.entry))));
votesRouter.delete('/:id/voters/:vid', wrap((r) => votes.removeVoter(id(r), viewer(r), String(r.params.vid))));
votesRouter.get('/:id/export.csv', async (req, res) => {
  const out = await votes.exportCsv(id(req), viewer(req));
  res.set('Cache-Control', 'no-store').set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="${out.name}"`).send(out.body);
});
