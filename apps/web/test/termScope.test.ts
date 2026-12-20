import test from 'node:test';
import assert from 'node:assert/strict';
import { DOCUMENT_SORTS } from '@kaned/shared';
import { inProgressSubjectIds, isClientOnly, isDefaultView, resolveTermScope, TERM_SORT, type LibraryFilters } from '../src/features/library/termScope.ts';

const IDS = ['s-a', 's-b'];
const on = { signedIn: true, gradesLoading: false, subjectIds: IDS };

test('in-progress subjects come from grades with inProgress true, deduplicated', () => {
  assert.deepEqual(
    inProgressSubjectIds([
      { subjectId: 's-b', inProgress: true },
      { subjectId: 's-x', inProgress: false },
      { subjectId: 's-a', inProgress: true },
      { subjectId: 's-b', inProgress: true },
    ]),
    ['s-a', 's-b'],
  );
  assert.deepEqual(inProgressSubjectIds(undefined), []);
});

test('the option is hidden without in-progress subjects or when signed out', () => {
  assert.equal(resolveTermScope({}, { ...on, subjectIds: [] }).available, false);
  assert.equal(resolveTermScope({}, { ...on, subjectIds: [] }).active, false);
  assert.equal(resolveTermScope({}, { ...on, signedIn: false }).available, false);
  assert.equal(resolveTermScope({}, { ...on, signedIn: false }).active, false);
  // An old or shared link with sort=term falls back to today's default.
  const fallback = resolveTermScope({ sort: TERM_SORT }, { ...on, subjectIds: [] });
  assert.equal(fallback.active, false);
  assert.equal(fallback.effective.sort, 'downloads');
  assert.equal(fallback.effective.subjectId, undefined);
});

test('default view (no sort, q or subjectId) is scoped to the in-progress subjects, sorted by recent', () => {
  for (const f of [{}, { universityId: ['u1'] }, { type: ['EXAM'] }, { page: 2 }] as LibraryFilters[]) {
    assert.ok(isDefaultView(f));
    const s = resolveTermScope(f, on);
    assert.equal(s.active, true);
    assert.equal(s.sort, TERM_SORT);
    assert.deepEqual(s.effective.subjectId, IDS);
    assert.equal(s.effective.sort, 'recent');
    assert.equal(s.subjects, 2);
  }
});

test('an explicit sort, search or subject behaves as today', () => {
  const sorted = resolveTermScope({ sort: 'views' }, on);
  assert.equal(sorted.active, false);
  assert.equal(sorted.effective.sort, 'views');
  assert.equal(sorted.effective.subjectId, undefined);

  const searched = resolveTermScope({ q: 'java' }, on);
  assert.equal(searched.active, false);
  assert.equal(searched.effective.sort, 'relevance');

  const subject = resolveTermScope({ subjectId: ['s-z'] }, on);
  assert.equal(subject.active, false);
  assert.equal(subject.effective.sort, 'downloads');
  assert.deepEqual(subject.effective.subjectId, ['s-z']);

  // Choosing it explicitly scopes even with a search.
  const chosen = resolveTermScope({ sort: TERM_SORT, q: 'java' }, on);
  assert.equal(chosen.active, true);
  assert.equal(chosen.effective.q, 'java');
  assert.deepEqual(chosen.effective.subjectId, IDS);
});

test('while grades load, the default view waits (skeleton) instead of fetching the unscoped list', () => {
  const s = resolveTermScope({}, { ...on, gradesLoading: true, subjectIds: [] });
  assert.equal(s.waiting, true);
  assert.equal(s.active, false);
  assert.equal(s.sort, TERM_SORT);
  assert.equal(resolveTermScope({ sort: 'views' }, { ...on, gradesLoading: true }).waiting, false);
  assert.equal(resolveTermScope({ q: 'x' }, { ...on, gradesLoading: true }).waiting, false);
  assert.equal(resolveTermScope({}, { signedIn: false, gradesLoading: false, subjectIds: [] }).waiting, false);
});

test('the client-only sort never reaches the API', () => {
  const cases: LibraryFilters[] = [{}, { sort: TERM_SORT }, { sort: TERM_SORT, q: 'a' }, ...DOCUMENT_SORTS.map((sort) => ({ sort }))];
  for (const f of cases) {
    for (const o of [on, { ...on, subjectIds: [] }, { ...on, gradesLoading: true }, { ...on, signedIn: false }]) {
      const { effective } = resolveTermScope(f, o);
      assert.notEqual(effective.sort as string, TERM_SORT);
      assert.ok((DOCUMENT_SORTS as readonly string[]).includes(effective.sort!));
    }
  }
  assert.equal(isClientOnly('sort', TERM_SORT), true);
  assert.equal(isClientOnly('sort', 'recent'), false);
  assert.equal(isClientOnly('q', TERM_SORT), false);
});
