import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ClassSessionDto,
  ClassSessionInput,
  ExamImport,
  ExamSessionDto,
  ExamSessionInput,
  LecturerLinkDto,
  SessionImport,
  TimetableAdminDto,
  TimetableImportResult,
  TimetableSettings,
} from '@kaned/shared';
import { http, withKey } from '@/lib/api';

/** Admin side of the timetable: a subject's pasted sessions and exams, and the school's settings. */
export const timetableAdminKey = (subjectId: string) => ['admin', 'timetable', subjectId] as const;

export const useTimetableAdmin = (subjectId: string | undefined) =>
  useQuery({
    queryKey: timetableAdminKey(subjectId ?? ''),
    queryFn: async () => (await http.get<TimetableAdminDto>(`/admin/timetable/subjects/${subjectId}`)).data,
    enabled: Boolean(subjectId),
  });

const send = async <T,>(method: 'post' | 'patch' | 'put' | 'delete', url: string, body?: unknown) =>
  (await http.request<T>({ method, url: `/admin/timetable${url}`, data: body, ...withKey(crypto.randomUUID()) })).data;

/** Every write refreshes the subject's timetable here and the learners' calendars. */
function useTimetableWrite<TVars, TResult>(subjectId: string, request: (vars: TVars) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: timetableAdminKey(subjectId) });
      void client.invalidateQueries({ queryKey: ['timetable'] });
    },
  });
}

export const useImportSessions = (subjectId: string) => useTimetableWrite(subjectId, (input: SessionImport) => send<TimetableImportResult>('post', '/sessions/import', input));
export const useImportExams = (subjectId: string) => useTimetableWrite(subjectId, (input: ExamImport) => send<TimetableImportResult>('post', '/exams/import', input));
export const useUndoImport = (subjectId: string) => useTimetableWrite(subjectId, (batchId: string) => send<{ undone: boolean }>('post', `/imports/${batchId}/undo`));

export const useSaveSession = (subjectId: string) =>
  useTimetableWrite(subjectId, ({ id, input }: { id?: string; input: ClassSessionInput }) =>
    id ? send<ClassSessionDto>('patch', `/sessions/${id}`, input) : send<ClassSessionDto>('post', `/subjects/${subjectId}/sessions`, input),
  );
export const useDeleteSession = (subjectId: string) => useTimetableWrite(subjectId, (id: string) => send<{ batchId: string }>('delete', `/sessions/${id}`));

export const useSaveExam = (subjectId: string) =>
  useTimetableWrite(subjectId, ({ id, classCode, input }: { id?: string; classCode?: string; input: ExamSessionInput }) =>
    id ? send<ExamSessionDto>('patch', `/exams/${id}`, input) : send<ExamSessionDto>('post', `/subjects/${subjectId}/exams`, { ...input, classCode }),
  );
export const useDeleteExam = (subjectId: string) => useTimetableWrite(subjectId, (id: string) => send<{ batchId: string }>('delete', `/exams/${id}`));

export const useSaveLecturerLink = (subjectId: string, universityId: string) =>
  useTimetableWrite(subjectId, (input: { code: string; url: string | null }) => send<LecturerLinkDto>('put', `/universities/${universityId}/lecturer-links`, input));

export const useTimetableSettings = (universityId: string | undefined) =>
  useQuery({
    queryKey: ['admin', 'timetable-settings', universityId ?? ''],
    queryFn: async () => (await http.get<TimetableSettings>(`/admin/timetable/universities/${universityId}/settings`)).data,
    enabled: Boolean(universityId),
  });

export const useSaveTimetableSettings = (universityId: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: TimetableSettings) => send<TimetableSettings>('put', `/universities/${universityId}/settings`, input),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['admin', 'timetable-settings', universityId] });
      void client.invalidateQueries({ queryKey: ['admin', 'timetable'] });
      void client.invalidateQueries({ queryKey: ['timetable'] });
    },
  });
};
