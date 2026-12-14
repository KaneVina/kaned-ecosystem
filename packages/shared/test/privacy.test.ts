import test from 'node:test';
import assert from 'node:assert/strict';
import { maskEmail } from '../src/privacy.js';

test('keeps the first 3 and last 2 characters of the local part and the domain', () => {
  assert.equal(maskEmail('wtskane@gmail.com'), 'wts***ne@gmail.com');
  assert.equal(maskEmail('ngoc.tb@fpt.edu.vn'), 'ngo***tb@fpt.edu.vn');
  assert.equal(maskEmail('abcdef@x.vn'), 'abc***ef@x.vn');
});

test('short local parts are masked proportionally and never shown whole', () => {
  for (const local of ['a', 'ab', 'abc', 'abcd', 'abcde']) {
    const m = maskEmail(`${local}@mail.com`);
    assert.ok(m.endsWith('@mail.com'));
    assert.ok(m.includes('***'));
    assert.notEqual(m.split('@')[0].replace('***', ''), local);
  }
  assert.equal(maskEmail('abcde@mail.com'), 'a***e@mail.com');
  assert.equal(maskEmail('a@mail.com'), '***@mail.com');
});

test('empty input and missing domain', () => {
  assert.equal(maskEmail(''), '');
  assert.equal(maskEmail(null), '');
  assert.equal(maskEmail('kanedvn'), 'kan***vn');
});
