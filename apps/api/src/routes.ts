import { Router } from 'express';
import { assistantRouter } from './modules/assistant/assistant.routes.js';
import { votesRouter } from './modules/votes/votes.routes.js';
import { kagitRouter } from './modules/kagit/kagit.routes.js';
import { schoolInfoRouter } from './modules/schoolInfo/schoolInfo.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import { activityRouter } from './modules/activity/activity.routes.js';
import { adminRouter } from './modules/admin/admin.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { catalogRouter } from './modules/catalog/catalog.routes.js';
import { documentsRouter } from './modules/documents/documents.routes.js';
import { embedRouter } from './modules/documents/embed.routes.js';
import { decksRouter } from './modules/decks/decks.routes.js';
import { noticesRouter } from './modules/notices/notices.routes.js';
import { gradesRouter } from './modules/grades/grades.routes.js';
import { linksRouter } from './modules/links/links.routes.js';
import { announcementRouter } from './modules/site/announcement.routes.js';
import { lecturersRouter } from './modules/lecturers/lecturers.routes.js';
import { uploadsRouter } from './modules/uploads/uploads.routes.js';
import { translateRouter } from './modules/translate/translate.routes.js';
import { usersRouter } from './modules/users/users.routes.js';
import { vecRouter } from './modules/vec/vec.routes.js';
import { shrineRouter } from './modules/shrine/shrine.routes.js';
import { timetableRouter } from './modules/timetable/timetable.routes.js';
import { transcriptsRouter } from './modules/transcripts/transcripts.routes.js';
import { tasksRouter } from './modules/tasks/tasks.routes.js';
import { remindersRouter } from './modules/reminders/reminders.routes.js';
import { apiKeysRouter } from './modules/apiKeys/apiKeys.routes.js';
import { v1Router } from './modules/apiKeys/v1.routes.js';

/**
 * One place that shows the whole surface of the API. A new module is one
 * line here plus its own folder under modules/.
 */
export const api = Router();

api.use('/activity', activityRouter);
api.use('/assistant', assistantRouter);
// Biểu quyết cộng đồng replaced Hẹn họp nhóm; its meetings were copied into votes (migration 0049).
api.use('/votes', votesRouter);
api.use('/kagit', kagitRouter);
api.use('/school-info', schoolInfoRouter);
api.use('/notifications', notificationsRouter);
api.use('/admin', adminRouter);
api.use('/auth', authRouter);
api.use('/catalog', catalogRouter);
api.use('/documents', documentsRouter);
api.use('/embed', embedRouter);
api.use('/decks', decksRouter);
api.use('/notices', noticesRouter);
api.use('/timetable', timetableRouter);
api.use('/tasks', tasksRouter);
api.use('/reminders', remindersRouter);
api.use('/grades', gradesRouter);
api.use('/links', linksRouter);
api.use('/announcement', announcementRouter);
api.use('/lecturers', lecturersRouter);
api.use('/uploads', uploadsRouter);
api.use('/transcripts', transcriptsRouter);
api.use('/translate', translateRouter);
api.use('/users', usersRouter);
api.use('/vec', vecRouter);
api.use('/shrine', shrineRouter);
// Kaned API (a tool): the keys, and the read-only API other sites and apps call with them.
api.use('/api-keys', apiKeysRouter);
api.use('/v1', v1Router);
