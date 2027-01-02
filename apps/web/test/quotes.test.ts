import test from 'node:test';
import assert from 'node:assert/strict';
import { QUOTES, nextQuote } from '../src/components/layout/quotes';

test('a line that does not fit is never picked, nor the one just shown', () => {
  const fits = (t: string) => t.length <= 60;
  for (let n = 0, prev: number | null = null; n < 500; n++) {
    const i = nextQuote(prev, fits);
    assert.ok(fits(QUOTES[i]![0]));
    assert.notEqual(i, prev);
    prev = i;
  }
});

test('with room for none of them, the shortest is taken', () => {
  const i = nextQuote(null, () => false);
  assert.equal(QUOTES[i]![0].length, Math.min(...QUOTES.map(([t]) => t.length)));
});
