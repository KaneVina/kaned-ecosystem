import type * as Ort from 'onnxruntime-web/wasm';
import { utterances } from './cutter';
import { RATE, kaldiFbank } from './features';
import { linesOf, type Span } from './words';

/**
 * Vietnamese speech → text with viet-asr (Apache-2.0): a Zipformer transducer that writes punctuation, capitals and
 * numbers by itself. The search keeps the best few readings of each 40 ms frame (the usual transducer beam search).
 */
const CONTEXT = 2;
const BLANK = 0;
const UNK = 2;
const FRAME_S = 0.04;
const PATHS = 4;

interface Path {
  ys: number[];
  frames: number[];
  score: number;
}

export interface Sessions {
  encoder: Ort.InferenceSession;
  decoder: Ort.InferenceSession;
  joiner: Ort.InferenceSession;
}

export class VietnameseEngine {
  private tokens: string[];
  private memory = new Map<string, Float32Array>();

  constructor(
    private ort: typeof Ort,
    private sessions: Sessions,
    tokensText: string,
  ) {
    this.tokens = tokensText.split('\n').filter(Boolean).map((l) => l.slice(0, l.lastIndexOf(' ')));
  }

  /** What the decoder says after the last two pieces; the same pairs come back often, so answers are kept. */
  private async after(contexts: number[][]) {
    const missing = contexts.filter((c, i) => !this.memory.has(c.join()) && contexts.findIndex((o) => o.join() === c.join()) === i);
    if (!missing.length) return;
    if (this.memory.size > 20_000) this.memory.clear();
    const y = new this.ort.Tensor('int64', BigInt64Array.from(missing.flat(), (v) => BigInt(v)), [missing.length, CONTEXT]);
    const out = (await this.sessions.decoder.run({ y })).decoder_out!;
    const dim = out.dims[1]!;
    const data = out.data as Float32Array;
    missing.forEach((c, i) => this.memory.set(c.join(), data.slice(i * dim, (i + 1) * dim)));
  }

  /** One window; times are in seconds from the start of `pcm`. */
  async transcribe(pcm: Float32Array): Promise<Span[]> {
    const out: Span[] = [];
    for (const [from, to] of utterances(pcm, RATE)) {
      const at = from / RATE;
      for (const l of await this.utterance(pcm.subarray(from, to))) out.push({ s: at + l.s, e: at + l.e, t: l.t });
    }
    return out;
  }

  private async utterance(pcm: Float32Array): Promise<Span[]> {
    const { Tensor } = this.ort;
    const { data, frames } = kaldiFbank(pcm);
    if (frames < 10) return [];
    const enc = await this.sessions.encoder.run({ x: new Tensor('float32', data, [1, frames, 80]), x_lens: new Tensor('int64', BigInt64Array.of(BigInt(frames)), [1]) });
    const hidden = enc.encoder_out!.data as Float32Array;
    const dim = enc.encoder_out!.dims[2]!;
    const steps = Number((enc.encoder_out_lens!.data as BigInt64Array)[0]);

    let paths: Path[] = [{ ys: [-1, BLANK], frames: [], score: 0 }];
    for (let t = 0; t < steps; t++) {
      const contexts = paths.map((p) => p.ys.slice(-CONTEXT));
      await this.after(contexts);
      const n = paths.length;
      const encRows = new Float32Array(n * dim);
      const decRows = new Float32Array(n * dim);
      const frame = hidden.subarray(t * dim, (t + 1) * dim);
      for (let i = 0; i < n; i++) {
        encRows.set(frame, i * dim);
        decRows.set(this.memory.get(contexts[i]!.join())!, i * dim);
      }
      const logit = (await this.sessions.joiner.run({ encoder_out: new Tensor('float32', encRows, [n, dim]), decoder_out: new Tensor('float32', decRows, [n, dim]) })).logit!;
      paths = this.step(paths, logit.data as Float32Array, logit.dims[1]!, t);
    }
    const best = paths.reduce((a, b) => (b.score / b.ys.length > a.score / a.ys.length ? b : a));
    return linesOf(this.words(best, pcm.length / RATE));
  }

  private step(paths: Path[], logits: Float32Array, vocab: number, t: number): Path[] {
    const top: { score: number; path: Path; token: number }[] = [];
    paths.forEach((path, i) => {
      const row = logits.subarray(i * vocab, (i + 1) * vocab);
      let max = -Infinity;
      for (let v = 0; v < vocab; v++) if (row[v]! > max) max = row[v]!;
      let sum = 0;
      for (let v = 0; v < vocab; v++) {
        const d = row[v]! - max;
        if (d > -30) sum += Math.exp(d);
      }
      const norm = max + Math.log(sum);
      for (let v = 0; v < vocab; v++) {
        const score = path.score + row[v]! - norm;
        if (top.length === PATHS && score <= top[PATHS - 1]!.score) continue;
        const at = top.findIndex((x) => score > x.score);
        top.splice(at < 0 ? top.length : at, 0, { score, path, token: v });
        if (top.length > PATHS) top.pop();
      }
    });
    const next = new Map<string, Path>();
    for (const { score, path, token } of top) {
      const says = token !== BLANK && token !== UNK;
      const ys = says ? [...path.ys, token] : path.ys;
      const key = ys.join();
      const same = next.get(key);
      // Two ways to the same text count together.
      if (same) same.score = Math.max(same.score, score) + Math.log1p(Math.exp(-Math.abs(same.score - score)));
      else next.set(key, { ys, frames: says ? [...path.frames, t] : path.frames, score });
    }
    return [...next.values()];
  }

  /** Pieces → words: "▁" opens a word, <0xNN> is one raw byte. */
  private words(path: Path, seconds: number): Span[] {
    const groups: { pieces: string[]; from: number; to: number }[] = [];
    path.ys.slice(CONTEXT).forEach((id, i) => {
      const piece = this.tokens[id] ?? '';
      const f = path.frames[i]!;
      if (piece.startsWith('▁') || !groups.length) groups.push({ pieces: [piece], from: f, to: f });
      else {
        const g = groups[groups.length - 1]!;
        g.pieces.push(piece);
        g.to = f;
      }
    });
    const out = groups.map((g) => ({ s: g.from * FRAME_S, e: (g.to + 1) * FRAME_S, t: spell(g.pieces) })).filter((w) => w.t);
    // A word lasts until the next one, but not more than half a second past its last piece, so pauses stay visible.
    out.forEach((w, i) => (w.e = Math.min(out[i + 1]?.s ?? seconds, w.e + 0.5)));
    return out;
  }
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
function spell(pieces: string[]) {
  const bytes: number[] = [];
  for (const p of pieces) {
    const raw = /^<0x([0-9A-F]{2})>$/.exec(p);
    if (raw) bytes.push(parseInt(raw[1]!, 16));
    else if (!/^<.*>$/.test(p)) bytes.push(...encoder.encode(p.replace(/^▁/, '')));
  }
  return decoder.decode(Uint8Array.from(bytes)).trim();
}
