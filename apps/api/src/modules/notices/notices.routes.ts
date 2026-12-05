import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import * as service from './notices.service.js';

/** Learner side of the academic notice board. */
export const noticesRouter = Router();
noticesRouter.use(requireAuth);

noticesRouter.get('/', async (req, res) => res.json(await service.listForUser(req.user!.id)));
noticesRouter.put('/:id/read', validateBody(z.object({ read: z.boolean() })), async (req, res) =>
  res.json(await service.setRead(req.user!.id, String(req.params.id), req.body.read)),
);
noticesRouter.put('/:id/star', validateBody(z.object({ on: z.boolean() })), async (req, res) =>
  res.json(await service.setStar(req.user!.id, String(req.params.id), req.body.on)),
);
