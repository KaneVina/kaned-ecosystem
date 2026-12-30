import { TRANSCRIPT_LIMITS, type TranscriptLang, type TranscriptLine } from '@kaned/shared';
import type { SoundWindow } from './cutter';
import { SoundError, openSound } from './sound';
import type { FromWorker, ToWorker } from './speech.worker';
import { joinLines, type Span } from './words';

/*
 * A file in, what is said in it out. Used by "Video thành lời thoại" and by the video and sound rings of "Đổi định
 * dạng tệp"; neither the page nor the server is known here.
 */

const DOWNLOAD_ERROR = 'Chưa tải được bộ nhận dạng giọng nói. Kiểm tra mạng rồi thử lại.';
const START_ERROR = 'Máy không đủ bộ nhớ để chạy bộ nhận dạng. Đóng bớt tab hoặc dùng máy tính rồi thử lại.';
const aborted = () => new DOMException('Đã dừng', 'AbortError');

/* ── the recogniser: one worker, or two side by side on a computer with room for both ── */

class Recogniser {
  private waiting = new Map<number, { resolve: (l: Span[]) => void; reject: (e: Error) => void }>();
  private next = 0;
  private constructor(private worker: Worker) {}

  static start(lang: TranscriptLang, onProgress: (done: number, total: number) => void, signal: AbortSignal): Promise<Recogniser> {
    if (signal.aborted) return Promise.reject(aborted());
    const worker = new Worker(new URL('./speech.worker.ts', import.meta.url), { type: 'module' });
    const me = new Recogniser(worker);
    return new Promise((resolve, reject) => {
      const end = (e: Error) => {
        reject(e);
        me.close(e);
      };
      signal.addEventListener('abort', () => end(aborted()), { once: true });
      worker.onerror = () => end(new SoundError(START_ERROR));
      worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
        if (data.type === 'progress') onProgress(data.done, data.total);
        else if (data.type === 'ready') resolve(me);
        else if (data.type === 'lines') {
          me.waiting.get(data.id)?.resolve(data.lines);
          me.waiting.delete(data.id);
        } else end(new SoundError(data.stage === 'download' ? DOWNLOAD_ERROR : START_ERROR));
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
  close(why: Error = aborted()) {
    this.worker.terminate();
    this.waiting.forEach((w) => w.reject(why));
    this.waiting.clear();
  }
}

/** Phones and small laptops get one; two halve the time where there are cores and memory to spare. */
const lanes = () => ((navigator.hardwareConcurrency ?? 2) >= 6 && ((navigator as { deviceMemory?: number }).deviceMemory ?? 0) >= 8 ? 2 : 1);

export interface Heard {
  lines: TranscriptLine[];
  /** Length of the file. */
  seconds: number;
  /** How far it was read: the whole length, unless it was ended early. */
  at: number;
}
export interface ListenHooks {
  /** The file has sound of this length. */
  opened?(seconds: number): void;
  /** Bytes of the speech model received, out of all of them. */
  model?(done: number, total: number): void;
  /** Recognition begins. */
  started?(): void;
  /** Every line so far, and the second reached. */
  heard?(lines: TranscriptLine[], at: number): void;
  /** True once the person wants to end and keep what there is. */
  enough?(): boolean;
}

/** Aborting drops everything; to end and keep what was heard, let `enough` answer true. */
export async function listen(file: File, lang: TranscriptLang, on: ListenHooks, signal: AbortSignal): Promise<Heard> {
  const alive = () => {
    if (signal.aborted) throw aborted();
  };
  const enough = () => on.enough?.() ?? false;
  const team: Recogniser[] = [];
  try {
    const sound = await openSound(file);
    alive();
    if (!(sound.seconds > 0.2)) throw new SoundError('Tệp này không có tiếng để chuyển.');
    if (sound.seconds > TRANSCRIPT_LIMITS.seconds) throw new SoundError(`Tệp dài hơn ${TRANSCRIPT_LIMITS.seconds / 3600} giờ. Cắt thành nhiều phần rồi chuyển từng phần.`);
    on.opened?.(sound.seconds);

    // The first one downloads the model; the second then finds it in the browser's store.
    team.push(await Recogniser.start(lang, (done, total) => !signal.aborted && on.model?.(done, total), signal));
    alive();
    if (lanes() > 1 && sound.seconds > 60) {
      const second = await Recogniser.start(lang, () => undefined, signal).catch(() => null);
      alive();
      if (second) team.push(second);
    }
    on.started?.();

    let lines: TranscriptLine[] = [];
    let at = 0;
    const queue: { w: SoundWindow; lines: Promise<Span[]> }[] = [];
    const settle = async () => {
      const { w, lines: read } = queue.shift()!;
      const got = (await read).map((l) => ({ s: w.start + l.s, e: w.start + l.e, t: l.t }));
      alive();
      const done = lines.map((l) => ({ ...l }));
      lines = [...done, ...joinLines(done, got)];
      at = Math.min(sound.seconds, w.start + w.seconds);
      on.heard?.(lines, at);
    };
    let n = 0;
    for await (const w of sound.windows()) {
      alive();
      if (enough()) break;
      const read = w.pcm ? team[n++ % team.length]!.read(w.pcm) : Promise.resolve([]);
      read.catch(() => undefined); // reported when its turn comes
      queue.push({ w, lines: read });
      if (queue.length > team.length) await settle();
      if (enough()) break;
    }
    // On an early end, what is already being read is dropped: the person wants it to end now.
    while (queue.length && !enough()) await settle();
    alive();
    if (!lines.length) throw new SoundError(enough() ? 'Đã dừng trước khi có lời thoại nào.' : 'Không nghe thấy lời nói nào trong tệp này. Nếu tệp có tiếng nói, hãy kiểm tra lại ngôn ngữ đã chọn.');
    return { lines, seconds: sound.seconds, at: enough() ? at : sound.seconds };
  } finally {
    team.forEach((r) => r.close());
  }
}
