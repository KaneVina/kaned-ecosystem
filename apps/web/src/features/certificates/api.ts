import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CertificateDto, CertificateKind, DeckProgress, RibbonDto } from '@kaned/shared';
import { http } from '@/lib/api';

export const certKeys = { mine: ['certificates', 'mine'] as const };

export const useMyCertificates = (enabled = true) =>
  useQuery({
    queryKey: certKeys.mine,
    enabled,
    queryFn: async () => (await http.get<CertificateDto[]>('/decks/certificates/mine')).data,
    staleTime: 5 * 60_000,
  });

/** Someone's ribbon rack (subjects and certificate kind). */
export const useRibbons = (userId: string | undefined) =>
  useQuery({
    queryKey: ['ribbons', userId ?? ''],
    enabled: Boolean(userId),
    queryFn: async () => (await http.get<RibbonDto[]>(`/users/${userId}/ribbons`)).data,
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
          void qc.invalidateQueries({ queryKey: ['ribbons'] });
            latest.current.onNew(r);
          })
          .catch(() => undefined),
      finished ? 900 : 1500,
    );
    return () => window.clearTimeout(t);
  }, [deckId, finished, qc]);
}

/**
 * From any page: asks whether passing a subject has earned an expert certificate. Runs on load,
 * after any successful change (e.g. grades saved) and when the tab regains focus, at most every 20 s.
 */
export function useGlobalCertificates(onNew: (r: { created: CertificateKind[]; items: CertificateDto[] }) => void) {
  const qc = useQueryClient();
  const cb = useRef(onNew);
  cb.current = onNew;
  useEffect(() => {
    let last = 0;
    let timer = 0;
    const run = () => {
      if (Date.now() - last < 20_000) return;
      last = Date.now();
      void http
        .post<{ created: CertificateKind[]; items: CertificateDto[] }>('/decks/certificates/sync')
        .then(({ data }) => {
          if (!data.created.length) return;
          void qc.invalidateQueries({ queryKey: certKeys.mine });
          void qc.invalidateQueries({ queryKey: ['ribbons'] });
          cb.current(data);
        })
        .catch(() => undefined);
    };
    const soon = (ms: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(run, ms);
    };
    soon(2500);
    const unsub = qc.getMutationCache().subscribe((e) => {
      if (e.type === 'updated' && e.mutation.state.status === 'success') {
        last = 0;
        soon(1200);
      }
    });
    const onFocus = () => soon(500);
    window.addEventListener('focus', onFocus);
    return () => {
      unsub();
      window.clearTimeout(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [qc]);
}
