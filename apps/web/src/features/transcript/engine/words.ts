/** A stretch of speech with its times in seconds. */
export interface Span {
  s: number;
  e: number;
  t: string;
}

const LONG = 13; // seconds a line may run before it breaks at the next good spot
const PAUSE = 0.7; // a silence this long starts a new line

/** Words with times → lines people can read: broken at the end of a sentence, at a pause, or when too long. */
export function linesOf(words: Span[]): Span[] {
  const out: Span[] = [];
  let cur: Span | null = null;
  for (const [i, w] of words.entries()) {
    if (!cur) cur = { ...w };
    else {
      cur.t += ` ${w.t}`;
      cur.e = w.e;
    }
    const next = words[i + 1];
    const gap = next ? next.s - w.e : Infinity;
    const run = cur.e - cur.s;
    const ends = /[.?!…]["”)]?$/.test(w.t) && !/^\d+\.$/.test(w.t);
    if (gap >= PAUSE || (ends && run > 1.2) || (run > LONG && /[,;:]$/.test(w.t)) || run > LONG * 1.6) {
      out.push(cur);
      cur = null;
    }
  }
  if (cur) out.push(cur);
  return out;
}

const upperFirst = (t: string) => t.replace(/^["“(\s]*\p{L}/u, (c) => c.toLocaleUpperCase('vi'));

/**
 * Lines of the next window, fitted after the ones already written: a sentence starts with a capital letter, and
 * a line repeated over and over (what a model does on music or noise) is kept once.
 */
export function joinLines(done: Span[], next: Span[]): Span[] {
  const out: Span[] = [];
  let last = done[done.length - 1];
  for (const line of next) {
    const t = line.t.replace(/\s+/g, ' ').trim();
    if (!/[\p{L}\p{N}]/u.test(t)) continue;
    const key = (x: string) => x.toLocaleLowerCase('vi').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (last && key(last.t) === key(t) && line.s - last.e < 1.5) {
      last.e = Math.max(last.e, line.e);
      continue;
    }
    last = { s: line.s, e: Math.max(line.e, line.s), t: !last || /[.?!…]["”)]?$/.test(last.t) ? upperFirst(t) : t };
    out.push(last);
  }
  return out;
}
