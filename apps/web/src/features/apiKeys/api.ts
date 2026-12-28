import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiKeyDto, ApiKeyInput, ApiKeyLogDto, ApiKeySecretDto, ApiKeyUpdate } from '@kaned/shared';
import { http } from '@/lib/api';

/*
 * Kaned API tool: the signed-in person's keys (and, for admins, everyone's). No Idempotency-Key on these writes: the
 * server would keep the answer, and the answers of create and rotate carry the secret.
 */

const KEY = ['api-keys'] as const;

export const useMyApiKeys = () => useQuery({ queryKey: [...KEY, 'mine'], queryFn: async () => (await http.get<ApiKeyDto[]>('/api-keys')).data });
export const useAllApiKeys = (enabled: boolean) =>
  useQuery({ queryKey: [...KEY, 'all'], queryFn: async () => (await http.get<ApiKeyDto[]>('/api-keys', { params: { all: 1 } })).data, enabled });
export const useApiKeyLog = (id: string | null) =>
  useQuery({ queryKey: [...KEY, 'log', id], queryFn: async () => (await http.get<ApiKeyLogDto>(`/api-keys/${id}/log`)).data, enabled: Boolean(id), refetchInterval: 15_000 });

function useRefresh() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: KEY });
}

export function useCreateApiKey() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: async (input: ApiKeyInput) => (await http.post<ApiKeySecretDto>('/api-keys', input)).data, onSuccess: refresh });
}

export function useUpdateApiKey() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: async ({ id, input }: { id: string; input: ApiKeyUpdate }) => (await http.put<ApiKeyDto>(`/api-keys/${id}`, input)).data, onSuccess: refresh });
}

export function useRotateApiKey() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: async (id: string) => (await http.post<ApiKeySecretDto>(`/api-keys/${id}/rotate`)).data, onSuccess: refresh });
}

export function useRevokeApiKey() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: async (id: string) => (await http.post<ApiKeyDto>(`/api-keys/${id}/revoke`)).data, onSuccess: refresh });
}

export function useDeleteApiKey() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: async (id: string) => (await http.delete(`/api-keys/${id}`)).data, onSuccess: refresh });
}
