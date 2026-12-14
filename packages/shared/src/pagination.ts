/** Pure paging maths shared by every list's pager (the UI is apps/web components/ui/Pagination). */

export const clampPage = (page: number, totalPages: number) => Math.min(Math.max(1, Math.floor(page) || 1), Math.max(1, totalPages));

export const totalPagesOf = (total: number, size: number) => Math.max(1, Math.ceil(Math.max(0, total) / Math.max(1, size)));

/** 1-based "from–to" of the items a page shows ("Hiển thị 1–24 / 50"); 0–0 for an empty list. */
export function pageRange(page: number, size: number, total: number): { from: number; to: number } {
  if (total <= 0) return { from: 0, to: 0 };
  const p = clampPage(page, totalPagesOf(total, size));
  return { from: (p - 1) * size + 1, to: Math.min(total, p * size) };
}

/** The page that holds the item at 0-based index `index` with pages of `size`. */
export const pageOfIndex = (index: number, size: number) => Math.floor(Math.max(0, index) / Math.max(1, size)) + 1;

/** After the page size changes, the page that keeps the first visible item on screen. */
export const pageAfterResize = (page: number, oldSize: number, newSize: number) => pageOfIndex((Math.max(1, page) - 1) * oldSize, newSize);

/** A page size from the URL or storage, if it is one of the allowed choices. */
export function pickSize(raw: unknown, choices: readonly number[], fallback: number): number {
  const n = Number(raw);
  return choices.includes(n) ? n : fallback;
}

/** Page buttons: first, last, and the neighbours of the current page, with 'gap' where numbers are skipped. */
export function pageWindow(page: number, totalPages: number, around = 1): (number | 'gap')[] {
  const out: (number | 'gap')[] = [];
  let last = 0;
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - page) <= around) {
      if (last && p - last > 1) out.push(p - last === 2 ? last + 1 : 'gap');
      out.push(p);
      last = p;
    }
  }
  return out;
}

/**
 * The library pages decks and documents as one ordered list (decks first). For a page of `size`: which decks
 * it shows, and which documents (offset and count into the document list), so every page but the last is full.
 * Documents are fetched in server pages of the same size.
 */
export function pageSlice(page: number, deckCount: number, size: number) {
  const start = (Math.max(1, page) - 1) * size;
  const end = start + size;
  const docFrom = Math.max(0, start - deckCount);
  const docCount = Math.max(0, end - deckCount) - docFrom;
  return {
    decks: [Math.min(start, deckCount), Math.min(end, deckCount)] as [number, number],
    docFrom,
    docCount,
    /** The server page (of `size`) the first wanted document sits on, and how many to skip on it. */
    firstPage: Math.floor(docFrom / size) + 1,
    skip: docFrom % size,
  };
}

export const pageCount = (deckCount: number, docTotal: number, size: number) => totalPagesOf(deckCount + docTotal, size);
