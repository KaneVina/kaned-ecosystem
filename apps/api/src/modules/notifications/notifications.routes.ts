import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import * as svc from './notifications.service.js';

/** /api/notifications — in-app notifications of the signed-in account. */
export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);
notificationsRouter.get('/', async (req, res) => {
  res.set('Cache-Control', 'no-store').json(await svc.listMine(req.user!.id));
});
const readSchema = z.object({ ids: z.union([z.array(z.string().max(64)).max(100), z.literal('all')]) });
notificationsRouter.post('/read', validateBody(readSchema), async (req, res) => {
  res.json(await svc.markRead(req.user!.id, req.body.ids));
});
