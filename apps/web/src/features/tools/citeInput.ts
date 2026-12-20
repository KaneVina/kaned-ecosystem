import { citationInputKind } from '@kaned/shared';

/*
 * The citation box's keyboard and hint logic, kept pure for the tests.
 */

export interface EnterKey {
  key: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  /** True while an IME (Vietnamese Telex, VNI…) is composing: its Enter belongs to the IME. */
  isComposing?: boolean;
  keyCode?: number;
}

/**
 * What a key press in the box does: 'submit' adds the source, 'default' lets the
 * textarea handle it (a newline, or the IME's own Enter).
 * One line: Enter submits, Shift+Enter breaks the line. Several lines: Enter breaks
 * the line, Ctrl/⌘+Enter submits. Never while composing.
 */
export function enterAction(e: EnterKey, value: string): 'submit' | 'default' {
  if (e.key !== 'Enter') return 'default';
  if (e.isComposing || e.keyCode === 229) return 'default';
  if (e.ctrlKey || e.metaKey) return 'submit';
  if (e.shiftKey) return 'default';
  return value.includes('\n') ? 'default' : 'submit';
}

/** The shortcut line under the box. */
export const shortcutHint = (value: string) => (value.includes('\n') ? 'Ctrl/⌘+Enter để thêm' : 'Enter để thêm · Shift+Enter xuống dòng');

/** What the box recognised, for the chip under it; null while empty. */
export function inputKindLabel(raw: string): string | null {
  if (!raw.trim()) return null;
  switch (citationInputKind(raw).kind) {
    case 'doi':
      return 'DOI';
    case 'bibtex':
      return 'BibTeX';
    case 'url':
      return 'Đường dẫn trang web';
    default:
      return 'Văn bản: sẽ dùng làm tiêu đề';
  }
}
