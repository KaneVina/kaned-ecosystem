import test from 'node:test';
import assert from 'node:assert/strict';
import { foldSearch, matchScore, mergeHistory, rankMatches } from '../src/searchMatch.js';

const PAGES = [
  { label: 'Thời khoá biểu', keywords: ['lịch học'] },
  { label: 'Tính GPA', keywords: ['điểm', 'hệ 4'] },
  { label: 'Phòng thi ảo', keywords: ['VEC', 'thi trực tuyến'] },
  { label: 'Tra cứu thông tin học đường', keywords: ['giảng viên', 'Tra cứu giảng viên'] },
  { label: 'Biểu quyết cộng đồng', keywords: ['Hẹn họp nhóm', 'bình chọn'] },
];

test('fold: accents, đ, punctuation', () => {
  assert.equal(foldSearch('Thời khoá biểu!'), 'thoi khoa bieu');
  assert.equal(foldSearch('Đề thi'), 'de thi');
});

test('accent-insensitive, partial, any order', () => {
  assert.ok(matchScore('thoi khoa', PAGES[0]!) > 0);
  assert.ok(matchScore('biểu khoá', PAGES[0]!) > 0);
  assert.ok(matchScore('tra cuu', PAGES[3]!) > 0);
  assert.equal(matchScore('xyz', PAGES[0]!), 0);
});

test('rank exact > prefix > word starts > keyword', () => {
  assert.equal(matchScore('tính gpa', PAGES[1]!), 100);
  assert.equal(matchScore('tinh', PAGES[1]!), 80);
  assert.equal(matchScore('gpa', PAGES[1]!), 60);
  assert.equal(matchScore('diem', PAGES[1]!), 40);
  assert.deepEqual(rankMatches('giang vien', PAGES).map((p) => p.label), ['Tra cứu thông tin học đường']);
});

test('abbreviations and old names', () => {
  assert.equal(rankMatches('tkb', PAGES)[0]?.label, 'Thời khoá biểu');
  assert.equal(rankMatches('gpa', PAGES)[0]?.label, 'Tính GPA');
  assert.equal(rankMatches('ai thi', PAGES)[0]?.label, 'Phòng thi ảo');
  assert.equal(rankMatches('hẹn họp', PAGES)[0]?.label, 'Biểu quyết cộng đồng');
});

test('history merges into matching results, the rest stays below (max 2)', () => {
  const results = [{ code: 'PRF192' }, { code: 'PRO192' }];
  const r = mergeHistory(['pro192', 'prn', 'pr test', 'prm393'], 'pr', results, (x) => [x.code]);
  assert.deepEqual(r.ordered.map((x) => x.code), ['PRO192', 'PRF192']);
  assert.equal(r.marked.get(results[1]!), 'pro192');
  assert.deepEqual(r.leftover, ['prn', 'pr test']);
});
