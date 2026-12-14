import test from 'node:test';
import assert from 'node:assert/strict';
import { pageTitle, routeTitle, SITE_TITLE } from '../src/pageTitles.js';

test('every route gets "<Page> · Kaned"', () => {
  assert.equal(pageTitle('/app'), 'Tổng quan · Kaned');
  assert.equal(pageTitle('/app/library/'), 'Thư viện · Kaned');
  assert.equal(pageTitle('/app/tools/votes/new'), 'Tạo biểu quyết · Kaned');
  assert.equal(pageTitle('/app/tools/votes/abc/edit'), 'Sửa biểu quyết · Kaned');
  assert.equal(pageTitle('/app/flashcards/x/practice'), 'Luyện đề · Kaned');
  assert.equal(pageTitle('/admin/users/1'), 'Người dùng · Quản trị · Kaned');
  assert.equal(pageTitle('/mieu'), 'Cầu nguyện · Kaned');
});

test('entity names, loading and unknown routes', () => {
  assert.equal(pageTitle('/app/library/1', 'Đề thi CSD201'), 'Đề thi CSD201 · Thư viện · Kaned');
  assert.equal(pageTitle('/app/library/1', undefined), 'Thư viện · Kaned');
  assert.equal(pageTitle('/app/library/1', 'undefined'), 'Thư viện · Kaned');
  assert.equal(pageTitle('/admin/users/1', 'An'), 'An · Người dùng · Kaned');
  assert.equal(pageTitle('/'), SITE_TITLE);
  assert.equal(pageTitle('/khong-co'), SITE_TITLE);
  assert.equal(routeTitle('/app/nope'), null);
});
