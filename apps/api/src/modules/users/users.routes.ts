import { Router } from 'express';
import { getPublicProfile } from './users.service.js';
import { ribbonsOf } from '../decks/certificates.service.js';

export const usersRouter = Router();

usersRouter.get('/:id', async (req, res) => {
  res.json(await getPublicProfile(req.params.id));
});

/** Ribbon rack shown beside the person's avatar and name: subjects and certificate kind only. */
usersRouter.get('/:id/ribbons', async (req, res) => {
  res.json(await ribbonsOf(req.params.id));
});
