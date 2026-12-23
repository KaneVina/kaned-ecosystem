import { useSyncExternalStore } from 'react';
import { TRANSCRIPT_LIMITS, transcriptTarget, type TranscriptLang, type TranscriptLine } from '@kaned/shared';
import { newIdempotencyKey, toApiError } from '@/lib/api';
import { saveTranscript, translateNext } from './api';
import type { FromWorker, ToWorker } from './engine/speech.worker';
import type { SoundWindow } from './engine/cutter';
import { SoundError, openSound } from './engine/sound';
import { joinLines, type Span } from './engine/words';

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

/* ── the recogniser: one worker, or two side by side on a computer with room for both ── */

const DOWNLOAD_ERROR = 'Chưa tải được bộ nhận dạng giọng nói. Kiểm tra mạng rồi thử lại.';
const START_ERROR = 'Máy không đủ bộ nhớ để chạy bộ nhận dạng. Đóng bớt tab hoặc dùng máy tính rồi thử lại.';

class Recogniser {
  private waiting = new Map<number, { resolve: (l: Span[]) => void; reject: (e: Error) => void }>();
  private next = 0;
  private constructor(private worker: Worker) {}

  static start(lang: TranscriptLang, onProgress: (done: number, total: number) => void): Promise<Recogniser> {
    const worker = new Worker(new URL('./engine/speech.worker.ts', import.meta.url), { type: 'module' });
    const me = new Recogniser(worker);
    return new Promise((resolve, reject) => {
      const fail = (message: string) => {
        const e = new SoundError(message);
        reject(e);
        me.waiting.forEach((w) => w.reject(e));
        me.waiting.clear();
        worker.terminate();
      };
      worker.onerror = () => fail(START_ERROR);
      worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
        if (data.type === 'progress') onProgress(data.done, data.total);
        else if (data.type === 'ready') resolve(me);
        else if (data.type === 'lines') {
          me.waiting.get(data.id)?.resolve(data.lines);
          me.waiting.delete(data.id);
        } else fail(data.stage === 'download' ? DOWNLOAD_ERROR : START_ERROR);
      };
      me.post({ type: 'load', lang });
    });
  }
  private post(m: ToWorker, transfer: Transferable[] = []) {
    this.worker.postMessage(m, transfer);
  }
  read(pcm: Float32Array): Promise<Span[]> {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.post({ type: 'window', id, pcm }, [pcm.buffer]);
    });
  }
  close() {
    this.worker.terminate();
  }
}

/** Phones and small laptops get one; two halve the time where there are cores and memory to spare. */
const lanes = () => ((navigator.hardwareConcurrency ?? 2) >= 6 && ((navigator as { deviceMemory?: number }).deviceMemory ?? 0) >= 8 ? 2 : 1);

/* ── the run ── */

let run = 0;
let closers: (() => void)[] = [];
let stopAsked = false;
let saveKey = '';
class Cancelled extends Error {}

const guard = (e: BeforeUnloadEvent) => e.preventDefault();
let wake: { release(): Promise<void> } | null = null;
/** While it works: warn before the tab is closed, and keep a phone's screen from sleeping (which would pause it). */
async function hold(on: boolean) {
  if (on) window.addEventListener('beforeunload', guard);
  else window.removeEventListener('beforeunload', guard);
  try {
    if (on) wake = (await (navigator as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen')) ?? null;
    else {
      await wake?.release();
      wake = null;
    }
  } catch {
    /* Not allowed right now (hidden tab, low battery): the work goes on without it. */
  }
}
function cleanUp() {
  closers.forEach((c) => c());
  closers = [];
  void hold(false);
}

export async function startJob(file: File, options: { lang: TranscriptLang; translate: boolean }) {
  cleanUp();
  const me = ++run;
  const alive = () => {
    if (me !== run) throw new Cancelled();
  };
  stopAsked = false;
  saveKey = newIdempotencyKey();
  set({ ...IDLE, phase: 'opening', file, ...options });
  void hold(true);
  try {
    const sound = await openSound(file);
    alive();
    if (!(sound.seconds > 0.2)) throw new SoundError('Tệp này không có tiếng để chuyển.');
    if (sound.seconds > TRANSCRIPT_LIMITS.seconds) throw new SoundError(`Tệp dài hơn ${TRANSCRIPT_LIMITS.seconds / 3600} giờ. Cắt thành nhiều phần rồi chuyển từng phần.`);
    set({ phase: 'model', seconds: sound.seconds });

    // The first one downloads the model; the second then finds it in the browser's store.
    const first = await Recogniser.start(options.lang, (done, total) => me === run && set({ model: { done, total } }));
    closers.push(() => first.close());
    alive();
    const team = [first];
    if (lanes() > 1 && sound.seconds > 60) {
      const second = await Recogniser.start(options.lang, () => undefined).catch(() => null);
      if (second) {
        closers.push(() => second.close());
        alive();
        team.push(second);
      }
    }
    set({ phase: 'running', since: Date.now() });

    const queue: { w: SoundWindow; lines: Promise<Span[]> }[] = [];
    const settle = async () => {
      const { w, lines } = queue.shift()!;
      const got = (await lines).map((l) => ({ s: w.start + l.s, e: w.start + l.e, t: l.t }));
      alive();
      const done = state.lines.map((l) => ({ ...l }));
      set({ lines: [...done, ...joinLines(done, got)], at: Math.min(state.seconds, w.start + w.seconds) });
    };
    let n = 0;
    for await (const w of sound.windows()) {
      alive();
      if (stopAsked) break;
      const lines = w.pcm ? team[n++ % team.length]!.read(w.pcm) : Promise.resolve([]);
      lines.catch(() => undefined); // reported when its turn comes
      queue.push({ w, lines });
      if (queue.length > team.length) await settle();
      if (stopAsked) break;
    }
    // On stop, what is already being read is dropped: the person wants it to end now.
    while (queue.length && !stopAsked) await settle();
    alive();
    closers.forEach((c) => c());
    closers = [];
    if (!state.lines.length) throw new SoundError(stopAsked ? 'Đã dừng trước khi có lời thoại nào.' : 'Không nghe thấy lời nói nào trong tệp này. Nếu tệp có tiếng nói, hãy kiểm tra lại ngôn ngữ đã chọn.');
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
async function save(me: number) {
  const { file, lang, seconds, stopped, at } = state;
  set({ phase: 'saving', error: null });
  let id: string;
  try {
    const saved = await saveTranscript(
      {
        title: (file!.name.replace(/\.[^.]{1,5}$/, '').trim() || 'Lời thoại').slice(0, 160),
        seconds: round(stopped ? at : seconds),
        lang,
        lines: state.lines.slice(0, TRANSCRIPT_LIMITS.lines).map((l) => ({ s: round(l.s), e: round(l.e), t: l.t.slice(0, 2000) })),
      },
      saveKey,
    );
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
