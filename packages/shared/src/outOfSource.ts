import { splitAskedTags, termRank } from './askedTags.js';
import type { DeckContent, DeckQuestion } from './deck.js';

/**
 * "Câu ngoài luồng": how many questions of an exam had never been asked before it.
 *
 * Terms run SP < SU < FA within a year, then by year. For exam type X (FE or PE) and term T:
 *   total = unique questions tagged with any of T's X exams (SU26_B5, SU26_B10, SU26_B10_RE all belong to SU26)
 *   out   = those of them tagged with no X exam of an earlier term
 *   rate  = out / total
 * The board by sitting (outOfSourceByExam) also counts the earlier sittings of the same term as known, and leaves the
 * oldest term of the deck out of the mean: nothing was asked before it, so its questions look new whatever they are.
 */

export type ExamType = 'FE' | 'PE';

/**
 * FE (multiple choice) or PE (practical): the same rule the deck list uses to count PE questions
 * (decks.service peCount): asked about a PE paper, answered in writing (fewer than two options),
 * or in a chapter marked PE.
 */
export function examTypeOf(q: Pick<DeckQuestion, 'paper' | 'options' | 'chapter'>, peChapters: ReadonlySet<number>): ExamType {
  return q.paper != null || q.options.length < 2 || peChapters.has(q.chapter) ? 'PE' : 'FE';
}

export interface TermRate {
  /** Term code: SU26. */
  term: string;
  total: number;
  out: number;
  /** out / total, 0–1. */
  rate: number;
}

export interface OutOfSource {
  /** The newest terms that have this exam type (up to 3), newest first. */
  terms: TermRate[];
  /** Mean of their rates (0–1), null when no term has this exam type. */
  mean: number | null;
}

/** A question for the count: its identity, exam type and the terms it was asked in. */
export interface OosQuestion {
  id: string;
  type: ExamType;
  terms: string[];
  /** Each exam sitting the question was asked in (term, block, retake); optional for older callers. */
  exams?: OosExam[];
}

/** One exam sitting as written in a tag: SP26_B5_RE → { term: SP26, block: 5, retake: true }. */
export interface OosExam {
  term: string;
  block: number | null;
  retake: boolean;
}

/**
 * The four sittings of a term, as fixed columns of the board, in the order they are taken: the standard exam, its
 * retake, the 5-week block exam and its retake. Other blocks or suffixes (B10, C2, TE2) fold into the standard column
 * by their retake flag. The order matters: a sitting counts every earlier sitting of its own term as already known.
 */
export const OOS_COLUMNS = ['STD', 'RE', 'B5', 'B5_RE'] as const;
export type OosColumn = (typeof OOS_COLUMNS)[number];

export const oosColumnOf = (e: Pick<OosExam, 'block' | 'retake'>): OosColumn =>
  e.block === 5 ? (e.retake ? 'B5_RE' : 'B5') : e.retake ? 'RE' : 'STD';

/** The code shown in a circle: SP26, SP26_RE, SP26_B5, SP26B5_RE. */
export function oosCellCode(term: string, col: OosColumn): string {
  return col === 'STD' ? term : col === 'RE' ? `${term}_RE` : col === 'B5' ? `${term}_B5` : `${term}B5_RE`;
}

export interface ExamCell {
  term: string;
  column: OosColumn;
  code: string;
  total: number;
  out: number;
  rate: number;
}

export interface OosRow {
  term: string;
  /** The oldest term of the deck: what the others are compared with, so it is not in the mean. */
  base: boolean;
  cells: (ExamCell | null)[];
}

/** The mean looks at this many of the newest terms, however many rows are asked for. */
export const OOS_MEAN_TERMS = 3;

export interface OutOfSourceBoard {
  /** The newest terms with this exam type (up to n), OLDEST first; one cell per column, null when that sitting does not exist. */
  rows: OosRow[];
  /** Mean of the rates of the OOS_MEAN_TERMS newest terms, without the base term; null when nothing can be compared. */
  mean: number | null;
}

/** Was the question already asked before this sitting: in an earlier term, or in an earlier sitting of the same term? */
function isKnownBefore(e: { terms: Set<string>; cells: Set<string> }, term: string, rank: number, column: OosColumn): boolean {
  for (const t of e.terms) if (termRank(t) < rank) return true;
  for (const c of OOS_COLUMNS.slice(0, OOS_COLUMNS.indexOf(column))) if (e.cells.has(`${term}|${c}`)) return true;
  return false;
}

/**
 * Out-of-source rate per exam sitting. For a sitting S of term T: total = unique questions tagged with S,
 * out = those not yet known when S is taken. A question is known when it was asked in
 *   - any sitting of an earlier term (SP27_B10 counts all four sittings of SP26), or
 *   - an earlier sitting of the same term, in the order STD → RE → B5 → B5_RE
 *     (FA26_B10_RE counts FA26_B10; FA26_B5 counts FA26_B10 and FA26_B10_RE;
 *      FA26_B5_RE counts FA26_B10, FA26_B10_RE and FA26_B5).
 */
export function outOfSourceByExam(questions: OosQuestion[], type: ExamType = 'FE', n = 3): OutOfSourceBoard {
  // Question id → its terms and the sittings it appeared in, merged over repeated ids.
  const byId = new Map<string, { terms: Set<string>; cells: Set<string> }>();
  for (const q of questions) {
    if (q.type !== type) continue;
    const e = byId.get(q.id) ?? { terms: new Set<string>(), cells: new Set<string>() };
    for (const t of q.terms) if (termRank(t) > 0) e.terms.add(t.toUpperCase());
    for (const x of q.exams ?? []) {
      const term = x.term.toUpperCase();
      if (termRank(term) <= 0) continue;
      e.terms.add(term);
      e.cells.add(`${term}|${oosColumnOf(x)}`);
    }
    byId.set(q.id, e);
  }
  const termsWithCells = new Set<string>();
  let oldest = Infinity;
  for (const e of byId.values()) {
    for (const c of e.cells) termsWithCells.add(c.split('|')[0]!);
    for (const t of e.terms) oldest = Math.min(oldest, termRank(t));
  }
  const newest = [...termsWithCells].sort((a, b) => termRank(b) - termRank(a));
  const averaged = new Set(newest.slice(0, OOS_MEAN_TERMS).filter((t) => termRank(t) > oldest));
  const rates: number[] = [];
  const rows = newest.slice(0, n).reverse().map((term): OosRow => {
    const rank = termRank(term);
    const cells = OOS_COLUMNS.map((column): ExamCell | null => {
      const key = `${term}|${column}`;
      let total = 0;
      let out = 0;
      for (const e of byId.values()) {
        if (!e.cells.has(key)) continue;
        total++;
        if (!isKnownBefore(e, term, rank, column)) out++;
      }
      if (!total) return null;
      const rate = out / total;
      if (averaged.has(term)) rates.push(rate);
      return { term, column, code: oosCellCode(term, column), total, out, rate };
    });
    return { term, base: rank === oldest, cells };
  });
  return { rows, mean: rates.length ? rates.reduce((s, r) => s + r, 0) / rates.length : null };
}

/** Every term that has questions of `type`, newest first, with its out-of-source rate. */
export function outOfSourceByTerm(questions: OosQuestion[], type: ExamType): TermRate[] {
  // Question id → terms, unique; a repeated id (same identity) merges its terms.
  const byId = new Map<string, Set<string>>();
  for (const q of questions) {
    if (q.type !== type) continue;
    const set = byId.get(q.id) ?? new Set<string>();
    for (const t of q.terms) if (termRank(t) > 0) set.add(t.toUpperCase());
    byId.set(q.id, set);
  }
  const allTerms = new Set<string>();
  for (const s of byId.values()) for (const t of s) allTerms.add(t);
  const ordered = [...allTerms].sort((a, b) => termRank(b) - termRank(a));
  return ordered.map((term) => {
    const rank = termRank(term);
    let total = 0;
    let out = 0;
    for (const s of byId.values()) {
      if (!s.has(term)) continue;
      total++;
      let earlier = false;
      for (const t of s) if (termRank(t) < rank) earlier = true;
      if (!earlier) out++;
    }
    return { term, total, out, rate: total ? out / total : 0 };
  });
}

/** The latest `n` terms of an exam type and the mean of their rates ("—" in the UI when null). */
export function outOfSource(questions: OosQuestion[], type: ExamType, n = 3): OutOfSource {
  const terms = outOfSourceByTerm(questions, type).slice(0, n);
  return { terms, mean: terms.length ? terms.reduce((s, t) => s + t.rate, 0) / terms.length : null };
}

/** A deck's questions as the count sees them: a PE paper's tags belong to every question asked about it. */
export function oosQuestionsOf(content: Pick<DeckContent, 'questions' | 'chapters' | 'papers'>): OosQuestion[] {
  const peChapters = new Set(content.chapters.filter((c) => c.pe).map((c) => c.n));
  const paperTags = new Map((content.papers ?? []).map((p) => [p.n, splitAskedTags(p.body).tags]));
  return content.questions.map((q) => {
    const tags = [...splitAskedTags(q.text).tags, ...(q.paper != null ? (paperTags.get(q.paper) ?? []) : [])];
    return {
      id: q.id,
      type: examTypeOf(q, peChapters),
      terms: tags.map((t) => t.term),
      exams: tags.map((t) => ({ term: t.term, block: t.block, retake: t.retake })),
    };
  });
}
