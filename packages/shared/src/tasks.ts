import { z } from 'zod';

/*
 * Tasks ("Nhiệm vụ") of a study group: presentations, reviews, assignments, meetings, tests. A member creates
 * a group and becomes its leader; the leader appoints deputies. Leaders and deputies create tasks, assign
 * members, and split each person's work into large tasks and subtasks.
 */

export const TASK_STATUSES = ['NOT_STARTED', 'STARTED', 'DONE', 'SUSPENDED'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  NOT_STARTED: 'Chưa bắt đầu',
  STARTED: 'Bắt đầu',
  DONE: 'Hoàn thành',
  SUSPENDED: 'Đình chỉ',
};

export const GROUP_ROLES = ['LEADER', 'DEPUTY', 'MEMBER'] as const;
export type GroupRole = (typeof GROUP_ROLES)[number];
export const GROUP_ROLE_LABELS: Record<GroupRole, string> = { LEADER: 'Trưởng nhóm', DEPUTY: 'Phó nhóm', MEMBER: 'Thành viên' };
export const canManageGroup = (role: GroupRole | null | undefined) => role === 'LEADER' || role === 'DEPUTY';

/** The types that come with Kaned; admins add more. */
export const BUILTIN_TASK_TYPES = [
  { letter: 'T', name: 'Thuyết trình' },
  { letter: 'P', name: 'Phản biện' },
  { letter: 'B', name: 'Bài tập' },
  { letter: 'H', name: 'Họp hội' },
  { letter: 'K', name: 'Kiểm tra' },
] as const;

/** "Thuyết trình" → "T", "Đọc sách" → "D": the first letter without its accent. */
export function typeLetterOf(name: string): string {
  const first = name.trim().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'D').charAt(0).toUpperCase();
  return /^[A-Z]$/.test(first) ? first : '';
}

/** "T" + type letter + "-" + a counter of at least three digits: TT-001, TB-012, TT-1000. */
export function formatTaskCode(letter: string, n: number): string {
  return `T${letter.toUpperCase()}-${String(n).padStart(3, '0')}`;
}

/** Past its deadline and neither done nor suspended. */
export function isOverdue(t: { deadlineAt: string | null; status: TaskStatus }, now: number = Date.now()): boolean {
  return Boolean(t.deadlineAt) && Date.parse(t.deadlineAt!) < now && t.status !== 'DONE' && t.status !== 'SUSPENDED';
}

/* ─────────────────────────────── inputs ─────────────────────────────── */

const optUrl = z
  .string()
  .trim()
  .max(2000)
  .nullish()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^https?:\/\//i.test(v), 'Liên kết phải bắt đầu bằng http:// hoặc https://');
/** A Vietnam date and time "YYYY-MM-DDTHH:mm" (or a full ISO instant). */
const when = z
  .string()
  .trim()
  .nullish()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || !Number.isNaN(Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(v) ? v : `${v}:00+07:00`)), 'Thời gian chưa đúng.');
/** To an instant: a time without a zone is Vietnam's. */
export const vnLocalToIso = (v: string) => new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(v) ? v : `${v.length === 16 ? `${v}:00` : v}+07:00`).toISOString();
/** An instant as "YYYY-MM-DDTHH:mm" in Vietnam, for a datetime-local field. */
export const isoToVnLocal = (iso: string) => new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 16);

export const taskTypeInputSchema = z.object({
  name: z.string().trim().min(2, 'Đặt tên loại, ví dụ Thuyết trình.').max(40),
  letter: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]$/, 'Ký hiệu là một chữ cái A–Z.'),
});
export type TaskTypeInput = z.input<typeof taskTypeInputSchema>;

export const taskGroupInputSchema = z.object({
  name: z.string().trim().min(2, 'Đặt tên nhóm.').max(80),
  description: z
    .string()
    .trim()
    .max(500)
    .nullish()
    .transform((v) => v || null),
});
export type TaskGroupInput = z.input<typeof taskGroupInputSchema>;

export const groupMemberAddSchema = z.object({ userId: z.string().min(1) });
export const groupMemberRoleSchema = z.object({ role: z.enum(['DEPUTY', 'MEMBER']) });

export const taskInputSchema = z
  .object({
    groupId: z.string().min(1, 'Chọn nhóm.'),
    typeLetter: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]$/, 'Chọn loại nhiệm vụ.'),
    content: z.string().trim().min(2, 'Nhập nội dung nhiệm vụ.').max(300),
    details: z
      .string()
      .trim()
      .max(4000)
      .nullish()
      .transform((v) => v || null),
    eventAt: when,
    deadlineAt: when,
    status: z.enum(TASK_STATUSES).default('NOT_STARTED'),
    link: optUrl,
  });
export type TaskInput = z.input<typeof taskInputSchema>;
/** The code and the group never change after creation. */
export const taskUpdateSchema = z.object({
  content: z.string().trim().min(2).max(300).optional(),
  details: z
    .string()
    .trim()
    .max(4000)
    .nullish()
    .transform((v) => (v === undefined ? undefined : v || null)),
  eventAt: when.optional(),
  deadlineAt: when.optional(),
  status: z.enum(TASK_STATUSES).optional(),
  link: optUrl.optional(),
});
export type TaskUpdate = z.input<typeof taskUpdateSchema>;

export const taskAssigneesSchema = z.object({ userIds: z.array(z.string().min(1)).max(50) });
export const taskWorkInputSchema = z.object({
  userId: z.string().min(1),
  /** Set for a subtask: the large task it belongs to. */
  parentId: z.string().min(1).nullish(),
  title: z.string().trim().min(1, 'Nhập tên việc.').max(200),
});
export const taskWorkUpdateSchema = z.object({ title: z.string().trim().min(1).max(200).optional(), done: z.boolean().optional() });

/* ──────────────────────────────── DTOs ──────────────────────────────── */

export interface TaskTypeDto {
  letter: string;
  name: string;
  builtin: boolean;
}

export interface PersonDto {
  id: string;
  name: string;
  avatarUrl: string | null;
  studentCode: string | null;
}

export interface TaskGroupDto {
  id: string;
  name: string;
  description: string | null;
  myRole: GroupRole;
  members: Array<PersonDto & { role: GroupRole }>;
  createdAt: string;
}

export interface TaskWorkDto {
  id: string;
  title: string;
  done: boolean;
  subtasks: Array<{ id: string; title: string; done: boolean }>;
}

export interface TaskAssigneeDto {
  person: PersonDto;
  work: TaskWorkDto[];
  /** Subtasks done over subtasks (a large task without subtasks counts once). */
  done: number;
  total: number;
}

export interface TaskDto {
  id: string;
  code: string;
  type: { letter: string; name: string };
  group: { id: string; name: string };
  content: string;
  details: string | null;
  eventAt: string | null;
  deadlineAt: string | null;
  status: TaskStatus;
  link: string | null;
  myRole: GroupRole;
  done: number;
  total: number;
  assigneeCount: number;
  createdAt: string;
}

export interface TaskDetailDto extends TaskDto {
  assignees: TaskAssigneeDto[];
}

/** Progress of one person's large tasks: every subtask, or the large task itself when it has none. */
export function workProgress(work: TaskWorkDto[]): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const w of work) {
    if (w.subtasks.length) {
      total += w.subtasks.length;
      done += w.subtasks.filter((s) => s.done).length;
    } else {
      total += 1;
      done += w.done ? 1 : 0;
    }
  }
  return { done, total };
}
