import { useLayoutEffect, useRef, type KeyboardEvent, type MouseEvent } from 'react';

/** Which letter of `el` was clicked, so the caret lands there. */
function letterAt(el: HTMLElement, x: number, y: number): number | null {
  const d = document as Document & { caretPositionFromPoint?(x: number, y: number): { offsetNode: Node; offset: number } | null; caretRangeFromPoint?(x: number, y: number): Range | null };
  const p = d.caretPositionFromPoint?.(x, y);
  if (p) return el.contains(p.offsetNode) && p.offsetNode.nodeType === Node.TEXT_NODE ? p.offset : null;
  const r = d.caretRangeFromPoint?.(x, y);
  return r && el.contains(r.startContainer) && r.startContainer.nodeType === Node.TEXT_NODE ? r.startOffset : null;
}

/** The text of a line as read: a click (or Enter) turns it into a field. Dragging still selects it for copying. */
export function ReadText({ text, placeholder, label, lang, className, onEdit }: { text: string; placeholder?: string; label: string; lang: string; className?: string; onEdit: (caret: number | null) => void }) {
  const click = (e: MouseEvent<HTMLParagraphElement>) => {
    const s = window.getSelection();
    if (s && !s.isCollapsed && s.containsNode(e.currentTarget, true)) return;
    onEdit(text ? letterAt(e.currentTarget, e.clientX, e.clientY) : null);
  };
  return (
    <p
      className={className}
      lang={lang}
      role="button"
      tabIndex={0}
      aria-label={`${label}: ${text || placeholder}`}
      title="Bấm để sửa"
      onClick={click}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        onEdit(null);
      }}
    >
      {text || <span className="tr-blank">{placeholder}</span>}
    </p>
  );
}

/** The same text while it is being corrected: a field that looks like the line and grows with it. */
export function EditText({ start, caret, label, lang, className, onChange, onKey, onLeave }: { start: string; caret: number | null; label: string; lang: string; className?: string; onChange: (text: string) => void; onKey: (e: KeyboardEvent<HTMLTextAreaElement>) => void; onLeave: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = () => {
    const el = ref.current!;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };
  useLayoutEffect(() => {
    const el = ref.current!;
    fit();
    el.focus({ preventScroll: true });
    const at = Math.min(caret ?? el.value.length, el.value.length);
    el.setSelectionRange(at, at);
    el.closest('.tr-line')?.scrollIntoView({ block: 'nearest' });
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <textarea
      ref={ref}
      className={className}
      lang={lang}
      rows={1}
      defaultValue={start}
      aria-label={label}
      maxLength={2000}
      spellCheck={false}
      autoComplete="off"
      enterKeyHint="next"
      onChange={(e) => {
        fit();
        onChange(e.target.value);
      }}
      onKeyDown={onKey}
      onBlur={onLeave}
    />
  );
}
