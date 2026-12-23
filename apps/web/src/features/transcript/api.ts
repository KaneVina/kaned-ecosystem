import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TranscriptCreateInput, TranscriptDto, TranscriptLine, TranscriptSummaryDto } from '@kaned/shared';
import { http, withKey } from '@/lib/api';

const KEY = ['transcripts'] as const;

/** The person's transcripts that have not expired yet, newest first. */
export const useTranscripts = () =>
  useQuery({ queryKey: [...KEY, 'list'], queryFn: async () => (await http.get<{ items: TranscriptSummaryDto[] }>('/transcripts')).data.items });

export const useTranscript = (id: string | null) =>
  useQuery({ queryKey: [...KEY, 'one', id], enabled: Boolean(id), retry: false, queryFn: async () => (await http.get<TranscriptDto>(`/transcripts/${id}`)).data });

export const saveTranscript = async (input: TranscriptCreateInput, key: string) => (await http.post<{ id: string; createdAt: string; expiresAt: string }>('/transcripts', input, withKey(key))).data;
export const translateNext = async (id: string) => (await http.post<{ from: number; lines: TranscriptLine[]; left: number }>(`/transcripts/${id}/translate`, {}, { timeout: 30_000 })).data;
export const getTranscript = async (id: string) => (await http.get<TranscriptDto>(`/transcripts/${id}`)).data;

export function useDeleteTranscript() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await http.delete(`/transcripts/${id}`).catch((e: { status?: number }) => {
        if (e.status !== 404) throw e; // already gone is what was asked for
      });
      return id;
    },
    onSuccess: (id) => {
      qc.removeQueries({ queryKey: [...KEY, 'one', id] });
      qc.setQueryData<TranscriptSummaryDto[]>([...KEY, 'list'], (l) => l?.filter((x) => x.id !== id));
      void qc.invalidateQueries({ queryKey: [...KEY, 'list'] });
    },
  });
}
export const useRefreshTranscripts = () => {
  const qc = useQueryClient();
  return () => void qc.invalidateQueries({ queryKey: KEY });
};
