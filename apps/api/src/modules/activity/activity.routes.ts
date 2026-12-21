import express, { Router } from 'express';
import { clientEventSchema, sessionPlaceSchema, startViewSchema } from '@kaned/shared';
import { trackEvent } from '../../lib/track.js';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import * as service from './activity.service.js';

export const activityRouter = Router();

/** The app opened a page; returns the token its check-ins carry. */
activityRouter.post('/views', requireAuth, validateBody(startViewSchema), async (req, res) => {
  res.status(201).json(await service.startView(req.user!.id, req.body, req));
});

/** The tab reports its city once it knows it; admins see it on the user's sessions. */
activityRouter.put('/place', requireAuth, validateBody(sessionPlaceSchema), async (req, res) => {
  await service.setPlace(req.user!.id, req.body);
  res.status(204).end();
});

/**
 * Check-ins come from navigator.sendBeacon, which cannot set headers, so they
 * are plain text and authenticated by the sealed view token instead.
 */
activityRouter.post('/ping', express.text({ type: () => true, limit: '4kb' }), async (req, res) => {
  let body: { token?: unknown; seconds?: unknown; final?: unknown } = {};
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body ?? {});
  } catch {
    /* ignore malformed beacons */
  }
  if (typeof body.token === 'string') await service.ping(body.token, body.seconds, body.final === true);
  res.status(204).end();
});

/** An eye-break reminder was shown, taken or snoozed. */
activityRouter.post('/eye', requireAuth, async (req, res) => {
  const kind = (req.body as { kind?: unknown })?.kind;
  if (kind === 'shown' || kind === 'rested' || kind === 'snoozed') await service.logEye(req.user!.id, kind);
  res.status(204).end();
});

/** Today's study-time leaderboard (real learners only; masked emails). */
activityRouter.get('/leaderboard', requireAuth, async (req, res) => {
  res.json(await service.leaderboard(req.user!.id));
});

/** Who is online now, with today's study time (masked emails, at most 20). */
activityRouter.get('/online', requireAuth, async (req, res) => {
  res.json(await service.online(req.user!.id));
});

/*
 * What the app reports itself: tools that work in the browser (PDF, OCR, citations, whiteboard) and what was
 * typed into search boxes. At most 120 a minute per person.
 */
const recent = new Map<string, number[]>();
activityRouter.post('/event', requireAuth, validateBody(clientEventSchema), async (req, res) => {
  const id = req.user!.id;
  const now = Date.now();
  const list = (recent.get(id) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= 120) return res.status(204).end();
  list.push(now);
  recent.set(id, list);
  if (recent.size > 10_000) recent.clear();
  void trackEvent(id, req.body.type, { ...req.body.data, via: 'web' }, req);
  res.status(204).end();
});
