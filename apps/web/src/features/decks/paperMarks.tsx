import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Eraser, Underline } from 'lucide-react';
import { useToast } from '@/providers/ToastProvider';
import { addSelectionAction } from '@/lib/selectionActions';
import { useTranslateEnabled } from '@/lib/translatePref';

/*
 * Underlining phrases in a paper. Select words in the paper and press "Gạch chân": the phrase
 * gets a dotted red underline, kept on this device for this paper. Double-click an underlined
 * phrase to copy it, e.g. into the answer box. The underline is drawn with the CSS Custom
 * Highlight API, so the paper's own markup is never touched.
 */

interface Mark {
  /** Where the phrase starts in the paper's text. */
  s: number;
  t: string;
}

const HL = 'kd-paper-mark';
/** Longer than this is not a phrase to underline, and not something to hand to the clipboard. */
const MAX_LEN = 400;

const supported = () => typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined';

const read = (key: string): Mark[] => {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? v.filter((m) => typeof m?.s === 'number' && typeof m?.t === 'string') : [];
  } catch {
    return [];
  }
};
const write = (key: string, marks: Mark[]) => {
  try {
    if (marks.length) localStorage.setItem(key, JSON.stringify(marks));
    else localStorage.removeItem(key);
  } catch {
    /* storage blocked: the marks last for this visit */
  }
};

/** Offset of a point inside the container, counted in text characters. */
function offsetOf(root: Node, node: Node, offset: number): number {
  if (node.nodeType !== Node.TEXT_NODE) {
    // A point between elements: count the text before that child.
    const r = document.createRange();
    r.setStart(root, 0);
    r.setEnd(node, offset);
    return r.toString().length;
  }
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n = 0;
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    if (t === node) return n + offset;
    n += t.textContent?.length ?? 0;
  }
  return n;
}

/** A DOM range for characters [s, e) of the container's text. */
function rangeOf(root: Node, s: number, e: number): Range | null {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const r = document.createRange();
  let n = 0;
  let started = false;
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    const len = t.textContent?.length ?? 0;
    if (!started && s <= n + len) {
      r.setStart(t, Math.max(0, s - n));
      started = true;
    }
    if (started && e <= n + len) {
      r.setEnd(t, Math.max(0, e - n));
      return r;
    }
    n += len;
  }
  return null;
}

/** Where a saved phrase is now: at its offset if the text there still matches, else its first occurrence. */
function locate(text: string, m: Mark): number {
  if (text.slice(m.s, m.s + m.t.length) === m.t) return m.s;
  return text.indexOf(m.t);
}

function caretOffset(root: HTMLElement, x: number, y: number): number | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  const pos = doc.caretPositionFromPoint?.(x, y);
  if (pos && root.contains(pos.offsetNode)) return offsetOf(root, pos.offsetNode, pos.offset);
  const r = doc.caretRangeFromPoint?.(x, y);
  if (r && root.contains(r.startContainer)) return offsetOf(root, r.startContainer, r.startOffset);
  return null;
}

/**
 * Underlines and copying for one paper body. `deps` re-draw the underlines when the body's
 * text changes (another language, the whole paper opened).
 */
export function usePaperMarks(body: RefObject<HTMLElement | null>, key: string | null, deps: unknown[]) {
  const toast = useToast();
  const [marks, setMarks] = useState<Mark[]>(() => (key ? read(key) : []));
  const [bar, setBar] = useState<{ x: number; y: number; s: number; e: number; hit: number[] } | null>(null);
  const on = Boolean(key) && supported();

  useEffect(() => {
    setMarks(key ? read(key) : []);
  }, [key]);

  const save = useCallback(
    (next: Mark[]) => {
      setMarks(next);
      if (key) write(key, next);
    },
    [key],
  );

  const translating = useRef(false);
  translating.current = useTranslateEnabled();
  const marksRef = useRef(marks);
  marksRef.current = marks;

  /** The current selection inside the paper, trimmed, with the underlines it touches. */
  const fromSelection = useCallback(() => {
    const root = body.current;
    const sel = window.getSelection();
    if (!root || !sel || sel.isCollapsed || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    if (!root.contains(r.commonAncestorContainer)) return null;
    const s = offsetOf(root, r.startContainer, r.startOffset);
    const e = offsetOf(root, r.endContainer, r.endOffset);
    const text = root.textContent ?? '';
    const raw = text.slice(s, e);
    const a = s + (raw.length - raw.trimStart().length);
    const b = e - (raw.length - raw.trimEnd().length);
    if (b <= a) return null;
    const hit = marksRef.current
      .map((m, i) => ({ i, at: locate(text, m), len: m.t.length }))
      .filter((m) => m.at >= 0 && m.at < b && m.at + m.len > a)
      .map((m) => m.i);
    const box = r.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top, s: a, e: b, hit };
  }, [body]);

  // Draw the underlines.
  useLayoutEffect(() => {
    const root = body.current;
    if (!on || !root) return;
    const text = root.textContent ?? '';
    const hl = new Highlight();
    for (const m of marks) {
      const s = locate(text, m);
      if (s < 0) continue;
      const r = rangeOf(root, s, s + m.t.length);
      if (r) hl.add(r);
    }
    CSS.highlights.set(HL, hl);
    return () => {
      CSS.highlights.delete(HL);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, marks, body, ...deps]);

  // A selection inside the paper offers "Gạch chân" (or "Bỏ gạch chân" over an underline).
  useEffect(() => {
    const root = body.current;
    if (!on || !root) return;
    const check = () => {
      if (translating.current) return setBar(null);
      setBar(fromSelection());
    };
    const up = () => window.setTimeout(check, 0);
    root.addEventListener('mouseup', up);
    root.addEventListener('keyup', up);
    root.addEventListener('touchend', up);
    const off = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) setBar(null);
    };
    document.addEventListener('selectionchange', off);
    window.addEventListener('scroll', off, true);
    return () => {
      root.removeEventListener('mouseup', up);
      root.removeEventListener('keyup', up);
      root.removeEventListener('touchend', up);
      document.removeEventListener('selectionchange', off);
      window.removeEventListener('scroll', off, true);
    };
  }, [on, body, marks]);

  // Double-click an underline: copy that phrase.
  useEffect(() => {
    const root = body.current;
    if (!on || !root) return;
    const dbl = (ev: MouseEvent) => {
      const at = caretOffset(root, ev.clientX, ev.clientY);
      if (at == null) return;
      const text = root.textContent ?? '';
      const m = marks.find((x) => {
        const s = locate(text, x);
        return s >= 0 && at >= s && at <= s + x.t.length;
      });
      if (!m) return;
      ev.preventDefault();
      window.getSelection()?.removeAllRanges();
      setBar(null);
      const phrase = m.t.replace(/\s+/g, ' ').trim();
      navigator.clipboard?.writeText(phrase).then(
        () => toast.success('Đã sao chép', phrase.length > 80 ? `${phrase.slice(0, 80)}…` : phrase),
        () => toast.error('Không sao chép được'),
      );
    };
    root.addEventListener('dblclick', dbl);
    return () => root.removeEventListener('dblclick', dbl);
  }, [on, body, marks, toast]);

  const apply = (b = bar) => {
    const root = body.current;
    if (!b || !root) return;
    const bar = b;
    const text = root.textContent ?? '';
    if (bar.hit.length) {
      save(marks.filter((_, i) => !bar.hit.includes(i)));
    } else {
      const t = text.slice(bar.s, bar.e);
      if (t.length > MAX_LEN) {
        toast.info('Đoạn chọn quá dài', 'Chọn một cụm ngắn hơn 400 ký tự để gạch chân.');
        return;
      }
      save([...marks, { s: bar.s, t }].sort((a, b) => a.s - b.s));
    }
    window.getSelection()?.removeAllRanges();
    setBar(null);
  };

  // With "dịch khi bôi đen" on, the underline button lives in the translate card instead.
  const applyRef = useRef(apply);
  applyRef.current = apply;
  useEffect(() => {
    if (!on) return;
    return addSelectionAction(() => {
      if (!translating.current) return null;
      const b = fromSelection();
      if (!b) return null;
      return { key: 'paper-mark', label: b.hit.length ? 'Bỏ gạch chân' : 'Gạch chân', kind: b.hit.length ? 'erase' : 'underline', run: () => applyRef.current(b) };
    });
  }, [on, fromSelection]);

  const toolbar =
    on && bar
      ? createPortal(
          <div className="pm-bar" style={{ left: bar.x, top: bar.y }} role="toolbar" aria-label="Gạch chân trong đề" onMouseDown={(e) => e.preventDefault()}>
            <button type="button" onClick={() => apply()} aria-label={bar.hit.length ? 'Bỏ gạch chân' : 'Gạch chân'} title={bar.hit.length ? 'Bỏ gạch chân' : 'Gạch chân'}>
              {bar.hit.length ? <Eraser className="ic ic-sm" /> : <Underline className="ic ic-sm" />}
            </button>
          </div>,
          document.body,
        )
      : null;

  return { on, count: marks.length, clear: () => save([]), toolbar };
}
