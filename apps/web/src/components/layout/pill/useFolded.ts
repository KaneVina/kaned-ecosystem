import { useEffect, useState } from 'react';

/** Folds past this, unfolds only well above it, so resting near the edge never makes the header flicker. */
const DOWN = 72;
const UP = 24;

/** Whether the page is scrolled down, so the header should be small. */
export function useFolded() {
  const [folded, setFolded] = useState(() => window.scrollY > DOWN);
  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      setFolded((was) => window.scrollY > (was ? UP : DOWN));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    read();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);
  return folded;
}
