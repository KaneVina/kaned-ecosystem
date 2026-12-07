import { Router } from 'express';
import { z } from 'zod';
import {
  groupMemberAddSchema,
  groupMemberRoleSchema,
  taskAssigneesSchema,
  taskGroupInputSchema,
  taskInputSchema,
  taskUpdateSchema,
  taskWorkInputSchema,
  taskWorkUpdateSchema,
} from '@kaned/shared';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import * as service from './tasks.service.js';

/** Study groups and their tasks. Members create groups (and lead them); leaders and deputies run the tasks. */
export const tasksRouter = Router();
tasksRouter.use(requireAuth);

const me = (req: { user?: { id: string } }) => req.user!.id;
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

tasksRouter.get('/types', async (_req, res) => res.json(await service.listTypes()));
tasksRouter.get('/people', async (req, res) => res.json(await service.searchPeople(String(req.query.q ?? '').slice(0, 80))));

tasksRouter.get('/groups', async (req, res) => res.json(await service.myGroups(me(req))));
tasksRouter.post('/groups', validateBody(taskGroupInputSchema), async (req, res) => res.status(201).json(await service.createGroup(me(req), req.body)));
tasksRouter.patch('/groups/:id', validateBody(taskGroupInputSchema), async (req, res) => res.json(await service.updateGroup(me(req), String(req.params.id), req.body)));
tasksRouter.delete('/groups/:id', async (req, res) => {
  await service.deleteGroup(me(req), String(req.params.id));
  res.status(204).end();
});
tasksRouter.post('/groups/:id/members', validateBody(groupMemberAddSchema), async (req, res) => res.json(await service.addMember(me(req), String(req.params.id), req.body.userId)));
tasksRouter.patch('/groups/:id/members/:userId', validateBody(groupMemberRoleSchema), async (req, res) =>
  res.json(await service.setMemberRole(me(req), String(req.params.id), String(req.params.userId), req.body.role)),
);
tasksRouter.delete('/groups/:id/members/:userId', async (req, res) => res.json(await service.removeMember(me(req), String(req.params.id), String(req.params.userId))));

tasksRouter.get('/', async (req, res) => {
  const from = day.safeParse(req.query.from);
  const to = day.safeParse(req.query.to);
  res.json(await service.listTasks(me(req), from.success ? from.data : undefined, to.success ? to.data : undefined));
});
tasksRouter.post('/', validateBody(taskInputSchema), async (req, res) => res.status(201).json(await service.createTask(me(req), req.body)));
tasksRouter.get('/:id', async (req, res) => res.json(await service.taskDetail(me(req), String(req.params.id))));
tasksRouter.patch('/:id', validateBody(taskUpdateSchema), async (req, res) => res.json(await service.updateTask(me(req), String(req.params.id), req.body)));
tasksRouter.delete('/:id', async (req, res) => {
  await service.deleteTask(me(req), String(req.params.id));
  res.status(204).end();
});
tasksRouter.put('/:id/assignees', validateBody(taskAssigneesSchema), async (req, res) => res.json(await service.setAssignees(me(req), String(req.params.id), req.body.userIds)));
tasksRouter.post('/:id/work', validateBody(taskWorkInputSchema), async (req, res) => res.json(await service.addWork(me(req), String(req.params.id), req.body)));
tasksRouter.patch('/work/:workId', validateBody(taskWorkUpdateSchema), async (req, res) => res.json(await service.updateWork(me(req), String(req.params.workId), req.body)));
tasksRouter.delete('/work/:workId', async (req, res) => res.json(await service.deleteWork(me(req), String(req.params.workId))));
