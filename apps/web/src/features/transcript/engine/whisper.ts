import type * as Ort from 'onnxruntime-web/wasm';
import { RATE, WHISPER_FRAMES, whisperMel } from './features';
import type { Span } from './words';

/**
 * English speech → text with Whisper base (Apache-2.0 export of OpenAI's model), read one token at a time with the
 * rules OpenAI uses for timestamps. Token numbers are those of the multilingual models.
 */
const EOT = 50_257;
const SOT = 50_258;
const LANG = { en: 50_259 } as const;
const TRANSCRIBE = 50_359;
const NO_SPEECH = 50_362;
const NO_TIMESTAMPS = 50_363;
const T0 = 50_364; // <|0.00|>, then one token per 0.02 s
const MAX_TOKENS = 224;
const LAYERS = 6;
const HEADS = 8;
const HEAD_DIM = 64;

export class WhisperEngine {
  private pieces: string[] = [];
  private suppressed: number[];

  constructor(
    private ort: typeof Ort,
    private encoder: Ort.InferenceSession,
    private decoder: Ort.InferenceSession,
    tokenizer: { model: { vocab: Record<string, number> } },
    generation: { suppress_tokens?: number[] },
    private lang: keyof typeof LANG = 'en',
  ) {
    for (const [piece, id] of Object.entries(tokenizer.model.vocab)) this.pieces[id] = piece;
    // Everything from "start of transcript" to "no timestamps" is a control token, never speech.
    this.suppressed = [...(generation.suppress_tokens ?? []), ...Array.from({ length: NO_TIMESTAMPS - SOT + 1 }, (_, i) => SOT + i)].filter((id) => id >= 0);
  }

  /** Up to 30 seconds at a time; times are in seconds from the start of `pcm`. */
  async transcribe(pcm: Float32Array): Promise<Span[]> {
    const out: Span[] = [];
    let from = 0;
    // Whisper sometimes stops early: it is asked again from where it stopped while sound is left.
    for (let round = 0; round < 6 && pcm.length - from > RATE * 0.4; round++) {
      const part = pcm.subarray(from);
      if (round && loudness(part) < 0.004) break;
      const { lines, until } = await this.window(part);
      for (const l of lines) out.push({ s: l.s + from / RATE, e: l.e + from / RATE, t: l.t });
      if (until === null) break;
      from += Math.max(RATE, Math.round(until * RATE));
    }
    return out;
  }

  /** One pass. `until`: the second it got to when it stopped before the end of the sound, else null. */
  private async window(pcm: Float32Array): Promise<{ lines: Span[]; until: number | null }> {
    const { Tensor } = this.ort;
    const seconds = pcm.length / RATE;
    const hidden = (await this.encoder.run({ input_features: new Tensor('float32', whisperMel(pcm), [1, 80, WHISPER_FRAMES]) })).last_hidden_state!;
    const cache: Record<string, Ort.Tensor> = {};
    for (let l = 0; l < LAYERS; l++)
      for (const side of ['decoder', 'encoder']) for (const kv of ['key', 'value']) cache[`past_key_values.${l}.${side}.${kv}`] = new Tensor('float32', new Float32Array(0), [1, HEADS, 0, HEAD_DIM]);

    const tokens: number[] = [];
    let input = [SOT, LANG[this.lang], TRANSCRIBE];
    let sum = 0;
    let noSpeech = 0;
    while (tokens.length < MAX_TOKENS) {
      const first = !tokens.length;
      const res = await this.decoder.run({
        input_ids: new Tensor('int64', BigInt64Array.from(input, (v) => BigInt(v)), [1, input.length]),
        encoder_hidden_states: hidden,
        use_cache_branch: new Tensor('bool', Uint8Array.of(first ? 0 : 1), [1]),
        ...cache,
      });
      for (const [name, t] of Object.entries(res)) {
        // The encoder's half never changes, so it is only given back on the first run.
        if (name.startsWith('present.') && (first || name.includes('.decoder.'))) cache[name.replace('present', 'past_key_values')] = t;
      }
      const [, len, vocab] = res.logits!.dims as [number, number, number];
      const logits = res.logits!.data as Float32Array;
      if (first) noSpeech = Math.exp(logSoftmaxAt(logits.subarray(0, vocab), NO_SPEECH));
      const row = logits.slice((len - 1) * vocab, len * vocab);
      const { token, logp } = this.pick(row, tokens, seconds);
      sum += logp;
      if (token === EOT) break;
      tokens.push(token);
      if (looping(tokens)) break;
      input = [token];
    }
    if (noSpeech > 0.6 && sum / (tokens.length + 1) < -1) return { lines: [], until: null };
    return this.lines(tokens, seconds);
  }

  /** The likeliest token allowed here: times come in pairs, never go back, and win when together they weigh more than any word. */
  private pick(row: Float32Array, tokens: number[], seconds: number): { token: number; logp: number } {
    for (const id of this.suppressed) row[id] = -Infinity;
    const last = tokens[tokens.length - 1];
    const before = tokens[tokens.length - 2];
    const lastIsTime = last !== undefined && last >= T0;
    if (last === undefined) {
      row.fill(-Infinity, 0, T0);
      row.fill(-Infinity, T0 + 51); // the first line starts within a second
    } else if (lastIsTime) {
      if (before !== undefined && before < T0) row.fill(-Infinity, 0, EOT);
      else row.fill(-Infinity, T0);
    }
    const lastTime = tokens.filter((t) => t >= T0).pop();
    if (lastTime !== undefined) row.fill(-Infinity, T0, lastIsTime && before !== undefined && before < T0 ? lastTime : lastTime + 1);
    row.fill(-Infinity, Math.min(row.length, T0 + Math.ceil(seconds / 0.02) + 1));

    let max = -Infinity;
    for (const v of row) if (v > max) max = v;
    let words = 0;
    let times = 0;
    let bestWord = 0;
    let bestTime = T0;
    for (let i = 0; i < row.length; i++) {
      const p = Math.exp(row[i]! - max);
      if (i < T0) {
        words += p;
        if (row[i]! > row[bestWord]!) bestWord = i;
      } else {
        times += p;
        if (row[i]! > row[bestTime]!) bestTime = i;
      }
    }
    const token = times > Math.exp(row[bestWord]! - max) ? bestTime : bestWord;
    return { token, logp: row[token]! - max - Math.log(words + times) };
  }

  private lines(tokens: number[], seconds: number): { lines: Span[]; until: number | null } {
    const lines: Span[] = [];
    let start = 0;
    let run: number[] = [];
    let end = 0;
    for (const t of tokens) {
      if (t < T0) run.push(t);
      else {
        const at = (t - T0) * 0.02;
        if (run.length) {
          lines.push({ s: start, e: at, t: this.text(run) });
          run = [];
          end = at;
        }
        start = at;
      }
    }
    if (run.length) {
      lines.push({ s: start, e: seconds, t: this.text(run) });
      end = seconds;
    }
    const kept = lines.filter((l) => l.t);
    return { lines: kept, until: kept.length && seconds - end > 2 ? end : null };
  }

  /** Whisper's pieces are bytes written as printable characters (GPT-2's table). */
  private text(ids: number[]) {
    const bytes = [...ids.map((id) => this.pieces[id] ?? '').join('')].map((c) => BYTES.get(c) ?? 32);
    return new TextDecoder().decode(Uint8Array.from(bytes)).trim();
  }
}

const BYTES = new Map<string, number>();
{
  let extra = 256;
  for (let b = 0; b < 256; b++) {
    const plain = (b >= 33 && b <= 126) || (b >= 161 && b <= 172) || b >= 174;
    BYTES.set(String.fromCharCode(plain ? b : extra++), b);
  }
}

function logSoftmaxAt(row: Float32Array, at: number) {
  let max = -Infinity;
  for (const v of row) if (v > max) max = v;
  let sum = 0;
  for (const v of row) sum += Math.exp(v - max);
  return row[at]! - max - Math.log(sum);
}

function loudness(pcm: Float32Array) {
  let sum = 0;
  for (const v of pcm) sum += v * v;
  return Math.sqrt(sum / Math.max(1, pcm.length));
}

/** The same run of words four times in a row: the model is stuck. */
function looping(tokens: number[]) {
  const w = tokens.filter((t) => t < T0);
  for (let n = 1; n <= 12; n++) {
    const times = n < 3 ? 8 : 4;
    if (w.length < n * times) continue;
    let same = true;
    for (let i = 1; same && i <= n * (times - 1); i++) same = w[w.length - i] === w[w.length - i - n];
    if (same) return true;
  }
  return false;
}
