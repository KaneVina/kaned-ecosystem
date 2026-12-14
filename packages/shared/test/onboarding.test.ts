import test from 'node:test';
import assert from 'node:assert/strict';
import { readProgress, readToEnd } from '../src/onboarding.js';

test('scroll unlock: only at the bottom, 8px tolerance', () => {
  assert.equal(readToEnd({ scrollTop: 0, clientHeight: 400, scrollHeight: 1200 }), false);
  assert.equal(readToEnd({ scrollTop: 790, clientHeight: 400, scrollHeight: 1200 }), false);
  assert.equal(readToEnd({ scrollTop: 792, clientHeight: 400, scrollHeight: 1200 }), true);
  assert.equal(readToEnd({ scrollTop: 800, clientHeight: 400, scrollHeight: 1200 }), true);
});

test('scroll unlock: content that does not scroll unlocks at once', () => {
  assert.equal(readToEnd({ scrollTop: 0, clientHeight: 600, scrollHeight: 600 }), true);
  assert.equal(readToEnd({ scrollTop: 0, clientHeight: 600, scrollHeight: 606 }), true);
  assert.equal(readProgress({ scrollTop: 0, clientHeight: 600, scrollHeight: 500 }), 1);
  assert.equal(readProgress({ scrollTop: 400, clientHeight: 400, scrollHeight: 1200 }), 0.5);
});
