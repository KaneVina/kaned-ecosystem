import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDocLinks } from '../src/schemas.js';

test('legacy single fields become one link each', () => {
  assert.deepEqual(normalizeDocLinks({ subjectId: 's1', folderId: 'f1', lecturer: 'Thầy A', lecturerId: null }), {
    subjects: [{ subjectId: 's1', folderId: 'f1' }],
    lecturers: [{ lecturerId: null, name: 'Thầy A' }],
  });
  assert.deepEqual(normalizeDocLinks({ subjectId: 's1' }), { subjects: [{ subjectId: 's1', folderId: null }], lecturers: null });
  assert.deepEqual(normalizeDocLinks({ lecturer: '' }).lecturers, []);
});

test('lists win, duplicates go, order and the main subject stay', () => {
  const r = normalizeDocLinks({
    subjectId: 'ignored',
    subjects: [{ subjectId: 's2' }, { subjectId: 's1', folderId: 'f' }, { subjectId: 's2' }],
    lecturers: [{ name: 'B', lecturerId: '00000000-0000-4000-8000-000000000001' }, { name: ' b ' }, { name: 'B', lecturerId: '00000000-0000-4000-8000-000000000001' }],
  });
  assert.deepEqual(r.subjects?.map((s) => s.subjectId), ['s2', 's1']);
  assert.equal(r.lecturers?.length, 2);
});

import { contextSubjectIndex } from '../src/schemas.js';
test('the card shows the subject in context, else the main one', () => {
  const ss = [{ id: 'a', code: 'PRF192', nameVi: 'Lập trình C' }, { id: 'b', code: 'CSD201', nameVi: 'Cấu trúc dữ liệu' }];
  assert.equal(contextSubjectIndex(ss, {}), 0);
  assert.equal(contextSubjectIndex(ss, { subjectIds: ['b'] }), 1);
  assert.equal(contextSubjectIndex(ss, { q: 'csd201' }), 1);
  assert.equal(contextSubjectIndex(ss, { q: 'đề csd' }), 1);
  assert.equal(contextSubjectIndex(ss, { q: 'cấu trúc' }), 1);
  assert.equal(contextSubjectIndex(ss, { q: 'không khớp' }), 0);
});
