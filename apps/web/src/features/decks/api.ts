import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DeckDetailDto, DeckListQuery, DeckProgress, DeckProgressSummary, DeckSummaryDto, OutOfSourceBoard } from '@kaned/shared';
import { BASE_URL, getAccessToken, http } from '@/lib/api';
import { readDeck, readDeckList, withKeptProgress } from '@/features/offline/decks';
import { SAVED_QUERY, orSaved } from '@/features/offline/saved';

export const deckKeys = {
  all: ['decks'] as const,
  list: (q: DeckListQuery) => ['decks', 'list', q] as const,
  one: (id: string) => ['decks', 'one', id] as const,
};

export const useDecks = (q: DeckListQuery = {}, enabled = true) =>
  useQuery({
    queryKey: deckKeys.list(q),
    queryFn: () => orSaved(async () => (await http.get<DeckSummaryDto[]>('/decks', { params: q })).data, () => readDeckList(q), { partial: true }),
    ...SAVED_QUERY,
    staleTime: 60_000,
    placeholderData: (previous) => previous,
    enabled,
  });

/** The whole deck and my saved progress. Content is large and rarely changes, so it is kept a while. */
/** The out-of-source summary of a deck; no unlock needed. */
export const useDeckOutOfSource = (id: string | undefined) =>
  useQuery({
    queryKey: [...deckKeys.one(id ?? ''), 'oos'],
    enabled: Boolean(id),
    queryFn: async () => (await http.get<OutOfSourceBoard>(`/decks/${id}/out-of-source`)).data,
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
  });

export const useDeck = (id: string | undefined) =>
  useQuery({
    queryKey: deckKeys.one(id ?? ''),
    enabled: Boolean(id),
    queryFn: () => orSaved(async () => withKeptProgress((await http.get<DeckDetailDto>(`/decks/${id}`)).data), () => readDeck(id!)),
    ...SAVED_QUERY,
    // A deck already open stays as it is; only one that failed to open is asked for again.
    refetchOnReconnect: (query) => (query.state.status === 'error' ? 'always' : false),
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
  });

export const saveDeckProgress = async (id: string, state: DeckProgress) =>
  (await http.put<DeckProgressSummary>(`/decks/${id}/progress`, { state })).data;

/** For the page being closed: a request the browser finishes on its own. */
export function saveDeckProgressOnExit(id: string, state: DeckProgress) {
  const token = getAccessToken();
  try {
    void fetch(`${BASE_URL}/api/decks/${id}/progress`, {
      method: 'PUT',
      keepalive: true,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ state }),
    });
  } catch {
    /* nothing more can be done while the page closes */
  }
}

/** Star a deck: it then counts as "Đang học" even before studying. Optimistic on every cached list. */
export function useStarDeck() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, on }: { id: string; on: boolean }) => (await http.put<{ starred: boolean }>(`/decks/${id}/star`, { on })).data,
    onMutate: async ({ id, on }) => {
      await qc.cancelQueries({ queryKey: ['decks', 'list'] });
      const prev = qc.getQueriesData<DeckSummaryDto[]>({ queryKey: ['decks', 'list'] });
      for (const [key, list] of prev) if (list) qc.setQueryData(key, list.map((d) => (d.id === id ? { ...d, starred: on } : d)));
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      for (const [key, list] of ctx?.prev ?? []) qc.setQueryData(key, list);
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: ['decks', 'list'] }),
  });
}
