import type { DeckEventInput, DeckEventKind } from '@kaned/shared';
import { BASE_URL, getAccessToken, http } from '@/lib/api';

/*
 * What the learner does in a deck — answers with time taken, settings they
 * change, modes and filters — queued and sent in small batches so admins can
 * see how decks are used. Nothing here blocks or slows studying: a failed send
 * is dropped.
 */

const queues = new Map<string, DeckEventInput[]>();
let timer = 0;

type Detail = DeckEventInput['detail'];

export function track(deckId: string, kind: DeckEventKind, detail: Detail = {}) {
  const q = queues.get(deckId) ?? [];
  q.push({ kind, detail, at: Date.now() });
  queues.set(deckId, q);
  if (q.length >= 40) void flush();
  // A change of setting is rare and worth keeping even if the tab closes right after: send it soon.
  else if (kind === 'setting' || kind === 'reset' || kind === 'reset_undo') {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void flush(), 1200);
  } else if (!timer) timer = window.setTimeout(() => void flush(), 5000);
}

async function flush(leaving = false) {
  window.clearTimeout(timer);
  timer = 0;
  const batches = [...queues.entries()];
  queues.clear();
  for (const [deckId, events] of batches) {
    for (let i = 0; i < events.length; i += 60) {
      const body = { events: events.slice(i, i + 60) };
      if (leaving) {
        const token = getAccessToken();
        if (!token) continue;
        void fetch(`${BASE_URL}/api/decks/${deckId}/events`, {
          method: 'POST',
          keepalive: true,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
        }).catch(() => undefined);
      } else {
        await http.post(`/decks/${deckId}/events`, body).catch((e: { response?: { status?: number } }) => {
          // Offline or a server hiccup: keep the batch for the next flush. A refusal (4xx) will not change, so it is dropped.
          const code = e?.response?.status;
          if (code && code < 500) return;
          const back = queues.get(deckId) ?? [];
          if (back.length + body.events.length <= 200) queues.set(deckId, [...body.events, ...back]);
          if (!timer) timer = window.setTimeout(() => void flush(), 15000);
        });
      }
    }
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void flush(true));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && void flush(true));
}
