/*
 * Text search helpers shared by Decks, the library and the subjects list.
 * Kept free of app imports so tests can load them directly.
 */

/** Lower-case and strip Vietnamese accents, so "cau truc" finds "Cấu trúc". */
export function fold(s: string) {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

/**
 * The whole query as one literal phrase, like a code editor's find box:
 * case kept when `cs`, only whole words when `ww`. Spaces match any run of spaces.
 */
export function exactPattern(q: string, cs: boolean, ww: boolean): RegExp | null {
  const t = q.trim();
  if (!t) return null;
  let src = t
    .split(/\s+/)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('\\s+');
  if (ww) src = `(?<![\\p{L}\\p{N}_])${src}(?![\\p{L}\\p{N}_])`;
  return new RegExp(src, cs ? 'gu' : 'giu');
}
