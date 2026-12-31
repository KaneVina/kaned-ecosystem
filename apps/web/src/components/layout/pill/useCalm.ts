import { useCallback, useEffect, useRef, useState } from 'react';

/** Left alone this long, the small header steps back. */
const REST = 2600;
/** Scrolled up this far, the person may be looking for it. */
const UP = 14;

/**
 * Whether the small header should be out of the way: see-through while the page is read (scrolling down) and once
 * nobody has touched it for a moment; back as soon as the page is scrolled up or the pointer comes near.
 * `held`: something is open or being said, so it stays.
 */
export function useCalm(folded: boolean, held: boolean) {
  const [awake, setAwake] = useState(false);
  const timer = useRef(0);
  const over = useRef(false);
  const rest = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => !over.current && setAwake(false), REST);
  }, []);
  const wake = useCallback(() => {
    setAwake(true);
    rest();
  }, [rest]);

  useEffect(() => {
    // Folding happens on the way down the page: it starts out of the way, unless the pointer is on it.
    setAwake(folded && over.current);
    if (!folded) return;
    let last = window.scrollY;
    let up = 0;
    const onScroll = () => {
      const y = window.scrollY;
      if (y > last) {
        up = 0;
        if (!over.current) setAwake(false);
      } else if ((up += last - y) > UP) wake();
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.clearTimeout(timer.current);
    };
  }, [folded, wake]);
  // What it just said or held open is gone: it stays a moment, then steps back.
  useEffect(() => {
    if (folded && !held) wake();
    // Only when `held` ends, not on every fold.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held]);

  return {
    calm: folded && !awake && !held,
    near: {
      onPointerEnter: () => {
        over.current = true;
        setAwake(true);
      },
      onPointerLeave: () => {
        over.current = false;
        rest();
      },
      onFocus: wake,
    },
  };
}
