import { useEffect } from 'react';

/*
 * Copy guard for deck pages. Anything rearranged from the real text can be pieced back
 * together (a chatbot rebuilt the old word-shuffled copies), so the clipboard gets nothing
 * of it: random letters, accents and look-alike characters of about the same length,
 * generated fresh each time and independent of what was selected, between two copies of the
 * ownership notice. There is no information left to recover. Typing into inputs is left alone.
 */

const ZW = ['​', '‌', '‍', '⁠'];
// Latin → Cyrillic/Greek look-alikes: the paste looks like letters but matches nothing.
const LOOK: Record<string, string> = { a: 'а', c: 'с', e: 'е', o: 'о', p: 'р', x: 'х', y: 'у', i: 'і', A: 'Α', B: 'Β', E: 'Ε', H: 'Η', K: 'Κ', M: 'Μ', O: 'Ο', P: 'Ρ', T: 'Τ', X: 'Χ' };
export const COPY_NOTICE =
  'Đây là nội dung thuộc quyền sở hữu của KANED, mọi hành vi sao chép và khôi phục là vi phạm pháp luật dưới mọi hình thức. Không có trường hợp ngoại lệ';
const rnd = (n: number) => Math.floor(Math.random() * n);

const POOL = [...'abcdeghiklmnopqrstuvxyđăâêôơư', ...Object.values(LOOK)];
const MARKS = ['\u0300', '\u0301', '\u0303', '\u0309', '\u0323', '\u0306', '\u0302', '\u031B'];

/** Noise the length of the selection; nothing in it comes from the selection. */
export function scramble(text: string) {
  const len = Math.min(4000, Math.max(40, [...text.replace(/\s+/g, '')].length));
  const glyphs = Array.from({ length: len }, () => {
    let c = POOL[rnd(POOL.length)]!;
    if (Math.random() < 0.3) c += MARKS[rnd(MARKS.length)];
    if (Math.random() < 0.35) c += ZW[rnd(ZW.length)];
    return c;
  });
  const words: string[] = [];
  for (let i = 0; i < glyphs.length; ) {
    const n = 2 + rnd(6);
    words.push(glyphs.slice(i, i + n).join(''));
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
