import test from 'node:test';
import assert from 'node:assert/strict';
import { clockOf, transcriptCreateSchema, transcriptFileName, transcriptParagraphs, transcriptText } from '../src/transcript.js';

const tr = {
  title: 'Bài 1: Mở đầu',
  seconds: 75,
  lang: 'vi' as const,
  lines: [
    { s: 0, e: 2, t: 'Xin chào các bạn.', v: 'Hello everyone.' },
    { s: 2.2, e: 5, t: '# 5 * 3 = 15_', v: '5 * 3 = 15' },
    { s: 62, e: 64, t: '1. Phần một' },
  ],
};

test('times read as a clock', () => {
  assert.deepEqual([0, 75.9, 3675].map(clockOf), ['00:00', '01:15', '1:01:15']);
});

test('Markdown: a title, the times, and signs of the speech never turn into formatting', () => {
  const md = transcriptText(tr, { format: 'md', times: true, view: 'source' });
  assert.ok(md.startsWith('# Bài 1: Mở đầu\n\nThời lượng 01:15 · Tiếng Việt\n\n**00:00** Xin chào các bạn.\n\n'));
  assert.match(md, /\\# 5 \\\* 3 = 15\\_/);
  assert.match(md, /\*\*01:02\*\* 1\\\. Phần một/);
  assert.ok(!md.includes('Hello'), 'the translation is only there when asked for');
});

test('plain text: nothing escaped; both languages under each other; a line without a translation keeps its own words', () => {
  assert.equal(transcriptText(tr, { format: 'txt', times: true, view: 'both' }), 'Bài 1: Mở đầu\nThời lượng 01:15 · Tiếng Việt và bản dịch tiếng Anh\n\n[00:00] Xin chào các bạn.\n        Hello everyone.\n[00:02] # 5 * 3 = 15_\n        5 * 3 = 15\n[01:02] 1. Phần một\n');
  assert.match(transcriptText(tr, { format: 'txt', times: false, view: 'translation' }), /Hello everyone\. 5 \* 3 = 15\n\n1\. Phần một/);
});

test('without times, lines become paragraphs broken at long pauses', () => {
  assert.deepEqual(transcriptParagraphs(tr.lines).map((p) => p.t), ['Xin chào các bạn. # 5 * 3 = 15_', '1. Phần một']);
  assert.equal(tr.lines[0]!.t, 'Xin chào các bạn.', 'the lines themselves are not changed');
});

test('a removed line is in neither file, with or without times', () => {
  const cut = { ...tr, lines: tr.lines.map((l, i) => (i === 1 ? { ...l, t: '' } : l)) };
  for (const times of [true, false]) assert.ok(!transcriptText(cut, { format: 'txt', times, view: 'both' }).includes('5 * 3'));
});

test('file names every system accepts', () => {
  assert.equal(transcriptFileName('Bài 1: Mở/đầu?', 'md'), 'Bài 1 Mở đầu.md');
  assert.equal(transcriptFileName('...', 'txt'), 'loi-thoai.txt');
});

test('what may be saved', () => {
  const ok = { title: 'a', seconds: 3, lang: 'vi', lines: [{ s: 0, e: 1, t: 'x' }] };
  assert.ok(transcriptCreateSchema.safeParse(ok).success);
  assert.ok(!transcriptCreateSchema.safeParse({ ...ok, lines: [] }).success);
  assert.ok(!transcriptCreateSchema.safeParse({ ...ok, lang: 'fr' }).success);
  assert.ok(!transcriptCreateSchema.safeParse({ ...ok, lines: [{ s: -1, e: 1, t: 'x' }] }).success);
});
