import { useEffect, useState, type RefObject } from 'react';

/**
 * Focus mode, PE answer box: an even soft light over the whole box while the textarea has focus. No hotspot and
 * no caret tracking; it fades in on focus and out on blur (instantly under reduced motion, via CSS), and stays on
 * while focused. Screen blend at low opacity, so the text and caret keep their contrast.
 */
export function CaretGlow({ area, on }: { area: RefObject<HTMLTextAreaElement | null>; on: boolean }) {
  const [lit, setLit] = useState(false);

  useEffect(() => {
    const t = area.current;
    if (!on || !t) return;
    const focus = () => setLit(true);
    const blur = () => setLit(false);
    setLit(document.activeElement === t);
    t.addEventListener('focus', focus);
    t.addEventListener('blur', blur);
    return () => {
      t.removeEventListener('focus', focus);
      t.removeEventListener('blur', blur);
      setLit(false);
    };
  }, [area, on]);

  if (!on) return null;
  return (
    <span className="dk-caret-clip" aria-hidden="true">
      <span className={'dk-caret-glow' + (lit ? ' is-on' : '')} />
    </span>
  );
}
