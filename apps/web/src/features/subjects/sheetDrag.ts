import { useEffect, useRef, type RefObject } from 'react';

/** On phones, pulling the top bar of the bottom sheet down closes it, as people expect of a sheet. */
export function useSheetDrag(bar: RefObject<HTMLElement>, onClose?: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const el = bar.current;
    const sheet = el?.closest<HTMLElement>('.sw-detail');
    if (!el || !sheet) return;
    let from = 0;
    let at = 0;
    let since = 0;
    const start = (e: TouchEvent) => {
      if (getComputedStyle(sheet).position !== 'fixed' || (e.target as HTMLElement).closest('button')) return;
      from = e.touches[0]!.clientY;
      at = 0;
      since = e.timeStamp;
      sheet.style.transition = 'none';
    };
    const move = (e: TouchEvent) => {
      if (!since) return;
      at = Math.max(0, e.touches[0]!.clientY - from);
      sheet.style.transform = `translateY(${at}px)`;
    };
    const end = (e: TouchEvent) => {
      if (!since) return;
      const fast = at / Math.max(1, e.timeStamp - since) > 0.6;
      since = 0;
      if (at > 110 || (fast && at > 30)) close.current?.();
      // From where the finger left it, to closed or back up.
      requestAnimationFrame(() => {
        sheet.style.transition = '';
        sheet.style.transform = '';
      });
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: true });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, [bar]);
}
