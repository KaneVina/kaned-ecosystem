import { useQuery } from '@tanstack/react-query';
import type { KagitGuideDto } from '@kaned/shared';
import { http } from '@/lib/api';

/** The setup guide for a public GitHub repository (cached on the server per commit). */
export function useKagitGuide(url: string | null) {
  return useQuery({
    queryKey: ['kagit', url],
    enabled: Boolean(url),
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async () => (await http.post<KagitGuideDto>('/kagit/guide', { url })).data,
  });
}
