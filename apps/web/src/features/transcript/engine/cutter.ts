/** Cuts a stream of mono sound into windows short enough for the models, at the quietest spot it can find. */
export interface SoundWindow {
  /** Where it begins, in seconds. */
  start: number;
  seconds: number;
  /** Null when there is nothing but silence in it. */
  pcm: Float32Array | null;
}

export const MAX_S = 28;
const MIN_S = 12;
const STEP_S = 0.05;
const SILENCE = 0.0025;

/** Loudness of each 50 ms. */
function levels(pcm: Float32Array, rate: number) {
  const n = Math.round(rate * STEP_S);
  const out = new Float32Array(Math.ceil(pcm.length / n));
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    const end = Math.min(pcm.length, (i + 1) * n);
    for (let j = i * n; j < end; j++) sum += pcm[j]! * pcm[j]!;
    out[i] = Math.sqrt(sum / Math.max(1, end - i * n));
  }
  return out;
}

export const isSilent = (pcm: Float32Array, rate: number) => levels(pcm, rate).every((l) => l < SILENCE);

/** Where to cut `pcm` (longer than MAX_S): the middle of the quietest quarter second, later spots preferred a little. */
export function quietCut(pcm: Float32Array, rate: number): number {
  const l = levels(pcm.subarray(0, Math.round(MAX_S * rate)), rate);
  let best = Infinity;
  let at = l.length - 1;
  for (let i = Math.round(MIN_S / STEP_S); i + 5 <= l.length; i++) {
    let sum = 0;
    for (let j = i; j < i + 5; j++) sum += l[j]!;
    const score = (sum / 5 + 0.0005) * (1 + (0.6 * (l.length - i)) / l.length);
    if (score < best) {
      best = score;
      at = i + 2;
    }
  }
  return Math.min(pcm.length, Math.round((at + 0.5) * STEP_S * rate));
}

export class Cutter {
  private parts: Float32Array[] = [];
  private held = 0;
  private start = 0;
  constructor(private rate: number) {}

  private join() {
    const all = new Float32Array(this.held);
    let at = 0;
    for (const p of this.parts) {
      all.set(p, at);
      at += p.length;
    }
    return all;
  }
  private take(all: Float32Array, n: number): SoundWindow {
    const pcm = all.slice(0, n);
    const w = { start: this.start, seconds: n / this.rate, pcm: isSilent(pcm, this.rate) ? null : pcm };
    const rest = all.slice(n);
    this.parts = rest.length ? [rest] : [];
    this.held = rest.length;
    this.start += n / this.rate;
    return w;
  }

  /** Adds sound; gives back the windows it completed. */
  push(chunk: Float32Array): SoundWindow[] {
    this.parts.push(chunk);
    this.held += chunk.length;
    const out: SoundWindow[] = [];
    while (this.held > MAX_S * this.rate) {
      const all = this.join();
      out.push(this.take(all, quietCut(all, this.rate)));
    }
    return out;
  }
  flush(): SoundWindow[] {
    return this.held ? [this.take(this.join(), this.held)] : [];
  }
}

/**
 * Splits a window into utterances at its pauses, as [from, to) sample ranges with a little air left on both sides.
 * The Vietnamese model hears best one utterance at a time: with several voices in one go it drops words around the
 * pauses. "Quiet" is judged against the window's own noise and speech, so a noisy room works too.
 */
export function utterances(pcm: Float32Array, rate: number): [number, number][] {
  const [air, short] = [0.3, 1];
  // The longer it has run, the shorter the pause that ends it.
  const pause = (seconds: number) => (seconds < 4 ? 0.6 : seconds < 10 ? 0.45 : 0.3);
  const l = levels(pcm, rate);
  const sorted = Float32Array.from(l).sort();
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
  const quiet = Math.max(SILENCE, Math.min(at(0.1) * 2.5, at(0.9) * 0.25), at(0.9) * 0.06);
  const n = Math.round(rate * STEP_S);
  const runs: [number, number][] = [];
  let from = -1;
  let last = -1;
  for (let i = 0; i < l.length; i++) {
    if (l[i]! < quiet) continue;
    if (from >= 0 && (i - last - 1) * STEP_S >= pause((last - from + 1) * STEP_S)) {
      runs.push([from, last + 1]);
      from = -1;
    }
    if (from < 0) from = i;
    last = i;
  }
  if (from >= 0) runs.push([from, last + 1]);
  // Scraps shorter than `short` (a breath, "ừ") go with the neighbour they are closer to.
  for (let i = 0; i < runs.length && runs.length > 1; ) {
    const [a, b] = runs[i]!;
    if ((b - a) * STEP_S >= short) {
      i++;
      continue;
    }
    const before = i ? a - runs[i - 1]![1] : Infinity;
    const after = i + 1 < runs.length ? runs[i + 1]![0] - b : Infinity;
    if (Math.min(before, after) * STEP_S > 1.5) i++; // on its own: "Vâng."
    else if (before <= after) runs.splice(i - 1, 2, [runs[i - 1]![0], b]);
    else runs.splice(i, 2, [a, runs[i + 1]![1]]);
  }
  const pad = Math.round(air / STEP_S);
  return runs.map(([a, b], i) => {
    const lo = Math.max(i ? Math.ceil((runs[i - 1]![1] + a) / 2) : 0, a - pad);
    const hi = Math.min(i + 1 < runs.length ? Math.ceil((b + runs[i + 1]![0]) / 2) : l.length, b + pad);
    return [lo * n, Math.min(pcm.length, hi * n)];
  });
}
