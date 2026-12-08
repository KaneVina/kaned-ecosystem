import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ClassExamImport,
  ClassSessionDto,
  ClassSessionInput,
  ExamSessionDto,
  ExamSessionInput,
  LecturerLinkDto,
  SessionImport,
  TimetableClassDetailDto,
  TimetableClassDto,
  TimetableClassInput,
  TimetableClassListDto,
  TimetableClassUpdate,
  TimetableImportResult,
  TimetableSettings,
  TimetableTermDto,
  SubjectEnsure,
  ClassMemberDto,
  TermExamsDto,
} from '@kaned/shared';
import { http, withKey } from '@/lib/api';

/** Admin side of the timetable: terms, the classes of a term, and each class's sessions and exams. */
const ROOT = ['admin', 'timetable'] as const;
export const ttKeys = {
  terms: (universityId: string) => [...ROOT, 'terms', universityId] as const,
  classes: (universityId: string, term: string) => [...ROOT, 'classes', universityId, term] as const,
  detail: (classId: string) => [...ROOT, 'class', classId] as const,
};

const get = async <T,>(url: string, params?: Record<string, unknown>) => (await http.get<T>(`/admin/timetable${url}`, { params })).data;
const send = async <T,>(method: 'post' | 'patch' | 'put' | 'delete', url: string, body?: unknown) =>
  (await http.request<T>({ method, url: `/admin/timetable${url}`, data: body, ...withKey(crypto.randomUUID()) })).data;

export const useTimetableTerms = (universityId: string | undefined) =>
  useQuery({ queryKey: ttKeys.terms(universityId ?? ''), queryFn: () => get<TimetableTermDto[]>(`/universities/${universityId}/terms`), enabled: Boolean(universityId) });

export const useTimetableClasses = (universityId: string | undefined, term: string | undefined) =>
  useQuery({
    queryKey: ttKeys.classes(universityId ?? '', term ?? ''),
    queryFn: () => get<TimetableClassListDto>(`/universities/${universityId}/classes`, { term }),
    enabled: Boolean(universityId && term),
  });

export const useTimetableClass = (classId: string | undefined) =>
  useQuery({ queryKey: ttKeys.detail(classId ?? ''), queryFn: () => get<TimetableClassDetailDto>(`/classes/${classId}`), enabled: Boolean(classId) });

/** Every write refreshes the admin timetable views here and the learners' calendars. */
function useTimetableWrite<TVars, TResult>(request: (vars: TVars) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ROOT });
      void client.invalidateQueries({ queryKey: ['timetable'] });
    },
  });
}

export const useCreateClass = () => useTimetableWrite((input: TimetableClassInput) => send<TimetableClassDto>('post', '/classes', input));
export const useUpdateClass = () => useTimetableWrite(({ id, input }: { id: string; input: TimetableClassUpdate }) => send<TimetableClassDto>('patch', `/classes/${id}`, input));
export const useDeleteClass = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => send<void>('delete', `/classes/${id}`),
    onSuccess: (_r, id) => {
      // The open class is gone: refresh everything but it, so nothing asks for it again.
      client.removeQueries({ queryKey: ttKeys.detail(id), type: 'inactive' });
      void client.invalidateQueries({ queryKey: ROOT, predicate: (q) => q.queryKey[2] !== 'class' || q.queryKey[3] !== id });
      void client.invalidateQueries({ queryKey: ['timetable'] });
    },
  });
};

export const useImportSessions = () => useTimetableWrite((input: SessionImport) => send<TimetableImportResult>('post', '/sessions/import', input));
export const useImportClassExams = (classId: string) => useTimetableWrite((input: ClassExamImport) => send<TimetableImportResult>('post', `/classes/${classId}/exams/import`, input));
export const useUndoImport = () => useTimetableWrite((batchId: string) => send<{ undone: boolean }>('post', `/imports/${batchId}/undo`));

export const useSaveSession = (classId: string) =>
  useTimetableWrite(({ id, subjectId, input }: { id?: string; subjectId: string; input: ClassSessionInput }) =>
    id ? send<ClassSessionDto>('patch', `/sessions/${id}`, input) : send<ClassSessionDto>('post', `/classes/${classId}/sessions`, { ...input, subjectId }),
  );
export const useDeleteSession = () => useTimetableWrite((id: string) => send<{ batchId: string }>('delete', `/sessions/${id}`));

export const useSaveExam = (classId: string) =>
  useTimetableWrite(({ id, subjectId, input }: { id?: string; subjectId: string; input: ExamSessionInput }) =>
    id ? send<ExamSessionDto>('patch', `/exams/${id}`, input) : send<ExamSessionDto>('post', `/classes/${classId}/exams`, { ...input, subjectId }),
  );
export const useDeleteExam = () => useTimetableWrite((id: string) => send<{ batchId: string }>('delete', `/exams/${id}`));

export const useSaveLecturerLink = (universityId: string) =>
  useTimetableWrite((input: { code: string; url: string | null }) => send<LecturerLinkDto>('put', `/universities/${universityId}/lecturer-links`, input));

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
      void client.invalidateQueries({ queryKey: ROOT });
      void client.invalidateQueries({ queryKey: ['timetable'] });
    },
  });
};

/** The subject with this code at the school, created from the one it stands in for when missing. */
export const ensureSubject = (input: SubjectEnsure) => send<{ id: string; code: string; name: string; nameVi: string }>('post', '/subjects/ensure', input);

/* Learners of a class: all its subjects (subjectIds null) or some. */
export const useClassMembers = (classId: string) =>
  useQuery({ queryKey: [...ROOT, 'members', classId], queryFn: () => get<ClassMemberDto[]>(`/classes/${classId}/members`) });
export const useClassPeopleSearch = (classId: string, q: string) =>
  useQuery({
    queryKey: [...ROOT, 'people', classId, q],
    queryFn: () => get<Array<{ id: string; name: string; email: string; avatarUrl: string | null }>>(`/classes/${classId}/people`, { q }),
    enabled: q.trim().length >= 2,
    staleTime: 30_000,
  });
export const useSetClassMember = (classId: string) =>
  useTimetableWrite(({ userId, subjectIds }: { userId: string; subjectIds: string[] | null }) => send<ClassMemberDto>('put', `/classes/${classId}/members/${userId}`, { subjectIds }));
export const useRemoveClassMember = (classId: string) => useTimetableWrite((userId: string) => send<void>('delete', `/classes/${classId}/members/${userId}`));

/** Exams can be saved for a class (/classes/:id/exams) or for whole subjects of a term (/universities/:u/terms/:t/exams). */
export const useImportExamsTo = (url: string) => useTimetableWrite((input: ClassExamImport) => send<TimetableImportResult>('post', `${url}/import`, input));
export const useSaveExamTo = (url: string) =>
  useTimetableWrite(({ id, subjectId, input }: { id?: string; subjectId: string; input: ExamSessionInput }) =>
    id ? send<ExamSessionDto>('patch', `/exams/${id}`, input) : send<ExamSessionDto>('post', url, { ...input, subjectId }),
  );
export const useTermExams = (universityId: string | undefined, term: string | undefined) =>
  useQuery({ queryKey: [...ROOT, 'term-exams', universityId ?? '', term ?? ''], queryFn: () => get<TermExamsDto>(`/universities/${universityId}/terms/${term}/exams`), enabled: Boolean(universityId && term) });
