import { Router, type Request } from 'express';
import { z } from 'zod';
import { deckEventsBodySchema, deckListQuerySchema, deckUnlockSchema, deckProgressSchema, studySettingsSchema, STAFF_ROLES, type DeckListQuery } from '@kaned/shared';
import { requireAuth } from '../../middleware/auth.js';
import { parsedQuery, validateBody, validateQuery } from '../../middleware/validate.js';
import * as service from './decks.service.js';
import * as events from './events.service.js';
import * as certs from './certificates.service.js';
import * as locks from './locks.service.js';
import * as studySettings from './settings.service.js';

/**
 * /api/decks — study decks for learners. Progress saves are plain PUTs of the
 * whole state: repeating one changes nothing, so no idempotency store is needed.
 */
export const decksRouter = Router();

decksRouter.use(requireAuth);

const isStaff = (req: Request) => STAFF_ROLES.includes(req.user!.role);

decksRouter.get('/', validateQuery(deckListQuerySchema), async (req, res) => {
  res.json(await service.listDecks(req.user!.id, parsedQuery<DeckListQuery>(res), isStaff(req)));
});

/** The learner's certificates from finished decks. */
decksRouter.get('/certificates/mine', async (req, res) => {
  res.json(await certs.listMine(req.user!.id));
});

/** Issue expert certificates earned outside a deck (subject passed); one new deck at a time. */
decksRouter.post('/certificates/sync', async (req, res) => {
  res.json(await certs.sync(req.user!.id));
});

/** The learner's study settings (registered before the /:id routes so "settings" is not read as an id). */
decksRouter.get('/settings', async (req, res) => {
  res.json({ data: await studySettings.getSettings(req.user!.id) });
});
decksRouter.put('/settings', validateBody(studySettingsSchema), async (req, res) => {
  res.json({ data: await studySettings.saveSettings(req.user!.id, req.body) });
});

/** Issue what the learner has earned for this deck: completion (all right) and expert (subject passed). */
decksRouter.post('/:id/certificates', validateBody(z.object({ state: deckProgressSchema.nullable() })), async (req, res) => {
  res.json(await certs.claim(req.user!.id, req.params.id, req.body.state));
});

/** Open a locked deck with the K-Key an admin read out; the key is used up on success. */
decksRouter.post('/:id/unlock', validateBody(deckUnlockSchema), async (req, res) => {
  res.json(await locks.unlock(req.user!.id, req.params.id, req.body.key));
});

decksRouter.get('/:id/out-of-source', async (req, res) => {
  res.set('Cache-Control', 'private, max-age=300');
  res.json(await service.getOutOfSource(req.user!.id, req.params.id, isStaff(req)));
});

decksRouter.get('/:id', async (req, res) => {
  res.json(await service.getDeck(req.user!.id, req.params.id, isStaff(req)));
});

decksRouter.put('/:id/star', validateBody(z.object({ on: z.boolean() })), async (req, res) => {
  res.json(await service.setStar(req.user!.id, req.params.id, req.body.on));
});

/** The progress alone, without the questions: to join what was studied offline with what was studied elsewhere. */
decksRouter.get('/:id/progress', async (req, res) => {
  res.json({ state: await service.getProgress(req.user!.id, req.params.id, isStaff(req)) });
});

decksRouter.put('/:id/progress', validateBody(z.object({ state: deckProgressSchema })), async (req, res) => {
  res.json(await service.saveProgress(req.user!.id, req.params.id, req.body.state, isStaff(req)));
});

/** What the learner did in this deck (answers, settings, modes), sent in small batches. */
decksRouter.post('/:id/events', validateBody(deckEventsBodySchema), async (req, res) => {
  res.status(202).json(await events.recordEvents(req.user!.id, req.params.id, req.body.events));
});
