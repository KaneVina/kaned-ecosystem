import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { shrineOfferingSchema } from '@kaned/shared';
import { optionalAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import * as shrine from './shrine.service.js';

/** /api/shrine — the public page records each offering; only admins read them (see the admin router). */
export const shrineRouter = Router();

// A visitor lighting incense again and again is fine; a script filling the table is not.
const perVisitor = rateLimit({
  windowMs: 10 * 60_000,
  limit: 30,
  keyGenerator: (r) => `shrine:${r.user?.id ?? r.ip}`,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Bạn thắp hương hơi nhanh, nghỉ một lát rồi thử lại nhé.' } },
});

shrineRouter.post('/offerings', optionalAuth, perVisitor, validateBody(shrineOfferingSchema), async (req, res) => {
  res.status(201).json(await shrine.record(req.body, req.user?.id ?? null));
});
