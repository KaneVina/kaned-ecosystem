import { useSyncExternalStore } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import type { TranscriptDto, TranscriptEdit } from '@kaned/shared';
import { toApiError } from '@/lib/api';
import { oneKey, sendEdits } from './api';

/**
 * Corrections to a transcript. Each one shows (and is in the downloaded file) at once, and is sent to the server a
 * moment later together with the others made meanwhile. This lives outside React so leaving the page loses nothing.
 */
export type SaveState = 'saved' | 'saving' | 'failed';
interface Queue {
  waiting: Map<number, TranscriptEdit>;
  state: SaveState;
  error: string;
  timer: number;
  sending: Promise<void> | null;
}
const DELAY = 500;
const RETRY = 15_000;
const queues = new Map<string, Queue>();
const listeners = new Set<() => void>();

const guard = (e: BeforeUnloadEvent) => e.preventDefault();
function changed(q: Queue, state: SaveState, error = '') {
  q.state = state;
  q.error = error;
  // Closing the tab now would lose something: the browser asks first.
  if ([...queues.values()].some((x) => x.state !== 'saved')) window.addEventListener('beforeunload', guard);
  else window.removeEventListener('beforeunload', guard);
  listeners.forEach((l) => l());
}

async function send(id: string, q: Queue): Promise<void> {
  window.clearTimeout(q.timer);
  if (q.sending) return q.sending.then(() => (q.waiting.size && q.state !== 'failed' ? send(id, q) : undefined));
  if (!q.waiting.size) return;
  const batch = [...q.waiting.values()].slice(0, 200);
  batch.forEach((e) => q.waiting.delete(e.n));
  changed(q, 'saving');
  q.sending = sendEdits(id, batch)
    .then(() => changed(q, q.waiting.size ? 'saving' : 'saved'))
    .catch((e) => {
      const err = toApiError(e);
      if (err.status === 404) {
        // Expired or deleted: there is nothing left to correct.
        queues.delete(id);
        return changed(q, 'saved');
      }
      // Back in the queue, under anything newer.
      batch.forEach((b) => q.waiting.set(b.n, { ...b, ...q.waiting.get(b.n) }));
      changed(q, 'failed', err.message);
      q.timer = window.setTimeout(() => void send(id, q), RETRY);
    })
    .finally(() => (q.sending = null));
  await q.sending;
  if (q.waiting.size && (q.state as SaveState) !== 'failed') await send(id, q);
}

/** Puts a correction in the transcript now and sends it shortly after. */
export function correct(qc: QueryClient, id: string, edit: TranscriptEdit) {
  apply(qc, id, edit);
  let q = queues.get(id);
  if (!q) queues.set(id, (q = { waiting: new Map(), state: 'saved', error: '', timer: 0, sending: null }));
  q.waiting.set(edit.n, { ...q.waiting.get(edit.n), ...edit });
  changed(q, 'saving');
  window.clearTimeout(q.timer);
  q.timer = window.setTimeout(() => {
    void send(id, q).then(() => qc.invalidateQueries({ queryKey: ['transcripts', 'list'] }));
  }, DELAY);
}

/** Only what is on screen: used for what the server already knows. */
export function apply(qc: QueryClient, id: string, { n, ...patch }: TranscriptEdit) {
  qc.setQueryData<TranscriptDto>(oneKey(id), (cur) => cur && { ...cur, lines: cur.lines.map((l, i) => (i === n ? { ...l, ...patch } : l)) });
}

/** Sends what is waiting and resolves once it has been tried. */
export async function settled(id: string) {
  const q = queues.get(id);
  if (q) await send(id, q);
}

export function useSaveState(id: string): { state: SaveState; error: string; touched: boolean } {
  const read = () => {
    const q = queues.get(id);
    return q ? `${q.state}|${q.error}` : '';
  };
  const v = useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), read);
  const [state, ...error] = v.split('|');
  return { state: (state || 'saved') as SaveState, error: error.join('|'), touched: v !== '' };
}
