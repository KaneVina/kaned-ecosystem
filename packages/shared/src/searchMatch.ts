import { foldVi } from './deck.js';

/** Lower-case, accents and đ folded, punctuation as spaces: "Thời khoá biểu!" → "thoi khoa bieu". */
export const foldSearch = (s: string) =>
  foldVi(String(s ?? ''))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Abbreviations and other words people type for the same thing. Each key, when typed as a whole word, also searches
 * for its expansion.
 */
export const SEARCH_SYNONYMS: Record<string, string> = {
  tkb: 'thoi khoa bieu',
  lich: 'thoi khoa bieu',
  gpa: 'tinh gpa diem',
  diem: 'tinh gpa diem',
  'ai thi': 'phong thi ao',
  thi: 'phong thi ao luyen de',
  vec: 'phong thi ao',
  flashcard: 'luyen de',
  quiz: 'luyen de',
  de: 'luyen de',
  gv: 'giang vien',
  thay: 'giang vien',
  co: 'giang vien',
  ocr: 'anh thanh chu',
  scan: 'anh thanh chu',
  cite: 'trich dan',
  apa: 'trich dan',
  ieee: 'trich dan',
  pdf: 'cong cu pdf',
  vote: 'bieu quyet',
  poll: 'bieu quyet',
  hop: 'bieu quyet hen hop',
  ve: 'bang trang',
  draw: 'bang trang',
  git: 'kagit',
  github: 'kagit',
  setting: 'cai dat',
  profile: 'ho so',
  upload: 'tai len',
};

export interface Searchable {
  label: string;
  keywords?: readonly string[];
}

/**
 * How well `query` matches an entry: 0 = no match; otherwise exact label > label prefix > every word at a word start
 * in the label > keyword/synonym match > substring. Words may come in any order; accents are optional.
 */
export function matchScore(query: string, item: Searchable): number {
  const q = foldSearch(query);
  if (!q) return 0;
  const label = foldSearch(item.label);
  const kw = foldSearch((item.keywords ?? []).join(' '));
  if (label === q) return 100;
  if (label.startsWith(q)) return 80;
  const words = q.split(' ');
  const labelWords = label.split(' ');
  const kwWords = kw.split(' ');
  const atStart = (list: string[], w: string) => list.some((x) => x.startsWith(w));
  if (words.every((w) => atStart(labelWords, w))) return 60;
  const hay = `${label} ${kw}`;
  const hayWords = [...labelWords, ...kwWords];
  if (words.every((w) => atStart(hayWords, w))) return 40;
  // Synonyms: the whole query, or one of its words, stands for a phrase found in the entry.
  const syn = SEARCH_SYNONYMS[q] ?? words.map((w) => SEARCH_SYNONYMS[w]).find(Boolean);
  if (syn && hay.includes(syn)) return 35;
  if (words.every((w) => w.length >= 2 && hay.includes(w))) return 20;
  return 0;
}

/** Entries that match, best first (ties keep their order). */
export function rankMatches<T extends Searchable>(query: string, items: readonly T[]): T[] {
  return items
    .map((item, i) => ({ item, i, s: matchScore(query, item) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.item);
}

/**
 * Search history merged into real results: a history entry that names a result (same text, accents and case
 * ignored) becomes that row's mark and moves it first in its group; the rest of the history that matches the
 * query stays below, at most `rest`.
 */
export function mergeHistory<T>(history: readonly string[], query: string, results: readonly T[], textsOf: (r: T) => string[], rest = 2) {
  const fq = foldSearch(query);
  const used = new Set<string>();
  const marked = new Map<T, string>();
  for (const r of results) {
    const texts = textsOf(r).map(foldSearch);
    const h = history.find((x) => !used.has(x) && texts.includes(foldSearch(x)));
    if (h) {
      used.add(h);
      marked.set(r, h);
    }
  }
  const ordered = [...results.filter((r) => marked.has(r)), ...results.filter((r) => !marked.has(r))];
  const leftover = history.filter((x) => !used.has(x) && foldSearch(x) !== fq && (!fq || foldSearch(x).includes(fq))).slice(0, rest);
  return { ordered, marked, leftover };
}
