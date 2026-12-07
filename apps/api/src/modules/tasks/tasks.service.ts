import { and, asc, desc, eq, ilike, inArray, isNotNull, or, sql } from 'drizzle-orm';
import {
  formatTaskCode,
  typeLetterOf,
  vnLocalToIso,
  workProgress,
  type GroupRole,
  type PersonDto,
  type TaskDetailDto,
  type TaskDto,
  type TaskGroupDto,
  type TaskStatus,
  type TaskTypeDto,
  type TaskWorkDto,
  type taskGroupInputSchema,
  type taskInputSchema,
  type taskTypeInputSchema,
  type taskUpdateSchema,
} from '@kaned/shared';
import type { z } from 'zod';
import { db } from '../../db/index.js';
import { taskAssignees, taskCounters, taskGroupMembers, taskGroups, taskTypes, taskWork, tasks, users } from '../../db/schema.js';
import { ApiError } from '../../lib/errors.js';

type TaskRow = typeof tasks.$inferSelect;
const iso = (d: Date | null) => (d ? d.toISOString() : null);
const at = (v: string | null | undefined) => (v === undefined ? undefined : v ? new Date(vnLocalToIso(v)) : null);

/* ─────────────────────────────── types ─────────────────────────────── */

export async function listTypes(): Promise<TaskTypeDto[]> {
  const rows = await db.select().from(taskTypes).orderBy(desc(taskTypes.builtin), asc(taskTypes.createdAt), asc(taskTypes.letter));
  return rows.map((r) => ({ letter: r.letter, name: r.name, builtin: r.builtin }));
}

/** A new type: its letter must be free; the admin picks another one on a clash. */
export async function createType(input: z.output<typeof taskTypeInputSchema>): Promise<TaskTypeDto> {
  const [clash] = await db.select().from(taskTypes).where(eq(taskTypes.letter, input.letter)).limit(1);
  if (clash) throw ApiError.badRequest(`Ký hiệu ${input.letter} đã dùng cho "${clash.name}". Chọn chữ cái khác.`, { letter: 'Ký hiệu đã được dùng.' });
  const [row] = await db.insert(taskTypes).values({ letter: input.letter, name: input.name }).returning();
  return { letter: row.letter, name: row.name, builtin: row.builtin };
}

export async function renameType(letter: string, name: string): Promise<TaskTypeDto> {
  const [row] = await db.update(taskTypes).set({ name }).where(eq(taskTypes.letter, letter.toUpperCase())).returning();
  if (!row) throw ApiError.notFound('Không tìm thấy loại nhiệm vụ.');
  return { letter: row.letter, name: row.name, builtin: row.builtin };
}

export async function deleteType(letter: string) {
  const L = letter.toUpperCase();
  const [used] = await db.select({ n: sql<number>`count(*)::int` }).from(tasks).where(eq(tasks.typeLetter, L));
  if (used?.n) throw ApiError.badRequest('Loại này đang có nhiệm vụ, không xoá được.');
  const [row] = await db.delete(taskTypes).where(and(eq(taskTypes.letter, L), eq(taskTypes.builtin, false))).returning();
  if (!row) throw ApiError.badRequest('Không xoá được loại có sẵn.');
}

export { typeLetterOf };

/* ─────────────────────────────── groups ─────────────────────────────── */

async function roleIn(groupId: string, userId: string): Promise<GroupRole | null> {
  const [m] = await db
    .select({ role: taskGroupMembers.role })
    .from(taskGroupMembers)
    .where(and(eq(taskGroupMembers.groupId, groupId), eq(taskGroupMembers.userId, userId)))
    .limit(1);
  return (m?.role as GroupRole) ?? null;
}

async function needRole(groupId: string, userId: string, manage: boolean): Promise<GroupRole> {
  const r = await roleIn(groupId, userId);
  if (!r) throw ApiError.notFound('Không tìm thấy nhóm, hoặc bạn không ở trong nhóm này.');
  if (manage && r === 'MEMBER') throw ApiError.forbidden('Chỉ trưởng nhóm và phó nhóm làm được việc này.');
  return r;
}

const personCols = { id: users.id, name: users.name, avatarUrl: users.avatarUrl, studentCode: users.studentCode };

export async function myGroups(userId: string): Promise<TaskGroupDto[]> {
  const mine = await db.select({ groupId: taskGroupMembers.groupId, role: taskGroupMembers.role }).from(taskGroupMembers).where(eq(taskGroupMembers.userId, userId));
  if (!mine.length) return [];
  const ids = mine.map((m) => m.groupId);
  const [groups, members] = await Promise.all([
    db.select().from(taskGroups).where(inArray(taskGroups.id, ids)).orderBy(asc(taskGroups.createdAt)),
    db
      .select({ groupId: taskGroupMembers.groupId, role: taskGroupMembers.role, ...personCols })
      .from(taskGroupMembers)
      .innerJoin(users, eq(users.id, taskGroupMembers.userId))
      .where(inArray(taskGroupMembers.groupId, ids))
      .orderBy(asc(taskGroupMembers.addedAt)),
  ]);
  const order: Record<string, number> = { LEADER: 0, DEPUTY: 1, MEMBER: 2 };
  return groups.map((g) => ({
    id: g.id,
    name: g.name,
    description: g.description,
    myRole: mine.find((m) => m.groupId === g.id)!.role as GroupRole,
    members: members
      .filter((m) => m.groupId === g.id)
      .sort((a, b) => order[a.role] - order[b.role])
      .map((m) => ({ id: m.id, name: m.name, avatarUrl: m.avatarUrl, studentCode: m.studentCode, role: m.role as GroupRole })),
    createdAt: g.createdAt.toISOString(),
  }));
}

const groupOf = async (userId: string, groupId: string) => (await myGroups(userId)).find((g) => g.id === groupId)!;

/** Whoever creates a group leads it. */
export async function createGroup(userId: string, input: z.output<typeof taskGroupInputSchema>) {
  const id = await db.transaction(async (tx) => {
    const [g] = await tx.insert(taskGroups).values({ name: input.name, description: input.description, createdBy: userId }).returning({ id: taskGroups.id });
    await tx.insert(taskGroupMembers).values({ groupId: g.id, userId, role: 'LEADER' });
    return g.id;
  });
  return groupOf(userId, id);
}

export async function updateGroup(userId: string, groupId: string, input: z.output<typeof taskGroupInputSchema>) {
  await needRole(groupId, userId, true);
  await db.update(taskGroups).set({ name: input.name, description: input.description }).where(eq(taskGroups.id, groupId));
  return groupOf(userId, groupId);
}

export async function deleteGroup(userId: string, groupId: string) {
  if ((await needRole(groupId, userId, true)) !== 'LEADER') throw ApiError.forbidden('Chỉ trưởng nhóm xoá được nhóm.');
  await db.delete(taskGroups).where(eq(taskGroups.id, groupId));
}

/** People to add: by name, email or student code. */
export async function searchPeople(q: string): Promise<PersonDto[]> {
  const t = q.trim();
  if (t.length < 2) return [];
  const like = `%${t.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
  return db
    .select(personCols)
    .from(users)
    .where(and(or(ilike(users.name, like), ilike(users.email, like), ilike(users.studentCode, like)), sql`${users.bannedAt} is null`))
    .orderBy(asc(users.name))
    .limit(8);
}

export async function addMember(userId: string, groupId: string, memberId: string) {
  await needRole(groupId, userId, true);
  const [u] = await db.select({ id: users.id }).from(users).where(eq(users.id, memberId)).limit(1);
  if (!u) throw ApiError.notFound('Không tìm thấy người này.');
  await db.insert(taskGroupMembers).values({ groupId, userId: memberId, role: 'MEMBER' }).onConflictDoNothing();
  return groupOf(userId, groupId);
}

/** Only the leader appoints or removes deputies. */
export async function setMemberRole(userId: string, groupId: string, memberId: string, role: 'DEPUTY' | 'MEMBER') {
  if ((await needRole(groupId, userId, true)) !== 'LEADER') throw ApiError.forbidden('Chỉ trưởng nhóm bổ nhiệm phó nhóm.');
  const target = await roleIn(groupId, memberId);
  if (!target) throw ApiError.notFound('Người này không ở trong nhóm.');
  if (target === 'LEADER') throw ApiError.badRequest('Không đổi vai trò của trưởng nhóm.');
  await db.update(taskGroupMembers).set({ role }).where(and(eq(taskGroupMembers.groupId, groupId), eq(taskGroupMembers.userId, memberId)));
  return groupOf(userId, groupId);
}

/** Leaders and deputies remove members (a deputy cannot remove another deputy); anyone but the leader can leave. */
export async function removeMember(userId: string, groupId: string, memberId: string) {
  const me = await needRole(groupId, userId, memberId !== userId);
  const target = await roleIn(groupId, memberId);
  if (!target) throw ApiError.notFound('Người này không ở trong nhóm.');
  if (target === 'LEADER') throw ApiError.badRequest(memberId === userId ? 'Trưởng nhóm không rời nhóm được; hãy xoá nhóm nếu không dùng nữa.' : 'Không xoá được trưởng nhóm.');
  if (memberId !== userId && me === 'DEPUTY' && target === 'DEPUTY') throw ApiError.forbidden('Phó nhóm không xoá được phó nhóm khác.');
  await db.delete(taskGroupMembers).where(and(eq(taskGroupMembers.groupId, groupId), eq(taskGroupMembers.userId, memberId)));
  return memberId === userId ? null : groupOf(userId, groupId);
}

/* ─────────────────────────────── tasks ─────────────────────────────── */

async function nextCode(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], letter: string) {
  const [c] = await tx
    .insert(taskCounters)
    .values({ letter, last: 1 })
    .onConflictDoUpdate({ target: taskCounters.letter, set: { last: sql`${taskCounters.last} + 1` } })
    .returning({ last: taskCounters.last });
  return formatTaskCode(letter, c.last);
}

async function toDtos(rows: TaskRow[], userId: string): Promise<TaskDto[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const groupIds = [...new Set(rows.map((r) => r.groupId))];
  const [types, groups, roles, work, counts] = await Promise.all([
    db.select().from(taskTypes),
    db.select({ id: taskGroups.id, name: taskGroups.name }).from(taskGroups).where(inArray(taskGroups.id, groupIds)),
    db.select({ groupId: taskGroupMembers.groupId, role: taskGroupMembers.role }).from(taskGroupMembers).where(and(inArray(taskGroupMembers.groupId, groupIds), eq(taskGroupMembers.userId, userId))),
    db.select().from(taskWork).where(inArray(taskWork.taskId, ids)),
    db.select({ taskId: taskAssignees.taskId, n: sql<number>`count(*)::int` }).from(taskAssignees).where(inArray(taskAssignees.taskId, ids)).groupBy(taskAssignees.taskId),
  ]);
  return rows.map((r) => {
    const mine = work.filter((w) => w.taskId === r.id);
    const p = workProgress(
      mine
        .filter((w) => !w.parentId)
        .map((w) => ({ id: w.id, title: w.title, done: w.done, subtasks: mine.filter((s) => s.parentId === w.id).map((s) => ({ id: s.id, title: s.title, done: s.done })) })),
    );
    return {
      id: r.id,
      code: r.code,
      type: { letter: r.typeLetter, name: types.find((t) => t.letter === r.typeLetter)?.name ?? r.typeLetter },
      group: { id: r.groupId, name: groups.find((g) => g.id === r.groupId)?.name ?? '' },
      content: r.content,
      details: r.details,
      eventAt: iso(r.eventAt),
      deadlineAt: iso(r.deadlineAt),
      status: r.status as TaskStatus,
      link: r.link,
      myRole: (roles.find((x) => x.groupId === r.groupId)?.role as GroupRole) ?? 'MEMBER',
      done: p.done,
      total: p.total,
      assigneeCount: counts.find((c) => c.taskId === r.id)?.n ?? 0,
      createdAt: r.createdAt.toISOString(),
    };
  });
}

const myGroupIds = (userId: string) => db.select({ id: taskGroupMembers.groupId }).from(taskGroupMembers).where(eq(taskGroupMembers.userId, userId));

/** Every task of the learner's groups; with dates, only those whose event or deadline falls in them (Vietnam days). */
export async function listTasks(userId: string, from?: string, to?: string): Promise<TaskDto[]> {
  const inRange =
    from && to
      ? or(
          and(isNotNull(tasks.eventAt), sql`${tasks.eventAt} >= ${`${from}T00:00:00+07:00`}::timestamptz`, sql`${tasks.eventAt} < (${`${to}T00:00:00+07:00`}::timestamptz + interval '1 day')`),
          and(isNotNull(tasks.deadlineAt), sql`${tasks.deadlineAt} >= ${`${from}T00:00:00+07:00`}::timestamptz`, sql`${tasks.deadlineAt} < (${`${to}T00:00:00+07:00`}::timestamptz + interval '1 day')`),
        )
      : undefined;
  const rows = await db
    .select()
    .from(tasks)
    .where(and(inArray(tasks.groupId, myGroupIds(userId)), inRange))
    .orderBy(sql`coalesce(${tasks.deadlineAt}, ${tasks.eventAt}, ${tasks.createdAt}) asc`);
  return toDtos(rows, userId);
}

async function taskFor(userId: string, id: string) {
  const [row] = await db.select().from(tasks).where(eq(tasks.id, id)).limit(1);
  if (!row) throw ApiError.notFound('Không tìm thấy nhiệm vụ.');
  const role = await roleIn(row.groupId, userId);
  if (!role) throw ApiError.notFound('Không tìm thấy nhiệm vụ.');
  return { row, role };
}

export async function taskDetail(userId: string, id: string): Promise<TaskDetailDto> {
  const { row } = await taskFor(userId, id);
  const [dto] = await toDtos([row], userId);
  const [people, work] = await Promise.all([
    db.select(personCols).from(taskAssignees).innerJoin(users, eq(users.id, taskAssignees.userId)).where(eq(taskAssignees.taskId, id)).orderBy(asc(taskAssignees.addedAt)),
    db.select().from(taskWork).where(eq(taskWork.taskId, id)).orderBy(asc(taskWork.position), asc(taskWork.createdAt)),
  ]);
  const assignees = people.map((person) => {
    const mine = work.filter((w) => w.userId === person.id);
    const list: TaskWorkDto[] = mine
      .filter((w) => !w.parentId)
      .map((w) => ({ id: w.id, title: w.title, done: w.done, subtasks: mine.filter((s) => s.parentId === w.id).map((s) => ({ id: s.id, title: s.title, done: s.done })) }));
    return { person, work: list, ...workProgress(list) };
  });
  return { ...dto, assignees };
}

export async function createTask(userId: string, input: z.output<typeof taskInputSchema>): Promise<TaskDetailDto> {
  await needRole(input.groupId, userId, true);
  const [type] = await db.select().from(taskTypes).where(eq(taskTypes.letter, input.typeLetter)).limit(1);
  if (!type) throw ApiError.badRequest('Loại nhiệm vụ không có.', { typeLetter: 'Chọn loại nhiệm vụ.' });
  const id = await db.transaction(async (tx) => {
    const code = await nextCode(tx, type.letter);
    const [row] = await tx
      .insert(tasks)
      .values({ code, typeLetter: type.letter, groupId: input.groupId, content: input.content, details: input.details, eventAt: at(input.eventAt), deadlineAt: at(input.deadlineAt), status: input.status, link: input.link, createdBy: userId })
      .returning({ id: tasks.id });
    return row.id;
  });
  return taskDetail(userId, id);
}

export async function updateTask(userId: string, id: string, input: z.output<typeof taskUpdateSchema>): Promise<TaskDetailDto> {
  const { role } = await taskFor(userId, id);
  // Members may only move the status of a task given to them.
  if (role === 'MEMBER') {
    const onlyStatus = Object.keys(input).every((k) => k === 'status' || input[k as keyof typeof input] === undefined);
    const [assigned] = await db.select().from(taskAssignees).where(and(eq(taskAssignees.taskId, id), eq(taskAssignees.userId, userId))).limit(1);
    if (!onlyStatus || !assigned) throw ApiError.forbidden('Chỉ trưởng nhóm và phó nhóm sửa được nhiệm vụ.');
  }
  await db
    .update(tasks)
    .set({
      ...(input.content !== undefined ? { content: input.content } : {}),
      ...(input.details !== undefined ? { details: input.details } : {}),
      ...(input.eventAt !== undefined ? { eventAt: at(input.eventAt) } : {}),
      ...(input.deadlineAt !== undefined ? { deadlineAt: at(input.deadlineAt) } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.link !== undefined ? { link: input.link } : {}),
    })
    .where(eq(tasks.id, id));
  return taskDetail(userId, id);
}

export async function deleteTask(userId: string, id: string) {
  const { role } = await taskFor(userId, id);
  if (role === 'MEMBER') throw ApiError.forbidden('Chỉ trưởng nhóm và phó nhóm xoá được nhiệm vụ.');
  await db.delete(tasks).where(eq(tasks.id, id));
}

/** Gives the task to these group members; people taken off lose their work items. */
export async function setAssignees(userId: string, id: string, userIds: string[]): Promise<TaskDetailDto> {
  const { row, role } = await taskFor(userId, id);
  if (role === 'MEMBER') throw ApiError.forbidden('Chỉ trưởng nhóm và phó nhóm giao việc.');
  const list = [...new Set(userIds)];
  if (list.length) {
    const members = await db.select({ id: taskGroupMembers.userId }).from(taskGroupMembers).where(and(eq(taskGroupMembers.groupId, row.groupId), inArray(taskGroupMembers.userId, list)));
    if (members.length !== list.length) throw ApiError.badRequest('Chỉ giao được cho thành viên trong nhóm.');
  }
  await db.transaction(async (tx) => {
    const current = await tx.select({ userId: taskAssignees.userId }).from(taskAssignees).where(eq(taskAssignees.taskId, id));
    const gone = current.map((c) => c.userId).filter((u) => !list.includes(u));
    if (gone.length) {
      await tx.delete(taskAssignees).where(and(eq(taskAssignees.taskId, id), inArray(taskAssignees.userId, gone)));
      await tx.delete(taskWork).where(and(eq(taskWork.taskId, id), inArray(taskWork.userId, gone)));
    }
    const add = list.filter((u) => !current.some((c) => c.userId === u));
    if (add.length) await tx.insert(taskAssignees).values(add.map((u) => ({ taskId: id, userId: u })));
  });
  return taskDetail(userId, id);
}

/** Leaders and deputies edit anyone's work; an assignee edits their own. */
async function canEditWork(userId: string, taskId: string, ownerId: string) {
  const { role } = await taskFor(userId, taskId);
  if (role !== 'MEMBER') return;
  if (ownerId !== userId) throw ApiError.forbidden('Bạn chỉ sửa được việc của mình.');
}

export async function addWork(userId: string, taskId: string, input: { userId: string; parentId?: string | null; title: string }): Promise<TaskDetailDto> {
  await canEditWork(userId, taskId, input.userId);
  const [assigned] = await db.select().from(taskAssignees).where(and(eq(taskAssignees.taskId, taskId), eq(taskAssignees.userId, input.userId))).limit(1);
  if (!assigned) throw ApiError.badRequest('Người này chưa được giao nhiệm vụ.');
  if (input.parentId) {
    const [parent] = await db.select().from(taskWork).where(eq(taskWork.id, input.parentId)).limit(1);
    if (!parent || parent.taskId !== taskId || parent.userId !== input.userId || parent.parentId) throw ApiError.badRequest('Việc lớn không hợp lệ.');
  }
  const [pos] = await db.select({ n: sql<number>`coalesce(max(${taskWork.position}), 0)::int` }).from(taskWork).where(eq(taskWork.taskId, taskId));
  await db.insert(taskWork).values({ taskId, userId: input.userId, parentId: input.parentId ?? null, title: input.title, position: (pos?.n ?? 0) + 1 });
  return taskDetail(userId, taskId);
}

export async function updateWork(userId: string, workId: string, input: { title?: string; done?: boolean }): Promise<TaskDetailDto> {
  const [w] = await db.select().from(taskWork).where(eq(taskWork.id, workId)).limit(1);
  if (!w) throw ApiError.notFound('Không tìm thấy việc.');
  await canEditWork(userId, w.taskId, w.userId);
  await db
    .update(taskWork)
    .set({ ...(input.title !== undefined ? { title: input.title } : {}), ...(input.done !== undefined ? { done: input.done } : {}) })
    .where(eq(taskWork.id, workId));
  // A large task follows its subtasks.
  if (input.done !== undefined && w.parentId) {
    const subs = await db.select({ done: taskWork.done }).from(taskWork).where(eq(taskWork.parentId, w.parentId));
    await db.update(taskWork).set({ done: subs.every((s) => s.done) }).where(eq(taskWork.id, w.parentId));
  }
  return taskDetail(userId, w.taskId);
}

export async function deleteWork(userId: string, workId: string): Promise<TaskDetailDto> {
  const [w] = await db.select().from(taskWork).where(eq(taskWork.id, workId)).limit(1);
  if (!w) throw ApiError.notFound('Không tìm thấy việc.');
  await canEditWork(userId, w.taskId, w.userId);
  await db.delete(taskWork).where(eq(taskWork.id, workId));
  return taskDetail(userId, w.taskId);
}
