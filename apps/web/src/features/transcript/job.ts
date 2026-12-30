import { useSyncExternalStore } from 'react';
import { TRANSCRIPT_LIMITS, transcriptTarget, type TranscriptLang, type TranscriptLine } from '@kaned/shared';
import { newIdempotencyKey, toApiError } from '@/lib/api';
import { keepAwake } from '@/lib/awake';
import { saveTranscript, translateNext } from './api';
import { listen, type Heard } from './engine/listen';
import { SoundError } from './engine/sound';

/**
 * The conversion under way. It lives outside React, so moving to another page of Kaned does not stop it; there is
 * one at a time.
 */
export type Phase = 'idle' | 'opening' | 'model' | 'running' | 'saving' | 'translating' | 'done' | 'error';
export interface JobState {
  phase: Phase;
  file: File | null;
  lang: TranscriptLang;
  translate: boolean;
  /** Bytes of the speech model received, out of all of them. */
  model: { done: number; total: number };
  seconds: number;
  /** Seconds of the file already read. */
  at: number;
  /** When recognition began (for the time left). */
  since: number;
  lines: TranscriptLine[];
  translated: number;
  /** The saved transcript, once there is one. */
  id: string | null;
  stopped: boolean;
  error: string | null;
}

const IDLE: JobState = { phase: 'idle', file: null, lang: 'vi', translate: false, model: { done: 0, total: 0 }, seconds: 0, at: 0, since: 0, lines: [], translated: 0, id: null, stopped: false, error: null };
let state = IDLE;
const listeners = new Set<() => void>();
const set = (patch: Partial<JobState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
export const useJob = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );
export const isBusy = (p: Phase) => p !== 'idle' && p !== 'done' && p !== 'error';

/** The file behind each transcript made since the page was opened, so it can be played next to its text. */
const files = new Map<string, File>();
export const fileOf = (id: string) => files.get(id) ?? null;
export const forgetFile = (id: string) => files.delete(id);

/* ── the run ── */

let run = 0;
let work: AbortController | null = null;
let stopAsked = false;
let saveKey = '';

const guard = (e: BeforeUnloadEvent) => e.preventDefault();
let rest: (() => void) | null = null;
/** While it works: warn before the tab is closed, and keep a phone's screen on. */
function hold() {
  window.addEventListener('beforeunload', guard);
  rest = keepAwake();
}
function cleanUp() {
  work?.abort();
  work = null;
  window.removeEventListener('beforeunload', guard);
  rest?.();
  rest = null;
}

export async function startJob(file: File, options: { lang: TranscriptLang; translate: boolean }) {
  cleanUp();
  const me = ++run;
  const mine = (work = new AbortController());
  stopAsked = false;
  saveKey = newIdempotencyKey();
  set({ ...IDLE, phase: 'opening', file, ...options });
  hold();
  try {
    await listen(
      file,
      options.lang,
      {
        opened: (seconds) => set({ phase: 'model', seconds }),
        model: (done, total) => set({ model: { done, total } }),
        started: () => set({ phase: 'running', since: Date.now() }),
        heard: (lines, at) => set({ lines, at }),
        enough: () => stopAsked,
      },
      mine.signal,
    );
    if (me !== run) return;
    set({ stopped: stopAsked });
    await save(me);
  } catch (e) {
    if (me !== run) return;
    cleanUp();
    const known = e instanceof SoundError;
    if (!known) console.warn('[transcript]', e);
    set({ phase: 'error', error: known ? e.message : 'Có lỗi khi đọc tệp này. Thử lại, hoặc xuất tệp thành .mp4 hay .mp3 rồi chọn lại.' });
  }
}

const round = (n: number) => Math.round(n * 100) / 100;
/** What was heard, as the server takes it. */
const asInput = (file: File, lang: TranscriptLang, heard: Heard) => ({
  title: (file.name.replace(/\.[^.]{1,5}$/, '').trim() || 'Lời thoại').slice(0, 160),
  seconds: round(heard.at),
  lang,
  lines: heard.lines.slice(0, TRANSCRIPT_LIMITS.lines).map((l) => ({ s: round(l.s), e: round(l.e), t: l.t.slice(0, 2000) })),
});
/** Keeps a transcript made elsewhere in Kaned for a day, so it can be opened here with its file next to it. */
export async function keepTranscript(file: File, lang: TranscriptLang, heard: Heard): Promise<string> {
  const { id } = await saveTranscript(asInput(file, lang, heard), newIdempotencyKey());
  files.set(id, file);
  return id;
}

async function save(me: number) {
  const { file, lang, seconds, stopped, at } = state;
  set({ phase: 'saving', error: null });
  let id: string;
  try {
    const saved = await saveTranscript(asInput(file!, lang, { lines: state.lines, seconds, at: stopped ? at : seconds }), saveKey);
    id = saved.id;
  } catch (e) {
    if (me !== run) return;
    cleanUp();
    // The text is still on screen and can be downloaded or saved again.
    set({ phase: 'error', error: `Đã nhận dạng xong nhưng chưa lưu được: ${toApiError(e).message}` });
    return;
  }
  files.set(id, file!);
  if (me !== run) return;
  if (state.translate) {
    set({ id, phase: 'translating' });
    try {
      for (let left = 1; left > 0; ) {
        const r = await translateNext(id);
        if (me !== run) return;
        left = r.left;
        const lines = state.lines.slice();
        r.lines.forEach((l, i) => (lines[r.from + i] = l));
        set({ lines, translated: r.from + r.lines.length });
      }
    } catch (e) {
      if (me !== run) return;
      set({ error: toApiError(e).message }); // the original is saved; the translation can be asked for again
    }
  }
  cleanUp();
  set({ id, phase: 'done' });
}

/** After a failed save: tries again with what was recognised. */
export const retrySave = () => void save(run);
/** Ends recognition and keeps what has been read so far. */
export const stopJob = () => {
  stopAsked = true;
  if (state.phase === 'opening' || state.phase === 'model') resetJob();
  else set({ stopped: true });
};
/** Drops the job and everything it holds. */
export function resetJob() {
  run++;
  cleanUp();
  set(IDLE);
}
export const targetLabel = (lang: TranscriptLang) => (transcriptTarget(lang) === 'vi' ? 'tiếng Việt' : 'tiếng Anh');
