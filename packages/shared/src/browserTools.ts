/** Pure helpers for the in-browser tools (PDF, OCR, citations, whiteboard). Nothing here touches files or the DOM. */

/** Limits that keep a tab from running out of memory. */
export const PDF_LIMITS = { fileBytes: 100 * 1024 * 1024, files: 30, pages: 500, imagePixels: 40_000_000 } as const;
export const OCR_LIMITS = { images: 20, fileBytes: 25 * 1024 * 1024, maxPixels: 16_000_000 } as const;

/**
 * "1-3, 5, 8-" → 0-based page indexes in the order written, within `count` pages. Null when the text is not a
 * valid list (a page out of range, a reversed range, letters).
 */
export function parsePageRanges(text: string, count: number): number[] | null {
  const out: number[] = [];
  const parts = text.split(/[,;\s]+/).filter(Boolean);
  if (!parts.length) return null;
  for (const part of parts) {
    const m = /^(\d+)?(?:\s*(-)\s*(\d+)?)?$/.exec(part);
    if (!m || (!m[1] && !m[3])) return null;
    const a = m[1] ? Number(m[1]) : 1;
    const b = m[2] ? (m[3] ? Number(m[3]) : count) : a;
    if (a < 1 || b > count || a > b) return null;
    for (let p = a; p <= b; p++) out.push(p - 1);
  }
  return out;
}

/** The list with the item at `from` moved to `to` (drag to reorder). */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = list.slice();
  if (from < 0 || from >= next.length) return next;
  const [item] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, item as T);
  return next;
}

/** A rotation turned by `delta` degrees, always 0, 90, 180 or 270. */
export const turn = (rotation: number, delta: number) => (((rotation + delta) % 360) + 360) % 360;

/** Scale that brings an image under `maxPixels` (1 when it already fits). */
export function fitScale(width: number, height: number, maxPixels: number): number {
  const px = width * height;
  return px <= maxPixels || px <= 0 ? 1 : Math.sqrt(maxPixels / px);
}

/** What a citation input looks like: a DOI (bare, doi: or doi.org link), BibTeX, another web address, or plain text. */
export type CitationInputKind = 'doi' | 'bibtex' | 'url' | 'text';
export function citationInputKind(raw: string): { kind: CitationInputKind; value: string } {
  const s = raw.trim();
  const doi = /^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?(10\.\d{4,9}\/\S+)$/i.exec(s);
  if (doi) return { kind: 'doi', value: doi[1]!.replace(/[.,;]+$/, '') };
  if (/^@\w+\s*\{/.test(s)) return { kind: 'bibtex', value: s };
  if (/^https?:\/\/\S+$/i.test(s)) return { kind: 'url', value: s };
  return { kind: 'text', value: s };
}

/** The fields a reference needs before it can be cited, by type; the user fills what is missing (nothing is guessed). */
export const CITATION_REQUIRED: Record<string, string[]> = {
  'article-journal': ['title', 'author', 'issued', 'container-title'],
  book: ['title', 'author', 'issued', 'publisher'],
  chapter: ['title', 'author', 'issued', 'container-title', 'publisher'],
  webpage: ['title', 'URL', 'issued'],
  report: ['title', 'author', 'issued', 'publisher'],
  thesis: ['title', 'author', 'issued', 'publisher'],
};

interface CslLike {
  type?: string;
  title?: string;
  author?: { family?: string; given?: string; literal?: string }[];
  issued?: { 'date-parts'?: (number | string)[][] };
  [key: string]: unknown;
}

export function missingCitationFields(item: CslLike): string[] {
  const need = CITATION_REQUIRED[item.type ?? ''] ?? ['title', 'author', 'issued'];
  return need.filter((f) => {
    if (f === 'author') return !item.author?.some((a) => (a.family ?? a.literal ?? '').trim());
    if (f === 'issued') return !item.issued?.['date-parts']?.[0]?.[0];
    const v = item[f];
    return typeof v !== 'string' || !v.trim();
  });
}

/** "Nguyễn Văn, A" / "Nguyễn Văn A" / "WHO" (one per line) → CSL names. A name without a comma keeps the last word as the family name only for Western order; with a comma, "Family, Given". */
export function parseAuthors(text: string): { family?: string; given?: string; literal?: string }[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const c = l.indexOf(',');
      if (c > 0) return { family: l.slice(0, c).trim(), given: l.slice(c + 1).trim() };
      return { literal: l };
    });
}

/**
 * A FuExam link the "Ảnh đề thành bộ đề" extension can open: one exam (/threads/…) or a whole subject (/forums/…),
 * cut down to its plain address ("/unread", "/page-2", "#post-9" removed). Null for anything else.
 */
export function examLink(raw: string): string | null {
  const s = raw.trim();
  if (!s || /\s/.test(s)) return null;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  if (!/^(www\.)?fuexam\.me$/i.test(u.hostname)) return null;
  const m = /^\/(threads|forums)\/([^/]+\.\d+|\d+)(?:\/|$)/.exec(u.pathname);
  return m ? `https://fuexam.me/${m[1]}/${m[2]}/` : null;
}
