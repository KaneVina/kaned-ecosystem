import { useSyncExternalStore } from 'react';

const FX = 'kaned.skyFx';
const SNOW = 'kaned.skySnow';
const listeners = new Set<() => void>();

function read(key: string, fallback: boolean): boolean {
  try {
    const v = window.localStorage.getItem(key);
    return v == null ? fallback : v === 'on';
  } catch {
    return fallback;
  }
}
function write(key: string, on: boolean) {
  try {
    window.localStorage.setItem(key, on ? 'on' : 'off');
  } catch {
    /* storage unavailable: the choice lasts until reload */
  }
  listeners.forEach((l) => l());
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener('storage', cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('storage', cb);
  };
}

export const setSkyFxEnabled = (on: boolean) => write(FX, on);
export const setSkySnowEnabled = (on: boolean) => write(SNOW, on);
const readFx = () => read(FX, true);
const readSnow = () => read(SNOW, false);

/** Whether the extra sky and cursor effects are on. On by default; saved on this device. */
export const useSkyFxEnabled = () => useSyncExternalStore(subscribe, readFx, () => true);
/** Snowfall is off until the person asks for it. */
export const useSkySnowEnabled = () => useSyncExternalStore(subscribe, readSnow, () => false);

const RM = '(prefers-reduced-motion: reduce)';
function subscribeRm(cb: () => void) {
  const m = window.matchMedia?.(RM);
  m?.addEventListener?.('change', cb);
  return () => m?.removeEventListener?.('change', cb);
}
export const useReducedMotion = () => useSyncExternalStore(subscribeRm, () => window.matchMedia?.(RM).matches ?? false, () => false);

/** The sky effects run when they are switched on and the system does not ask for less motion. */
export function useSkyFx() {
  const on = useSkyFxEnabled();
  const reduce = useReducedMotion();
  return on && !reduce;
}
