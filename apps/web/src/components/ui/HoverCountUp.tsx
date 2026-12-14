import { useCallback, useEffect, useRef, useState } from 'react';

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * A number that counts up from 0 to `value` (ease-out, ~600 ms) each time `replay` changes, e.g. on hover.
 * Shows the final value at rest; screen readers always read the final value.
 */
export function useHoverCount(durationMs = 600) {
  const [tick, setTick] = useState(0);
  const replay = useCallback(() => setTick((t) => t + 1), []);
  return { tick, replay, durationMs };
}

/** `pad` zero-pads to at least that many digits (also while counting, so the width never jumps). */
export function HoverCountUp({ value, tick, durationMs = 600, pad = 0 }: { value: number; tick: number; durationMs?: number; pad?: number }) {
  const [shown, setShown] = useState(value);
  const first = useRef(true);
  useEffect(() => {
    setShown(value);
  }, [value]);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduced() || value === 0) {
      setShown(value);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / durationMs);
      setShown(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    setShown(0);
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);
  return (
    <span className="countup" aria-label={String(value)}>
      <span aria-hidden>{pad && shown >= 0 && shown < 10 ** pad ? String(shown).padStart(pad, '0') : shown.toLocaleString('vi-VN')}</span>
    </span>
  );
}
