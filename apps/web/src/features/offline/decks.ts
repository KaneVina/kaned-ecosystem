import {
  emptyDeckProgress,
  mergeDeckProgress,
  summarizeDeckProgress,
  type DeckDetailDto,
  type DeckListQuery,
  type DeckProgress,
  type DeckProgressSummary,
  type DeckSummaryDto,
} from '@kaned/shared';
import { http, type NormalisedApiError } from '@/lib/api';
import { fmtInt } from '@/lib/format';
import { queryClient } from '@/lib/queryClient';
import { offline, patient } from './offline';
import type { OfflineFile, OnShare } from './vault/vault';

/*
 * Practice decks without a network. The questions are a sealed record like any file. Progress is a note beside them:
 * every answer is written there at once, and joined with whatever happened on other devices when the server is back
 * (packages/shared/src/deckMerge.ts), so nothing studied is lost or counted twice.
 */

export const deckRecord = (id: string) => `deck:${id}`;
const isDeck = (f: OfflineFile) => f.kind === 'deck';
const deckId = (f: OfflineFile) => f.id.slice('deck:'.length);
type StoredDeck = Omit<DeckDetailDto, 'state' | 'progress'>;

/* ───────────────────────────── progress ───────────────────────────── */

interface Kept {
  /** The last version the server and this device agreed on. */
  base: DeckProgress | null;
  state: DeckProgress;
  /** Has answers the server does not know yet. */
  dirty: boolean;
}
const note = (id: string) => `progress/${id}`;
/**
 * The agreed version that goes with the state last handed to a page. A state is only ever joined together with its own
 * base: with a newer one, answers it never saw would look like answers it deleted.
 */
const bases = new Map<string, DeckProgress | null>();
/** Decks whose newest answers have not reached the server. */
const unsent = new Set<string>();
/** Decks on screen push their own progress; this reads what they show. */
const onScreen = new Map<string, () => DeckProgress>();
/** Decks whose note was read into what this page shows. Until then a waiting note is somebody's work and is left alone. */
const joined = new Set<string>();

/** Writes for one deck go one after another. */
const lines = new Map<string, Promise<unknown>>();
function inLine<T>(id: string, work: () => Promise<T>): Promise<T> {
  const next = (lines.get(id) ?? Promise.resolve()).then(work, work);
  lines.set(id, next.catch(() => undefined));
  return next;
}
const readKept = async (id: string) => (await offline.vault()?.getNote<Kept>(note(id)).catch(() => null)) ?? null;
const isKept = (id: string) => offline.get().files.some((f) => f.id === deckRecord(id));

async function writeKept(id: string, k: Kept) {
  const v = offline.vault();
  if (!v) return;
  if (!joined.has(id)) {
    // The vault was still locked when this deck was opened: its waiting answers are joined later, by pushProgress().
    if ((await readKept(id))?.dirty) return;
    joined.add(id);
  }
  if (k.dirty || isKept(id)) await v.putNote(note(id), k);
  else await v.removeNote(note(id));
}

const waiting = new Map<string, Pick<Kept, 'base' | 'state'>>();
export const deckProgress = {
  /** A deck is being studied on this page; returns the function that ends it. */
  open(id: string, shown: () => DeckProgress) {
    onScreen.set(id, shown);
    return () => void onScreen.delete(id);
  },
  baseOf: (id: string, otherwise: DeckProgress | null) => (bases.has(id) ? bases.get(id)! : otherwise),
  isUnsent: (id: string) => unsent.has(id),
  /** A save did not reach the server. */
  failed: (id: string) => void unsent.add(id),
  /** Every change, straight away. Quick answers in a row are written once, with the newest state. */
  keep(id: string, base: DeckProgress | null, state: DeckProgress) {
    if (!offline.vault()) return;
    const queued = waiting.has(id);
    waiting.set(id, { base, state });
    if (queued) return;
    void inLine(id, async () => {
      const newest = waiting.get(id)!;
      waiting.delete(id);
      await writeKept(id, { ...newest, dirty: true });
    }).catch(() => undefined);
  },
  /** The server stored this state; `latest` is what the screen shows by now. */
  sent(id: string, state: DeckProgress, latest: DeckProgress) {
    bases.set(id, state);
    unsent.delete(id);
    void inLine(id, () => writeKept(id, { base: state, state: latest, dirty: latest !== state })).catch(() => undefined);
  },
  /** Joins `mine` with the server's version and stores the result there. Returns it. */
  async join(id: string, base: DeckProgress | null, mine: DeckProgress): Promise<DeckProgress> {
    const { data } = await http.get<{ state: DeckProgress | null }>(`/decks/${id}/progress`);
    const state = mergeDeckProgress(base, mine, data.state);
    await http.put<DeckProgressSummary>(`/decks/${id}/progress`, { state });
    return state;
  },
};

/** A deck fresh from the server, with answers given offline joined in. */
export async function withKeptProgress(deck: DeckDetailDto): Promise<DeckDetailDto> {
  // Being studied right now: that page joins the two versions itself.
  const shown = onScreen.get(deck.id);
  if (shown) return { ...deck, state: shown() };
  await offline.ready();
  return inLine(deck.id, async () => {
    const kept = await readKept(deck.id);
    if (offline.vault()) joined.add(deck.id);
    if (!kept?.dirty) {
      bases.set(deck.id, deck.state);
      if (isKept(deck.id)) await writeKept(deck.id, { base: deck.state, state: deck.state ?? emptyDeckProgress(), dirty: false });
      return deck;
    }
    const state = mergeDeckProgress(kept.base, kept.state, deck.state);
    try {
      await http.put(`/decks/${deck.id}/progress`, { state });
      bases.set(deck.id, state);
      await writeKept(deck.id, { base: state, state, dirty: false });
    } catch {
      // Still not reachable: from here on the server's version is the common ground.
      bases.set(deck.id, deck.state);
      unsent.add(deck.id);
      await writeKept(deck.id, { base: deck.state, state, dirty: true });
    }
    return { ...deck, state };
  });
}

/** Sends progress of decks that were studied offline and are not on screen now. Returns how many. */
async function pushProgress(): Promise<number> {
  const v = offline.vault();
  if (!v) return 0;
  let sent = 0;
  for (const { name, value } of await v.notes<Kept>()) {
    const id = name.slice('progress/'.length);
    if (!name.startsWith('progress/') || !value.dirty || onScreen.has(id)) continue;
    await inLine(id, async () => {
      const k = await readKept(id);
      if (!k?.dirty) return;
      joined.add(id);
      try {
        const state = await deckProgress.join(id, k.base, k.state);
        bases.set(id, state);
        unsent.delete(id);
        // A copy of this deck in memory still shows the older answers.
        queryClient.setQueryData<DeckDetailDto>(['decks', 'one', id], (old) => (old ? { ...old, state } : old));
        await writeKept(id, { base: state, state, dirty: false });
        sent++;
      } catch (e) {
        // The deck is gone or closed to this account: its progress has nowhere to go any more.
        if ([403, 404].includes((e as NormalisedApiError).status) && (e as NormalisedApiError).code !== 'CONSENT_REQUIRED') await v.removeNote(note(id));
      }
    });
  }
  return sent;
}

/* ───────────────────────────── the decks ───────────────────────────── */

async function fetchDeck(id: string, onShare?: OnShare) {
  const { data } = await patient(() => http.get<DeckDetailDto>(`/decks/${id}`, { timeout: 60_000 }));
  const { state: _state, progress: _progress, ...stored } = data;
  await offline.putJson(
    deckRecord(id),
    { title: data.title, kind: 'deck', info: `${fmtInt(data.questionCount)} câu`, subject: { code: data.subject.code, name: data.subject.nameVi }, fingerprint: data.updatedAt },
    stored satisfies StoredDeck,
    onShare,
  );
  if (!onScreen.has(id)) await withKeptProgress(data);
}
offline.source('deck', (f, onShare) => fetchDeck(deckId(f), onShare));

export const saveDeck = (id: string) => offline.keep(deckRecord(id), (onShare) => fetchDeck(id, onShare));

/** The deck as kept here, with the newest progress on this device; null when it is not kept. */
export async function readDeck(id: string): Promise<DeckDetailDto | null> {
  const found = await offline.readJson<StoredDeck>(deckRecord(id));
  if (!found) return null;
  const kept = await readKept(id);
  joined.add(id);
  if (!onScreen.has(id)) bases.set(id, kept?.base ?? null);
  if (kept?.dirty) unsent.add(id);
  return { ...found.value, state: kept?.state ?? null, progress: kept ? summarizeDeckProgress(kept.state, new Date(found.file.savedAt).toISOString()) : null };
}

/** The list page without a server: the decks kept here. */
export async function readDeckList(q: DeckListQuery): Promise<DeckSummaryDto[] | null> {
  const mine = offline.get().files.filter(isDeck);
  if (!mine.length) return null;
  const out: DeckSummaryDto[] = [];
  for (const f of mine) {
    const deck = await readDeck(deckId(f)).catch(() => null);
    if (!deck) continue;
    const { content: _content, state: _state, ...summary } = deck;
    if (q.subjectId && summary.subject.id !== q.subjectId) continue;
    if (q.universityId && summary.subject.university.id !== q.universityId) continue;
    if (q.q && !`${summary.title} ${summary.subject.code} ${summary.subject.nameVi}`.toLowerCase().includes(q.q.toLowerCase())) continue;
    out.push(summary);
  }
  return out;
}

/** Sends waiting progress, then brings the kept decks up to date. Decks this account lost are deleted; returns their titles. */
export async function syncDecks(): Promise<{ sent: number; revoked: string[] }> {
  const sent = await pushProgress();
  const mine = offline.get().files.filter(isDeck);
  if (!mine.length) return { sent, revoked: [] };
  const { data: list } = await http.get<DeckSummaryDto[]>('/decks');
  const revoked: string[] = [];
  for (const f of mine) {
    const id = deckId(f);
    const now = list.find((d) => d.id === id);
    let state: 'same' | 'changed' | 'gone' | 'revoked' = !now ? 'gone' : now.lock && !now.lock.open ? 'revoked' : now.updatedAt === f.fingerprint ? 'same' : 'changed';
    // Not in the list: hidden, deleted, or no longer shared with this person. The deck itself says which.
    if (!now)
      state = await http.get(`/decks/${id}/progress`).then(
        () => 'same' as const,
        (e: NormalisedApiError) => (e.status === 403 ? 'revoked' : e.status === 404 ? 'gone' : 'same'),
      );
    if (state === 'revoked') {
      revoked.push(f.title);
      await offline.remove(f.id);
      await offline.vault()?.removeNote(note(id));
    } else {
      offline.setRemote(f.id, state);
      // Decks are small, and an update often corrects an answer: fetched without asking.
      if (state === 'changed') await offline.update(f).catch(() => undefined);
    }
  }
  return { sent, revoked };
}
