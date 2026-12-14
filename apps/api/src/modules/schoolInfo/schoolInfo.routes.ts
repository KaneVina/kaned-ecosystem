import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import * as svc from './schoolInfo.service.js';

/** /api/school-info — "Tra cứu thông tin học đường", for signed-in members. */
export const schoolInfoRouter = Router();
schoolInfoRouter.use(requireAuth);

const uid = (v: unknown) => String(v).slice(0, 64);
schoolInfoRouter.get('/:universityId/overview', async (req, res) => {
  res.set('Cache-Control', 'private, max-age=60').json(await svc.overview(uid(req.params.universityId)));
});
schoolInfoRouter.get('/:universityId/departments', async (req, res) => {
  res.set('Cache-Control', 'private, max-age=60').json(await svc.listDepartments(uid(req.params.universityId)));
});
schoolInfoRouter.get('/:universityId/resources', async (req, res) => {
  res.set('Cache-Control', 'private, max-age=60').json(await svc.listResources(uid(req.params.universityId)));
});
schoolInfoRouter.get('/:universityId/campuses', async (req, res) => {
  res.json(await svc.listCampuses(uid(req.params.universityId)));
});
