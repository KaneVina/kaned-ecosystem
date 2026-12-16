import { test } from 'node:test';
import assert from 'node:assert/strict';
import { departmentInputSchema, departmentName } from '../src/schoolInfo.js';

test('an office can be saved with every field left empty', () => {
  const r = departmentInputSchema.safeParse({ name: '', nameEn: '', code: '', description: '', email: '', phone: '', website: '', location: '' });
  assert.ok(r.success);
  assert.equal(r.data.name, null);
  assert.equal(r.data.nameEn, null);
  assert.equal(r.data.sortOrder, 0);
  assert.ok(departmentInputSchema.safeParse({}).success);
});

test('an office keeps its English name and still checks the fields it has', () => {
  const r = departmentInputSchema.safeParse({ name: 'Phòng Đào tạo', nameEn: '  Academic Affairs Office ' });
  assert.ok(r.success);
  assert.equal(r.data.nameEn, 'Academic Affairs Office');
  assert.equal(departmentInputSchema.safeParse({ email: 'không-phải-email' }).success, false);
});

test('an office is called by its Vietnamese name, else English, else code', () => {
  assert.equal(departmentName({ name: 'Phòng Đào tạo', nameEn: 'Academic Affairs', code: 'PĐT' }), 'Phòng Đào tạo');
  assert.equal(departmentName({ name: null, nameEn: 'Academic Affairs', code: 'PĐT' }), 'Academic Affairs');
  assert.equal(departmentName({ name: '  ', nameEn: null, code: 'PĐT' }), 'PĐT');
  assert.equal(departmentName({ name: null, nameEn: null, code: null }), null);
});
