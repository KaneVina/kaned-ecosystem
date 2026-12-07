import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';

export const HOLD_MS = 2000;
export type HoldState = 'idle' | 'holding' | 'fired';

/**
 * Press and hold a button for 2 seconds to take ONE step. The step fires once, at
 * the 2-second mark, while the button is still held; holding longer does nothing more,
 * and the click that follows the release is swallowed so one hold is exactly one step.
 *
 * Only the button's own pointer events are used (no document-level pointer or mouse
 * listeners, nothing stopped or prevented on global events), so select-to-translate
 * and the pointer effect keep working. A press that starts here never starts from text.
 */
export function useHoldStep({ enabled, onStep, ms = HOLD_MS }: { enabled: boolean; onStep: () => void; ms?: number }) {
  const [state, setState] = useState<HoldState>('idle');
  const timer = useRef(0);
  const done = useRef(0);
  /** True between the step and the click that the release would produce. */
  const fired = useRef(false);
  const pointer = useRef('mouse');
  const step = useRef(onStep);
  step.current = onStep;

  const cancel = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    setState((s) => (s === 'holding' ? 'idle' : s));
  }, []);

  // Disabled, or gone from the screen: forget the press.
  useEffect(() => {
    if (!enabled) cancel();
  }, [enabled, cancel]);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(done.current);
    },
    [],
  );
  // The window loses focus or the tab hides while holding.
  useEffect(() => {
    if (state !== 'holding') return;
    const stop = () => cancel();
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', stop);
    return () => {
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', stop);
    };
  }, [state, cancel]);

  const collapseSelection = () => window.getSelection()?.removeAllRanges();

  const bind = {
    'data-no-translate': '',
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      pointer.current = e.pointerType;
      fired.current = false;
      if (!enabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
      // Stale selected text must not reach the translation popup when this press is released.
      collapseSelection();
      window.clearTimeout(timer.current);
      window.clearTimeout(done.current);
      setState('holding');
      timer.current = window.setTimeout(() => {
        timer.current = 0;
        fired.current = true;
        collapseSelection();
        setState('fired');
        step.current();
        done.current = window.setTimeout(() => setState('idle'), 520);
      }, ms);
    },
    onPointerUp: () => {
      cancel();
      // The click that follows this release is already queued: let it be swallowed, then forget.
      if (fired.current) window.setTimeout(() => (fired.current = false), 120);
    },
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onKeyDown: () => {
      fired.current = false;
    },
    onContextMenu: (e: MouseEvent<HTMLButtonElement>) => {
      // A touch long-press would open the menu and select text; the hold itself keeps going.
      e.preventDefault();
      if (pointer.current === 'mouse') cancel();
    },
    onClickCapture: (e: MouseEvent<HTMLButtonElement>) => {
      if (!fired.current) return;
      fired.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };

  /** Forget any press, e.g. when the question changes. */
  const reset = useCallback(() => {
    cancel();
    fired.current = false;
  }, [cancel]);

  return { state, bind, reset };
}
