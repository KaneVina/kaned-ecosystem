import { and, asc, eq, gte, inArray, isNull, lte, notInArray, or, sql } from 'drizzle-orm';
import { ALL_CLASSES, parseRoom, roomLongLabel, sortReminderItems, vnNow, type ReminderItem, type TimetableSettings } from '@kaned/shared';
import { db } from '../../db/index.js';
import { classSessions, examSessions, subjects, taskGroupMembers, taskGroups, tasks, timetableClassSubjects, timetableClasses, userClasses, userExamRooms, users } from '../../db/schema.js';
import { examDtos, sessionDtos, settingsFor } from '../timetable/timetable.service.js';

/** Items of each account by day: `get(userId)?.get('2026-12-28')`, in the order of the day. */
export type Days = Map<string, Map<string, ReminderItem[]>>;

/**
 * What happens to these accounts between two dates, read for all of them together: hundreds of people start their day
 * at the same minute, and asking per person would take that many times the queries. It follows the same rules as the
 * timetable page (timetable.service `range`, tasks.service `listTasks`); the test compares the two.
 */
export async function daysOf(userIds: string[], from: string, to: string): Promise<Days> {
  const out: Days = new Map();
  if (!userIds.length) return out;
  const add = (userId: string, date: string, item: ReminderItem) => {
    const days = out.get(userId) ?? out.set(userId, new Map()).get(userId)!;
    (days.get(date) ?? days.set(date, []).get(date)!).push(item);
  };

  const [people, chosen] = await Promise.all([
    db.select({ id: users.id, universityId: users.universityId, className: users.className }).from(users).where(and(inArray(users.id, userIds), isNull(users.bannedAt))),
    db.select({ userId: userClasses.userId, classCode: userClasses.classCode, subjectIds: userClasses.subjectIds }).from(userClasses).where(inArray(userClasses.userId, userIds)),
  ]);
  const picked = new Map<string, typeof chosen>();
  for (const c of chosen) (picked.get(c.userId) ?? picked.set(c.userId, []).get(c.userId)!).push(c);
  const classesOf = (p: (typeof people)[number]) => {
    const own = picked.get(p.id);
    if (own) return own.map((c) => ({ code: c.classCode, only: c.subjectIds?.length ? new Set(c.subjectIds) : null }));
    // Nothing chosen yet: the class in the profile, as on the timetable page.
    const code = p.className?.replace(/\s+/g, '').toUpperCase();
    return code ? [{ code, only: null }] : [];
  };
  const learners = people.map((p) => ({ ...p, classes: classesOf(p) }));
  const codes = [...new Set(learners.flatMap((l) => l.classes.map((c) => c.code)))];

  if (codes.length) {
    const [sessionRows, examRows] = await Promise.all([
      db.select().from(classSessions).where(and(inArray(classSessions.classCode, codes), gte(classSessions.date, from), lte(classSessions.date, to))),
      db.select().from(examSessions).where(and(inArray(examSessions.classCode, [...codes, ALL_CLASSES]), gte(examSessions.date, from), lte(examSessions.date, to))),
    ]);
    const subjectIds = [...new Set([...sessionRows, ...examRows].map((r) => r.subjectId))];
    const wide = examRows.some((r) => r.classCode === ALL_CLASSES);
    const [sessions, exams, schools, studies, rooms] = await Promise.all([
      sessionDtos(sessionRows),
      examDtos(examRows),
      subjectIds.length ? db.select({ id: subjects.id, universityId: subjects.universityId }).from(subjects).where(inArray(subjects.id, subjectIds)) : [],
      // Exams set for a whole subject reach the classes that study it in that term.
      wide
        ? db
            .select({ universityId: timetableClasses.universityId, termCode: timetableClasses.termCode, code: timetableClasses.code, subjectId: timetableClassSubjects.subjectId })
            .from(timetableClasses)
            .innerJoin(timetableClassSubjects, eq(timetableClassSubjects.classId, timetableClasses.id))
            .where(inArray(timetableClasses.code, codes))
        : [],
      examRows.length
        ? db.select().from(userExamRooms).where(and(inArray(userExamRooms.userId, userIds), inArray(userExamRooms.examId, examRows.map((e) => e.id))))
        : [],
    ]);
    const schoolOf = new Map(schools.map((s) => [s.id, s.universityId]));
    const study = new Set(studies.map((s) => `${s.universityId}|${s.termCode}|${s.code}|${s.subjectId}`));
    const roomOf = new Map(rooms.map((r) => [`${r.userId}|${r.examId}`, r.room]));
    const settings = new Map<string | null, TimetableSettings>();
    for (const id of new Set(learners.map((l) => l.universityId))) settings.set(id, await settingsFor(id));

    for (const l of learners) {
      const at = settings.get(l.universityId)!;
      const place = (raw: string | null) => {
        const room = parseRoom(raw, at);
        return { place: room ? (room.online ? 'Online' : room.code) : null, placeLong: room && !room.online ? roomLongLabel(room) : null, online: Boolean(room?.online) };
      };
      const mine = (r: { subject: { id: string }; classCode: string }) =>
        (!l.universityId || schoolOf.get(r.subject.id) === l.universityId) && l.classes.some((c) => c.code === r.classCode && (!c.only || c.only.has(r.subject.id)));
      for (const s of sessions) {
        if (!mine(s)) continue;
        const { online, ...where } = place(s.room);
        add(l.id, s.date, { kind: 'class', start: s.start, end: s.end, name: s.subject.code, detail: s.subject.name || null, ...where, link: online ? s.link : null });
      }
      for (const e of exams) {
        const forSubject =
          e.classCode === ALL_CLASSES && l.universityId && l.classes.some((c) => study.has(`${l.universityId}|${e.termCode}|${c.code}|${e.subject.id}`) && (!c.only || c.only.has(e.subject.id)));
        if (!forSubject && !mine(e)) continue;
        const { online: _, ...where } = place(roomOf.get(`${l.id}|${e.id}`) ?? e.room);
        add(l.id, e.date, { kind: 'exam', start: e.start, end: e.end, name: e.subject.code, detail: e.subject.name || null, ...where, link: null });
      }
    }
  }

  // Tasks of the groups each one is in; what is finished or suspended needs no reminder.
  const start = sql`${`${from}T00:00:00+07:00`}::timestamptz`;
  const end = sql`(${`${to}T00:00:00+07:00`}::timestamptz + interval '1 day')`;
  const within = (col: typeof tasks.eventAt | typeof tasks.deadlineAt) => and(sql`${col} >= ${start}`, sql`${col} < ${end}`);
  const rows = await db
    .select({ userId: taskGroupMembers.userId, group: taskGroups.name, content: tasks.content, eventAt: tasks.eventAt, deadlineAt: tasks.deadlineAt })
    .from(tasks)
    .innerJoin(taskGroups, eq(taskGroups.id, tasks.groupId))
    .innerJoin(taskGroupMembers, eq(taskGroupMembers.groupId, tasks.groupId))
    .where(
      and(
        inArray(taskGroupMembers.userId, people.map((p) => p.id)),
        notInArray(tasks.status, ['DONE', 'SUSPENDED']),
        or(within(tasks.eventAt), within(tasks.deadlineAt)),
      ),
    )
    .orderBy(asc(tasks.createdAt));
  for (const t of rows)
    for (const [kind, when] of [['task', t.eventAt], ['deadline', t.deadlineAt]] as const) {
      if (!when) continue;
      const vn = vnNow(when.getTime());
      if (vn.date < from || vn.date > to) continue;
      add(t.userId, vn.date, { kind, start: vn.min, end: vn.min, name: t.content.replace(/\s+/g, ' ').trim(), detail: t.group, place: null, placeLong: null, link: null });
    }

  for (const days of out.values()) for (const [date, items] of days) days.set(date, sortReminderItems(items));
  return out;
}
