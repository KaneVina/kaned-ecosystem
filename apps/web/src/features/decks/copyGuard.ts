import { useEffect } from 'react';

/*
 * Copy guard for deck pages. Whatever is copied comes out as noise that cannot be put back:
 * the text is split into letters with the Vietnamese accents torn off (NFD), every letter and
 * accent of the whole selection is shuffled together, some letters are swapped for look-alikes
 * from other alphabets, invisible characters are sprinkled in, and the result is cut into fake
 * words of random length. No word, order or accent survives. An ownership notice goes on top and
 * at the end. Typing into inputs and text areas is left alone.
 */

const ZW = ['​', '‌', '‍', '⁠'];
// Latin → Cyrillic/Greek look-alikes: the paste looks like letters but matches nothing.
const LOOK: Record<string, string> = { a: 'а', c: 'с', e: 'е', o: 'о', p: 'р', x: 'х', y: 'у', i: 'і', A: 'Α', B: 'Β', E: 'Ε', H: 'Η', K: 'Κ', M: 'Μ', O: 'Ο', P: 'Ρ', T: 'Τ', X: 'Χ' };
export const COPY_NOTICE =
  'Đây là nội dung thuộc quyền sở hữu của KANED, mọi hành vi sao chép và khôi phục là vi phạm pháp luật dưới mọi hình thức. Không có trường hợp ngoại lệ';
const rnd = (n: number) => Math.floor(Math.random() * n);

function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [b[i], b[j]] = [b[j]!, b[i]!];
  }
  return b;
}

export function scramble(text: string) {
  const glyphs = [...text.normalize('NFD').replace(/\s+/g, '')];
  if (!glyphs.length) return '';
  const mixed = shuffle(glyphs).map((c) => {
    const swap = LOOK[c] && Math.random() < 0.45 ? LOOK[c] : c;
    return swap + (Math.random() < 0.35 ? ZW[rnd(ZW.length)] : '');
  });
  const words: string[] = [];
  for (let i = 0; i < mixed.length; ) {
    const n = 2 + rnd(6);
    words.push(mixed.slice(i, i + n).join(''));
    i += n;
  }
  const lines: string[] = [];
  for (let i = 0; i < words.length; ) {
    const n = 6 + rnd(8);
    lines.push(words.slice(i, i + n).join(' '));
    i += n;
  }
  return `${COPY_NOTICE}\n\n${lines.join('\n')}\n\n${COPY_NOTICE}`;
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
      const out = scramble(sel.toString());
      e.clipboardData.setData('text/plain', out);
      // Rich-text targets (Word, Docs) get the same noise, not the formatted original.
      e.clipboardData.setData('text/html', `<p>${out.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!).replace(/\n/g, '<br>')}</p>`);
    };
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCopy);
    return () => {
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCopy);
    };
  }, [root, enabled]);
}
