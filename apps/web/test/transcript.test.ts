import test from 'node:test';
import assert from 'node:assert/strict';
import { Cutter, MAX_S, utterances } from '../src/features/transcript/engine/cutter.ts';
import { joinLines, linesOf } from '../src/features/transcript/engine/words.ts';

const RATE = 16_000;
/** Tone where someone "speaks", near silence elsewhere. */
function sound(seconds: number, talks: [number, number][]) {
  const pcm = new Float32Array(seconds * RATE);
  for (let i = 0; i < pcm.length; i++) {
    const t = i / RATE;
    pcm[i] = talks.some(([a, b]) => t >= a && t < b) ? 0.2 * Math.sin(t * 2 * Math.PI * 220) : 0.0005 * Math.sin(t * 900);
  }
  return pcm;
}

test('long sound is cut in the pauses, nothing lost, times kept', () => {
  const pcm = sound(70, [[0, 20], [21, 44], [45, 70]]);
  const c = new Cutter(RATE);
  const out = [];
  for (let i = 0; i < pcm.length; i += 5000) out.push(...c.push(pcm.slice(i, i + 5000)));
  out.push(...c.flush());
  assert.equal(out.reduce((a, w) => a + w.pcm!.length, 0), pcm.length);
  assert.ok(out.every((w) => w.seconds <= MAX_S));
  assert.ok(Math.abs(out[1]!.start - 20.5) < 0.5 && Math.abs(out[2]!.start - 44.5) < 0.5, out.map((w) => w.start).join());
});

test('silence is not sent to the model', () => {
  const c = new Cutter(RATE);
  c.push(new Float32Array(RATE * 5));
  assert.equal(c.flush()[0]!.pcm, null);
});

test('utterances: split at pauses, with air around, a lone scrap joined to its neighbour', () => {
  const u = utterances(sound(20, [[1, 6], [7, 12], [12.7, 13.1]]), RATE).map(([a, b]) => [a / RATE, b / RATE]);
  assert.equal(u.length, 2);
  assert.ok(u[0]![0]! < 1 && u[0]![1]! > 6 && u[0]![1]! < 6.6, u.join(' '));
  assert.ok(u[1]![0]! < 7 && u[1]![1]! > 13.1);
  assert.deepEqual(utterances(new Float32Array(RATE), RATE), []);
});

const words = (text: string, at = 0, each = 0.4) => text.split(' ').map((t, i) => ({ s: at + i * each, e: at + (i + 1) * each, t }));

test('words become lines at the end of a sentence and at pauses', () => {
  const l = linesOf([...words('Xin chào các bạn.'), ...words('Hôm nay học bài 1. thôi', 1.6), ...words('nhé', 9)]);
  assert.deepEqual(l.map((x) => x.t), ['Xin chào các bạn.', 'Hôm nay học bài 1. thôi', 'nhé']);
});

test('windows are joined: capitals after a full stop only, repeats kept once', () => {
  const done = [{ s: 0, e: 2, t: 'Xin chào.' }];
  const next = joinLines(done, [
    { s: 2, e: 3, t: 'đây là ví dụ' },
    { s: 3, e: 4, t: 'thứ hai.' },
    { s: 4, e: 5, t: 'La la la.' },
    { s: 5, e: 6, t: 'la la la' },
    { s: 6, e: 7, t: '...' },
  ]);
  assert.deepEqual(next.map((x) => x.t), ['Đây là ví dụ', 'thứ hai.', 'La la la.']);
  assert.equal(next[2]!.e, 6);
});
