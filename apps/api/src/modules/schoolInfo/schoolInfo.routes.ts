import { Router, type Request } from 'express';
import { eq } from 'drizzle-orm';
import { STAFF_ROLES } from '@kaned/shared';
import { requireAuth } from '../../middleware/auth.js';
import { ApiError } from '../../lib/errors.js';
import { db } from '../../db/index.js';
import { users } from '../../db/schema.js';
import * as svc from './schoolInfo.service.js';

/** /api/school-info — "Tra cứu thông tin học đường", for signed-in members. */
export const schoolInfoRouter = Router();
schoolInfoRouter.use(requireAuth);

const uid = (v: unknown) => String(v).slice(0, 64);

/** A member reads only their own school; moderators and admins may read any. */
async function ownSchool(req: Request): Promise<string> {
  const id = uid(req.params.universityId);
  if (STAFF_ROLES.includes(req.user!.role)) return id;
  const [me] = await db.select({ universityId: users.universityId }).from(users).where(eq(users.id, req.user!.id)).limit(1);
  if (!me?.universityId || me.universityId !== id) throw ApiError.forbidden('Bạn chỉ xem được thông tin trường của mình.');
  return id;
}
schoolInfoRouter.get('/:universityId/overview', async (req, res) => {
  res.set('Cache-Control', 'private, max-age=60').json(await svc.overview(await ownSchool(req)));
});
schoolInfoRouter.get('/:universityId/departments', async (req, res) => {
  res.set('Cache-Control', 'private, max-age=60').json(await svc.listDepartments(await ownSchool(req)));
});
schoolInfoRouter.get('/:universityId/resources', async (req, res) => {
  res.set('Cache-Control', 'private, max-age=60').json(await svc.listResources(await ownSchool(req)));
});
schoolInfoRouter.get('/:universityId/campuses', async (req, res) => {
  res.json(await svc.listCampuses(await ownSchool(req)));
});
