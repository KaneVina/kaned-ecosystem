import { Router, type Request } from 'express';
import { apiKeyInputSchema, apiKeyUpdateSchema } from '@kaned/shared';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { ApiError } from '../../lib/errors.js';
import * as svc from './apiKeys.service.js';

/**
 * /api/api-keys — the Kaned API tool: a signed-in person's own keys. Admins also see and revoke everyone's
 * (`?all=1`). Secrets come back only in the answers of create and rotate, never again. Never cached, and no
 * Idempotency-Key replay here: that would store the answer, secret included, in the database.
 */
export const apiKeysRouter = Router();
apiKeysRouter.use(requireAuth, (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

const me = (req: Request) => req.user!.id;
const role = (req: Request) => req.user!.role;
const kid = (req: Request) => String(req.params.id).slice(0, 64);

apiKeysRouter.get('/', async (req, res) => {
  if (req.query.all === '1') {
    if (role(req) !== 'ADMIN') throw ApiError.forbidden();
    return res.json(await svc.listAll());
  }
  res.json(await svc.listMine(me(req)));
});
apiKeysRouter.post('/', validateBody(apiKeyInputSchema), async (req, res) => res.status(201).json(await svc.create(me(req), req.body)));
apiKeysRouter.put('/:id', validateBody(apiKeyUpdateSchema), async (req, res) => res.json(await svc.update(me(req), role(req), kid(req), req.body)));
apiKeysRouter.post('/:id/rotate', async (req, res) => res.json(await svc.rotate(me(req), role(req), kid(req))));
apiKeysRouter.post('/:id/revoke', async (req, res) => res.json(await svc.revoke(me(req), role(req), kid(req))));
apiKeysRouter.get('/:id/log', async (req, res) => res.json(await svc.log(me(req), role(req), kid(req))));
apiKeysRouter.delete('/:id', async (req, res) => {
  await svc.remove(me(req), role(req), kid(req));
  res.status(204).end();
});
