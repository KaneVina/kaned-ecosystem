import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { kagitRequestSchema } from '@kaned/shared';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import * as kagit from './kagit.service.js';
import { toolLog } from '../../lib/toolLog.js';

export const kagitRouter = Router();

const limited = { standardHeaders: 'draft-7' as const, legacyHeaders: false, message: { error: { code: 'RATE_LIMITED', message: 'Bạn tra cứu hơi nhanh, thử lại sau ít phút.' } } };
// GitHub's own limit is shared by everyone, so each person gets a modest share.
const perUser = rateLimit({ windowMs: 10 * 60_000, limit: 30, keyGenerator: (r) => `kagit:${r.user?.id ?? r.ip}`, ...limited });

kagitRouter.post(
  '/guide',
  requireAuth,
  perUser,
  validateBody(kagitRequestSchema),
  toolLog('kagit', (req, b) => ({ action: 'guide', url: String(req.body.url).slice(0, 300), repo: b?.repo ?? null, cached: b?.cached ?? null })), async (req, res) => {
  res.set('Cache-Control', 'no-store').json(await kagit.guideFor(req.body.url));
});
