import { Router, type Request } from 'express';
import * as schoolInfo from '../schoolInfo/schoolInfo.service.js';
import * as shrine from '../shrine/shrine.service.js';
import { z } from 'zod';
import {
  noticeInputSchema,
  classSessionInputSchema,
  examImportSchema,
  examSessionInputSchema,
  lecturerLinkInputSchema,
  sessionImportSchema,
  timetableSettingsSchema,
  timetableClassInputSchema,
  timetableClassUpdateSchema,
  classExamImportSchema,
  classExamCreateSchema,
  classSessionCreateSchema,
  subjectEnsureSchema,
  classMemberSchema,
  termExamImportSchema,
  taskTypeInputSchema,
  userBanSchema,
  userHistoryClearSchema,
  academicTermInputSchema,
  academicTermUpdateSchema,
  activityQuerySchema,
  adminDocumentQuerySchema,
  adminDocumentUpdateSchema,
  adminUserQuerySchema,
  adminGradesQuerySchema,
  createDocumentBase,
  shrineOfferingDeleteSchema,
  shrineOfferingQuerySchema,
  type ShrineOfferingQuery,
  documentVersionField,
  ONE_COUNT_MESSAGE,
  oneCountOnly,
  deckInputSchema,
  deckListQuerySchema,
  lecturerImportSchema,
  lecturerInputSchema,
  lecturerQuerySchema,
  lecturerUpdateSchema,
  deckUpdateSchema,
  campusInputSchema,
  departmentInputSchema,
  resourceInputSchema,
  universityProfileSchema,
  type DeckListQuery,
  curriculumAddSchema,
  curriculumEntryUpdateSchema,
  documentBulkSchema,
  DOCUMENT_STATUSES,
  facultyInputSchema,
  folderInputSchema,
  folderUpdateSchema,
  moveDocumentsSchema,
  facultyUpdateSchema,
  majorInputSchema,
  majorUpdateSchema,
  subjectInputSchema,
  subjectUpdateSchema,
  universityInputSchema,
  universityUpdateSchema,
  userRoleSchema,
  userEventsQuerySchema,
  adminEventsQuerySchema,
  type AdminEventsQuery,
  adminEventsDeleteSchema,
  type AdminEventsDelete,
  userViewsQuerySchema,
  type UserEventsQuery,
  type UserViewsQuery,
  type ActivityQuery,
  type AdminDocumentQuery,
  type AdminUserQuery,
  type AdminGradesQuery,
} from '@kaned/shared';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import * as verify from '../auth/verify.service.js';
import * as verifyAdmin from './verification.service.js';
import { idempotentWrites } from '../../middleware/idempotency.js';
import { parsedQuery, validateBody, validateQuery } from '../../middleware/validate.js';
import * as institutions from './institutions.service.js';
import * as monitoring from './monitoring.service.js';
import * as viewers from './viewers.service.js';
import * as library from './library.service.js';
import * as gradeAdmin from './grades.service.js';
import * as subjects from './subjects.service.js';
import * as docs from './documents.service.js';
import * as people from './people.service.js';
import * as folders from './folders.service.js';
import { getCurriculum } from '../catalog/catalog.service.js';
import * as deckAdmin from '../decks/decks.service.js';
import * as deckEvents from '../decks/events.service.js';
import * as deckLocks from '../decks/locks.service.js';
import * as eyeActivity from '../activity/activity.service.js';
import * as lecturerAdmin from '../lecturers/lecturers.service.js';
import { studentsAdminRouter } from '../students/students.routes.js';
import * as noticeAdmin from '../notices/notices.service.js';
import * as timetable from '../timetable/timetable.service.js';
import * as ttClasses from '../timetable/classes.service.js';
import * as taskAdmin from '../tasks/tasks.service.js';
import * as fileHistory from './fileHistory.service.js';
import { fileVersionDeleteSchema, orphanAttachSchema, orphanDeleteSchema } from '@kaned/shared';

/**
 * /api/admin — the dashboard's API.
 *
 * Moderators and admins get in; moderators may read everything and change
 * documents, everything else is admin only. Every write carries an
 * Idempotency-Key, so a retried or double-clicked action happens once.
 */
export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole('ADMIN', 'MODERATOR'), idempotentWrites());

const adminOnly = requireRole('ADMIN');
const actor = (req: Request) => req.user!.id;

const subjectListQuery = z.object({
  q: z.string().trim().max(120).optional(),
  universityId: z.string().uuid().optional(),
  facultyId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(30),
});

/* Hồ sơ sinh viên: personal data and the blacklist, admins only */
adminRouter.use('/students', adminOnly, studentsAdminRouter);

/* Miếu Qua Môn: who lit incense, their wish, the fortune drawn and when (admins only) */
adminRouter.get('/shrine/offerings', adminOnly, validateQuery(shrineOfferingQuerySchema), async (_req, res) => {
  res.set('Cache-Control', 'no-store').json(await shrine.list(parsedQuery<ShrineOfferingQuery>(res)));
});
adminRouter.post('/shrine/offerings/delete', adminOnly, validateBody(shrineOfferingDeleteSchema), async (req, res) =>
  res.json(await shrine.remove(actor(req), (req.body as { ids: string[] }).ids)),
);

/* overview & activity */
adminRouter.get('/overview', async (_req, res) => res.json(await people.overview()));
adminRouter.get('/activity', validateQuery(activityQuerySchema), async (_req, res) =>
  res.json(await people.listActivity(parsedQuery<ActivityQuery>(res))),
);

adminRouter.post('/activity/clear', adminOnly, async (req, res) => {
  const days = Number(req.body?.days) || null;
  const entity = typeof req.body?.entity === 'string' && req.body.entity ? String(req.body.entity).slice(0, 40) : null;
  res.json(await people.clearActivity({ days, entity }));
});

/* private documents and decks: who may open them */
adminRouter.get('/viewers/:kind/:id', async (req, res) => res.json(await viewers.listViewers(req.params.kind, req.params.id)));
adminRouter.post('/viewers/:kind/:id', async (req, res) => {
  const emails = Array.isArray(req.body?.emails) ? (req.body.emails as unknown[]).filter((e): e is string => typeof e === 'string') : [];
  res.json(await viewers.addViewers(actor(req), req.params.kind, req.params.id, emails));
});
adminRouter.delete('/viewers/:kind/:id/:userId', async (req, res) => res.json(await viewers.removeViewer(req.params.kind, req.params.id, req.params.userId)));

/* universities */
adminRouter.get('/universities', async (_req, res) => res.json(await institutions.listUniversities()));
adminRouter.get('/universities/:id', async (req, res) => res.json(await institutions.getUniversity(req.params.id)));
adminRouter.post('/universities', adminOnly, validateBody(universityInputSchema), async (req, res) =>
  res.status(201).json(await institutions.createUniversity(actor(req), req.body)),
);
adminRouter.patch('/universities/:id', adminOnly, validateBody(universityUpdateSchema), async (req, res) =>
  res.json(await institutions.updateUniversity(actor(req), req.params.id, req.body)),
);
adminRouter.delete('/universities/:id', adminOnly, async (req, res) => {
  await institutions.deleteUniversity(actor(req), req.params.id);
  res.status(204).end();
});

/* faculties */
/* school info (staff): logo and website, campuses, offices, links */
adminRouter.patch('/universities/:id/profile', validateBody(universityProfileSchema), async (req, res) => res.json(await schoolInfo.updateProfile(actor(req), String(req.params.id), req.body)));
adminRouter.get('/universities/:id/campuses', async (req, res) => res.json(await schoolInfo.listCampuses(String(req.params.id))));
adminRouter.post('/universities/:id/campuses', validateBody(campusInputSchema), async (req, res) => res.status(201).json(await schoolInfo.createCampus(actor(req), String(req.params.id), req.body)));
adminRouter.put('/campuses/:id', validateBody(campusInputSchema), async (req, res) => res.json(await schoolInfo.updateCampus(actor(req), String(req.params.id), req.body)));
adminRouter.delete('/campuses/:id', async (req, res) => {
  await schoolInfo.deleteCampus(actor(req), String(req.params.id));
  res.status(204).end();
});
adminRouter.get('/universities/:id/departments', async (req, res) => res.json(await schoolInfo.listDepartments(String(req.params.id))));
adminRouter.post('/universities/:id/departments', validateBody(departmentInputSchema), async (req, res) => res.status(201).json(await schoolInfo.createDepartment(actor(req), String(req.params.id), req.body)));
adminRouter.put('/departments/:id', validateBody(departmentInputSchema), async (req, res) => res.json(await schoolInfo.updateDepartment(actor(req), String(req.params.id), req.body)));
adminRouter.delete('/departments/:id', async (req, res) => {
  await schoolInfo.deleteDepartment(actor(req), String(req.params.id));
  res.status(204).end();
});
adminRouter.get('/universities/:id/resources', async (req, res) => res.json(await schoolInfo.listResources(String(req.params.id))));
adminRouter.post('/universities/:id/resources', validateBody(resourceInputSchema), async (req, res) => res.status(201).json(await schoolInfo.createResource(actor(req), String(req.params.id), req.body)));
adminRouter.put('/resources/:id', validateBody(resourceInputSchema), async (req, res) => res.json(await schoolInfo.updateResource(actor(req), String(req.params.id), req.body)));
adminRouter.delete('/resources/:id', async (req, res) => {
  await schoolInfo.deleteResource(actor(req), String(req.params.id));
  res.status(204).end();
});

adminRouter.get('/universities/:id/faculties', async (req, res) => res.json(await institutions.listFaculties(req.params.id)));
adminRouter.post('/faculties', adminOnly, validateBody(facultyInputSchema), async (req, res) =>
  res.status(201).json(await institutions.createFaculty(actor(req), req.body)),
);
adminRouter.patch('/faculties/:id', adminOnly, validateBody(facultyUpdateSchema), async (req, res) =>
  res.json(await institutions.updateFaculty(actor(req), req.params.id, req.body)),
);
adminRouter.delete('/faculties/:id', adminOnly, async (req, res) => {
  await institutions.deleteFaculty(actor(req), req.params.id);
  res.status(204).end();
});

/* majors & their curriculum */
adminRouter.get('/majors', async (req, res) =>
  res.json(await institutions.listMajors(typeof req.query.universityId === 'string' ? req.query.universityId : undefined)),
);
adminRouter.get('/majors/:id', async (req, res) => res.json(await institutions.getMajor(req.params.id)));
adminRouter.post('/majors', adminOnly, validateBody(majorInputSchema), async (req, res) =>
  res.status(201).json(await institutions.createMajor(actor(req), req.body)),
);
adminRouter.patch('/majors/:id', adminOnly, validateBody(majorUpdateSchema), async (req, res) =>
  res.json(await institutions.updateMajor(actor(req), req.params.id, req.body)),
);
adminRouter.delete('/majors/:id', adminOnly, async (req, res) => {
  await institutions.deleteMajor(actor(req), req.params.id);
  res.status(204).end();
});
adminRouter.get('/majors/:id/curriculum', async (req, res) => res.json(await getCurriculum(req.params.id)));
adminRouter.get('/majors/:id/candidates', async (req, res) =>
  res.json(await subjects.curriculumCandidates(req.params.id, typeof req.query.q === 'string' ? req.query.q : undefined)),
);
adminRouter.post('/majors/:id/curriculum', adminOnly, validateBody(curriculumAddSchema), async (req, res) =>
  res.status(201).json(await subjects.addToCurriculum(actor(req), req.params.id, req.body)),
);
adminRouter.patch(
  '/majors/:id/curriculum/:subjectId',
  adminOnly,
  validateBody(curriculumEntryUpdateSchema),
  async (req, res) => res.json(await subjects.updateCurriculumEntry(actor(req), req.params.id, req.params.subjectId, req.body)),
);
adminRouter.delete('/majors/:id/curriculum/:subjectId', adminOnly, async (req, res) =>
  res.json(await subjects.removeFromCurriculum(actor(req), req.params.id, req.params.subjectId)),
);

/* academic terms */
adminRouter.get('/universities/:id/terms', async (req, res) => res.json(await institutions.listTerms(req.params.id)));
adminRouter.post('/universities/:id/current-term', adminOnly, async (req, res) => {
  const termId = (req.body as { termId?: unknown })?.termId;
  res.json(await institutions.setCurrentTerm(actor(req), String(req.params.id), typeof termId === 'string' && termId ? termId : null));
});
adminRouter.post('/terms', adminOnly, validateBody(academicTermInputSchema), async (req, res) =>
  res.status(201).json(await institutions.createTerm(actor(req), req.body)),
);
adminRouter.patch('/terms/:id', adminOnly, validateBody(academicTermUpdateSchema), async (req, res) =>
  res.json(await institutions.updateTerm(actor(req), req.params.id, req.body)),
);
adminRouter.delete('/terms/:id', adminOnly, async (req, res) => {
  await institutions.deleteTerm(actor(req), req.params.id);
  res.status(204).end();
});

/* subjects */
adminRouter.get('/subjects', validateQuery(subjectListQuery), async (_req, res) =>
  res.json(await subjects.listSubjects(parsedQuery<z.infer<typeof subjectListQuery>>(res))),
);
adminRouter.get('/subjects/:id', async (req, res) => res.json(await subjects.getSubject(req.params.id)));
adminRouter.post('/subjects', adminOnly, validateBody(subjectInputSchema), async (req, res) =>
  res.status(201).json(await subjects.createSubject(actor(req), req.body)),
);
adminRouter.patch('/subjects/:id', adminOnly, validateBody(subjectUpdateSchema), async (req, res) =>
  res.json(await subjects.updateSubject(actor(req), req.params.id, req.body)),
);
adminRouter.delete('/subjects/:id', adminOnly, async (req, res) => {
  await subjects.deleteSubject(actor(req), req.params.id);
  res.status(204).end();
});

/* folders inside a subject — moderators too, they organise documents */
adminRouter.get('/subjects/:id/folders', async (req, res) => res.json(await folders.listFolders(req.params.id)));
adminRouter.post('/folders', validateBody(folderInputSchema), async (req, res) =>
  res.status(201).json(await folders.createFolder(actor(req), req.body)),
);
adminRouter.patch('/folders/:id', validateBody(folderUpdateSchema), async (req, res) =>
  res.json(await folders.updateFolder(actor(req), req.params.id, req.body)),
);
adminRouter.delete('/folders/:id', async (req, res) => {
  await folders.deleteFolder(actor(req), req.params.id);
  res.status(204).end();
});
adminRouter.post('/documents/move', validateBody(moveDocumentsSchema), async (req, res) =>
  res.json(await folders.moveDocuments(actor(req), req.body)),
);

/* documents — moderators too */
adminRouter.get('/documents', validateQuery(adminDocumentQuerySchema), async (_req, res) =>
  res.json(await docs.listDocuments(parsedQuery<AdminDocumentQuery>(res))),
);
adminRouter.get('/documents/:id', async (req, res) => res.json(await docs.getDocument(req.params.id)));
// "Lịch sử tệp" and "Tìm tệp cũ": admins only, every deletion logged.
adminRouter.get('/documents/:id/files', adminOnly, async (req, res) => res.json(await fileHistory.history(req.params.id!)));
adminRouter.post('/documents/:id/files/delete', adminOnly, validateBody(fileVersionDeleteSchema), async (req, res) =>
  res.json(await fileHistory.deleteVersions(req.user!.id, req.params.id!, req.body)),
);
adminRouter.get('/storage/orphans', adminOnly, async (_req, res) => res.set('Cache-Control', 'no-store').json(await fileHistory.scanOrphans()));
adminRouter.post('/storage/orphans/attach', adminOnly, validateBody(orphanAttachSchema), async (req, res) => res.status(201).json(await fileHistory.attachOrphan(req.user!.id, req.body)));
adminRouter.post('/storage/orphans/delete', adminOnly, validateBody(orphanDeleteSchema), async (req, res) => res.json(await fileHistory.deleteOrphans(req.user!.id, req.body.files)));
adminRouter.post(
  '/documents',
  validateBody(
    createDocumentBase
      .extend({ status: z.enum(DOCUMENT_STATUSES).optional(), visibility: z.enum(['public', 'unlisted', 'private']).optional(), version: documentVersionField })
      .refine(oneCountOnly, { message: ONE_COUNT_MESSAGE, path: ['fileCount'] }),
  ),
  async (req, res) => res.status(201).json(await docs.createDocument(actor(req), req.body)),
);
adminRouter.post('/documents/bulk', validateBody(documentBulkSchema), async (req, res) =>
  res.json(await docs.bulk(actor(req), req.body)),
);
adminRouter.patch('/documents/:id', validateBody(adminDocumentUpdateSchema), async (req, res) =>
  res.json(await docs.updateDocument(actor(req), req.user!.role, req.params.id, req.body)),
);
adminRouter.delete('/documents/:id', async (req, res) => {
  await docs.deleteDocument(actor(req), req.params.id);
  res.status(204).end();
});

/* people */
adminRouter.get('/users', adminOnly, validateQuery(adminUserQuerySchema), async (_req, res) =>
  res.json(await people.listUsers(parsedQuery<AdminUserQuery>(res))),
);
adminRouter.patch('/users/:id/role', adminOnly, validateBody(userRoleSchema), async (req, res) =>
  res.json(await people.setRole(actor(req), req.params.id, req.body.role)),
);

/* lecturer directory: anyone on staff reads, admins change and import */
/* Academic notice board. */
/* Task types (Thuyết trình, Bài tập…): the letter goes into task codes, so it must stay unique. */
adminRouter.get('/task-types', async (_req, res) => res.json(await taskAdmin.listTypes()));
adminRouter.post('/task-types', adminOnly, validateBody(taskTypeInputSchema), async (req, res) => res.status(201).json(await taskAdmin.createType(req.body)));
adminRouter.patch('/task-types/:letter', adminOnly, validateBody(taskTypeInputSchema.pick({ name: true })), async (req, res) => res.json(await taskAdmin.renameType(String(req.params.letter), req.body.name)));
adminRouter.delete('/task-types/:letter', adminOnly, async (req, res) => {
  await taskAdmin.deleteType(String(req.params.letter));
  res.status(204).end();
});

/* Timetable: pasted class sessions and exam sittings per subject, the school's slot table, lecturer links. */
adminRouter.get('/timetable/subjects/:subjectId', async (req, res) => res.json(await timetable.adminForSubject(String(req.params.subjectId))));
adminRouter.post('/timetable/sessions/import', validateBody(sessionImportSchema), async (req, res) => res.json(await timetable.importSessions(actor(req), req.body)));
adminRouter.post('/timetable/exams/import', validateBody(examImportSchema), async (req, res) => res.json(await timetable.importExams(actor(req), req.body)));
adminRouter.post('/timetable/imports/:id/undo', async (req, res) => res.json(await timetable.undoImport(actor(req), String(req.params.id))));
adminRouter.post('/timetable/subjects/:subjectId/sessions', validateBody(classSessionInputSchema), async (req, res) =>
  res.status(201).json(await timetable.createSession(actor(req), String(req.params.subjectId), req.body)),
);
adminRouter.patch('/timetable/sessions/:id', validateBody(classSessionInputSchema), async (req, res) => res.json(await timetable.updateSession(actor(req), String(req.params.id), req.body)));
adminRouter.delete('/timetable/sessions/:id', async (req, res) => res.json(await timetable.deleteSession(actor(req), String(req.params.id))));
adminRouter.post('/timetable/subjects/:subjectId/exams', validateBody(examSessionInputSchema.and(z.object({ classCode: z.string().trim().min(1).max(40) }))), async (req, res) =>
  res.status(201).json(await timetable.createExam(actor(req), String(req.params.subjectId), String(req.body.classCode).replace(/\s+/g, '').toUpperCase(), req.body)),
);
adminRouter.patch('/timetable/exams/:id', validateBody(examSessionInputSchema), async (req, res) => res.json(await timetable.updateExam(actor(req), String(req.params.id), req.body)));
adminRouter.delete('/timetable/exams/:id', async (req, res) => res.json(await timetable.deleteExam(actor(req), String(req.params.id))));
adminRouter.get('/timetable/universities/:universityId/lecturer-links', async (req, res) =>
  res.json(await timetable.linksFor(String(req.params.universityId), String(req.query.codes ?? '').split(',').map((c) => c.trim()).filter(Boolean).slice(0, 50))),
);
adminRouter.put('/timetable/universities/:universityId/lecturer-links', validateBody(lecturerLinkInputSchema), async (req, res) =>
  res.json(await timetable.setLecturerLink(actor(req), String(req.params.universityId), req.body.code, req.body.url)),
);
/* Timetable by class: terms, the classes of a term (each with several subjects), a class's sessions and exams. */
adminRouter.get('/timetable/universities/:universityId/terms', async (req, res) => res.json(await ttClasses.listTerms(String(req.params.universityId))));
adminRouter.get('/timetable/universities/:universityId/classes', async (req, res) =>
  res.json(await ttClasses.listClasses(String(req.params.universityId), String(req.query.term ?? ''))),
);
adminRouter.get('/timetable/universities/:universityId/terms/:term/exams', async (req, res) => res.json(await ttClasses.termExams(String(req.params.universityId), String(req.params.term))));
adminRouter.post('/timetable/universities/:universityId/terms/:term/exams/import', validateBody(termExamImportSchema), async (req, res) =>
  res.json(await ttClasses.importTermExams(actor(req), String(req.params.universityId), String(req.params.term), req.body)),
);
adminRouter.post('/timetable/universities/:universityId/terms/:term/exams', validateBody(classExamCreateSchema), async (req, res) =>
  res.status(201).json(await ttClasses.createTermExam(actor(req), String(req.params.universityId), String(req.params.term), req.body)),
);
adminRouter.get('/timetable/classes/:id/members', async (req, res) => res.json(await ttClasses.classMembers(String(req.params.id))));
adminRouter.get('/timetable/classes/:id/people', async (req, res) => res.json(await ttClasses.findPeople(String(req.params.id), String(req.query.q ?? ''))));
adminRouter.put('/timetable/classes/:id/members/:userId', validateBody(classMemberSchema), async (req, res) =>
  res.json(await ttClasses.setClassMember(actor(req), String(req.params.id), String(req.params.userId), req.body.subjectIds)),
);
adminRouter.delete('/timetable/classes/:id/members/:userId', async (req, res) => {
  await ttClasses.removeClassMember(actor(req), String(req.params.id), String(req.params.userId));
  res.status(204).end();
});
adminRouter.post('/timetable/subjects/ensure', validateBody(subjectEnsureSchema), async (req, res) => res.json(await ttClasses.ensureSubject(actor(req), req.body)));
adminRouter.post('/timetable/classes', validateBody(timetableClassInputSchema), async (req, res) => res.status(201).json(await ttClasses.createClass(actor(req), req.body)));
adminRouter.get('/timetable/classes/:id', async (req, res) => res.json(await ttClasses.classDetail(String(req.params.id))));
adminRouter.patch('/timetable/classes/:id', validateBody(timetableClassUpdateSchema), async (req, res) => res.json(await ttClasses.updateClass(actor(req), String(req.params.id), req.body)));
adminRouter.delete('/timetable/classes/:id', async (req, res) => {
  await ttClasses.deleteClass(actor(req), String(req.params.id));
  res.status(204).end();
});
adminRouter.post('/timetable/classes/:id/sessions', validateBody(classSessionCreateSchema), async (req, res) =>
  res.status(201).json(await ttClasses.createClassSession(actor(req), String(req.params.id), req.body)),
);
adminRouter.post('/timetable/classes/:id/exams', validateBody(classExamCreateSchema), async (req, res) => res.status(201).json(await ttClasses.createClassExam(actor(req), String(req.params.id), req.body)));
adminRouter.post('/timetable/classes/:id/exams/import', validateBody(classExamImportSchema), async (req, res) =>
  res.json(await ttClasses.importClassExams(actor(req), String(req.params.id), req.body)),
);
adminRouter.get('/timetable/universities/:universityId/settings', async (req, res) => res.json(await timetable.settingsFor(String(req.params.universityId))));
adminRouter.put('/timetable/universities/:universityId/settings', adminOnly, validateBody(timetableSettingsSchema), async (req, res) =>
  res.json(await timetable.saveSettings(actor(req), String(req.params.universityId), req.body)),
);

adminRouter.get('/notices', async (_req, res) => res.json(await noticeAdmin.listAdmin()));
adminRouter.get('/notices/:id/readers', async (req, res) => res.json(await noticeAdmin.readers(String(req.params.id))));
adminRouter.post('/notices', validateBody(noticeInputSchema), async (req, res) => res.status(201).json({ id: await noticeAdmin.create(actor(req)!, req.body) }));
adminRouter.patch('/notices/:id', validateBody(noticeInputSchema), async (req, res) => res.json({ id: await noticeAdmin.update(actor(req)!, String(req.params.id), req.body) }));
adminRouter.delete('/notices/:id', async (req, res) => {
  await noticeAdmin.remove(actor(req)!, String(req.params.id));
  res.status(204).end();
});

adminRouter.get('/lecturers', validateQuery(lecturerQuerySchema), async (_req, res) =>
  res.json(await lecturerAdmin.listLecturers(parsedQuery<Parameters<typeof lecturerAdmin.listLecturers>[0]>(res))),
);
adminRouter.get('/lecturers/:id', async (req, res) => res.json(await lecturerAdmin.getLecturer(req.params.id, actor(req))));
adminRouter.post('/lecturers', adminOnly, validateBody(lecturerInputSchema), async (req, res) =>
  res.status(201).json(await lecturerAdmin.createLecturer(actor(req), req.body)),
);
adminRouter.post('/lecturers/import', adminOnly, validateBody(lecturerImportSchema), async (req, res) =>
  res.json(await lecturerAdmin.importLecturers(actor(req), req.body)),
);
adminRouter.patch('/lecturers/:id', adminOnly, validateBody(lecturerUpdateSchema), async (req, res) =>
  res.json(await lecturerAdmin.updateLecturer(actor(req), req.params.id, req.body)),
);
adminRouter.delete('/lecturers/:id', adminOnly, async (req, res) => {
  await lecturerAdmin.deleteLecturer(actor(req), req.params.id);
  res.status(204).end();
});

/* study decks: anyone on staff reads, admins import and change */
adminRouter.get('/decks', validateQuery(deckListQuerySchema), async (_req, res) => res.json(await deckAdmin.listDecksAdmin(parsedQuery<DeckListQuery>(res))));
adminRouter.get('/decks/:id', async (req, res) => res.json(await deckAdmin.getDeckAdmin(req.params.id)));
adminRouter.get('/decks/:id/insights', async (req, res) => {
  const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
  res.json(await deckEvents.insights(req.params.id, days, typeof req.query.user === 'string' && req.query.user ? req.query.user : undefined));
});
adminRouter.get('/decks/:id/events', async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const kind = typeof req.query.kind === 'string' && req.query.kind ? req.query.kind : undefined;
  const userId = typeof req.query.user === 'string' && req.query.user ? req.query.user : undefined;
  res.json(await deckEvents.listEvents(req.params.id, { page, pageSize: 40, kind, userId }));
});
/* The live K-Key of a locked deck: staff read it out to a learner, or throw it away for a new one. */
adminRouter.get('/decks/:id/key', async (req, res) => res.json(await deckLocks.readKey(req.params.id)));
adminRouter.post('/decks/:id/key/rotate', async (req, res) => res.json(await deckLocks.rotateKey(actor(req), req.params.id)));
adminRouter.get('/decks/:id/learners', async (req, res) => res.json(await deckAdmin.deckLearners(req.params.id)));
adminRouter.post('/decks', adminOnly, validateBody(deckInputSchema), async (req, res) => res.status(201).json(await deckAdmin.createDeck(actor(req), req.body)));
adminRouter.patch('/decks/:id', adminOnly, validateBody(deckUpdateSchema), async (req, res) => res.json(await deckAdmin.updateDeck(actor(req), req.params.id, req.body)));
adminRouter.delete('/decks/:id', adminOnly, async (req, res) => {
  await deckAdmin.deleteDeck(actor(req), req.params.id);
  res.status(204).end();
});

/* student grades: admins only, never moderators */
adminRouter.get('/grades', adminOnly, validateQuery(adminGradesQuerySchema), async (_req, res) =>
  res.json(await gradeAdmin.gradesOverview(parsedQuery<AdminGradesQuery>(res))),
);
adminRouter.get('/users/:id/grades', adminOnly, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await gradeAdmin.userGrades(req.params.id));
});

/* activity: who is online, what they use (admins only) */
const sessionPage = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
adminRouter.get('/online', adminOnly, async (_req, res) => res.json(await monitoring.onlineUsers()));
adminRouter.get('/users/:id/eye-breaks', adminOnly, async (req, res) => {
  const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
  res.json(await eyeActivity.eyeHistory(String(req.params.id), days));
});
adminRouter.get('/users/:id/activity', adminOnly, async (req, res) => res.json(await monitoring.userDetail(req.params.id)));
adminRouter.get('/users/:id/sessions', adminOnly, validateQuery(sessionPage), async (req, res) => {
  const q = parsedQuery<z.infer<typeof sessionPage>>(res);
  res.json(await monitoring.userSessions(req.params.id, q.page, q.pageSize));
});
adminRouter.get('/sessions/:id/views', adminOnly, async (req, res) => res.json(await monitoring.sessionViews(req.params.id)));
adminRouter.get('/users/:id/views', adminOnly, validateQuery(userViewsQuerySchema), async (req, res) =>
  res.json(await monitoring.userViews(req.params.id, parsedQuery<UserViewsQuery>(res))),
);
adminRouter.get('/users/:id/top-documents', adminOnly, async (req, res) =>
  res.json(await monitoring.userTopDocuments(req.params.id)),
);
adminRouter.post('/users/:id/ban', adminOnly, validateBody(userBanSchema), async (req, res) =>
  res.json(await monitoring.setBanned(req.user?.id, req.params.id, true, req.body.reason)),
);
/** Verification of one account: where it stands, who invited it, and an approval by hand. */
adminRouter.get('/users/:id/verification', adminOnly, async (req, res) => res.json(await verifyAdmin.status(req.params.id)));
adminRouter.post('/users/:id/verify', adminOnly, async (req, res) => {
  await verify.approve(req.params.id);
  res.json(await verifyAdmin.status(req.params.id));
});
/** A Kaned code an admin hands to someone new (5 minutes, one use; the account counts as invited by this admin). */
adminRouter.post('/invite-codes', adminOnly, async (req, res) => res.status(201).json(await verify.createCode(req.user!.id, true)));
adminRouter.post('/users/:id/unban', adminOnly, async (req, res) => res.json(await monitoring.setBanned(req.user?.id, req.params.id, false)));
adminRouter.delete('/users/:id', adminOnly, async (req, res) => res.json(await monitoring.deleteUser(req.user?.id, req.params.id)));
adminRouter.post('/users/:id/clear-history', adminOnly, validateBody(userHistoryClearSchema), async (req, res) =>
  res.json(await monitoring.clearHistory(req.user?.id, req.params.id, req.body.kinds)),
);
adminRouter.get('/users/:id/library', adminOnly, async (req, res) => res.json(await library.userLibrary(req.params.id)));
adminRouter.get('/users/:id/decks/:deckId', adminOnly, async (req, res) => res.json(await library.userDeck(req.params.id, req.params.deckId)));
/** Everyone's activity in one log, filterable by person, kind, tool, words and time. */
adminRouter.get('/events', adminOnly, validateQuery(adminEventsQuerySchema), async (req, res) =>
  res.json(await monitoring.allEvents(parsedQuery<AdminEventsQuery>(res))),
);
/** Rows leave the log for good: chosen ones, or all that a filter matches. */
adminRouter.post('/events/delete', adminOnly, validateBody(adminEventsDeleteSchema), async (req, res) =>
  res.json(await monitoring.deleteEvents(actor(req), req.body as AdminEventsDelete)),
);
adminRouter.get('/users/:id/events', adminOnly, validateQuery(userEventsQuerySchema), async (req, res) =>
  res.json(await monitoring.userEventList(req.params.id, parsedQuery<UserEventsQuery>(res))),
);
adminRouter.post('/users/:id/sign-out', adminOnly, async (req, res) =>
  res.json(await monitoring.signOutEverywhere(actor(req), req.params.id)),
);
