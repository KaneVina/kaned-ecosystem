import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PersonDto, TaskDetailDto, TaskDto, TaskGroupDto, TaskInput, TaskTypeDto, TaskTypeInput, TaskUpdate } from '@kaned/shared';
import { http } from '@/lib/api';
import { SAVED_QUERY, orSaved } from '@/features/offline/saved';
import { savedTimetable } from '@/features/offline/timetable';

export const taskKeys = {
  all: ['tasks'] as const,
  list: ['tasks', 'list'] as const,
  range: (from: string, to: string) => ['tasks', 'range', from, to] as const,
  detail: (id: string) => ['tasks', 'detail', id] as const,
  groups: ['tasks', 'groups'] as const,
  types: ['tasks', 'types'] as const,
};

const key = () => ({ headers: { 'Idempotency-Key': crypto.randomUUID() } });

export const useTaskTypes = () => useQuery({ queryKey: taskKeys.types, queryFn: () => orSaved(async () => (await http.get<TaskTypeDto[]>('/tasks/types')).data, savedTimetable.types), ...SAVED_QUERY, staleTime: 10 * 60_000 });
export const useTaskGroups = () => useQuery({ queryKey: taskKeys.groups, queryFn: () => orSaved(async () => (await http.get<TaskGroupDto[]>('/tasks/groups')).data, savedTimetable.groups), ...SAVED_QUERY, staleTime: 60_000 });
export const useTasks = (enabled = true) => useQuery({ queryKey: taskKeys.list, queryFn: () => orSaved(async () => (await http.get<TaskDto[]>('/tasks')).data, savedTimetable.tasks), ...SAVED_QUERY, enabled, staleTime: 30_000 });
export const useTasksRange = (from: string, to: string) =>
  useQuery({ queryKey: taskKeys.range(from, to), queryFn: () => orSaved(async () => (await http.get<TaskDto[]>('/tasks', { params: { from, to } })).data, () => savedTimetable.tasksRange(from, to)), ...SAVED_QUERY, staleTime: 30_000, placeholderData: keepPreviousData });
export const useTaskDetail = (id: string | null) =>
  useQuery({ queryKey: taskKeys.detail(id ?? ''), queryFn: () => orSaved(async () => (await http.get<TaskDetailDto>(`/tasks/${id}`)).data, () => savedTimetable.task(id!)), ...SAVED_QUERY, enabled: Boolean(id) });
export const usePeopleSearch = (q: string) =>
  useQuery({ queryKey: ['tasks', 'people', q], queryFn: async () => (await http.get<PersonDto[]>('/tasks/people', { params: { q } })).data, enabled: q.trim().length >= 2, placeholderData: keepPreviousData });

/** After a write: the detail is replaced from the answer, the lists refetch. */
function useTaskWrite<TVars>(fn: (v: TVars) => Promise<TaskDetailDto>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (d) => {
      client.setQueryData(taskKeys.detail(d.id), d);
      void client.invalidateQueries({ queryKey: taskKeys.list });
      void client.invalidateQueries({ queryKey: ['tasks', 'range'] });
    },
  });
}

export const useCreateTask = () => useTaskWrite(async (input: TaskInput) => (await http.post<TaskDetailDto>('/tasks', input, key())).data);
export const useUpdateTask = () => useTaskWrite(async ({ id, input }: { id: string; input: TaskUpdate }) => (await http.patch<TaskDetailDto>(`/tasks/${id}`, input, key())).data);
export const useSetAssignees = () => useTaskWrite(async ({ id, userIds }: { id: string; userIds: string[] }) => (await http.put<TaskDetailDto>(`/tasks/${id}/assignees`, { userIds }, key())).data);
export const useAddWork = () =>
  useTaskWrite(async ({ id, ...body }: { id: string; userId: string; parentId?: string | null; title: string }) => (await http.post<TaskDetailDto>(`/tasks/${id}/work`, body, key())).data);
export const useDeleteWork = () => useTaskWrite(async (workId: string) => (await http.delete<TaskDetailDto>(`/tasks/work/${workId}`, key())).data);

/** Ticking a subtask shows at once and rolls back if the server refuses. */
export function useToggleWork(taskId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ workId, done }: { workId: string; done: boolean }) => (await http.patch<TaskDetailDto>(`/tasks/work/${workId}`, { done }, key())).data,
    onMutate: async ({ workId, done }) => {
      await client.cancelQueries({ queryKey: taskKeys.detail(taskId) });
      const before = client.getQueryData<TaskDetailDto>(taskKeys.detail(taskId));
      if (before)
        client.setQueryData<TaskDetailDto>(taskKeys.detail(taskId), {
          ...before,
          assignees: before.assignees.map((a) => ({
            ...a,
            work: a.work.map((w) => (w.id === workId ? { ...w, done } : { ...w, subtasks: w.subtasks.map((s) => (s.id === workId ? { ...s, done } : s)) })),
          })),
        });
      return { before };
    },
    onError: (_e, _v, ctx) => ctx?.before && client.setQueryData(taskKeys.detail(taskId), ctx.before),
    onSuccess: (d) => {
      client.setQueryData(taskKeys.detail(d.id), d);
      void client.invalidateQueries({ queryKey: taskKeys.list });
      void client.invalidateQueries({ queryKey: ['tasks', 'range'] });
    },
  });
}

export function useDeleteTask() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => void (await http.delete(`/tasks/${id}`, key())),
    onSuccess: () => void client.invalidateQueries({ queryKey: taskKeys.all }),
  });
}

function useGroupWrite<TVars>(fn: (v: TVars) => Promise<unknown>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => void client.invalidateQueries({ queryKey: taskKeys.all }) });
}
export const useCreateGroup = () => useGroupWrite(async (input: { name: string; description?: string | null }) => (await http.post<TaskGroupDto>('/tasks/groups', input, key())).data);
export const useRenameGroup = () => useGroupWrite(async ({ id, name }: { id: string; name: string }) => (await http.patch<TaskGroupDto>(`/tasks/groups/${id}`, { name }, key())).data);
export const useDeleteGroup = () => useGroupWrite(async (id: string) => (await http.delete(`/tasks/groups/${id}`, key())).data);
export const useAddMember = () => useGroupWrite(async ({ id, userId }: { id: string; userId: string }) => (await http.post<TaskGroupDto>(`/tasks/groups/${id}/members`, { userId }, key())).data);
export const useSetRole = () => useGroupWrite(async ({ id, userId, role }: { id: string; userId: string; role: 'DEPUTY' | 'MEMBER' }) => (await http.patch(`/tasks/groups/${id}/members/${userId}`, { role }, key())).data);
export const useRemoveMember = () => useGroupWrite(async ({ id, userId }: { id: string; userId: string }) => (await http.delete(`/tasks/groups/${id}/members/${userId}`, key())).data);

export function useTaskTypeAdmin() {
  const client = useQueryClient();
  const done = () => void client.invalidateQueries({ queryKey: taskKeys.types });
  return {
    create: useMutation({ mutationFn: async (input: TaskTypeInput) => (await http.post<TaskTypeDto>('/admin/task-types', input, key())).data, onSuccess: done }),
    remove: useMutation({ mutationFn: async (letter: string) => void (await http.delete(`/admin/task-types/${letter}`, key())), onSuccess: done }),
  };
}
