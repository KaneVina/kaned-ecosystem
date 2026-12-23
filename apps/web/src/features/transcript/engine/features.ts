/**
 * Turns 16 kHz mono sound into the spectrogram each speech model was trained on. Pure maths, no DOM.
 *  - kaldiFbank: 80 log-mel bins the way Kaldi computes them (the Vietnamese model).
 *  - whisperMel: 80 log-mel bins the way Whisper computes them, always 30 seconds long.
 */
export const RATE = 16_000;
const HOP = 160;
const WIN = 400;
const BINS = 80;

/** In-place radix-2 FFT of a fixed power-of-two size. */
class Fft {
  private cos: Float64Array;
  private sin: Float64Array;
  constructor(readonly n: number) {
    this.cos = new Float64Array(n / 2);
    this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / n);
      this.sin[i] = -Math.sin((2 * Math.PI * i) / n);
    }
  }
  run(re: Float64Array, im: Float64Array) {
    const n = this.n;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        const a = re[i]!;
        re[i] = re[j]!;
        re[j] = a;
        const b = im[i]!;
        im[i] = im[j]!;
        im[j] = b;
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1;
      const step = n / len;
      for (let i = 0; i < n; i += len) {
        for (let k = 0; k < half; k++) {
          const c = this.cos[k * step]!;
          const s = this.sin[k * step]!;
          const xr = re[i + k + half]!;
          const xi = im[i + k + half]!;
          const tr = xr * c - xi * s;
          const ti = xr * s + xi * c;
          re[i + k + half] = re[i + k]! - tr;
          im[i + k + half] = im[i + k]! - ti;
          re[i + k] = re[i + k]! + tr;
          im[i + k] = im[i + k]! + ti;
        }
      }
    }
  }
}

interface Bank {
  from: number;
  weights: Float64Array;
}

/** Triangular filters over `count` bins `hzPerBin` apart, evenly spaced on `mel` between two frequencies. */
function banks(count: number, hzPerBin: number, lowHz: number, highHz: number, mel: (hz: number) => number, weigh: (hz: number, l: number, c: number, r: number) => number): Bank[] {
  const lo = mel(lowHz);
  const step = (mel(highHz) - lo) / (BINS + 1);
  return Array.from({ length: BINS }, (_, b) => {
    const [l, c, r] = [lo + b * step, lo + (b + 1) * step, lo + (b + 2) * step];
    const w: number[] = [];
    let from = 0;
    for (let i = 0; i < count; i++) {
      const v = weigh(i * hzPerBin, l, c, r);
      if (v > 0) {
        if (!w.length) from = i;
        w.push(v);
      }
    }
    return { from, weights: Float64Array.from(w) };
  });
}

const kaldiMel = (hz: number) => 1127 * Math.log(1 + hz / 700);
let kaldi: { fft: Fft; window: Float64Array; banks: Bank[] } | null = null;

/** [frames × 80] log-mel energies: 25 ms Povey windows every 10 ms, mirrored at both ends. */
export function kaldiFbank(pcm: Float32Array): { data: Float32Array; frames: number } {
  kaldi ??= {
    fft: new Fft(512),
    window: Float64Array.from({ length: WIN }, (_, i) => Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1)), 0.85)),
    banks: banks(256, RATE / 512, 20, RATE / 2 - 400, kaldiMel, (hz, l, c, r) => {
      const m = kaldiMel(hz);
      return m > l && m < r ? (m <= c ? (m - l) / (c - l) : (r - m) / (r - c)) : 0;
    }),
  };
  const { fft, window, banks: filters } = kaldi;
  const n = pcm.length;
  const frames = Math.floor((n + HOP / 2) / HOP);
  const data = new Float32Array(frames * BINS);
  const re = new Float64Array(512);
  const im = new Float64Array(512);
  for (let f = 0; f < frames; f++) {
    const start = f * HOP + HOP / 2 - WIN / 2;
    re.fill(0);
    im.fill(0);
    let sum = 0;
    for (let i = 0; i < WIN; i++) {
      let s = start + i;
      while (s < 0 || s >= n) s = s < 0 ? -s - 1 : 2 * n - 1 - s;
      re[i] = pcm[s]!;
      sum += re[i]!;
    }
    const mean = sum / WIN;
    for (let i = 0; i < WIN; i++) re[i] = re[i]! - mean;
    for (let i = WIN - 1; i > 0; i--) re[i] = (re[i]! - 0.97 * re[i - 1]!) * window[i]!;
    re[0] = re[0]! * 0.03 * window[0]!;
    fft.run(re, im);
    for (let b = 0; b < BINS; b++) {
      const { from, weights } = filters[b]!;
      let e = 0;
      for (let k = 0; k < weights.length; k++) e += weights[k]! * (re[from + k]! ** 2 + im[from + k]! ** 2);
      data[f * BINS + b] = Math.log(Math.max(e, 1.1920928955078125e-7));
    }
  }
  return { data, frames };
}

/** Slaney's mel scale: linear under 1 kHz, logarithmic above. */
const slaney = (hz: number) => (hz < 1000 ? (hz * 3) / 200 : 15 + (Math.log(hz / 1000) * 27) / Math.log(6.4));
const slaneyHz = (m: number) => (m < 15 ? (m * 200) / 3 : 1000 * Math.exp(((m - 15) * Math.log(6.4)) / 27));
let whisper: { window: Float64Array; banks: Bank[]; fft: Fft; cos: Float64Array; sin: Float64Array } | null = null;
export const WHISPER_FRAMES = 3000;

/**
 * [80 × 3000] log-mel for up to 30 seconds. Whisper's transform is 400 points long, not a power of two, so each
 * frame is split into 25 interleaved runs of 16 (done with the FFT) that are then combined.
 */
export function whisperMel(pcm: Float32Array): Float32Array {
  whisper ??= {
    window: Float64Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WIN)),
    banks: banks(201, RATE / WIN, 0, RATE / 2, slaney, (hz, l, c, r) => {
      const [lh, ch, rh] = [slaneyHz(l), slaneyHz(c), slaneyHz(r)];
      return Math.max(0, Math.min((hz - lh) / (ch - lh), (rh - hz) / (rh - ch))) * (2 / (rh - lh));
    }),
    fft: new Fft(16),
    cos: Float64Array.from({ length: WIN }, (_, i) => Math.cos((2 * Math.PI * i) / WIN)),
    sin: Float64Array.from({ length: WIN }, (_, i) => -Math.sin((2 * Math.PI * i) / WIN)),
  };
  const { window, banks: filters, fft, cos, sin } = whisper;
  const total = WHISPER_FRAMES * HOP;
  const n = Math.min(pcm.length, total);
  const out = new Float32Array(BINS * WHISPER_FRAMES);
  const re = Array.from({ length: 25 }, () => new Float64Array(16));
  const im = Array.from({ length: 25 }, () => new Float64Array(16));
  const power = new Float64Array(201);
  const used = Math.min(WHISPER_FRAMES, Math.ceil((n + WIN / 2) / HOP));
  let max = -10;
  for (let f = 0; f < WHISPER_FRAMES; f++) {
    if (f < used) {
      const start = f * HOP - WIN / 2;
      for (let i = 0; i < WIN; i++) {
        let s = start + i;
        if (s < 0) s = -s;
        re[i % 25]![(i / 25) | 0] = s < n ? pcm[s]! * window[i]! : 0;
      }
      for (let r = 0; r < 25; r++) {
        im[r]!.fill(0);
        fft.run(re[r]!, im[r]!);
      }
      for (let k = 0; k <= 200; k++) {
        let a = 0;
        let b = 0;
        const q = k % 16;
        for (let r = 0; r < 25; r++) {
          const t = (r * k) % WIN;
          const [xr, xi, c, s] = [re[r]![q]!, im[r]![q]!, cos[t]!, sin[t]!];
          a += xr * c - xi * s;
          b += xr * s + xi * c;
        }
        power[k] = a * a + b * b;
      }
    }
    for (let m = 0; m < BINS; m++) {
      let e = 0;
      if (f < used) {
        const { from, weights } = filters[m]!;
        for (let k = 0; k < weights.length; k++) e += weights[k]! * power[from + k]!;
      }
      const v = Math.log10(Math.max(e, 1e-10));
      out[m * WHISPER_FRAMES + f] = v;
      if (v > max) max = v;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i]!, max - 8) + 4) / 4;
  return out;
}
