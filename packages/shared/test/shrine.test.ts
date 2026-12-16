import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shrineOfferingSchema, shrineOfferingQuerySchema, shrineOfferingDeleteSchema } from '../src/shrine.js';

test('shrine offering: trims and cleans visitor text, bounds its length', () => {
  const ok = shrineOfferingSchema.parse({ name: '  Trần   Bảo\nNgọc ', prayer: ' Cầu \t qua môn ', fortune: 7, grade: 'Thượng cát' });
  assert.equal(ok.name, 'Trần Bảo Ngọc');
  assert.equal(ok.prayer, 'Cầu qua môn');
  // the wish is required now: missing or blank is refused
  assert.equal(shrineOfferingSchema.safeParse({ name: 'A', fortune: 1, grade: 'Bình an' }).success, false);
  assert.equal(shrineOfferingSchema.safeParse({ name: 'A', prayer: '  \n ', fortune: 1, grade: 'Bình an' }).success, false);
  assert.equal(shrineOfferingSchema.safeParse({ name: '   ', prayer: 'Qua môn', fortune: 1, grade: 'Bình an' }).success, false);
  assert.equal(shrineOfferingSchema.safeParse({ name: 'A'.repeat(61), prayer: 'Qua môn', fortune: 1, grade: 'Bình an' }).success, false);
  assert.equal(shrineOfferingSchema.safeParse({ name: 'A', prayer: 'x'.repeat(161), fortune: 1, grade: 'Bình an' }).success, false);
  assert.equal(shrineOfferingSchema.safeParse({ name: 'A', prayer: 'Qua môn', fortune: 1, grade: 'Đại hung' }).success, false);
  assert.equal(shrineOfferingSchema.safeParse({ name: 'A', prayer: 'Qua môn', fortune: 0, grade: 'Bình an' }).success, false);
});

test('shrine offering query: defaults and bounds', () => {
  assert.deepEqual(shrineOfferingQuerySchema.parse({}), { page: 1, pageSize: 20 });
  assert.equal(shrineOfferingQuerySchema.safeParse({ pageSize: 500 }).success, false);
});

test('shrine delete takes 1 to 100 uuids', () => {
  const id = '3f2b8c1e-4a5d-4e6f-8a7b-9c0d1e2f3a4b';
  assert.equal(shrineOfferingDeleteSchema.safeParse({ ids: [id] }).success, true);
  assert.equal(shrineOfferingDeleteSchema.safeParse({ ids: [] }).success, false);
  assert.equal(shrineOfferingDeleteSchema.safeParse({ ids: ['1; drop table'] }).success, false);
  assert.equal(shrineOfferingDeleteSchema.safeParse({ ids: Array(101).fill(id) }).success, false);
});
