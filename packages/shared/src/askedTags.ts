/**
 * Exam-term tags at the start of a question, like `[FA26_B10][SU26_B5] Which language…`.
 * Each tag says the question showed up in that term's exam (term code, then the block length in weeks),
 * so the number of tags is how often it has been asked.
 */

export interface AskedTag {
  /** The tag as written, upper-case, and what people pick and read: FA26_B10 (FA26 when it has no block). */
  code: string;
  /** Term part of the code: FA26. */
  term: string;
  /** Block length in weeks (B5 → 5, B10 → 10), when the tag has one. */
  block: number | null;
  /** Orders terms in time: year × 10 + season (SP 1, SU 2, FA 3). */
  rank: number;
  /** Same as `code`, kept as the display name. */
  label: string;
  /** A retake exam (suffix _RE) is its own exam, separate from the first sitting. */
  retake: boolean;
}

const SEASON: Record<string, number> = { SP: 1, SU: 2, FA: 3 };
const GROUP = /^\s*\[([^\]\[]*)\]/;
/**
 * One exam inside a bracket: a term code (SU25) followed by any number of parts:
 * SU22_B10, FA23_B10_RE, SP25_B10_C2, SU24_B10_2, SU23_TE2, "SU26 Block 5".
 */
const ITEM = /^([A-Za-z]{2})\s?(\d{2})((?:\s*[_\- ]?\s*[A-Za-z0-9]+)*)$/;

/** Time order of a term code such as "SU26"; 0 when it does not look like one, or names no season ("ES20"). */
export function termRank(term: string): number {
  const m = /^([A-Za-z]{2})(\d{2})$/.exec(term.trim());
  const season = m && SEASON[m[1].toUpperCase()];
  return season ? Number(m[2]) * 10 + season : 0;
}

/**
 * Takes the leading `[…]` groups off a question and returns the exams in them, newest first, with the clean text.
 * A group may hold one exam or several separated by commas: `[SU22_B10, FA23_B10_RE]`.
 * A bracket that is not made only of exam codes (`[Note]`) is left in the text.
 */
export function splitAskedTags(text: string): { tags: AskedTag[]; text: string } {
  let rest = text;
  const seen = new Map<string, AskedTag>();
  for (;;) {
    const m = GROUP.exec(rest);
    if (!m) break;
    const items = m[1].split(/[,;]+|\s{2,}/).map((x) => x.trim()).filter(Boolean);
    const parsed = items.map((x) => ITEM.exec(x));
    if (!items.length || parsed.some((x) => !x)) break;
    for (const p of parsed) {
      const term = `${p![1].toUpperCase()}${p![2]}`;
      // "Block 5" / "B5" → B5; everything else is kept as written, upper-case.
      const parts = p![3]
        .replace(/block\s*(\d+)/gi, 'B$1')
        .split(/[\s_\-]+/)
        .filter(Boolean)
        .map((x) => x.toUpperCase());
      const blockPart = parts.find((x) => /^B\d+$/.test(x));
      const block = blockPart ? Number(blockPart.slice(1)) : null;
      const retake = parts.some((x) => /^(RE|RETAKE|RESIT)$/.test(x));
      const code = [term, ...parts.map((x) => (/^(RETAKE|RESIT)$/.test(x) ? 'RE' : x))].join('_');
      if (!seen.has(code)) seen.set(code, { code, term, block, rank: termRank(term), label: code, retake });
    }
    rest = rest.slice(m[0].length);
  }
  if (!seen.size) return { tags: [], text };
  const tags = [...seen.values()].sort(
    (a, b) => b.rank - a.rank || Number(b.retake) - Number(a.retake) || (b.block ?? 0) - (a.block ?? 0),
  );
  return { tags, text: rest.replace(/^\s+/, '') };
}

/** Just the clean text, for places that must not show the tags (an exam paper, say). */
export const stripAskedTags = (text: string) => splitAskedTags(text).text;

/**
 * Which exams a filter lets through. `code` is a full tag code such as FA26_B10:
 * "only" is exactly that exam, "from" is that exam's term and every later term.
 */
export type TermFilter = { mode: 'only' | 'from'; code: string };

export function matchesTermFilter(tags: AskedTag[], f: TermFilter | null): boolean {
  if (!f) return true;
  const rank = termRank(f.code.split('_')[0]);
  return tags.some((t) => (f.mode === 'only' ? t.code === f.code : t.rank >= rank));
}

/** "only:SU26" / "from:SU26" ⇄ filter, so it can sit in a <select>. */
export const termFilterKey = (f: TermFilter | null) => (f ? `${f.mode}:${f.code}` : '');
export function parseTermFilter(key: string): TermFilter | null {
  const m = /^(only|from):([A-Z]{2}\d{2}(?:_[A-Z0-9]+)*)$/.exec(key);
  return m ? { mode: m[1] as 'only' | 'from', code: m[2] } : null;
}

/**
 * The most recent exam term among tagged texts (questions, PE papers): "FA26".
 * Terms order by year, then SP < SU < FA; block, retake and other suffixes (_B10, _RE, _C2, _TE2) are ignored.
 * Null when nothing is tagged.
 */
export function latestTerm(texts: Iterable<string | null | undefined>): string | null {
  let best: AskedTag | null = null;
  for (const text of texts) {
    if (!text) continue;
    for (const t of splitAskedTags(text).tags) if (t.rank > 0 && (!best || t.rank > best.rank)) best = t;
  }
  return best ? best.term : null;
}
