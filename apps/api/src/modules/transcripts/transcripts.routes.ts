import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { transcriptCreateSchema, transcriptEditSchema } from '@kaned/shared';
import { requireAuth } from '../../middleware/auth.js';
import { idempotent } from '../../middleware/idempotency.js';
import { validateBody } from '../../middleware/validate.js';
import { toolLog } from '../../lib/toolLog.js';
import * as service from './transcripts.service.js';

export const transcriptsRouter = Router();
transcriptsRouter.use(requireAuth);

const limited = { standardHeaders: 'draft-7' as const, legacyHeaders: false, message: { error: { code: 'RATE_LIMITED', message: 'Bạn thao tác hơi nhanh, đợi một chút rồi thử lại.' } } };
const perUser = (name: string, limit: number) => rateLimit({ windowMs: 60_000, limit, keyGenerator: (r) => `${name}:${r.user?.id ?? r.ip}`, ...limited });

// The activity log gets no file name and no text, so nothing of a deleted transcript is left behind.
transcriptsRouter.get('/', async (req, res) => {
  res.json({ items: await service.list(req.user!.id) });
});

transcriptsRouter.post(
  '/',
  perUser('transcript', 20),
  validateBody(transcriptCreateSchema),
  idempotent({ required: false }),
  toolLog('transcript', (req) => ({ action: 'transcribe', lang: req.body.lang, seconds: Math.round(req.body.seconds) })),
  async (req, res) => {
    res.status(201).json(await service.create(req.user!.id, req.body));
  },
);

transcriptsRouter.get('/:id', async (req, res) => {
  res.json(await service.get(req.user!.id, req.params.id!));
});

transcriptsRouter.patch('/:id/lines', perUser('transcript-edit', 120), validateBody(transcriptEditSchema), async (req, res) => {
  await service.correct(req.user!.id, req.params.id!, req.body.edits);
  res.status(204).end();
});

transcriptsRouter.post('/:id/lines/:n/translate', perUser('transcript-tr', 60), async (req, res) => {
  res.json(await service.translateLine(req.user!.id, req.params.id!, Number(req.params.n)));
});

transcriptsRouter.post('/:id/translate', perUser('transcript-tr', 60), async (req, res) => {
  res.json(await service.translateNext(req.user!.id, req.params.id!));
});

transcriptsRouter.delete('/:id', toolLog('transcript', () => ({ action: 'delete' })), async (req, res) => {
  await service.remove(req.user!.id, req.params.id!);
  res.status(204).end();
});
