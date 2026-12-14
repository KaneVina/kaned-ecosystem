import { splitAskedTags, termRank } from './askedTags.js';
import type { DeckContent, DeckQuestion } from './deck.js';

/**
 * "Câu ngoài nguồn": how many questions of a term's exams had never been asked in an earlier term.
 *
 * Terms run SP < SU < FA within a year, then by year. For exam type X (FE or PE) and term T:
 *   total = unique questions tagged with any of T's X exams (SU26_B5, SU26_B10, SU26_B10_RE all belong to SU26)
 *   out   = those of them tagged with no X exam of an earlier term
 *   rate  = out / total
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
  const paperTerms = new Map((content.papers ?? []).map((p) => [p.n, splitAskedTags(p.body).tags.map((t) => t.term)]));
  return content.questions.map((q) => ({
    id: q.id,
    type: examTypeOf(q, peChapters),
    terms: [...splitAskedTags(q.text).tags.map((t) => t.term), ...(q.paper != null ? (paperTerms.get(q.paper) ?? []) : [])],
  }));
}
