/** One place that builds the links people share, so practice sets and notices stay consistent. */
export type ShareType = 'deck' | 'notice';

/** Deck: its page (the login screen sends a signed-out visitor back to it). Notice: the dashboard, which opens that notice. */
export function buildShareUrl(type: ShareType, id: string) {
  const path = type === 'deck' ? `/app/flashcards/${encodeURIComponent(id)}` : `/app?notice=${encodeURIComponent(id)}`;
  return `${window.location.origin}${path}`;
}

/** Copies text to the clipboard, with a textarea fallback for older browsers. */
export async function copyText(text: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the textarea route */
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}
