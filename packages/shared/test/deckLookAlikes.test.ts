import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDeck } from '../src/deck.js';

const q = (n: number, text: string, opts: string, extra = '') => `## Câu ${n}\n${text}\n${opts}\n${extra}`;
const TF_F = '- [ ] True\n- [x] False';
const TF_T = '- [x] True\n- [ ] False';
const msgs = (src: string) => parseDeck(src).issues.map((i) => i.message);

test('the same question with its options reordered is reported once, on the later copy', () => {
  const m = msgs([q(1, '[SU23_B10] True or False: Project quality focuses on the goods and services.', TF_F), q(2, '[SP26_B10] True or False: Project quality focuses on the goods and services.', '- [x] False\n- [ ] True')].join('\n'));
  assert.equal(m.length, 1);
  assert.match(m[0], /^Câu 2 trùng hoàn toàn với câu 1/);
});

test('same text but a different key is not a duplicate', () => {
  const m = msgs([q(1, 'Pick one', '- [x] A\n- [ ] B'), q(2, 'Pick one', '- [ ] A\n- [x] B')].join('\n'));
  assert.ok(!m.some((x) => /trùng hoàn toàn/.test(x)));
});

test('one word apart with different answers asks for Dễ nhầm both ways', () => {
  const a = 'True or False: Project quality focuses on the goods and services.';
  const b = 'True or False: Product quality focuses on the goods and services.';
  assert.match(msgs([q(1, a, TF_F), q(2, b, TF_T)].join('\n'))[0], /chỉ khác một chữ \("product" \/ "project"\)/);
  assert.equal(msgs([q(1, a, TF_F, 'Dễ nhầm: 2'), q(2, b, TF_T)].join('\n')).length, 1);
  assert.deepEqual(msgs([q(1, a, TF_F, 'Dễ nhầm: 2'), q(2, b, TF_T, 'Dễ nhầm: 1')].join('\n')), []);
  // Same answer: not a trap, nothing to say.
  assert.deepEqual(msgs([q(1, a, TF_T), q(2, b, TF_T)].join('\n')), []);
});
