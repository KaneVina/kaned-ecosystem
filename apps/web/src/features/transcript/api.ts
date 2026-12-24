import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TranscriptCreateInput, TranscriptDto, TranscriptEdit, TranscriptLine, TranscriptSummaryDto } from '@kaned/shared';
import { http, withKey } from '@/lib/api';

const KEY = ['transcripts'] as const;

export const oneKey = (id: string | null) => [...KEY, 'one', id];

/** The person's transcripts that have not expired yet, newest first. */
export const useTranscripts = () =>
  useQuery({ queryKey: [...KEY, 'list'], queryFn: async () => (await http.get<{ items: TranscriptSummaryDto[] }>('/transcripts')).data.items });

/** Fetched once: from then on this page is where it changes, and a refetch would undo corrections not sent yet. */
export const useTranscript = (id: string | null) =>
  useQuery({ queryKey: oneKey(id), enabled: Boolean(id), retry: false, staleTime: Infinity, refetchOnWindowFocus: false, queryFn: async () => (await http.get<TranscriptDto>(`/transcripts/${id}`)).data });

export const saveTranscript = async (input: TranscriptCreateInput, key: string) => (await http.post<{ id: string; createdAt: string; expiresAt: string }>('/transcripts', input, withKey(key))).data;
export const translateNext = async (id: string) => (await http.post<{ from: number; lines: TranscriptLine[]; left: number }>(`/transcripts/${id}/translate`, {}, { timeout: 30_000 })).data;
export const sendEdits = async (id: string, edits: TranscriptEdit[]) => void (await http.patch(`/transcripts/${id}/lines`, { edits }));
export const translateLine = async (id: string, n: number) => (await http.post<{ v: string }>(`/transcripts/${id}/lines/${n}/translate`, {}, { timeout: 30_000 })).data.v;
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
