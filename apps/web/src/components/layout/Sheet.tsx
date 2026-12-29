import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useScrollLock } from '@/lib/scrollLock';
import { cn } from '@/lib/cn';

const CLOSE_MS = 340;

/**
 * A bottom sheet for the phone shell. It rises from under the tab bar (which stays on top and usable),
 * dims the page, traps focus, closes on Escape, on the backdrop, and when pulled down by its top or by
 * the content once that is scrolled to the top, following the finger and its speed.
 */
export function Sheet({
  open,
  onClose,
  title,
  head,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** The dialog's accessible name; shown by `head`. */
  title: string;
  /** The sheet's fixed top (title row, search): not scrolled with the content, a place to pull it down by. */
  head?: (labelId: string) => ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const labelId = useId();

  useScrollLock(open);

  useEffect(() => {
    if (open) {
      returnTo.current = document.activeElement as HTMLElement | null;
      setMounted(true);
      // Two frames: the sheet is laid out closed first, so the rise always animates.
      let r2 = 0;
      const focusIn = () => {
        const el = panel.current;
        if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
      };
      const r1 = requestAnimationFrame(() => {
        r2 = requestAnimationFrame(() => {
          setShown(true);
          focusIn();
        });
      });
      // A tap can hand focus to the button that opened the sheet a moment later: take it back.
      const t = window.setTimeout(focusIn, 160);
      return () => {
        cancelAnimationFrame(r1);
        cancelAnimationFrame(r2);
        window.clearTimeout(t);
      };
    }
    setShown(false);
    const t = window.setTimeout(() => {
      setMounted(false);
      const back = returnTo.current;
      if (back && document.contains(back)) back.focus({ preventScroll: true });
    }, CLOSE_MS);
    return () => window.clearTimeout(t);
  }, [open]);

  // Escape closes; Tab stays inside the sheet.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close.current();
        return;
      }
      if (e.key !== 'Tab' || !panel.current) return;
      const all = panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])');
      if (!all.length) return;
      const first = all[0]!;
      const last = all[all.length - 1]!;
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  // Pull to close.
  useEffect(() => {
    const el = panel.current;
    const box = wrap.current;
    if (!mounted || !el || !box) return;
    let mode: 'idle' | 'maybe' | 'drag' | 'off' = 'idle';
    let x0 = 0;
    let y0 = 0;
    let dy = 0;
    let samples: Array<[number, number]> = [];
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [data-nodrag]')) return;
      const touch = e.touches[0]!;
      x0 = touch.clientX;
      y0 = touch.clientY;
      dy = 0;
      samples = [[e.timeStamp, y0]];
      const onTop = Boolean(t.closest('.bsheet-grab, .bsheet-head'));
      mode = onTop || (body.current?.scrollTop ?? 0) <= 0 ? 'maybe' : 'off';
    };
    const move = (e: TouchEvent) => {
      if (mode === 'idle' || mode === 'off') return;
      const touch = e.touches[0]!;
      const d = touch.clientY - y0;
      if (mode === 'maybe') {
        const dx = touch.clientX - x0;
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(d)) return void (mode = 'off');
        if (d < -6) return void (mode = 'off');
        if (d < 8) return;
        mode = 'drag';
        el.classList.add('is-drag');
        box.classList.add('is-drag');
      }
      e.preventDefault();
      dy = Math.max(0, d - 8);
      samples.push([e.timeStamp, touch.clientY]);
      if (samples.length > 4) samples.shift();
      el.style.transform = `translate3d(0, ${dy}px, 0)`;
      box.style.setProperty('--sheet-pull', String(Math.min(1, dy / Math.max(1, el.offsetHeight))));
    };
    const end = () => {
      if (mode !== 'drag') {
        mode = 'idle';
        return;
      }
      mode = 'idle';
      const [a, b] = [samples[0]!, samples[samples.length - 1]!];
      const speed = (b[1] - a[1]) / Math.max(1, b[0] - a[0]);
      el.classList.remove('is-drag');
      box.classList.remove('is-drag');
      el.style.transform = '';
      box.style.removeProperty('--sheet-pull');
      if (dy > Math.min(150, el.offsetHeight * 0.3) || (speed > 0.45 && dy > 24)) close.current();
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, [mounted]);

  if (!mounted) return null;
  return createPortal(
    <div ref={wrap} className={cn('bsheet-wrap', shown && open && 'open')}>
      <div className="bsheet-backdrop" onClick={onClose} aria-hidden />
      <div ref={panel} className={cn('bsheet', className)} role="dialog" aria-modal="true" aria-labelledby={head ? labelId : undefined} aria-label={head ? undefined : title} tabIndex={-1}>
        <div className="bsheet-grab" aria-hidden>
          <i />
        </div>
        {head ? head(labelId) : null}
        <div ref={body} className="bsheet-body">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
