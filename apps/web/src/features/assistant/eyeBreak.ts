import { isStudying } from '@/lib/activity';

/*
 * Eye-break reminder. Counts continuous study time with the same clock as the
 * study time (tab visible and in use). Five minutes away from the app counts as
 * a break and starts the count over. When the count reaches the chosen interval
 * the reminder is due; Kai shows it. The count survives reloads and is shared
 * by the tabs of this browser.
 */

export interface EyeCfg {
  on: boolean;
  minutes: number;
}
export interface EyeState {
  cfg: EyeCfg;
  focusMs: number;
  due: boolean;
}

export const EYE_PRESETS = [20, 30, 40, 45, 60, 90] as const;
export const EYE_MIN = 5;
export const EYE_MAX = 180;
export const SNOOZE_MIN = 5;
/** Away this long and the eyes have rested on their own. */
const AWAY_RESET_MS = 5 * 60 * 1000;
const CFG_KEY = 'kaned:eye-cfg';
const COUNT_KEY = 'kaned:eye';

const load = <T,>(k: string): T | null => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
};
const save = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* not remembered */
  }
};

const clampMin = (m: number) => Math.min(EYE_MAX, Math.max(EYE_MIN, Math.round(m) || 40));
const savedCfg = load<EyeCfg>(CFG_KEY);
const savedCount = load<{ ms: number; at: number }>(COUNT_KEY);

let state: EyeState = {
  cfg: { on: savedCfg?.on ?? true, minutes: clampMin(savedCfg?.minutes ?? 40) },
  focusMs: savedCount && Date.now() - savedCount.at < AWAY_RESET_MS ? Math.max(0, savedCount.ms) : 0,
  due: false,
};
let lastStudyAt = savedCount?.at ?? Date.now();
let lastTick = 0;
let lastSave = 0;
let timer = 0;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());
const set = (patch: Partial<EyeState>) => {
  state = { ...state, ...patch };
  emit();
};
const persist = () => {
  lastSave = Date.now();
  save(COUNT_KEY, { ms: state.focusMs, at: lastStudyAt });
};
export const limitMs = (cfg: EyeCfg = state.cfg) => cfg.minutes * 60_000;

function tick() {
  const now = performance.now();
  const dt = lastTick ? Math.min(now - lastTick, 5_000) : 0;
  lastTick = now;
  if (state.due) return;
  let focusMs = state.focusMs;
  if (isStudying()) {
    focusMs += dt;
    lastStudyAt = Date.now();
    if (Date.now() - lastSave > 5_000) {
      state.focusMs = focusMs;
      persist();
    }
  } else if (focusMs > 0 && Date.now() - lastStudyAt >= AWAY_RESET_MS) {
    focusMs = 0;
    state.focusMs = 0;
    persist();
  }
  const due = state.cfg.on && focusMs >= limitMs();
  set({ focusMs, due });
}

/** Another tab may have counted while this one was hidden: take the larger count. */
function onVisible() {
  if (document.visibilityState !== 'visible') return;
  const c = load<{ ms: number; at: number }>(COUNT_KEY);
  if (!c) return;
  if (Date.now() - c.at >= AWAY_RESET_MS) set({ focusMs: 0 });
  else if (c.ms > state.focusMs) set({ focusMs: c.ms });
  lastTick = performance.now();
}

export const eyeStore = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    if (!timer) {
      lastTick = performance.now();
      timer = window.setInterval(tick, 1000);
      document.addEventListener('visibilitychange', onVisible);
    }
    return () => {
      listeners.delete(l);
      if (!listeners.size) {
        window.clearInterval(timer);
        timer = 0;
        document.removeEventListener('visibilitychange', onVisible);
      }
    };
  },
  setCfg(patch: Partial<EyeCfg>) {
    const cfg = { ...state.cfg, ...patch, minutes: clampMin(patch.minutes ?? state.cfg.minutes) };
    save(CFG_KEY, cfg);
    set({ cfg, due: cfg.on && state.due });
  },
  /** Rested: the count starts over. */
  rested() {
    lastStudyAt = Date.now();
    set({ focusMs: 0, due: false });
    persist();
  },
  /** Not now: remind again in a few minutes. */
  snooze() {
    lastStudyAt = Date.now();
    set({ focusMs: Math.max(0, limitMs() - SNOOZE_MIN * 60_000), due: false });
    persist();
  },
  /** Show the reminder now, to try it out. */
  preview() {
    set({ due: true });
  },
};

/** 28:14 or 1:02:05 */
export function clock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
