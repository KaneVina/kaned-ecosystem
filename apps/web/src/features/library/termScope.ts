import type { DocumentQuery, DocumentSort } from '@kaned/shared';

/*
 * "Tài liệu kỳ này": the library scoped to the subjects the learner marked
 * "Đang học" on /app/subjects. It is a client-only sort value (sort=term in the
 * URL). It never reaches the API: before any query it resolves to those
 * subjects as the subject filter, sorted by 'recent'.
 *
 * Kept free of app imports so the tests can load it directly.
 */

export const TERM_SORT = 'term';
export type LibrarySort = DocumentSort | typeof TERM_SORT;
/** The library's URL state: the API query plus the client-only sort. */
export type LibraryFilters = Omit<Partial<DocumentQuery>, 'sort'> & { sort?: LibrarySort };
/** What the documents API is asked: never the client-only sort. */
export type ApiLibraryFilters = Omit<LibraryFilters, 'sort'> & { sort?: DocumentSort };

/** Ids of the subjects marked "Đang học", in a stable order. */
export function inProgressSubjectIds(grades: ReadonlyArray<{ subjectId: string; inProgress: boolean }> | undefined) {
  return [...new Set((grades ?? []).filter((g) => g.inProgress).map((g) => g.subjectId))].sort();
}

export interface TermScope {
  /** The option is offered: signed in with at least one subject in progress. */
  available: boolean;
  /** The scope applies to this view (chosen, or the default view). */
  active: boolean;
  /** The grades are still loading and the view may become scoped: show the skeleton, fetch nothing. */
  waiting: boolean;
  /** The value the sort dropdown shows. */
  sort: LibrarySort;
  /** Filters for the documents query, the deck matching, the facets, the count and the pager. */
  effective: ApiLibraryFilters;
  /** How many subjects the scope covers. */
  subjects: number;
}

/** True when the URL asks for nothing in particular: no sort, no search, no subject. */
export const isDefaultView = (f: LibraryFilters) => !f.sort && !f.q && !f.subjectId?.length;

export function resolveTermScope(
  filters: LibraryFilters,
  opts: { signedIn: boolean; gradesLoading: boolean; subjectIds: string[] },
): TermScope {
  const wantsTerm = filters.sort === TERM_SORT || isDefaultView(filters);
  const available = opts.signedIn && !opts.gradesLoading && opts.subjectIds.length > 0;
  const waiting = opts.signedIn && opts.gradesLoading && wantsTerm;
  const active = available && wantsTerm;
  const { sort: _drop, ...rest } = filters;
  void _drop;
  if (active) {
    return { available, active, waiting, sort: TERM_SORT, subjects: opts.subjectIds.length, effective: { ...rest, subjectId: opts.subjectIds, sort: 'recent' } };
  }
  // Today's behaviour: an explicit sort, else relevance with a search, else downloads.
  const sort: DocumentSort = filters.sort && filters.sort !== TERM_SORT ? filters.sort : filters.q ? 'relevance' : 'downloads';
  // While the grades load, the dropdown already reads "Tài liệu kỳ này" so nothing swaps under the skeleton.
  return { available, active: false, waiting, sort: waiting ? TERM_SORT : sort, subjects: opts.subjectIds.length, effective: { ...rest, sort } };
}

/** A URL value that stays on the client (the documents API never sees it). */
export const isClientOnly = (key: string, value: unknown) => key === 'sort' && value === TERM_SORT;
