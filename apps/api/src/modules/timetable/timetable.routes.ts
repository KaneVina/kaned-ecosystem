import { Router } from 'express';
import { z } from 'zod';
import { examRoomSchema, myClassesSchema, timetableRangeQuery } from '@kaned/shared';
import { requireAuth } from '../../middleware/auth.js';
import { parsedQuery, validateBody, validateQuery } from '../../middleware/validate.js';
import * as service from './timetable.service.js';

/** Learner side of the timetable: their classes, and what happens between two dates. */
export const timetableRouter = Router();
timetableRouter.use(requireAuth);

timetableRouter.get('/me/classes', async (req, res) => res.json({ classes: await service.myClasses(req.user!.id) }));
timetableRouter.put('/me/classes', validateBody(myClassesSchema), async (req, res) =>
  res.json({ classes: await service.setMyClasses(req.user!.id, (req.body as z.output<typeof myClassesSchema>).classes) }),
);
timetableRouter.get('/classes', async (req, res) => res.json(await service.knownClasses(req.user!.id, typeof req.query.q === 'string' ? req.query.q.slice(0, 40) : undefined)));
timetableRouter.get('/range', validateQuery(timetableRangeQuery), async (req, res) => {
  const q = parsedQuery<z.output<typeof timetableRangeQuery>>(res);
  res.json(await service.range(req.user!.id, q.from, q.to));
});
timetableRouter.get('/exams', async (req, res) => res.json(await service.myExams(req.user!.id)));
timetableRouter.put('/exams/:id/room', validateBody(examRoomSchema), async (req, res) =>
  res.json(await service.setMyExamRoom(req.user!.id, String(req.params.id), (req.body as z.output<typeof examRoomSchema>).room)),
);
