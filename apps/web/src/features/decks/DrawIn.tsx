import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';

/** The three cursors that draw the panel, each with its own colour. */
const AGENTS = [
  { label: 'KAI·01', color: '#22D3EE' },
  { label: 'KAI·02', color: '#A3E635' },
  { label: 'KAI·03', color: '#FB923C' },
] as const;

const MOVE = 330;
const DWELL = 110;

/** Where an element sits inside `host`, by layout (not by the dialog's opening scale). */
function offsetIn(el: HTMLElement, host: HTMLElement) {
  let x = 0;
  let y = 0;
  let n: HTMLElement | null = el;
  while (n && n !== host) {
    x += n.offsetLeft;
    y += n.offsetTop;
    n = n.offsetParent as HTMLElement | null;
  }
  return { x, y };
}

/**
 * Opening the panel, three labelled cursors glide in and draw it piece by piece: each takes one stretch
 * of the `[data-draw]` parts, goes to them in turn, clicks, and the part is wiped in from the left with a
 * brief outline in the cursor's colour. Then the cursors fade away. Nothing of this for reduced motion.
 */
export function DrawIn({ root }: { root: RefObject<HTMLElement | null> }) {
  const layer = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(() => typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  useLayoutEffect(() => {
    const host = root.current;
    const lay = layer.current;
    if (!on || !host || !lay) return;
    const parts = [...host.querySelectorAll<HTMLElement>('[data-draw]')];
    const cursors = [...lay.querySelectorAll<HTMLElement>('.dc-cursor')];
    if (!parts.length || !cursors.length) {
      setOn(false);
      return;
    }
    host.classList.add('is-drawing');
    const w = host.offsetWidth;
    const h = host.offsetHeight;
    const starts: Array<[number, number]> = [
      [-30, h * 0.75],
      [w + 10, -20],
      [w + 10, h + 10],
    ];
    const timers: number[] = [];
    const anims: Animation[] = [];
    // each cursor takes one stretch of the panel (deck card, certificates, K-Key), so they work side by side
    const per = Math.ceil(parts.length / cursors.length);
    const queues = cursors.map((_, k) => parts.slice(k * per, (k + 1) * per));
    let left = parts.length;

    const done = () => {
      for (const c of cursors) anims.push(c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, fill: 'forwards', easing: 'ease-out' }));
      timers.push(
        window.setTimeout(() => {
          host.classList.remove('is-drawing');
          for (const p of parts) p.classList.remove('is-drawn');
          setOn(false);
        }, 700),
      );
    };

    cursors.forEach((cur, k) => {
      let [x, y] = starts[k]!;
      cur.style.transform = `translate(${x}px, ${y}px)`;
      let at = 60 + k * 90;
      for (const part of queues[k]!) {
        const o = offsetIn(part, host);
        const tx = o.x + Math.min(34, part.offsetWidth * 0.32);
        const ty = o.y + Math.min(20, part.offsetHeight * 0.55);
        anims.push(
          cur.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: `translate(${tx}px, ${ty}px)` }], {
            duration: MOVE,
            delay: at,
            easing: 'cubic-bezier(.65, 0, .35, 1)',
            fill: 'forwards',
          }),
        );
        timers.push(
          window.setTimeout(() => {
            part.style.setProperty('--dc', AGENTS[k]!.color);
            part.classList.add('is-drawn');
            cur.classList.add('is-click');
            timers.push(window.setTimeout(() => cur.classList.remove('is-click'), 200));
            left -= 1;
            if (left === 0) done();
          }, at + MOVE),
        );
        at += MOVE + DWELL;
        x = tx;
        y = ty;
      }
    });

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      anims.forEach((a) => a.cancel());
      host.classList.remove('is-drawing');
      for (const p of parts) p.classList.remove('is-drawn');
    };
  }, [on, root]);

  if (!on) return null;
  return (
    <div ref={layer} className="dc-layer" aria-hidden>
      {AGENTS.map((a) => (
        <div key={a.label} className="dc-cursor" style={{ ['--c' as string]: a.color } as CSSProperties}>
          <svg viewBox="0 0 24 24" width="22" height="22">
            <path d="M4 2.5L19.5 11.2L12.6 12.9L9.4 19.8Z" fill="var(--c)" stroke="#0B1220" strokeWidth="1.6" strokeLinejoin="round" />
          </svg>
          <span>{a.label}</span>
        </div>
      ))}
    </div>
  );
}
