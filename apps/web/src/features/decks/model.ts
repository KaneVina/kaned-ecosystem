import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  canShuffleOptions,
  emptyDeckProgress,
  foldVi,
  matchesTermFilter,
  memoryOf,
  memoryStatus,
  OPTION_LETTERS,
  review,
  splitAskedTags,
  urgency,
  type AskedTag,
  type Grade,
  type MemoryRecord,
  type DeckChapter,
  type DeckDetailDto,
  type DeckProgress,
  type DeckQuestion,
  type DeckTip,
  type DeckPaper,
  type TermFilter,
  chapterTag as chapterTagOf,
  isWritten,
  PE_FONT_DEFAULT,
  clampPeFont,
  mergeDeckProgress,
} from '@kaned/shared';
import { deckKeys, saveDeckProgress, saveDeckProgressOnExit } from './api';
import { deckProgress } from '@/features/offline/decks';
import { offline } from '@/features/offline/offline';
import { exactPattern } from '@/lib/exactSearch';

export const LET = OPTION_LETTERS;
export type Scope = 'all' | 'new' | 'bad' | 'mk';
export type Status = 'new' | 'ok' | 'bad';
export type Order = 'seq' | 'rand' | 'freq';

/** A question plus what its leading `[SU26_B5]` tags say: the terms it was asked in, and how often. */
export interface StudyQuestion extends DeckQuestion {
  seen: AskedTag[];
  /** Times asked = number of different term tags. */
  freq: number;
  /** Rank of the newest term it was asked in (0 = never). */
  latest: number;
  /** A PE question answered in writing and checked against the model answer. */
  written: boolean;
}

/** A PE paper with its term tags taken off the statement. */
export interface StudyPaper extends DeckPaper {
  seen: AskedTag[];
}

/** Which exam terms and how often: a second cut over the questions, on top of chapter and scope. */
export interface Slice {
  term: TermFilter | null;
  /** Asked at least this many times (0 = no limit). */
  min: number;
  /** Keyword the question must contain; `cs` match case, `ww` whole word only. */
  kw?: string;
  cs?: boolean;
  ww?: boolean;
  /** Where the keyword is looked for: the whole question (default), the question text, or the right answers. */
  kwIn?: 'all' | 'q' | 'a';
  /** Only two-choice questions (True/False, Yes/No); 'T', 'F', 'Y' or 'N' also by their right answer. */
  tf?: TwoChoice;
  /** Only questions with two or more right answers. */
  multi?: boolean;
}

/** The two-choice filter: any such question, or those whose right answer is True, False, Yes or No. */
export type TwoChoice = 'any' | 'T' | 'F' | 'Y' | 'N';
const tfWord = (s: string) => {
  const w = s.trim().replace(/[.:!]+$/, '').toLowerCase();
  if (w === 'true' || w === 'đúng') return 'T';
  if (w === 'false' || w === 'sai') return 'F';
  if (w === 'yes' || w === 'có') return 'Y';
  if (w === 'no' || w === 'không') return 'N';
  return null;
};
/**
 * A two-choice question by structure: exactly two options that are True and False (Đúng/Sai) or Yes and No
 * (Có/Không), and one right answer. Returns that answer, else null.
 */
export function tfOf(q: Pick<DeckQuestion, 'text' | 'options' | 'answers'>): Exclude<TwoChoice, 'any'> | null {
  if (q.options.length !== 2 || q.answers.length !== 1) return null;
  const words = q.options.map(tfWord);
  const pair = (words.includes('T') && words.includes('F')) || (words.includes('Y') && words.includes('N'));
  if (!pair) return null;
  return words[q.answers[0]];
}
export const tfMatch = (q: Pick<DeckQuestion, 'text' | 'options' | 'answers'>, tf: Slice['tf']) => {
  if (!tf) return true;
  const v = tfOf(q);
  return tf === 'any' ? v != null : v === tf;
};
/** Questions that need two or more right answers (counted from the parsed answer list, never from the text). */
export const isMultiAnswer = (q: Pick<DeckQuestion, 'answers'>) => new Set(q.answers).size >= 2;
export const NO_SLICE: Slice = { term: null, min: 0 };
export const sliceActive = (s: Slice) => Boolean(s.term) || s.min > 1 || Boolean(s.kw?.trim()) || Boolean(s.tf) || Boolean(s.multi);

/** Which questions (by index) contain the slice's keyword; null when there is none. */
function keywordHits(m: DeckModel, s: Slice): ((i: number) => boolean) | null {
  const kw = s.kw?.trim();
  if (!kw) return null;
  const part = (i: number) => {
    const q = m.Q[i];
    return s.kwIn === 'q' ? q.text : q.answers.map((a) => q.options[a]).join('\n');
  };
  const doc = (i: number, fold: boolean) => (!s.kwIn || s.kwIn === 'all' ? (fold ? m.search[i] : m.raw[i]) : fold ? foldVi(part(i)) : part(i));
  if (s.cs || s.ww) {
    const re = exactPattern(kw, Boolean(s.cs), Boolean(s.ww));
    if (!re) return null;
    return (i) => ((re.lastIndex = 0), re.test(doc(i, false)));
  }
  const terms = searchTerms(kw);
  return (i) => matchScore(doc(i, true), terms) === 1;
}

export const shuffle = <T,>(a: T[]) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
export const sameSet = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));
export const makePerm = (q: DeckQuestion, on: boolean) => {
  const p = q.options.map((_, i) => i);
  return on && canShuffleOptions(q) ? shuffle(p) : p;
};
export const qLabel = (q: DeckQuestion) => `Câu ${q.id}`;

export const clock = (ms: number) => {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
};
export const fmtScore = (s: number) => (Math.round(s * 100) / 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
export const grade10 = (s: number): [string, 'good' | 'low'] =>
  s >= 9 ? ['Xuất sắc', 'good'] : s >= 8 ? ['Giỏi', 'good'] : s >= 6.5 ? ['Khá', 'good'] : s >= 5 ? ['Đạt', 'good'] : ['Cần ôn thêm', 'low'];

/* ─────────────────────────────── settings ─────────────────────────────── */

export interface StudySettings {
  /** Show memory tips after an answer. Answer warnings always show. */
  tips: boolean;
  /** Show look-alike questions. */
  sim: boolean;
  /** Shuffle A, B, C, D (questions with "all of the above" keep their order). */
  shuf: boolean;
  /** Go to the next question after a right answer. */
  auto: boolean;
  /** Seconds to wait before moving on after a right answer. */
  autoDelay: number;
  /** Also move on after a wrong answer. */
  autoBad: boolean;
  /** Seconds to wait after a wrong answer, time to read the right one. */
  autoBadDelay: number;
  sound: boolean;
  /**
   * Spaced repetition: after a right answer the learner says how sure they
   * were, and questions come back for review on a schedule.
   */
  srs: boolean;
  /** Practice screen: the original layout, or the compact one. */
  look: 'classic' | 'minimal';
  /** Let the learner retry a wrong answer before the right one is shown (practice only). */
  retry: boolean;
  /** Hold "Câu trước" / "Câu tiếp" for 2 seconds to move exactly one question. */
  holdNav: boolean;
  /** Focus mode for practice: a dark stage around the card, lit by the card's own colours. */
  focus: boolean;
  /** Flip cards: turn the card over by itself after `autoFlipDelay` seconds. */
  autoFlip: boolean;
  autoFlipDelay: number;
  /** PE written questions split the screen like the EOS exam room. */
  eos: boolean;
  /** Flip cards: the side that faces up first, question ('q') or answer ('a'). */
  flipFront: 'q' | 'a';
  /** Volume of every sound, 0–1. */
  soundVolume: number;
  /** PE answer box font size in px (12–28). */
  peFontSize: number;
  sndOk: boolean;
  sndBad: boolean;
  sndFlip: boolean;
  sndMark: boolean;
  sndKey: boolean;
  sndFinish: boolean;
  sndCert: boolean;
}

const SETTINGS_KEY = 'kaned.decks.settings';
export const DEFAULT_SETTINGS: StudySettings = { tips: true, sim: true, shuf: false, auto: false, sound: false, srs: true, look: 'minimal', autoDelay: 3, autoBad: false, autoBadDelay: 6, retry: false, holdNav: true, focus: false, autoFlip: false, autoFlipDelay: 5, eos: false, flipFront: 'q', soundVolume: 0.7, peFontSize: PE_FONT_DEFAULT, sndOk: true, sndBad: true, sndFlip: true, sndMark: true, sndKey: false, sndFinish: true, sndCert: true };

/** Settings merged over the defaults, so keys missing from older saved data get their default. */
export function withDefaults(saved: Partial<StudySettings> | null | undefined): StudySettings {
  const out = { ...DEFAULT_SETTINGS };
  for (const k of Object.keys(DEFAULT_SETTINGS) as Array<keyof StudySettings>) {
    const v = saved?.[k];
    if (v !== undefined && typeof v === typeof DEFAULT_SETTINGS[k]) (out as Record<string, unknown>)[k] = v;
  }
  out.peFontSize = clampPeFont(out.peFontSize);
  return out;
}

/**
 * Saved settings merged over the defaults. Delays saved before the defaults
 * changed (no `delays` mark) move to the new defaults once.
 */
function loadSaved(): { settings: StudySettings; at: number } {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<StudySettings> & { delays?: number; at?: number };
    if (saved.delays !== 2) {
      delete saved.autoDelay;
      delete saved.autoBadDelay;
    }
    return { settings: withDefaults(saved), at: typeof saved.at === 'number' ? saved.at : Object.keys(saved).length ? 1 : 0 };
  } catch {
    return { settings: DEFAULT_SETTINGS, at: 0 };
  }
}

/* The settings live in one small store: every screen reads the same copy, and the account sync (settingsSync.ts) can replace it. */
let store: { settings: StudySettings; at: number } | null = null;
const listeners = new Set<() => void>();
let onLocalChange: ((settings: StudySettings, at: number) => void) | null = null;
const current = () => (store ??= loadSaved());
const writeLocal = (settings: StudySettings, at: number) => {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...settings, delays: 2, at }));
  } catch {
    /* private mode: settings last for this visit */
  }
};

/** The saved settings, read once (for pages outside a deck). */
export function readStudySettings(): StudySettings {
  return current().settings;
}
export const srsOn = () => readStudySettings().srs;
/** When the settings were last changed on this device (ms since epoch), 0 if never. */
export const studySettingsAt = () => current().at;

/** Replaces all settings at once. A change made here is sent to the account; one that comes from it (`fromServer`) is not. */
export function setStudySettings(next: StudySettings, opts: { at?: number; fromServer?: boolean } = {}) {
  const at = opts.at ?? Date.now();
  store = { settings: next, at };
  writeLocal(next, at);
  listeners.forEach((l) => l());
  if (!opts.fromServer) onLocalChange?.(next, at);
}
/** The account sync listens here for changes made on this device. */
export function onStudySettingsChange(fn: ((settings: StudySettings, at: number) => void) | null) {
  onLocalChange = fn;
}

export function useStudySettings() {
  const settings = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current().settings,
  );
  const set = useCallback(<K extends keyof StudySettings>(k: K, v: StudySettings[K]) => {
    const cur = current().settings;
    if (cur[k] === v) return;
    setStudySettings({ ...cur, [k]: v });
  }, []);
  return [settings, set] as const;
}

/* ─────────────────────────────── sounds ─────────────────────────────── */

/** Every sound is made with WebAudio: no audio files. */
export type SoundKind = 'ok' | 'bad' | 'flip' | 'mark' | 'key' | 'finish' | 'cert';
export const SOUND_KEYS: Record<SoundKind, 'sndOk' | 'sndBad' | 'sndFlip' | 'sndMark' | 'sndKey' | 'sndFinish' | 'sndCert'> = {
  ok: 'sndOk',
  bad: 'sndBad',
  flip: 'sndFlip',
  mark: 'sndMark',
  key: 'sndKey',
  finish: 'sndFinish',
  cert: 'sndCert',
};
/** Which sound wins when two would overlap: certificate > finish > the rest. */
const PRIORITY: Record<SoundKind, number> = { cert: 3, finish: 2, ok: 1, bad: 1, flip: 1, mark: 1, key: 0 };

let audio: AudioContext | null = null;
/** The sound now playing: a newer sound of equal or higher priority stops it first, a lower one is skipped. */
let playing: { kind: SoundKind; until: number; out: GainNode } | null = null;
let lastKey = 0;
let pendingFinish = 0;
let interacted = false;
if (typeof window !== 'undefined') {
  const mark = () => {
    interacted = true;
  };
  window.addEventListener('pointerdown', mark, { once: true, capture: true });
  window.addEventListener('keydown', mark, { once: true, capture: true });
}
/** Browsers block sound before the first click or key press; so do we, so nothing ever plays on page load. */
const mayPlay = () => interacted || Boolean((navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive);

type Note = { f: number; at: number; len: number; type?: OscillatorType; vol?: number; to?: number };
const SHAPES: Record<SoundKind, () => Note[] | 'noise'> = {
  ok: () => [
    { f: 660, at: 0, len: 0.2, type: 'sine' },
    { f: 990, at: 0.09, len: 0.2, type: 'sine' },
  ],
  bad: () => [
    { f: 300, at: 0, len: 0.2, type: 'triangle' },
    { f: 220, at: 0.09, len: 0.22, type: 'triangle' },
  ],
  flip: () => 'noise',
  mark: () => [{ f: 1800, at: 0, len: 0.04, type: 'square', vol: 0.05 }],
  key: () => 'noise', // drawn by keystroke(): layered noise and a low thock, never a beep
  finish: () => [
    { f: 523.25, at: 0, len: 0.16 },
    { f: 659.25, at: 0.11, len: 0.16 },
    { f: 783.99, at: 0.22, len: 0.16 },
    { f: 1046.5, at: 0.33, len: 0.42 },
  ],
  cert: () => [
    { f: 392, at: 0, len: 0.2, type: 'triangle' },
    { f: 523.25, at: 0.14, len: 0.2, type: 'triangle' },
    { f: 659.25, at: 0.28, len: 0.2, type: 'triangle' },
    { f: 783.99, at: 0.42, len: 0.5, type: 'triangle' },
    { f: 1046.5, at: 0.42, len: 0.7, vol: 0.08 },
    { f: 1318.5, at: 0.56, len: 0.75, vol: 0.06 },
    { f: 1568, at: 0.7, len: 0.9, vol: 0.05 },
  ],
};

/** Which key was pressed, for the keyboard sound: Space and Enter sound deeper, Backspace lighter. */
export type KeyVariant = 'letter' | 'space' | 'enter' | 'back';
export const keyVariantOf = (key: string): KeyVariant =>
  key === ' ' ? 'space' : key === 'Enter' ? 'enter' : key === 'Backspace' || key === 'Delete' ? 'back' : 'letter';

/** One second of white noise, built once and reused by every keystroke. */
let noiseBuf: AudioBuffer | null = null;
function noise(ctx: AudioContext) {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

const KEY_TONE: Record<KeyVariant, { thock: number; len: number; click: number; gain: number }> = {
  letter: { thock: 185, len: 0.05, click: 4000, gain: 1 },
  space: { thock: 128, len: 0.07, click: 3200, gain: 1.1 },
  enter: { thock: 140, len: 0.065, click: 3400, gain: 1.08 },
  back: { thock: 215, len: 0.042, click: 4600, gain: 0.85 },
};

/**
 * A mechanical (linear, "thocky") keystroke: a short band-passed click, a low sine thock with a fast pitch drop and
 * a low-passed noise body, then a faint bottom-out tick. Pitch ±4% and gain ±10% per press so typing never sounds
 * looped. Every node is disconnected when its sound ends. Returns its length in seconds.
 */
function keystroke(ctx: AudioContext, out: AudioNode, t0: number, variant: KeyVariant) {
  const k = KEY_TONE[variant];
  const p = 1 + (Math.random() * 2 - 1) * 0.04;
  const v = k.gain * (1 + (Math.random() * 2 - 1) * 0.1);
  const nodes: AudioNode[] = [];
  const burst = (at: number, len: number, type: BiquadFilterType, f: number, q: number, peak: number) => {
    const src = ctx.createBufferSource();
    src.buffer = noise(ctx);
    const flt = ctx.createBiquadFilter();
    flt.type = type;
    flt.frequency.value = f * p;
    flt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0 + at);
    g.gain.exponentialRampToValueAtTime(peak * v, t0 + at + 0.0015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
    src.connect(flt).connect(g).connect(out);
    src.start(t0 + at, Math.random() * 0.8);
    src.stop(t0 + at + len + 0.01);
    nodes.push(src, flt, g);
  };
  // Click: ~12 ms of noise around 3-5 kHz.
  burst(0, 0.012, 'bandpass', k.click, 1.4, 0.05);
  // Thock: low sine with a fast pitch drop, plus a short low-passed noise body.
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(k.thock * 1.6 * p, t0);
  o.frequency.exponentialRampToValueAtTime(k.thock * p, t0 + 0.012);
  const og = ctx.createGain();
  og.gain.setValueAtTime(0.0001, t0);
  og.gain.exponentialRampToValueAtTime(0.09 * v, t0 + 0.003);
  og.gain.exponentialRampToValueAtTime(0.0001, t0 + k.len);
  o.connect(og).connect(out);
  o.start(t0);
  o.stop(t0 + k.len + 0.01);
  nodes.push(o, og);
  burst(0.001, k.len * 0.6, 'lowpass', 700, 0.7, 0.06);
  // Bottom-out tick.
  burst(0.018, 0.006, 'highpass', 6000, 0.7, 0.012);
  // Space bar: a faint stabiliser rattle.
  if (variant === 'space') burst(0.03, 0.02, 'bandpass', 2200, 3, 0.012);
  const len = Math.max(k.len, 0.05) + 0.02;
  o.onended = () => window.setTimeout(() => nodes.forEach((n) => n.disconnect()), 80);
  return len;
}

/** Keys play on their own short-lived bus, so fast typing overlaps instead of cutting earlier keys. */
function renderKey(volume: number, variant: KeyVariant) {
  audio ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  if (audio.state === 'suspended') void audio.resume();
  const ctx = audio;
  const out = ctx.createGain();
  out.gain.value = Math.max(0, Math.min(1, volume));
  out.connect(ctx.destination);
  const len = keystroke(ctx, out, ctx.currentTime + 0.005, variant);
  window.setTimeout(() => out.disconnect(), (len + 0.2) * 1000);
}

function render(kind: SoundKind, volume: number) {
  audio ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  if (audio.state === 'suspended') void audio.resume();
  const ctx = audio;
  const t0 = ctx.currentTime + 0.01;
  const out = ctx.createGain();
  out.gain.value = Math.max(0, Math.min(1, volume));
  out.connect(ctx.destination);
  const shape = SHAPES[kind]();
  let end = 0;
  if (shape === 'noise') {
    // A soft swoosh: band-passed noise sweeping upwards.
    const len = 0.22;
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(500, t0);
    bp.frequency.exponentialRampToValueAtTime(2600, t0 + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
    src.connect(bp).connect(g).connect(out);
    src.start(t0);
    src.stop(t0 + len + 0.02);
    end = len;
  } else {
    for (const n of shape) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = n.type ?? 'sine';
      o.frequency.setValueAtTime(n.f, t0 + n.at);
      const peak = n.vol ?? 0.14;
      g.gain.setValueAtTime(0.0001, t0 + n.at);
      g.gain.exponentialRampToValueAtTime(peak, t0 + n.at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.len);
      o.connect(g).connect(out);
      o.start(t0 + n.at);
      o.stop(t0 + n.at + n.len + 0.02);
      end = Math.max(end, n.at + n.len);
    }
  }
  return { out, end: performance.now() + (end + 0.05) * 1000 };
}

/**
 * Plays one of the study sounds if the master switch and that sound are on (`force` skips both, for "Nghe thử").
 * Never before the first user interaction, never two at once: a sound of lower priority than the one playing is
 * dropped, an equal or higher one cuts it short. "Finish" waits a moment so a certificate earned with it wins alone.
 */
export function sfx(kind: SoundKind, opts: { force?: boolean; variant?: KeyVariant } = {}) {
  try {
    if (typeof window === 'undefined' || !mayPlay()) return;
    const st = readStudySettings();
    if (!opts.force && (!st.sound || !st[SOUND_KEYS[kind]])) return;
    const now = performance.now();
    if (kind === 'key') {
      // Polyphonic and lowest priority: skipped while another sound plays, never cuts an earlier key.
      if (now - lastKey < 20) return;
      if ((playing && playing.until > now) || pendingFinish) return;
      lastKey = now;
      renderKey(st.soundVolume ?? 0.7, opts.variant ?? 'letter');
      return;
    }
    if (kind === 'cert' && pendingFinish) {
      window.clearTimeout(pendingFinish);
      pendingFinish = 0;
    }
    if (kind === 'finish' && !opts.force) {
      window.clearTimeout(pendingFinish);
      pendingFinish = window.setTimeout(() => {
        pendingFinish = 0;
        sfx('finish', { force: true });
      }, 650);
      return;
    }
    if (playing && playing.until > now) {
      if (PRIORITY[kind] < PRIORITY[playing.kind]) return;
      const old = playing.out;
      try {
        old.gain.setTargetAtTime(0, audio!.currentTime, 0.015);
        window.setTimeout(() => old.disconnect(), 120);
      } catch {
        /* already gone */
      }
    }
    if (pendingFinish && PRIORITY[kind] < PRIORITY.finish) return;
    const r = render(kind, st.soundVolume ?? 0.7);
    playing = { kind, until: r.end, out: r.out };
  } catch {
    /* no audio: silence is fine */
  }
}

/** "Nghe thử" for the keyboard: a short burst of about five keystrokes with uneven timing. */
export function tryKeys() {
  const seq: [number, KeyVariant][] = [[0, 'letter'], [95, 'letter'], [170, 'letter'], [300, 'space'], [390, 'letter'], [520, 'enter']];
  for (const [at, variant] of seq) window.setTimeout(() => sfx('key', { force: true, variant }), at + Math.random() * 25);
}

/** Right or wrong answer (kept for existing callers). */
export function beep(ok: boolean) {
  sfx(ok ? 'ok' : 'bad');
}

/* ─────────────────────────────── progress ─────────────────────────────── */

export interface Counts {
  all: number;
  ok: number;
  bad: number;
  mk: number;
  nw: number;
  seen: number;
}

/**
 * The learner's progress in one deck. Every change is kept in the page at
 * once and sent to Kaned a moment later, and again when the page is hidden
 * or closed, so nothing is lost and the next device sees the same thing.
 */
export function useDeckProgress(deck: DeckDetailDto) {
  const client = useQueryClient();
  const [state, setState] = useState<DeckProgress>(() => deck.state ?? emptyDeckProgress());
  const latest = useRef(state);
  const dirty = useRef(false);
  const timer = useRef<number>();
  /** Saves go one after another, so the last one made is always the last one the server receives (e.g. a reset followed by an undo). */
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  /** A save did not reach the server: another device may have saved since, so the next one joins the two versions. */
  const behind = useRef(!offline.reachable() || deckProgress.isUnsent(deck.id));
  /** The last version the server and this page agreed on; `latest` is always joined against this one. */
  const base = useRef(deckProgress.baseOf(deck.id, deck.state));
  const gone = useRef(false);

  const flush = useCallback(
    (onExit = false) => {
      window.clearTimeout(timer.current);
      if (!dirty.current) return;
      const snapshot = latest.current;
      client.setQueryData<DeckDetailDto>(deckKeys.one(deck.id), (old) => (old ? { ...old, state: snapshot } : old));
      if (!navigator.onLine || (onExit && behind.current && offline.vault())) {
        // Kept on this device (deckProgress.keep) until there is a server to join it with.
        behind.current = true;
        deckProgress.failed(deck.id);
        return;
      }
      dirty.current = false;
      if (onExit) return saveDeckProgressOnExit(deck.id, snapshot);
      saving.current = saving.current.then(async () => {
        try {
          if (behind.current) {
            const mine = latest.current;
            const together = await deckProgress.join(deck.id, base.current, mine);
            behind.current = false;
            base.current = together;
            // Answers given while waiting for the server go on top.
            const now = latest.current === mine ? together : mergeDeckProgress(mine, latest.current, together);
            latest.current = now;
            setState(now);
            client.setQueryData<DeckDetailDto>(deckKeys.one(deck.id), (old) => (old ? { ...old, state: now } : old));
            deckProgress.sent(deck.id, together, now);
            if (now !== together && !gone.current) {
              dirty.current = true;
              timer.current = window.setTimeout(() => flush(), 1500);
            }
          } else {
            await saveDeckProgress(deck.id, snapshot);
            base.current = snapshot;
            deckProgress.sent(deck.id, snapshot, latest.current);
          }
          void client.invalidateQueries({ queryKey: ['decks', 'list'] });
        } catch (e) {
          dirty.current = true;
          const status = (e as { status?: number }).status ?? 0;
          if (status && status < 500) return;
          behind.current = true;
          deckProgress.failed(deck.id);
          window.clearTimeout(timer.current);
          // After leaving the deck, syncDecks() sends what was kept.
          if (!gone.current) timer.current = window.setTimeout(() => flush(), 30_000);
        }
      });
    },
    [client, deck.id],
  );

  const update = useCallback(
    (fn: (s: DeckProgress) => DeckProgress) => {
      const next = fn(latest.current);
      if (next === latest.current) return;
      latest.current = next;
      setState(next);
      dirty.current = true;
      deckProgress.keep(deck.id, base.current, next);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => flush(), 1500);
    },
    [flush, deck.id],
  );

  useEffect(() => {
    gone.current = false;
    const close = deckProgress.open(deck.id, () => latest.current);
    return () => {
      gone.current = true;
      close();
    };
  }, [deck.id]);

  useEffect(() => {
    const hide = () => document.visibilityState === 'hidden' && flush(true);
    const exit = () => flush(true);
    const back = () => {
      if (!behind.current) return;
      dirty.current = true;
      flush();
    };
    // However short the gap, another device may have saved in it.
    const lost = () => {
      behind.current = true;
      deckProgress.failed(deck.id);
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', exit);
    window.addEventListener('offline', lost);
    window.addEventListener('online', back);
    // Opened with answers still waiting from before.
    if (navigator.onLine && offline.reachable()) back();
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', exit);
      window.removeEventListener('offline', lost);
      window.removeEventListener('online', back);
      flush();
    };
  }, [flush, deck.id]);

  /**
   * Records an answer. `grade` is how sure the learner was (3 sure, 2 unsure,
   * 1 guessed); a wrong answer is always 1. Pass `base`, the record from
   * before this answer, to change the grade of an answer already recorded.
   */
  const record = useCallback(
    (id: string, ok: boolean, o: { grade?: Grade; streak?: boolean; base?: MemoryRecord | null } = {}) =>
      update((s) => {
        const again = o.base !== undefined;
        const prev = again ? (o.base ?? undefined) : s.st[id];
        let run = s.streak;
        let best = s.best;
        if (o.streak !== false && !again) {
          run = ok ? run + 1 : 0;
          best = Math.max(best, run);
        }
        const at = again ? (s.st[id]?.t ?? Date.now()) : Date.now();
        return { ...s, streak: run, best, st: { ...s.st, [id]: review(prev, ok, o.grade ?? 3, at) } };
      }),
    [update],
  );

  const toggleMark = useCallback(
    (id: string) => {
      const on = !latest.current.mk[id];
      sfx('mark');
      update((s) => {
        const mk = { ...s.mk };
        if (on) mk[id] = 1;
        else delete mk[id];
        return { ...s, mk };
      });
      return on;
    },
    [update],
  );

  const toggleTip = useCallback(
    (n: number) => {
      const key = String(n);
      const on = !latest.current.tl?.[key];
      update((s) => {
        const tl = { ...(s.tl ?? {}) };
        if (on) tl[key] = 1;
        else delete tl[key];
        return { ...s, tl };
      });
      return on;
    },
    [update],
  );

  const addExam = useCallback(
    (x: DeckProgress['exams'][number]) => update((s) => ({ ...s, exams: [x, ...s.exams].slice(0, 30) })),
    [update],
  );

  const setResume = useCallback(
    (pr: DeckProgress['pr']) => update((s) => (s.pr?.id === pr?.id && s.pr?.ch === pr?.ch ? s : { ...s, pr })),
    [update],
  );

  const reset = useCallback(() => update(() => emptyDeckProgress()), [update]);
  /** Puts back a state taken earlier (undo of a reset); it is saved like any other change. */
  const restore = useCallback((snapshot: DeckProgress) => update(() => snapshot), [update]);

  return useMemo(() => ({ state, record, toggleMark, toggleTip, addExam, setResume, reset, restore }), [state, record, toggleMark, toggleTip, addExam, setResume, reset, restore]);
}

/* ─────────────────────────────── the deck ─────────────────────────────── */

export interface DeckModel {
  Q: StudyQuestion[];
  QI: Map<string, StudyQuestion>;
  /** Exams (FA26_B10…) the deck's questions were asked in, newest first, with how many questions each has. */
  terms: Array<{ code: string; rank: number; block: number; count: number }>;
  /** Most times any one question was asked; 0 when the deck has no term tags. */
  maxFreq: number;
  tips: Map<number, DeckTip>;
  /** Questions each tip is used by, in deck order. */
  tipQuestions: Map<number, string[]>;
  /** Questions with an answer warning, for the tips page. */
  warnings: DeckQuestion[];
  chapters: DeckChapter[];
  chapterName: (n: number) => string;
  /** "PE" or "Chương 3", for a question's chapter number (empty for none). */
  chapterTag: (n: number) => string;
  /** PE papers and the questions asked about each, in deck order. */
  papers: Map<number, StudyPaper>;
  paperQuestions: Map<number, string[]>;
  base: number;
  search: string[];
  /** The same text with case and accents kept, for exact search. */
  raw: string[];
}

export function useDeckModel(deck: DeckDetailDto): DeckModel {
  return useMemo(() => {
    const { questions: raw, tips: T, chapters, papers: P = [] } = deck.content;
    const docOf = (q: StudyQuestion) =>
      `${q.id} ${q.text} ${q.options.join('\n')} ${q.note ?? ''} ${q.explain ?? ''} ${q.solution ?? ''} ${q.frame ?? ''} ${q.paper != null ? `de ${q.paper} ${papers.get(q.paper)?.title ?? ''}` : ''} ${q.seen.map((t) => t.label).join(' ')}`;
    const papers = new Map<number, StudyPaper>(
      P.map((p) => {
        const { tags, text } = splitAskedTags(p.body);
        return [p.n, { ...p, body: text, seen: tags }];
      }),
    );
    const Q: StudyQuestion[] = raw.map((q) => {
      const own = splitAskedTags(q.text);
      // A paper's terms belong to every question asked about it.
      const extra = q.paper != null ? (papers.get(q.paper)?.seen ?? []) : [];
      const byCode = new Map([...own.tags, ...extra].map((t) => [t.code, t]));
      const tags = [...byCode.values()].sort((a, b) => b.rank - a.rank || Number(b.retake) - Number(a.retake) || (b.block ?? 0) - (a.block ?? 0));
      return { ...q, text: own.text, seen: tags, freq: tags.length, latest: tags[0]?.rank ?? 0, written: isWritten(q) };
    });
    const paperQuestions = new Map<number, string[]>([...papers.keys()].map((n) => [n, []]));
    for (const q of Q) if (q.paper != null) paperQuestions.get(q.paper)?.push(q.id);
    const termCount = new Map<string, { code: string; rank: number; block: number; count: number }>();
    for (const q of Q) for (const t of q.seen) {
      const e = termCount.get(t.code) ?? { code: t.code, rank: t.rank, block: t.block ?? 0, count: 0 };
      e.count++;
      termCount.set(t.term, e);
    }
    const QI = new Map(Q.map((q) => [q.id, q]));
    const tips = new Map(T.map((t) => [t.n, t]));
    const tipQuestions = new Map<number, string[]>(T.map((t) => [t.n, []]));
    for (const q of Q) for (const n of q.tips) tipQuestions.get(n)?.push(q.id);
    const names = new Map(chapters.map((c) => [c.n, c.name]));
    const byN = new Map(chapters.map((c) => [c.n, c]));
    return {
      Q,
      QI,
      terms: [...termCount.values()].sort((a, b) => b.rank - a.rank || b.block - a.block),
      maxFreq: Q.reduce((n, q) => Math.max(n, q.freq), 0),
      tips,
      tipQuestions,
      warnings: Q.filter((q) => q.warning),
      chapters,
      chapterName: (n: number) => names.get(n) ?? '',
      chapterTag: (n: number) => (n ? chapterTagOf(byN.get(n), n) : ''),
      papers,
      paperQuestions,
      base: Q.filter((q) => !q.parent).length,
      search: Q.map((q) => foldVi(docOf(q))),
      raw: Q.map((q) => docOf(q)),
    };
  }, [deck.content]);
}

export function makeStatus(state: DeckProgress, srs: boolean, now = Date.now()) {
  const status = (id: string): Status => memoryStatus(state.st[id], srs, now);
  const marked = (id: string) => Boolean(state.mk[id]);
  return { status, marked };
}

export function countsOf(m: DeckModel, state: DeckProgress, srs: boolean, ch = 0): Counts {
  const { status, marked } = makeStatus(state, srs);
  const c: Counts = { all: 0, ok: 0, bad: 0, mk: 0, nw: 0, seen: 0 };
  for (const q of m.Q) {
    if (ch && q.chapter !== ch) continue;
    c.all++;
    const s = status(q.id);
    if (s === 'ok') c.ok++;
    else if (s === 'bad') c.bad++;
    else c.nw++;
    if (marked(q.id)) c.mk++;
  }
  c.seen = c.ok + c.bad;
  return c;
}

/** Questions for a session. With scheduling on, "Cần ôn" puts the closest to forgotten first. */
export function poolOf(m: DeckModel, state: DeckProgress, ch: number, scope: Scope, srs: boolean, slice: Slice = NO_SLICE, choiceOnly = false) {
  const now = Date.now();
  const { status, marked } = makeStatus(state, srs, now);
  const hit = keywordHits(m, slice);
  const ids = m.Q.filter(
    (q, i) =>
      (!hit || hit(i)) &&
      tfMatch(q, slice.tf) &&
      (!slice.multi || isMultiAnswer(q)) &&
      (!ch || q.chapter === ch) &&
      (!choiceOnly || !q.written) &&
      matchesTermFilter(q.seen, slice.term) &&
      q.freq >= slice.min &&
      (scope === 'all' || (scope === 'new' && status(q.id) === 'new') || (scope === 'bad' && status(q.id) === 'bad') || (scope === 'mk' && marked(q.id))),
  ).map((q) => q.id);
  if (srs && scope === 'bad') ids.sort((a, b) => urgency(state.st[a], now) - urgency(state.st[b], now));
  return ids;
}

/** Puts a session's questions in order: as listed, shuffled, or the most often asked (then the most recent) first. */
export function orderIds(m: DeckModel, ids: string[], order: Order) {
  if (order === 'rand') return shuffle(ids);
  if (order === 'freq') {
    const rank = new Map(ids.map((id, i) => [id, i]));
    ids.sort((a, b) => {
      const qa = m.QI.get(a)!;
      const qb = m.QI.get(b)!;
      return qb.freq - qa.freq || qb.latest - qa.latest || rank.get(a)! - rank.get(b)!;
    });
  }
  return ids;
}

/** Review dates coming up, for the overview. */
export function forecastOf(m: DeckModel, state: DeckProgress, now = Date.now()) {
  const DAY = 86_400_000;
  const days = Array.from({ length: 7 }, () => 0);
  for (const q of m.Q) {
    const r = state.st[q.id];
    if (!r || memoryStatus(r, true, now) !== 'ok') continue;
    const i = Math.floor((memoryOf(r).due - now) / DAY);
    if (i < 7) days[Math.max(0, i)]++;
  }
  return days;
}

/** "10 phút", "5 giờ", "3 ngày", "2 tháng". */
export function fmtWait(ms: number) {
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 60) return `${min} phút`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} giờ`;
  const d = Math.round(h / 24);
  if (d < 45) return `${d} ngày`;
  return `${Math.round(d / 30)} tháng`;
}

/** A deck summary's remembered and to-review counts under the learner's setting. */
export function summaryCounts(p: { ok: number; bad: number; srsOk?: number; srsBad?: number }, srs: boolean) {
  return srs && p.srsOk !== undefined ? { ok: p.srsOk, bad: p.srsBad ?? 0 } : { ok: p.ok, bad: p.bad };
}

export const CONFIDENCE: Array<{ g: Grade; label: string; key: string; tone: string }> = [
  { g: 3, label: 'Chắc', key: '1', tone: 'is-sure' },
  { g: 2, label: 'Phân vân', key: '2', tone: 'is-unsure' },
  { g: 1, label: 'Đoán', key: '3', tone: 'is-guess' },
];

/* ─────────────────────────────── sessions ─────────────────────────────── */

export interface Custom {
  ids: string[];
  label: string;
}

export interface PracticeSession {
  ch: number;
  scope: Scope;
  slice: Slice;
  order: Order;
  ids: string[];
  idx: number;
  perm: Record<string, number[]>;
  /** Per answered question: picks, right or not, how sure (when asked), and the record from before. */
  res: Record<string, { sel: number[]; ok: boolean; g?: Grade; base?: MemoryRecord | null; /** Answered after wrong tries ("Cho thử lại câu sai"): the first miss was already recorded. */ retried?: boolean }>;
  custom: Custom | null;
  finished: boolean;
}

export interface FlipSession {
  ch: number;
  scope: Scope;
  slice: Slice;
  order: Order;
  ids: string[];
  idx: number;
  know: string[];
  again: string[];
  perm: Record<string, number[]>;
  custom: Custom | null;
}

export interface ExamSession {
  phase: 'setup' | 'run' | 'result';
  n: number;
  min: number;
  ch: number;
  ids: string[];
  perm: Record<string, number[]>;
  ans: Record<string, number[]>;
  flag: Record<string, boolean>;
  idx: number;
  t0: number;
  end: number;
  res: { items: Array<{ id: string; sel: number[]; ok: boolean }>; okN: number; score: number; dur: number; fresh: boolean } | null;
  rf: 'all' | 'wrong' | 'right';
}

export const newExam = (): ExamSession => ({ phase: 'setup', n: 50, min: 60, ch: 0, ids: [], perm: {}, ans: {}, flag: {}, idx: 0, t0: 0, end: 0, res: null, rf: 'all' });

/* ─────────────────────────────── search ─────────────────────────────── */

/** Words that say nothing about which question is meant (English and Vietnamese, without accents). */
const STOP = new Set(
  ('a an the is are was were be been of to in on at for and or by with as it its this that these those what which who how why when where ' +
    'does do did can could should would will may might must has have had from into than then there their them they you your we our ' +
    'not no about per if so but i me my la gi cua va cac nhung mot cho trong voi thi ma nao ve o khi duoc bi')
    .split(' '),
);

/** Exam banks ask the same thing in different words. */
const SYNONYMS: string[][] = [
  ['mainly', 'primarily', 'primary', 'chiefly', 'mostly'],
  ['commonly', 'typically', 'usually', 'often', 'generally', 'common', 'typical'],
  ['purpose', 'role', 'goal', 'function', 'used for'],
  ['best', 'most suitable', 'most appropriate', 'recommended'],
  ['benefit', 'advantage'],
  ['screen', 'page', 'route'],
  ['store', 'save', 'persist'],
  ['retrieve', 'read', 'get', 'fetch', 'load'],
];
const SYN = new Map<string, string[]>();
for (const g of SYNONYMS) for (const w of g) SYN.set(w, g);

/** The words of a search that count: folded, without punctuation and filler words. */
export function searchTerms(q: string): string[] {
  const all = foldVi(q)
    .split(/[^a-z0-9_.@#+-]+/)
    .map((w) => w.replace(/^[.+-]+|[.+-]+$/g, ''))
    .filter(Boolean);
  const kept = all.filter((w) => w.length > 1 && !STOP.has(w));
  return kept.length ? kept : all;
}

/** Whether one search word appears in a question, allowing synonyms and word endings (represent ~ represents). */
function termIn(doc: string, t: string) {
  if (doc.includes(t)) return true;
  for (const s of SYN.get(t) ?? []) if (doc.includes(s)) return true;
  if (t.length >= 6) {
    const stem = t.replace(/(ing|ed|es|s|ly)$/, '');
    if (stem.length >= 5 && doc.includes(stem)) return true;
  }
  return false;
}

/** Search words plus their synonyms and stems, for marking matches. */
export function markTerms(terms: string[]) {
  const out = new Set<string>();
  for (const t of terms) {
    out.add(t);
    for (const x of SYN.get(t) ?? []) out.add(x);
    if (t.length >= 6) {
      const stem = t.replace(/(ing|ed|es|s|ly)$/, '');
      if (stem.length >= 5) out.add(stem);
    }
  }
  return [...out].sort((a, b) => b.length - a.length);
}

/** Share of search words found in a question, 0–1. */
export function matchScore(doc: string, terms: string[]) {
  if (!terms.length) return 1;
  let n = 0;
  for (const t of terms) if (termIn(doc, t)) n++;
  return n / terms.length;
}

/** Share of words a near match needs: lower when nothing matches every word. */
export const NEAR_MATCH = 0.6;
export const NEAR_MATCH_WITH_FULL = 0.75;

/** Search words, or one exact pattern when match case or whole word is on. */
export type Terms = string[] & { re?: RegExp };

/** Moved to lib/exactSearch (shared with the library and the subjects list); re-exported for Decks. */
export { exactPattern };

/** Terms that mark an exact pattern's matches. */
export function exactTerms(re: RegExp): Terms {
  return Object.assign([re.source], { re });
}

/** Splits text into plain and matched pieces, matching without accents. */
export function highlight(text: string, terms: Terms): Array<{ t: string; hit: boolean }> {
  if (!terms.length) return [{ t: text, hit: false }];
  if (terms.re) {
    const out: Array<{ t: string; hit: boolean }> = [];
    let last = 0;
    for (const x of text.matchAll(new RegExp(terms.re.source, terms.re.flags))) {
      if (!x[0]) continue;
      if (x.index > last) out.push({ t: text.slice(last, x.index), hit: false });
      out.push({ t: x[0], hit: true });
      last = x.index + x[0].length;
    }
    if (last < text.length) out.push({ t: text.slice(last), hit: false });
    return out;
  }
  let norm = '';
  const map: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const n = foldVi(text[i]);
    for (let j = 0; j < n.length; j++) {
      norm += n[j];
      map.push(i);
    }
  }
  const ranges: Array<[number, number]> = [];
  for (const t of terms) {
    let from = 0;
    let x: number;
    while ((x = norm.indexOf(t, from)) !== -1) {
      ranges.push([map[x], map[x + t.length - 1] + 1]);
      from = x + t.length;
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const out: Array<{ t: string; hit: boolean }> = [];
  let last = 0;
  for (const [s, e] of ranges) {
    if (e <= last) continue;
    const start = Math.max(s, last);
    if (start > last) out.push({ t: text.slice(last, start), hit: false });
    out.push({ t: text.slice(start, e), hit: true });
    last = e;
  }
  if (last < text.length) out.push({ t: text.slice(last), hit: false });
  return out;
}

/** A question's text on one line for lists: code fences and table rows dropped, "(kèm bảng)" when it had a table. */
export function briefText(text: string): string {
  const lines = text.replace(/```\w*\n?/g, '').split('\n');
  const table = lines.some((l) => l.trim().startsWith('|'));
  const rest = lines.filter((l) => !l.trim().startsWith('|')).join(' ').replace(/\s+/g, ' ').trim();
  return table ? `${rest} (kèm bảng)` : rest;
}
