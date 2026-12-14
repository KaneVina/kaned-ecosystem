import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shrineOfferingSchema, shrineOfferingQuerySchema } from '../src/shrine.js';

test('shrine offering: trims and cleans visitor text, bounds its length', () => {
  const ok = shrineOfferingSchema.parse({ name: '  Trần   Bảo\nNgọc ', prayer: ' Cầu \t qua môn ', fortune: 7, grade: 'Thượng cát' });
  assert.equal(ok.name, 'Trần Bảo Ngọc');
  assert.equal(ok.prayer, 'Cầu qua môn');
  assert.equal(shrineOfferingSchema.parse({ name: 'A', fortune: 1, grade: 'Bình an' }).prayer, '');
  assert.equal(shrineOfferingSchema.safeParse({ name: '   ', fortune: 1, grade: 'Bình an' }).success, false);
  assert.equal(shrineOfferingSchema.safeParse({ name: 'A'.repeat(61), fortune: 1, grade: 'Bình an' }).success, false);
  assert.equal(shrineOfferingSchema.safeParse({ name: 'A', prayer: 'x'.repeat(161), fortune: 1, grade: 'Bình an' }).success, false);
  assert.equal(shrineOfferingSchema.safeParse({ name: 'A', fortune: 1, grade: 'Đại hung' }).success, false);
  assert.equal(shrineOfferingSchema.safeParse({ name: 'A', fortune: 0, grade: 'Bình an' }).success, false);
});

test('shrine offering query: defaults and bounds', () => {
  assert.deepEqual(shrineOfferingQuerySchema.parse({}), { page: 1, pageSize: 20 });
  assert.equal(shrineOfferingQuerySchema.safeParse({ pageSize: 500 }).success, false);
});
