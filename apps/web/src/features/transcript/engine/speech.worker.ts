/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/wasm';
import type { TranscriptLang } from '@kaned/shared';
import { loadModel } from './models';
import { VietnameseEngine } from './vietnamese';
import { WhisperEngine } from './whisper';
import type { Span } from './words';

/** Recognises speech off the main thread. One window of sound in, its lines out. */
export type ToWorker = { type: 'load'; lang: TranscriptLang } | { type: 'window'; id: number; pcm: Float32Array };
export type FromWorker =
  | { type: 'progress'; done: number; total: number }
  | { type: 'ready' }
  | { type: 'lines'; id: number; lines: Span[] }
  | { type: 'error'; stage: 'download' | 'start' | 'run'; message: string };

const post = (m: FromWorker) => (self as DedicatedWorkerGlobalScope).postMessage(m);
let engine: { transcribe(pcm: Float32Array): Promise<Span[]> } | null = null;

const session = (bytes: ArrayBuffer) => ort.InferenceSession.create(new Uint8Array(bytes), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });

async function load(lang: TranscriptLang) {
  // Threads need a cross-origin isolated page, which would break sign-in windows; the page runs two workers instead.
  ort.env.wasm.numThreads = 1;
  let stage: 'download' | 'start' = 'download';
  try {
    const progress = (done: number, total: number) => post({ type: 'progress', done, total });
    if (lang === 'vi') {
      const m = await loadModel('vi', progress);
      stage = 'start';
      const sessions = { encoder: await session(m.encoder), decoder: await session(m.decoder), joiner: await session(m.joiner) };
      engine = new VietnameseEngine(ort, sessions, new TextDecoder().decode(m.tokens));
    } else {
      const m = await loadModel('en', progress);
      stage = 'start';
      const json = (b: ArrayBuffer) => JSON.parse(new TextDecoder().decode(b));
      engine = new WhisperEngine(ort, await session(m.encoder), await session(m.decoder), json(m.tokenizer), json(m.generation));
    }
    post({ type: 'ready' });
  } catch (e) {
    post({ type: 'error', stage, message: String((e as Error)?.message ?? e) });
  }
}

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === 'load') return load(data.lang);
  try {
    post({ type: 'lines', id: data.id, lines: await engine!.transcribe(data.pcm) });
  } catch (e) {
    post({ type: 'error', stage: 'run', message: String((e as Error)?.message ?? e) });
  }
};
