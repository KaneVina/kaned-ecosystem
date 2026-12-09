import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';

/**
 * Focus mode's light, made the way a video's ambient light is: from what is on screen. Every coloured
 * thing on the practice card (the subject, the tags, the option picked, right or wrong) gets a large,
 * blurred patch of its own colour right behind where it sits, so green spreads out from the green answer
 * and amber from the amber tag. The patches follow the card as it scrolls or changes.
 */
type Light = { key: string; x: number; y: number; w: number; h: number; color: string; strength: number };

/** What gives off light, and how strongly. The card itself is the faint base, in the subject's colour. */
const SOURCES: Array<{ sel: string; color: (el: Element) => string; strength: number; grow: number }> = [
  { sel: '.dk-opt.is-ok', color: () => '#22c55e', strength: 1, grow: 1 },
  { sel: '.dk-opt.is-bad', color: () => '#ef4444', strength: 1, grow: 1 },
  { sel: '.dk-opt.is-sel', color: () => '#4f6bff', strength: 0.8, grow: 1 },
  { sel: '.dk-qhead .dk-tag', color: (el) => getComputedStyle(el).color, strength: 0.7, grow: 2.6 },
];

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function FocusLight({ root, tint }: { root: RefObject<HTMLElement | null>; tint: string }) {
  const [lights, setLights] = useState<Light[]>([]);
  const [height, setHeight] = useState(0);
  const frame = useRef(0);
  // Each element keeps its own light, so a light changes colour (picked, then right) instead of being replaced.
  const ids = useRef(new WeakMap<Element, string>());
  const next = useRef(0);
  const idOf = (el: Element) => {
    let id = ids.current.get(el);
    if (!id) {
      id = `l${(next.current += 1)}`;
      ids.current.set(el, id);
    }
    return id;
  };

  useEffect(() => {
    const measure = () => {
      frame.current = 0;
      const box = root.current;
      if (!box) return;
      // Page coordinates: the light is laid on the page, so it scrolls with the card without being moved.
      const sx = window.scrollX;
      const sy = window.scrollY;
      const out: Light[] = [];
      const card = box.querySelector('.dk-card');
      if (card) {
        const r = card.getBoundingClientRect();
        out.push({ key: 'card', x: r.left + sx + r.width / 2, y: r.top + sy + r.height / 2, w: r.width * 1.9 + 200, h: r.height * 1.5 + 480, color: tint, strength: 0.8 });
      }
      for (const s of SOURCES) {
        box.querySelectorAll(s.sel).forEach((el) => {
          const r = el.getBoundingClientRect();
          if (!r.width) return;
          const color = s.color(el);
          // Grey and near-white tags give no colour of their own.
          if (/^rgba?\((\d+), \1, \1/.test(color.replace(/\s+/g, ' ')) || color === 'rgb(241, 241, 241)') return;
          out.push({
            key: idOf(el),
            x: r.left + sx + r.width / 2,
            y: r.top + sy + r.height / 2,
            w: Math.max(320, r.width * s.grow * 1.35 + 360),
            h: Math.max(260, r.height * 3 + 320),
            color,
            strength: s.strength,
          });
        });
      }
      setLights(out);
      setHeight(document.documentElement.scrollHeight);
    };
    const later = () => {
      if (!frame.current) frame.current = requestAnimationFrame(measure);
    };
    measure();
    const box = root.current;
    const mo = new MutationObserver(later);
    if (box) mo.observe(box, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    const ro = new ResizeObserver(later);
    if (box) ro.observe(box);
    window.addEventListener('resize', later);
    return () => {
      mo.disconnect();
      ro.disconnect();
      window.removeEventListener('resize', later);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [root, tint]);

  return createPortal(
    <div className={`dk-light${reduced() ? ' is-still' : ''}`} style={{ height }} aria-hidden="true">
      {lights.map((l) => (
        <i key={l.key} style={{ left: l.x, top: l.y, width: l.w, height: l.h, ['--c' as string]: l.color, opacity: l.strength }} />
      ))}
    </div>,
    document.body,
  );
}
