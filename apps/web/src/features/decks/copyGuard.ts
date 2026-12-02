import { useEffect } from 'react';

/*
 * Copy guard for deck pages. Copying question text gives scrambled text:
 * words in each line are shuffled and the letters inside each word are
 * mixed, with invisible characters in between, so a paste is unusable.
 * Typing into inputs and text areas is left alone.
 */

const ZW = ['​', '‌', '‍', '⁠'];
const rnd = (n: number) => Math.floor(Math.random() * n);

function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [b[i], b[j]] = [b[j]!, b[i]!];
  }
  return b;
}

function scrambleWord(w: string) {
  const chars = [...w];
  if (chars.length < 3) return chars.map((c) => c + ZW[rnd(ZW.length)]).join('');
  const mid = shuffle(chars.slice(1, -1));
  return [chars[0], ...mid, chars[chars.length - 1]].map((c) => c + (Math.random() < 0.5 ? ZW[rnd(ZW.length)] : '')).join('');
}

export function scramble(text: string) {
  return text
    .split('\n')
    .map((line) => shuffle(line.split(/\s+/).filter(Boolean)).map(scrambleWord).join(' '))
    .join('\n');
}

const editable = (n: Node | null) => {
  const el = n instanceof Element ? n : n?.parentElement;
  return Boolean(el?.closest('input, textarea, [contenteditable="true"]'));
};

/** Scrambles anything copied from inside `root` (a CSS selector). Off for staff. */
export function useCopyGuard(root: string, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onCopy = (e: ClipboardEvent) => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !e.clipboardData) return;
      const anchor = sel.anchorNode;
      const inside = anchor instanceof Element ? anchor.closest(root) : anchor?.parentElement?.closest(root);
      if (!inside || editable(anchor)) return;
      e.preventDefault();
      e.clipboardData.setData('text/plain', scramble(sel.toString()));
    };
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCopy);
    return () => {
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCopy);
    };
  }, [root, enabled]);
}
