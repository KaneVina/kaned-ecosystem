import { exactPattern, fold } from '../../lib/exactSearch';

/*
 * The "Lộ trình" list's advanced filters (the "Bộ lọc" panel): how the search
 * box matches (Aa match case, ab whole word), difficulty and term. AND across
 * groups, OR inside a group. Kept free of React and app imports for the tests.
 */

export interface AdvancedFilters {
  /** Aa: match case. */
  cs: boolean;
  /** ab: whole words only. */
  ww: boolean;
  /** Difficulty levels 1–5; 0 stands for "Chưa đánh giá" (no difficulty yet). */
  difficulty: number[];
  /** Term keys, the same as the list grouping: 1..N, 0 = Tự chọn, -1 = Ngoài chương trình. */
  terms: number[];
}

export const NO_ADVANCED: AdvancedFilters = { cs: false, ww: false, difficulty: [], terms: [] };

/** Difficulty and term choices: the badge on the "Bộ lọc" button (Aa and ab show on the search bar). */
export const panelCount = (a: AdvancedFilters) => a.difficulty.length + a.terms.length;

/** Every advanced option that is on, Aa and ab included. */
export const advancedCount = (a: AdvancedFilters) => Number(a.cs) + Number(a.ww) + a.difficulty.length + a.terms.length;

export interface FilterableSubject {
  code: string;
  name: string;
  nameVi: string;
  difficulty?: number | null;
  termNo?: number | null;
  outside?: boolean;
}

/** The group a subject is listed under: -1 outside the programme, 0 no term yet, else its term. */
export const termKey = (s: Pick<FilterableSubject, 'outside' | 'termNo'>) => (s.outside ? -1 : (s.termNo ?? 0));
/** 1–5, or 0 when the subject has no difficulty yet. */
export const difficultyKey = (s: Pick<FilterableSubject, 'difficulty'>) => (s.difficulty && s.difficulty >= 1 && s.difficulty <= 5 ? s.difficulty : 0);

/**
 * Matches the search box against code + name + nameVi. Both options off: case
 * and accent insensitive substring (today's behaviour). Either on: the query as
 * one literal phrase (exactPattern), as in Decks.
 */
export function textMatcher(query: string, cs: boolean, ww: boolean): (s: FilterableSubject) => boolean {
  const hay = (s: FilterableSubject) => `${s.code} ${s.name} ${s.nameVi}`;
  if (!query) return () => true;
  if (cs || ww) {
    const re = exactPattern(query, cs, ww);
    if (!re) return () => true;
    const once = new RegExp(re.source, re.flags.replace('g', ''));
    return (s) => once.test(hay(s));
  }
  const q = fold(query);
  return (s) => fold(hay(s)).includes(q);
}

const inSet = (set: number[], key: number) => !set.length || set.includes(key);
export const inDifficulty = (s: FilterableSubject, a: AdvancedFilters) => inSet(a.difficulty, difficultyKey(s));
export const inTerms = (s: FilterableSubject, a: AdvancedFilters) => inSet(a.terms, termKey(s));

/**
 * Counts for one group's chips: subjects that pass every other filter (`base`
 * covers status, "Có luyện đề" and the search box) and the other advanced group.
 */
export function groupCounts<S extends FilterableSubject>(subjects: S[], a: AdvancedFilters, base: (s: S) => boolean, group: 'difficulty' | 'terms') {
  const out = new Map<number, number>();
  for (const s of subjects) {
    if (!base(s)) continue;
    if (group === 'difficulty' ? !inTerms(s, a) : !inDifficulty(s, a)) continue;
    const k = group === 'difficulty' ? difficultyKey(s) : termKey(s);
    out.set(k, (out.get(k) ?? 0) + 1);
  }
  return out;
}

/** Toggles one value in a group (OR inside the group). */
export const toggleIn = (list: number[], v: number) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
