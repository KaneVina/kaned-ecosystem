import { Router, type Request } from 'express';
import { studentBlacklistSchema, studentCodesSchema, studentImportSchema, studentInputSchema, studentQuerySchema, type StudentQuery } from '@kaned/shared';
import { parsedQuery, validateBody, validateQuery } from '../../middleware/validate.js';
import * as svc from './students.service.js';

/** /api/admin/students — mounted inside the admin router behind the ADMIN role. Personal data: never cached. */
export const studentsAdminRouter = Router();
studentsAdminRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

const actor = (req: Request) => req.user!.id;
const sid = (req: Request) => String(req.params.id).slice(0, 64);

studentsAdminRouter.get('/', validateQuery(studentQuerySchema), async (_req, res) => {
  const q = parsedQuery<StudentQuery & { page: number; pageSize: number }>(res);
  res.json(await svc.listStudents(q));
});
studentsAdminRouter.get('/stats', async (req, res) => {
  const uni = typeof req.query.universityId === 'string' && /^[0-9a-f-]{36}$/i.test(req.query.universityId) ? req.query.universityId : undefined;
  res.json(await svc.studentStats(uni));
});
// Which of these codes already have a record (a read, sent as POST for the list).
studentsAdminRouter.post('/codes', validateBody(studentCodesSchema), async (req, res) => res.json(await svc.findCodes((req.body as { codes: string[] }).codes)));
studentsAdminRouter.post('/import', validateBody(studentImportSchema), async (req, res) => res.json(await svc.importStudents(actor(req), (req.body as { rows: never[] }).rows)));
studentsAdminRouter.get('/:id', async (req, res) => res.json(await svc.getStudent(sid(req))));
studentsAdminRouter.post('/', validateBody(studentInputSchema), async (req, res) => res.status(201).json(await svc.createStudent(actor(req), req.body)));
studentsAdminRouter.put('/:id', validateBody(studentInputSchema), async (req, res) => res.json(await svc.updateStudent(actor(req), sid(req), req.body)));
studentsAdminRouter.put('/:id/blacklist', validateBody(studentBlacklistSchema), async (req, res) => res.json(await svc.setBlacklist(actor(req), sid(req), req.body)));
studentsAdminRouter.delete('/:id', async (req, res) => {
  await svc.deleteStudent(actor(req), sid(req));
  res.status(204).end();
});
