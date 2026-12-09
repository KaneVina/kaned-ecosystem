import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DECK_TEMPLATE, joinDeckSource, parseDeck, splitDeckSource } from '../src/deck.js';

describe('FE and PE files', () => {
  it('splits the template into FE and PE and joins it back to the same deck', () => {
    const { fe, pe } = splitDeckSource(DECK_TEMPLATE);
    assert.equal(pe.startsWith('# PE'), true);
    assert.doesNotMatch(fe, /^#\s+PE/m);
    assert.equal(fe.startsWith('---'), true);
    const joined = joinDeckSource(fe, pe).source;
    const a = parseDeck(DECK_TEMPLATE).content;
    const b = parseDeck(joined).content;
    assert.equal(b.questions.length, a.questions.length);
    assert.equal(b.papers?.length, a.papers?.length);
    assert.deepEqual(b.chapters.map((c) => c.pe ?? false), a.chapters.map((c) => c.pe ?? false));
  });

  it('keeps "# comment" lines in code inside their part', () => {
    const src = '# Chương 1: A\n\n## Câu 1\nGì?\n```py\n# PE not a heading\n```\n- [x] a\n- [ ] b\n\n# PE\n\n## Đề 1: X\nLàm.\n';
    const { fe, pe } = splitDeckSource(src);
    assert.ok(fe.includes('# PE not a heading'));
    assert.equal(pe.startsWith('# PE'), true);
  });

  it('gives a PE file without its heading one, and maps lines back to the PE file', () => {
    const fe = '# Chương 1: A\n\n## Câu 1\nGì?\n- [x] a\n- [ ] b';
    const pe = '\n## Đề 1: X\nLàm.\n\n## Câu 9\nViết.\nLời giải:\nok';
    const { source, peLine } = joinDeckSource(fe, pe);
    assert.ok(source.includes('# PE: Thi thực hành'));
    const lines = source.split('\n');
    const at = lines.indexOf('## Đề 1: X') + 1;
    assert.equal(peLine(at), 2);
    assert.equal(peLine(1), null);
    assert.equal(parseDeck(source).content.chapters.some((c) => c.pe), true);
  });

  it('leaves a deck without PE as FE only', () => {
    const { fe, pe } = splitDeckSource('# Chương 1: A\n## Câu 1\nGì?\n- [x] a\n- [ ] b\n');
    assert.equal(pe, '');
    assert.equal(joinDeckSource(fe, '').source, `${fe}\n`);
  });
});
