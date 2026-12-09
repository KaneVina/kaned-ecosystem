import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export const HOLD_MS = 500;
/** Things that have their own job when pressed: a hold that starts on them never counts. */
const OWN_JOB = 'button, a[href], input, textarea, select, label, summary, [role="button"], [role="radio"], [role="checkbox"], [contenteditable], [data-no-hold], .tr-pop';
/** The pointer may wobble this far; more is a drag (selecting text). */
const SLOP = 6;

export type Side = 'prev' | 'next';
export interface CardHold {
  phase: 'holding' | 'fired';
  side: Side;
  x: number;
  y: number;
  /** A new press restarts the ring's animation. */
  n: number;
}

/**
 * Hold the left mouse button on the question card for half a second: the left half goes to the previous
 * question, the right half to the next one. One hold is exactly one step: it fires once at the
 * half-second mark while the button is still down, and nothing more happens until the next press.
 *
 * Mouse only, left button only. A press that starts on an answer, a button, a link or a field never
 * counts, and moving the pointer more than a few pixels (selecting text) or releasing early cancels
 * it. Only the card's own pointer events are used, so select-to-translate keeps working.
 */
export function useCardHold({ canPrev, canNext, onPrev, onNext, ms = HOLD_MS }: { canPrev: boolean; canNext: boolean; onPrev: () => void; onNext: () => void; ms?: number }) {
  const [hold, setHold] = useState<CardHold | null>(null);
  const timer = useRef(0);
  const done = useRef(0);
  const count = useRef(0);
  const start = useRef({ x: 0, y: 0 });
  const down = useRef(false);
  /** True between the step and the click that releasing the button would produce. */
  const fired = useRef(false);
  const can = useRef({ canPrev, canNext, onPrev, onNext });
  can.current = { canPrev, canNext, onPrev, onNext };

  const cancel = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    down.current = false;
    setHold((h) => (h && h.phase === 'holding' ? null : h));
  }, []);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(done.current);
    },
    [],
  );
  // The pointer ring of the site would sit on top of this one.
  const holding = hold?.phase === 'holding';
  useEffect(() => {
    if (!holding) return;
    document.documentElement.classList.add('is-card-hold');
    const stop = () => cancel();
    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', stop);
    // The button is released anywhere (even off the card): the hold is over.
    window.addEventListener('pointerup', stop, true);
    window.addEventListener('pointercancel', stop, true);
    return () => {
      document.documentElement.classList.remove('is-card-hold');
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', stop);
      window.removeEventListener('pointerup', stop, true);
      window.removeEventListener('pointercancel', stop, true);
    };
  }, [holding, cancel]);

  const bind = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      fired.current = false;
      if (e.pointerType !== 'mouse' || e.button !== 0 || !e.isPrimary || e.detail > 1) return;
      if ((e.target as Element).closest(OWN_JOB)) return;
      const r = e.currentTarget.getBoundingClientRect();
      const side: Side = e.clientX < r.left + r.width / 2 ? 'prev' : 'next';
      if (!(side === 'prev' ? can.current.canPrev : can.current.canNext)) return;
      window.clearTimeout(timer.current);
      window.clearTimeout(done.current);
      down.current = true;
      start.current = { x: e.clientX, y: e.clientY };
      setHold({ phase: 'holding', side, x: e.clientX, y: e.clientY, n: ++count.current });
      timer.current = window.setTimeout(() => {
        timer.current = 0;
        // Text got selected meanwhile (a keyboard, a double press): not a hold.
        if (!down.current || !window.getSelection()?.isCollapsed) return cancel();
        fired.current = true;
        setHold((h) => (h ? { ...h, phase: 'fired' } : h));
        if (side === 'prev') can.current.onPrev();
        else can.current.onNext();
        done.current = window.setTimeout(() => setHold(null), 520);
      }, ms);
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (!down.current || !timer.current) return;
      if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > SLOP) cancel();
    },
    onPointerUp: () => {
      cancel();
      // The click that follows this release is already queued: let it be swallowed, then forget.
      if (fired.current) window.setTimeout(() => (fired.current = false), 120);
    },
    onPointerLeave: cancel,
    onClickCapture: (e: MouseEvent<HTMLElement>) => {
      if (!fired.current) return;
      fired.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };

  /** Forget any press, e.g. when the question changes. */
  const reset = useCallback(() => {
    window.clearTimeout(done.current);
    cancel();
    fired.current = false;
    setHold(null);
  }, [cancel]);

  return { hold, bind, reset };
}

const R = 22;
const C = 2 * Math.PI * R;

/** The ring that fills over half a second where the button went down; drawn above everything, never taking the pointer. */
export function HoldRing({ hold }: { hold: CardHold | null }) {
  if (!hold) return null;
  const Icon = hold.side === 'prev' ? ChevronLeft : ChevronRight;
  return createPortal(
    <div
      key={hold.n}
      className={`dk-holdring is-${hold.phase}`}
      style={{ left: hold.x, top: hold.y }}
      aria-hidden="true"
      data-no-translate=""
    >
      <svg className="dk-holdring-svg" viewBox="0 0 56 56" width="56" height="56">
        <circle className="dk-holdring-track" cx="28" cy="28" r={R} />
        <circle className="dk-holdring-bar" cx="28" cy="28" r={R} strokeDasharray={C} strokeDashoffset={hold.phase === 'fired' ? 0 : C} />
      </svg>
      <Icon className="dk-holdring-ic" />
    </div>,
    document.body,
  );
}
