import type { TranscriptLang } from '@kaned/shared';

/**
 * The speech models, fetched from their authors' pages on Hugging Face at a fixed revision and checked against a
 * fixed SHA-256, then kept in the browser, so each is downloaded once.
 */
interface ModelFile {
  url: string;
  size: number;
  sha256: string;
}
const VI = 'https://huggingface.co/dangvansam/viet-asr/resolve/46adacf22d379e3d6b860d5d08e9fb02cbc122ea/int8/';
const WHISPER = 'https://huggingface.co/onnx-community/whisper-base/resolve/27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c/';

export const MODELS = {
  vi: {
    encoder: { url: `${VI}encoder.int8.onnx`, size: 72_828_389, sha256: '571b7801b887b1ec65630ef3adcf6c3fed610ccdaf4b8c4f8af9d2bbe558331d' },
    decoder: { url: `${VI}decoder.int8.onnx`, size: 4_478_997, sha256: '7158b5a057fc56a03df5a95ebc5307d5a58bd67c3180b80c4068056104a9d41c' },
    joiner: { url: `${VI}joiner.int8.onnx`, size: 4_228_494, sha256: '857ed7495ac0d7b109fe881a45ed56e0b54de279adc35c9364bfc721358f599a' },
    tokens: { url: `${VI}tokens.txt`, size: 106_912, sha256: 'bcf511255ff5a63c6572885accac84265203fba0be304b7243cb912c3975d1e4' },
  },
  en: {
    encoder: { url: `${WHISPER}onnx/encoder_model_int8.onnx`, size: 23_201_297, sha256: 'ca6177401f86a2c6b4dc5f7fc02fbca680678906bd0c22f6d89f0b80f124253f' },
    decoder: { url: `${WHISPER}onnx/decoder_model_merged_int8.onnx`, size: 53_693_315, sha256: 'fa3ef9902734ce5ae6f9ef2bdb2ba9a6c4b5785b09f4f420ce036573dc9d090b' },
    tokenizer: { url: `${WHISPER}tokenizer.json`, size: 2_480_466, sha256: '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566' },
    generation: { url: `${WHISPER}generation_config.json`, size: 3_832, sha256: '61070cf8de25b1e9256e8e102ded49d8d24a8369ed36ef84fdf21549e68125a0' },
  },
} satisfies Record<TranscriptLang, Record<string, ModelFile>>;

const CACHE = 'kaned-speech-1';
const sizeOf = (lang: TranscriptLang) => Object.values(MODELS[lang]).reduce((a, f) => a + f.size, 0);
export const modelMB = (lang: TranscriptLang) => Math.round(sizeOf(lang) / 1024 / 1024);

/** The browser's store of downloaded files; missing in some private windows, where the model is fetched each time. */
async function store(): Promise<Cache | null> {
  try {
    return typeof caches === 'undefined' ? null : await caches.open(CACHE);
  } catch {
    return null;
  }
}

/** Whether every file of this model is already on the machine. */
export async function modelReady(lang: TranscriptLang): Promise<boolean> {
  const c = await store();
  if (!c) return false;
  const hits = await Promise.all(Object.values(MODELS[lang]).map((f) => c.match(f.url).catch(() => undefined)));
  return hits.every(Boolean);
}

async function sha256(bytes: ArrayBuffer) {
  if (!globalThis.crypto?.subtle) return null; // plain http only: the size is still checked
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function fetchFile(f: ModelFile, onBytes: (n: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(f.url);
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const out = new Uint8Array(f.size);
  let at = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > f.size) throw new Error('size');
    out.set(value, at);
    at += value.length;
    onBytes(at);
  }
  const sum = at === f.size ? await sha256(out.buffer) : 'short';
  if (sum !== null && sum !== f.sha256) throw new Error('checksum');
  return out.buffer;
}

/** Every file of one model, from the browser's store or the network (tried three times each). */
export async function loadModel<L extends TranscriptLang>(lang: L, onProgress: (done: number, total: number) => void): Promise<Record<keyof (typeof MODELS)[L], ArrayBuffer>> {
  const cache = await store();
  const total = sizeOf(lang);
  const got: Record<string, number> = {};
  const tell = () => onProgress(Object.values(got).reduce((a, b) => a + b, 0), total);
  const entries = await Promise.all(
    Object.entries(MODELS[lang] as Record<string, ModelFile>).map(async ([name, f]) => {
      const progress = (n: number) => {
        got[name] = n;
        tell();
      };
      const hit = await cache?.match(f.url).catch(() => undefined);
      if (hit) {
        const bytes = await hit.arrayBuffer();
        if (bytes.byteLength === f.size) {
          progress(f.size);
          return [name, bytes] as const;
        }
      }
      for (let tries = 1; ; tries++) {
        try {
          const bytes = await fetchFile(f, progress);
          // A full disk only means the next visit downloads it again.
          await cache?.put(f.url, new Response(bytes.slice(0))).catch(() => undefined);
          return [name, bytes] as const;
        } catch (e) {
          if (tries >= 3) throw e;
          progress(0);
          await new Promise((r) => setTimeout(r, tries * 1500));
        }
      }
    }),
  );
  return Object.fromEntries(entries) as Record<keyof (typeof MODELS)[L], ArrayBuffer>;
}
