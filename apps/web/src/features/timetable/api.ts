import { useEffect } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ClassSessionDto, ExamSessionDto, TimetableSettings } from '@kaned/shared';
import { http } from '@/lib/api';
import { SAVED_QUERY, orSaved } from '@/features/offline/saved';
import { savedTimetable, syncTimetable } from '@/features/offline/timetable';

export interface TimetableRange {
  classes: string[];
  sessions: ClassSessionDto[];
  exams: ExamSessionDto[];
  settings: TimetableSettings;
  today: string;
  /** Set when this comes from the copy kept on the device: when it was saved. */
  savedAt?: number;
}

export const ttKeys = {
  all: ['timetable'] as const,
  range: (from: string, to: string) => ['timetable', 'range', from, to] as const,
  classes: ['timetable', 'classes'] as const,
  exams: ['timetable', 'exams'] as const,
};

const fetchRange = (from: string, to: string) =>
  orSaved(async () => (await http.get<TimetableRange>('/timetable/range', { params: { from, to } })).data, () => savedTimetable.range(from, to));

/** The learner's timetable between two dates; the ranges just before and after are fetched ahead. */
export function useTimetableRange(from: string, to: string, neighbours: Array<[string, string]> = []) {
  const client = useQueryClient();
  const q = useQuery({ queryKey: ttKeys.range(from, to), queryFn: () => fetchRange(from, to), ...SAVED_QUERY, placeholderData: keepPreviousData, staleTime: 60_000 });
  const key = neighbours.map((n) => n.join('~')).join('|');
  useEffect(() => {
    if (!q.isSuccess) return;
    for (const [f, t] of neighbours) void client.prefetchQuery({ queryKey: ttKeys.range(f, t), queryFn: () => fetchRange(f, t), ...SAVED_QUERY, staleTime: 60_000 });
  }, [q.isSuccess, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return q;
}

export const useMyClasses = () => useQuery({ queryKey: ttKeys.classes, queryFn: () => orSaved(async () => (await http.get<{ classes: string[] }>('/timetable/me/classes')).data.classes, savedTimetable.classes), ...SAVED_QUERY, staleTime: 5 * 60_000 });

export const useKnownClasses = (q: string, enabled: boolean) =>
  useQuery({
    queryKey: ['timetable', 'known', q],
    queryFn: async () => (await http.get<Array<{ classCode: string; subjects: string[] }>>('/timetable/classes', { params: { q: q || undefined } })).data,
    enabled,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });

export function useSaveMyClasses() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (classes: string[]) => (await http.put<{ classes: string[] }>('/timetable/me/classes', { classes }, { headers: { 'Idempotency-Key': crypto.randomUUID() } })).data.classes,
    onMutate: async (classes) => {
      await client.cancelQueries({ queryKey: ttKeys.classes });
      const before = client.getQueryData<string[]>(ttKeys.classes);
      client.setQueryData(ttKeys.classes, classes);
      return { before };
    },
    onError: (_e, _v, ctx) => client.setQueryData(ttKeys.classes, ctx?.before),
    onSettled: () => void client.invalidateQueries({ queryKey: ttKeys.all }),
    onSuccess: () => void syncTimetable(true).catch(() => undefined),
  });
}

export const useMyExams = (enabled = true) => useQuery({ queryKey: ttKeys.exams, queryFn: () => orSaved(async () => (await http.get<ExamSessionDto[]>('/timetable/exams')).data, savedTimetable.exams), ...SAVED_QUERY, enabled, staleTime: 60_000 });
