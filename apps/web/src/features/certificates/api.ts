import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CertificateDto, CertificateKind, DeckProgress } from '@kaned/shared';
import { http } from '@/lib/api';

export const certKeys = { mine: ['certificates', 'mine'] as const };

export const useMyCertificates = (enabled = true) =>
  useQuery({
    queryKey: certKeys.mine,
    enabled,
    queryFn: async () => (await http.get<CertificateDto[]>('/decks/certificates/mine')).data,
    staleTime: 5 * 60_000,
  });

export const claimCertificates = async (deckId: string, state: DeckProgress | null) =>
  (await http.post<{ created: CertificateKind[]; items: CertificateDto[]; passed: boolean }>(`/decks/${deckId}/certificates`, { state })).data;

/**
 * Asks the server for certificates this deck has earned: once when the deck
 * opens (the expert one may be due after the learner passed the subject) and
 * again the moment every question turns green. New ones are handed to `onNew`.
 */
export function useCertificateClaims(deckId: string, finished: boolean, state: DeckProgress, onNew: (r: { created: CertificateKind[]; items: CertificateDto[] }) => void) {
  const qc = useQueryClient();
  const latest = useRef({ state, onNew });
  latest.current = { state, onNew };
  const asked = useRef<string>('');
  useEffect(() => {
    const key = `${deckId}:${finished ? 'done' : 'open'}`;
    if (asked.current === key) return;
    const t = window.setTimeout(
      () =>
        (asked.current = key) &&
        void claimCertificates(deckId, finished ? latest.current.state : null)
          .then((r) => {
            if (!r.created.length) return;
            void qc.invalidateQueries({ queryKey: certKeys.mine });
            latest.current.onNew(r);
          })
          .catch(() => undefined),
      finished ? 900 : 1500,
    );
    return () => window.clearTimeout(t);
  }, [deckId, finished, qc]);
}
