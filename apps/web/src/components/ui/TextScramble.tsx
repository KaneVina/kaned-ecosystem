import { useEffect, useRef, useState } from 'react';

const GLYPHS = 'ABCDEGHIKLMNOPQRSTUVXYĐƠƯÂÊÔ0123456789#%&*+=/<>';

/**
 * A title that turns from one word to the next through scrambled letters, one line, without moving the
 * layout: every word is laid out underneath (hidden) so the box keeps the width of the longest. Screen readers
 * hear the first word only; with reduced motion the words simply swap.
 */
export function TextScramble({ words, interval = 5200, className }: { words: string[]; interval?: number; className?: string }) {
  const [text, setText] = useState<Array<{ ch: string; scrambled: boolean }>>(() => [...words[0]].map((ch) => ({ ch, scrambled: false })));
  const index = useRef(0);
  const frame = useRef(0);

  useEffect(() => {
    if (words.length < 2) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let timer = 0;
    const run = (from: string, to: string) => {
      const len = Math.max(from.length, to.length);
      // Each letter waits a little, scrambles a little, then settles; later letters settle later.
      const plan = Array.from({ length: len }, (_, i) => {
        const start = Math.floor(Math.random() * 14) + i * 1.1;
        return { from: from[i] ?? '', to: to[i] ?? '', start, end: start + 18 + Math.floor(Math.random() * 16), glyph: '' };
      });
      let f = 0;
      let beat = 0;
      const tick = () => {
        let done = 0;
        const out = plan.map((p) => {
          if (f >= p.end) {
            done += 1;
            return { ch: p.to, scrambled: false };
          }
          if (f >= p.start) {
            if (!p.glyph || Math.random() < 0.15) p.glyph = p.to === ' ' ? ' ' : GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
            return { ch: p.glyph, scrambled: p.to !== ' ' };
          }
          return { ch: p.from, scrambled: false };
        });
        setText(out.filter((c) => c.ch !== ''));
        if (done < plan.length) {
          // One step every other frame (about 30 a second) so the letters can be seen turning.
          beat += 1;
          if (beat % 2 === 0) f += 1;
          frame.current = requestAnimationFrame(tick);
        }
      };
      cancelAnimationFrame(frame.current);
      tick();
    };
    const next = () => {
      if (document.visibilityState !== 'visible') return;
      const from = words[index.current];
      index.current = (index.current + 1) % words.length;
      const to = words[index.current];
      if (reduce) setText([...to].map((ch) => ({ ch, scrambled: false })));
      else run(from, to);
    };
    timer = window.setInterval(next, interval);
    return () => {
      window.clearInterval(timer);
      cancelAnimationFrame(frame.current);
    };
  }, [words, interval]);

  return (
    <span className={['scramble', className].filter(Boolean).join(' ')}>
      <span className="sr-only">{words[0]}</span>
      <span className="scramble-sizer" aria-hidden>
        {words.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </span>
      <span className="scramble-live" aria-hidden>
        {text.map((c, i) => (c.scrambled ? <span key={i} className="scramble-ch">{c.ch}</span> : c.ch))}
      </span>
    </span>
  );
}
