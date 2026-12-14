import { useEffect, useRef, useState, type RefObject } from 'react';

const COPY = [
  'boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight', 'textTransform', 'wordSpacing', 'tabSize', 'textIndent',
] as const;

/** Top of the caret's line inside the textarea's content (before its own scroll), and the line height. */
function caretLine(t: HTMLTextAreaElement): { top: number; h: number } {
  const cs = getComputedStyle(t);
  const div = document.createElement('div');
  const st = div.style;
  for (const k of COPY) st[k] = cs[k];
  st.position = 'absolute';
  st.visibility = 'hidden';
  st.whiteSpace = 'pre-wrap';
  st.overflowWrap = 'break-word';
  st.top = '0';
  st.left = '-9999px';
  div.textContent = t.value.slice(0, t.selectionEnd ?? 0);
  const mark = document.createElement('span');
  mark.textContent = '​';
  div.appendChild(mark);
  document.body.appendChild(div);
  const top = mark.offsetTop;
  const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.6;
  div.remove();
  return { top, h: lh };
}

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Focus mode, PE answer box: a soft white glow on the line the caret is on, following typing and cursor moves,
 * fading out when idle or when the box loses focus. It sits over the box at low opacity with a screen blend,
 * so the text and caret stay fully readable. No motion under reduced motion: it just appears on the line.
 */
export function CaretGlow({ area, on }: { area: RefObject<HTMLTextAreaElement | null>; on: boolean }) {
  const [pos, setPos] = useState<{ top: number; h: number } | null>(null);
  const [lit, setLit] = useState(false);
  const idle = useRef<number>();
  const raf = useRef(0);

  useEffect(() => {
    const t = area.current;
    if (!on || !t) return;
    const update = () => {
      raf.current = 0;
      if (document.activeElement !== t) return;
      const { top, h } = caretLine(t);
      setPos({ top: top - t.scrollTop, h });
      setLit(true);
      window.clearTimeout(idle.current);
      idle.current = window.setTimeout(() => setLit(false), 1800);
    };
    const later = () => {
      if (!raf.current) raf.current = requestAnimationFrame(update);
    };
    const off = () => {
      window.clearTimeout(idle.current);
      setLit(false);
    };
    const onSel = () => {
      if (document.activeElement === t) later();
    };
    t.addEventListener('input', later);
    t.addEventListener('keyup', later);
    t.addEventListener('click', later);
    t.addEventListener('focus', later);
    t.addEventListener('scroll', later);
    t.addEventListener('blur', off);
    document.addEventListener('selectionchange', onSel);
    return () => {
      t.removeEventListener('input', later);
      t.removeEventListener('keyup', later);
      t.removeEventListener('click', later);
      t.removeEventListener('focus', later);
      t.removeEventListener('scroll', later);
      t.removeEventListener('blur', off);
      document.removeEventListener('selectionchange', onSel);
      cancelAnimationFrame(raf.current);
      raf.current = 0;
      window.clearTimeout(idle.current);
    };
  }, [area, on]);

  if (!on || !pos) return null;
  return (
    <span className="dk-caret-clip" aria-hidden="true">
      <span
        className={'dk-caret-glow' + (lit ? ' is-on' : '') + (reduced() ? ' is-still' : '')}
        style={{ top: pos.top - pos.h * 0.45, height: pos.h * 1.9 }}
      />
    </span>
  );
}
