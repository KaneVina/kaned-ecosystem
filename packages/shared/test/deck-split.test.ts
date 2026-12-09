import { describe, expect, it } from 'vitest';
import { DECK_TEMPLATE, joinDeckSource, parseDeck, splitDeckSource } from '../src/deck';

describe('FE and PE files', () => {
  it('splits the template into FE and PE and joins it back to the same deck', () => {
    const { fe, pe } = splitDeckSource(DECK_TEMPLATE);
    expect(pe.startsWith('# PE')).toBe(true);
    expect(fe).not.toMatch(/^#\s+PE/m);
    expect(fe.startsWith('---')).toBe(true);
    const joined = joinDeckSource(fe, pe).source;
    const a = parseDeck(DECK_TEMPLATE).content;
    const b = parseDeck(joined).content;
    expect(b.questions.length).toBe(a.questions.length);
    expect(b.papers?.length).toBe(a.papers?.length);
    expect(b.chapters.map((c) => c.pe ?? false)).toEqual(a.chapters.map((c) => c.pe ?? false));
  });

  it('keeps "# comment" lines in code inside their part', () => {
    const src = '# Chương 1: A\n\n## Câu 1\nGì?\n```py\n# PE not a heading\n```\n- [x] a\n- [ ] b\n\n# PE\n\n## Đề 1: X\nLàm.\n';
    const { fe, pe } = splitDeckSource(src);
    expect(fe).toContain('# PE not a heading');
    expect(pe.startsWith('# PE')).toBe(true);
  });

  it('gives a PE file without its heading one, and maps lines back to the PE file', () => {
    const fe = '# Chương 1: A\n\n## Câu 1\nGì?\n- [x] a\n- [ ] b';
    const pe = '\n## Đề 1: X\nLàm.\n\n## Câu 9\nViết.\nLời giải:\nok';
    const { source, peLine } = joinDeckSource(fe, pe);
    expect(source).toContain('# PE: Thi thực hành');
    const lines = source.split('\n');
    const at = lines.indexOf('## Đề 1: X') + 1;
    expect(peLine(at)).toBe(2);
    expect(peLine(1)).toBeNull();
    expect(parseDeck(source).content.chapters.some((c) => c.pe)).toBe(true);
  });

  it('leaves a deck without PE as FE only', () => {
    const { fe, pe } = splitDeckSource('# Chương 1: A\n## Câu 1\nGì?\n- [x] a\n- [ ] b\n');
    expect(pe).toBe('');
    expect(joinDeckSource(fe, '').source).toBe(`${fe}\n`);
  });
});
