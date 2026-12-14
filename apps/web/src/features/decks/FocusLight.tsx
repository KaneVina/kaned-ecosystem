import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { createPortal } from 'react-dom';

/**
 * Focus mode's light, made the way a video's ambient light is: a large, blurred copy of what is on screen.
 * The practice card is copied behind itself, enlarged and blurred, with its text hidden and its colours kept
 * (and made a little stronger, since on the card they are quiet tints): so the page outside shows the same
 * colours as the card, in the same places — green beside the right answer, amber around a hint or a tag.
 * Two copies take turns and crossfade, so a change of colour is gradual.
 */
/** Panes that scroll inside the card: their copies are scrolled to match, so the light stays where the colour is. */
const SCROLLERS = '.dk-paper-body, .dk-eos-work .dk-card, textarea';
function alignScroll(real: HTMLElement, face: HTMLElement | null | undefined) {
  const copy = face?.firstElementChild;
  if (!copy) return;
  const a = real.querySelectorAll<HTMLElement>(SCROLLERS);
  const b = copy.querySelectorAll<HTMLElement>(SCROLLERS);
  a.forEach((el, i) => {
    const c = b[i];
    if (c && c.scrollTop !== el.scrollTop) c.scrollTop = el.scrollTop;
  });
}

export function FocusLight({ root, tint }: { root: RefObject<HTMLElement | null>; tint: string }) {
  const faces = useRef<Array<HTMLDivElement | null>>([null, null]);
  const box = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const shown = useRef(0);
  const frame = useRef(0);
  const last = useRef('');

  useEffect(() => {
    const sync = () => {
      frame.current = 0;
      // EOS (PE written question beside its paper): light both panes, not only the answer card.
      const card = root.current?.querySelector<HTMLElement>('.dk-eos') ?? root.current?.querySelector<HTMLElement>('.dk-card');
      const layer = box.current;
      if (!card || !layer) return;
      // The copy holds buttons: keep it out of reach of the keyboard and screen readers.
      layer.setAttribute('inert', '');
      const r = card.getBoundingClientRect();
      Object.assign(layer.style, {
        left: `${r.left + window.scrollX}px`,
        top: `${r.top + window.scrollY}px`,
        width: `${r.width}px`,
        height: `${r.height}px`,
      });
      // Tall enough for the light below the card, never past it: a layer as tall as the page would keep the
      // page from getting shorter (it counts towards the page's own height), leaving empty space under the footer.
      setHeight(Math.ceil(r.bottom + window.scrollY + r.height * 0.15 + 120));
      // Only copy again when what the card shows has changed (its classes and markup).
      const html = card.outerHTML;
      if (html === last.current) {
        alignScroll(card, faces.current[shown.current]);
        return;
      }
      last.current = html;
      const copy = card.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
      copy.removeAttribute('id');
      const next = 1 - shown.current;
      const face = faces.current[next];
      const prev = faces.current[shown.current];
      if (!face) return;
      face.replaceChildren(copy);
      alignScroll(card, face);
      face.style.opacity = '1';
      if (prev) prev.style.opacity = '0';
      shown.current = next;
    };
    const later = () => {
      if (!frame.current) frame.current = requestAnimationFrame(sync);
    };
    sync();
    const host = root.current;
    const mo = new MutationObserver(later);
    if (host) mo.observe(host, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'open'] });
    // The EOS panes scroll inside: keep the copy's panes at the same place.
    host?.addEventListener('scroll', later, true);
    const ro = new ResizeObserver(later);
    if (host) ro.observe(host);
    // Anything above the card changing height (a banner, the filters) moves it: follow.
    ro.observe(document.body);
    window.addEventListener('resize', later);
    return () => {
      mo.disconnect();
      host?.removeEventListener('scroll', later, true);
      ro.disconnect();
      window.removeEventListener('resize', later);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      last.current = '';
    };
  }, [root]);

  return createPortal(
    <div className="dk-mirror-wrap" style={{ height, ['--uni' as string]: tint } as CSSProperties} aria-hidden="true">
      <div className="dk-mirror" ref={box}>
        <div
          className="dk-mirror-face"
          ref={(el) => {
            faces.current[0] = el;
          }}
        />
        <div
          className="dk-mirror-face"
          ref={(el) => {
            faces.current[1] = el;
          }}
        />
      </div>
    </div>,
    document.body,
  );
}
