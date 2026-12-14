import test from 'node:test';
import assert from 'node:assert/strict';
import { pageAfterResize, pageCount, pageRange, pageSlice, pageWindow, pickSize } from '../src/pagination.js';

for (const size of [12, 24, 48]) {
  test(`library slice at size ${size}: without decks`, () => {
    const s = pageSlice(2, 0, size);
    assert.deepEqual(s.decks, [0, 0]);
    assert.equal(s.docFrom, size);
    assert.equal(s.docCount, size);
    assert.equal(s.firstPage, 2);
    assert.equal(s.skip, 0);
    assert.equal(pageCount(0, size * 2 + 1, size), 3);
  });

  test(`library slice at size ${size}: with decks`, () => {
    const decks = 5;
    const p1 = pageSlice(1, decks, size);
    assert.deepEqual(p1.decks, [0, decks]);
    assert.equal(p1.docFrom, 0);
    assert.equal(p1.docCount, size - decks);
    const p2 = pageSlice(2, decks, size);
    assert.deepEqual(p2.decks, [decks, decks]);
    assert.equal(p2.docFrom, size - decks);
    assert.equal(p2.docCount, size);
    assert.equal(p2.firstPage, 1);
    assert.equal(p2.skip, size - decks);
    // Every item lands on exactly one page.
    assert.equal(pageCount(decks, size * 2 - decks, size), 2);
    assert.equal(pageCount(decks, size * 2 - decks + 1, size), 3);
  });
}

test('changing the size keeps the first visible item: page 2 at 24 (item 25) is page 3 at 12', () => {
  assert.equal(pageAfterResize(2, 24, 12), 3);
  assert.equal(pageRange(3, 12, 100).from, 25);
  assert.equal(pageAfterResize(3, 12, 48), 1);
  assert.equal(pageAfterResize(5, 12, 24), 3);
});

test('range, size choice and page window', () => {
  assert.deepEqual(pageRange(1, 24, 50), { from: 1, to: 24 });
  assert.deepEqual(pageRange(3, 24, 50), { from: 49, to: 50 });
  assert.deepEqual(pageRange(9, 24, 50), { from: 49, to: 50 });
  assert.deepEqual(pageRange(1, 24, 0), { from: 0, to: 0 });
  assert.equal(pickSize('48', [12, 24, 48], 24), 48);
  assert.equal(pickSize('50', [12, 24, 48], 24), 24);
  assert.deepEqual(pageWindow(1, 1), [1]);
  assert.deepEqual(pageWindow(5, 10), [1, 'gap', 4, 5, 6, 'gap', 10]);
  assert.deepEqual(pageWindow(3, 10), [1, 2, 3, 4, 'gap', 10]);
});
