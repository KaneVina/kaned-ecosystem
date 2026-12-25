import { useCallback, useEffect, useRef } from 'react';
import { cn } from '@/lib/cn';

const KANED = ['K', 'A', 'N', 'E', 'D'];
const ECOSYSTEM = 'ECOSYSTEM'.split('');

const RUN = 1700; // ms for the bolt to cross the word and cool down
const FIRST = 900; // ms after the page opens
const EVERY = 30_000; // ms between strikes
const EVERY_LOADING = 2600; // the same, on a waiting screen

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

// Both masks are three words wide and slide left to right. The front edge is sharp; what trails behind it fades.
const MASK_LIT = 'linear-gradient(96deg, transparent 12%, rgba(0,0,0,.45) 27%, #000 38%, #000 49.5%, transparent 50.5%)';
const MASK_BOLT = 'linear-gradient(96deg, transparent 33%, #000 42%, #000 49.5%, transparent 50.5%)';

/**
 * KANED with ECOSYSTEM underneath, spread to the same width.
 *
 * Lightning runs inside the letters, from K to D: two copies of the word lie on
 * top of it, painted only within the glyphs. One turns the letters blue and
 * cools back to ink, the other carries the bolt at the head of it. ECOSYSTEM
 * lights up after it, and a line draws under the name and leaves. At rest both
 * copies are invisible, so the logo is just its letters.
 *
 * It runs once when the page opens, when the pointer comes in, and then every
 * EVERY ms while the logo is on screen and the tab is in front; on a waiting
 * screen (`loading`) it keeps going. The path is drawn fresh each time. Off with
 * reduced motion.
 */
export function Wordmark({ className, loading }: { className?: string; loading?: boolean }) {
  const root = useRef<HTMLSpanElement>(null);
  const word = useRef<HTMLSpanElement>(null);
  const lit = useRef<HTMLSpanElement>(null);
  const bolt = useRef<HTMLSpanElement>(null);
  const small = useRef<HTMLSpanElement>(null);
  const line = useRef<HTMLElement>(null);
  const busy = useRef(false);

  const strike = useCallback(() => {
    const k = word.current;
    const l = lit.current;
    const b = bolt.current;
    const e = small.current;
    if (!k || !l || !b || !e || !k.animate || busy.current || reduced()) return;
    const W = k.offsetWidth;
    const H = b.offsetHeight;
    if (W < 10) return;
    busy.current = true;
    const cs = getComputedStyle(k);
    const col = (name: string) => cs.getPropertyValue(name).trim();
    const s = parseFloat(cs.fontSize) / 20;

    // A zigzag through every letter: down through one, up through the next.
    const x0 = k.getBoundingClientRect().left;
    const pts: Array<[number, number]> = [[-4, H * 0.5]];
    k.querySelectorAll<HTMLElement>(':scope > i').forEach((letter, i) => {
      const r = letter.getBoundingClientRect();
      const at = (f: number) => r.left - x0 + r.width * f;
      const high = () => rnd(0.2, 0.32);
      const low = () => rnd(0.66, 0.78);
      const down = i % 2 === 0;
      pts.push(
        [at(rnd(0.12, 0.28)), H * (down ? high() : low())],
        [at(rnd(0.42, 0.52)), H * rnd(0.45, 0.58)],
        [at(rnd(0.6, 0.7)), H * rnd(0.38, 0.5)],
        [at(rnd(0.82, 0.95)), H * (down ? low() : high())],
      );
    });
    pts.push([W + 4, H * 0.5]);
    const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
    const path = (stroke: string, width: number, extra = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width * s}" stroke-linejoin="round"${extra}/>`;
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
      `<defs><filter id="g" x="-10%" y="-50%" width="120%" height="200%"><feGaussianBlur stdDeviation="${1.7 * s}"/></filter></defs>` +
      path(col('--wm-halo'), 3.2, ' filter="url(#g)"') +
      path(col('--wm-core'), 0.85) +
      '</svg>';
    b.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

    const anims: Animation[] = [];
    for (const [layer, mask] of [[l, MASK_LIT], [b, MASK_BOLT]] as const) {
      layer.style.setProperty('-webkit-mask-image', mask);
      layer.style.setProperty('mask-image', mask);
      anims.push(
        layer.animate(
          [
            { opacity: 1, maskPosition: '100% 0', webkitMaskPosition: '100% 0' },
            { opacity: 1, maskPosition: '0% 0', webkitMaskPosition: '0% 0' },
          ] as Keyframe[],
          { duration: RUN, easing: 'cubic-bezier(.35,.1,.45,1)' },
        ),
      );
    }

    const rest = getComputedStyle(e).color;
    const on = col('--wm-lit');
    e.querySelectorAll<HTMLElement>('i').forEach((c, i) => {
      anims.push(c.animate([{ color: rest }, { color: on, offset: 0.3 }, { color: rest }], { duration: 760, delay: 620 + i * 55, easing: 'ease-out' }));
    });
    if (line.current) {
      anims.push(
        line.current.animate(
          [
            { transform: 'scaleX(0)', transformOrigin: '0 50%', easing: 'cubic-bezier(.4,0,.1,1)' },
            { transform: 'scaleX(1)', transformOrigin: '0 50%', offset: 0.48 },
            { transform: 'scaleX(1)', transformOrigin: '100% 50%', offset: 0.56, easing: 'cubic-bezier(.6,0,.2,1)' },
            { transform: 'scaleX(0)', transformOrigin: '100% 50%' },
          ],
          { duration: 1300, delay: 620 },
        ),
      );
    }

    void Promise.allSettled(anims.map((a) => a.finished)).then(() => {
      busy.current = false;
    });
  }, []);

  // Once the page has opened, then on a slow beat while the logo is visible. The pointer may be on the
  // link around the logo (padding included), so listen there.
  useEffect(() => {
    const el = root.current;
    if (!el || reduced()) return;
    let seen = false;
    let timer = 0;
    const io = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
    });
    io.observe(el);
    const loop = (wait: number) => {
      timer = window.setTimeout(() => {
        if (seen && !document.hidden) strike();
        loop(loading ? EVERY_LOADING : EVERY);
      }, wait);
    };
    loop(loading ? 200 : FIRST);
    const target = el.closest('a, button') ?? el;
    target.addEventListener('pointerenter', strike);
    target.addEventListener('focus', strike);
    return () => {
      window.clearTimeout(timer);
      io.disconnect();
      target.removeEventListener('pointerenter', strike);
      target.removeEventListener('focus', strike);
    };
  }, [strike, loading]);

  const letters = KANED.map((c, i) => <i key={i}>{c}</i>);
  return (
    <span ref={root} className={cn('brand', className)} role="img" aria-label="Kaned Ecosystem">
      <span ref={word} className="wm-k" aria-hidden>
        {letters}
        <span className="wm-fx">
          <span ref={lit} className="wm-lit">
            {letters}
          </span>
          <span ref={bolt} className="wm-bolt">
            {letters}
          </span>
        </span>
      </span>
      <span ref={small} className="wm-e" aria-hidden>
        {ECOSYSTEM.map((c, i) => (
          <i key={i}>{c}</i>
        ))}
        <b ref={line} className="wm-line" />
      </span>
    </span>
  );
}
