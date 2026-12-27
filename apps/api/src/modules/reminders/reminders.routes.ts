import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { pushDeviceSchema, reminderPrefsSchema } from '@kaned/shared';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import * as service from './reminders.service.js';

/** /api/reminders — the daily schedule notification: when, about what, and on which devices. */
export const remindersRouter = Router();
remindersRouter.use(requireAuth);

const testLimiter = rateLimit({
  windowMs: 60_000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => req.user!.id,
  message: { error: { code: 'RATE_LIMITED', message: 'Bạn vừa gửi thử vài lần. Chờ một phút rồi thử lại nhé.' } },
});

remindersRouter.get('/', async (req, res) => res.json(await service.state(req.user!.id)));
remindersRouter.put('/prefs', validateBody(reminderPrefsSchema), async (req, res) => res.json(await service.savePrefs(req.user!.id, req.body)));
remindersRouter.post('/devices', validateBody(pushDeviceSchema), async (req, res) => res.json(await service.addDevice(req.user!.id, req.body)));
remindersRouter.delete('/devices/:id', async (req, res) => {
  await service.removeDevice(req.user!.id, String(req.params.id));
  res.status(204).end();
});
remindersRouter.post('/devices/:id/test', testLimiter, async (req, res) => res.json(await service.sendTest(req.user!.id, String(req.params.id))));
