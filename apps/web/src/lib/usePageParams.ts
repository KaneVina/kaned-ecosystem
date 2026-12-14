import { useCallback, useEffect, useMemo, useRef, type DependencyList } from 'react';
import { useSearchParams } from 'react-router-dom';
import { clampPage, pageAfterResize, pickSize } from '@kaned/shared';

const KEY = 'kaned.pageSize.';

export function rememberedSize(list: string, choices: readonly number[], fallback: number): number {
  try {
    return pickSize(window.localStorage.getItem(KEY + list), choices, fallback);
  } catch {
    return fallback;
  }
}
export function rememberSize(list: string, size: number) {
  try {
    window.localStorage.setItem(KEY + list, String(size));
  } catch {
    /* storage off: the size lasts while the URL has it */
  }
}

/**
 * Page and page size of one list, kept in the URL (`page`, `size`, or `<prefix>page`, `<prefix>size`) so a view can
 * be shared and survives reload; the size is also remembered per list on this device. Changing the size keeps the
 * first visible item on screen.
 */
export function usePageParams(list: string, choices: readonly number[], fallback: number, prefix = '') {
  const [params, setParams] = useSearchParams();
  const pk = `${prefix}page`;
  const sk = `${prefix}size`;
  const size = useMemo(() => pickSize(params.get(sk), choices, rememberedSize(list, choices, fallback)), [params, sk, choices, list, fallback]);
  const page = Math.max(1, Math.floor(Number(params.get(pk))) || 1);

  const write = useCallback(
    (p: number, s: number) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (p > 1) next.set(pk, String(p));
          else next.delete(pk);
          if (s !== fallback) next.set(sk, String(s));
          else next.delete(sk);
          return next;
        },
        { replace: true },
      ),
    [setParams, pk, sk, fallback],
  );
  const setPage = useCallback((p: number) => write(Math.max(1, p), size), [write, size]);
  const setSize = useCallback(
    (s: number) => {
      rememberSize(list, s);
      write(pageAfterResize(page, size, s), s);
    },
    [write, list, page, size],
  );
  /** Bring an out-of-range page back (after the list shrank). */
  const clamp = useCallback((totalPages: number) => page > totalPages && write(clampPage(page, totalPages), size), [page, write, size]);
  return { page, size, setPage, setSize, clamp };
}

/** Runs `fn` when the deps change, not on the first render (so a page number from a shared URL survives loading). */
export function useOnChange(fn: () => void, deps: DependencyList) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    fn();
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}
