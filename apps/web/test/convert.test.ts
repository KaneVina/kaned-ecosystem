import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { change, familyOf, familyOfMime, fmtSize, fmtTime, parseTime, targetsFor, uniqueNames, type Can } from '../src/features/convert/formats';
import { keepInside, sliceAt, slicePath } from '../src/features/convert/ringShape';
import { cutPages } from '../src/features/convert/engine/cuts';
import { formatNumber, parseCsv, toObjects, typed, writeCsv, type Table } from '../src/features/convert/engine/sheet';
import { findGrids, gridCells, openTables, repeated, toLines, type PageContent, type Piece } from '../src/features/convert/engine/pdfText';
import { cuesOf, parseSubs, writeSrt, writeVtt } from '../src/features/convert/engine/subs';
import { slimTtf } from '../src/features/convert/engine/slimFont';

const ALL: Can = { webp: true, h264: true, vp9: true, aac: true, opus: true, media: true };
const ids = (f: Parameters<typeof targetsFor>[0], names: string[], can = ALL) => targetsFor(f, names, can).map((t) => t.id);

test('files are sorted by extension first, by type only when there is no extension', () => {
  assert.equal(familyOf({ name: 'IMG_01.HEIC' }), 'image');
  assert.equal(familyOf({ name: 'diem.csv', type: 'application/vnd.ms-excel' }), 'sheet');
  assert.equal(familyOf({ name: 'baocao.doc', type: 'application/msword' }), 'other');
  assert.equal(familyOf({ name: 'pasted', type: 'image/png' }), 'image');
  assert.equal(familyOfMime('application/vnd.openxmlformats-officedocument.wordprocessingml.document'), 'word');
  assert.equal(familyOfMime(''), null);
});

test('a format the files already have is not offered, unless there is something to set', () => {
  assert.ok(!ids('text', ['a.md']).includes('md'));
  assert.ok(ids('text', ['a.md', 'b.txt']).includes('md'));
  assert.ok(ids('image', ['a.jpg']).includes('jpg'), 'a JPG can be saved again at another quality');
  assert.ok(!ids('image', ['a.png']).includes('png'));
});

test('joining needs two files; what the browser cannot write is left out', () => {
  assert.ok(!ids('pdf', ['a.pdf']).includes('join'));
  assert.ok(ids('pdf', ['a.pdf', 'b.pdf']).includes('join'));
  assert.ok(!ids('audio', ['a.mp3'], { ...ALL, aac: false }).includes('m4a'));
  assert.ok(ids('audio', ['a.wav'], { ...ALL, media: false, aac: false, opus: false }).includes('mp3'), 'MP3 has its own encoder');
});

test('packing sits with the formats when there is nothing to edit', () => {
  assert.ok(targetsFor('word', ['a.docx'], ALL).every((t) => t.face === 0));
  assert.ok(targetsFor('image', ['a.png'], ALL).some((t) => t.face === 1));
});

test('names, sizes and times', () => {
  assert.deepEqual(uniqueNames(['a.pdf', 'A.pdf', 'b.pdf', 'a.pdf']), ['a.pdf', 'A (2).pdf', 'b.pdf', 'a (3).pdf']);
  assert.equal(fmtSize(340 * 1024), '340 KB');
  assert.equal(fmtSize(1.25 * 1024 * 1024), '1,3 MB');
  assert.equal(fmtSize(4 * 1024 ** 3), '4 GB');
  assert.equal(change(1000, 270), -73);
  assert.equal(change(1000, 1004), null);
  assert.equal(parseTime('1:05'), 65);
  assert.equal(parseTime('1:02:03,5'), 3723.5);
  assert.equal(parseTime('abc'), null);
  assert.equal(fmtTime(65.5), '1:05.5');
});

test('the ring: the pointer finds its slice, the hole and the outside find none', () => {
  assert.equal(sliceAt(0, -130, 6), 0);
  assert.equal(sliceAt(130, 0, 4), 1);
  assert.equal(sliceAt(-5, -130, 6), 0, 'just left of the top is still the first slice');
  assert.equal(sliceAt(0, 20, 6), -1);
  assert.equal(sliceAt(0, -400, 6), -1);
  assert.equal(sliceAt(65, 0, 4, 0.5), 1, 'a ring drawn at half size');
  assert.deepEqual(keepInside(10, 5000, 1000, 800, 200), [200, 600]);
  for (const n of [1, 2, 3, 9]) assert.ok(!/NaN/.test(slicePath(0, n)));
});

test('pages are cut between lines, never through one', () => {
  const lines = Array.from({ length: 30 }, (_, i) => ({ y: i * 20, h: 18 }));
  const cuts = cutPages(lines, 0, 600, 250);
  assert.deepEqual(cuts, [0, 240, 480]);
  // A table's title row drawn again takes room on the next pages.
  assert.deepEqual(cutPages(lines, 0, 600, 250, () => 60), [0, 240, 420]);
  // Something taller than a page is cut where the page ends.
  assert.deepEqual(cutPages([{ y: 0, h: 900 }], 0, 900, 400), [0, 400, 800]);
});

test('CSV: separator, quotes, codes that only look like numbers', () => {
  assert.deepEqual(parseCsv('Mã;Tên\n001;"An; ""Bin"""\n'), [['Mã', 'Tên'], ['001', 'An; "Bin"']]);
  assert.deepEqual(parseCsv('a,b\r\n"x\ny",2'), [['a', 'b'], ['x\ny', '2']]);
  assert.equal(typed('001').v, '001');
  assert.equal(typed('8.50').v, 8.5);
  const t: Table = { name: 't', widths: [], rows: [[{ v: 'Điểm' }, { v: 'Phí' }], [{ v: 5.1 }, { v: 28700000, t: '28,700,000' }]] };
  assert.equal(writeCsv(t, ','), '\ufeffĐiểm,Phí\r\n5.1,28700000\r\n');
  assert.equal(writeCsv(t, ';'), '\ufeffĐiểm;Phí\r\n5,1;28700000\r\n', 'Vietnamese Excel reads 5.1 as a date');
  assert.deepEqual(toObjects(t), [{ Điểm: 5.1, Phí: 28700000 }]);
});

test('Excel numbers are shown as Excel shows them', () => {
  assert.equal(formatNumber(45291, 'dd/mm/yyyy'), '31/12/2023');
  assert.equal(formatNumber(45291.5, 'dd/mm/yyyy h:mm'), '31/12/2023 12:00');
  assert.equal(formatNumber(0.256, '0%'), '26%');
  assert.equal(formatNumber(1234567.5, '#,##0.00'), '1,234,567.50');
  assert.equal(formatNumber(1500000, '#,##0 "₫"'), '1,500,000 ₫');
  assert.equal(formatNumber(7, '000'), '007');
  assert.equal(formatNumber(0.1 + 0.2, undefined), '0.3');
  assert.equal(formatNumber(-5, '0.0;(0.0)'), '(5.0)');
});

const piece = (text: string, x: number, y: number, w = text.length * 5, over: Partial<Piece> = {}): Piece => ({ text, x, y, w, size: 10, bold: false, italic: false, font: 'Times', ...over });

test('PDF text: pieces become lines, with the spaces the PDF left out', () => {
  const lines = toLines([piece('Nam', 90, 100.4), piece('Việt', 60, 100), piece('Dòng hai', 60, 114)]);
  assert.deepEqual(lines.map((l) => l.parts.map((p) => p.text).join('')), ['Việt Nam', 'Dòng hai']);
});

test('PDF tables: ruled boxes, with cells merged where a line is missing', () => {
  const h = (at: number, a: number, b: number) => ({ dir: 'h' as const, at, a, b });
  const v = (at: number, a: number, b: number) => ({ dir: 'v' as const, at, a, b });
  const [g, ...rest] = findGrids([h(0, 0, 200), h(20, 0, 200), h(40, 0, 200), v(0, 0, 40), v(100, 20, 40), v(200, 0, 40)]);
  assert.equal(rest.length, 0);
  const cells = gridCells(g!, [piece('Tiêu đề', 50, 14), piece('A', 10, 34), piece('B', 110, 34)]);
  assert.equal(cells[0]![0]!.cols, 2);
  assert.equal(cells[1]![1]!.items[0]!.text, 'B');
  assert.deepEqual(findGrids([h(10, 0, 300)]), [], 'one line is not a table');
});

test('PDF tables without lines: columns are found, lists and prose are not', () => {
  const rows = [['An', '8.5'], ['Bình', '9.0'], ['Cường', '7.5']].map(([a, b], i) => [piece(a!, 50, 100 + i * 14), piece(b!, 200, 100 + i * 14)]);
  const [t] = openTables(toLines(rows.flat()));
  assert.equal(t!.edges.length, 1);
  const list = [0, 1, 2].flatMap((i) => [piece('•', 50, 100 + i * 14, 4), piece('Một ý trong danh sách', 68, 100 + i * 14)]);
  assert.equal(openTables(toLines(list)).length, 0);
});

test('running heads and page numbers are recognised', () => {
  const page = (n: number): PageContent => ({ w: 600, h: 800, rules: [], pics: [], items: [piece('Báo cáo PRJ301', 60, 40), piece(`Nội dung ${n}`, 60, 300), piece(`Trang ${n} / 4`, 280, 770)] });
  const pages = [1, 2, 3, 4].map(page);
  const again = repeated(pages);
  assert.deepEqual(toLines(pages[1]!.items).map((l) => again(pages[1]!, l)), [true, false, true]);
});

test('subtitles go both ways and keep their times', () => {
  const srt = '1\n00:00:01,000 --> 00:00:03,500\n<i>Xin</i> chào\n\n2\n01:02:03,004 --> 01:02:05,000\nHai\ndòng\n';
  const cues = parseSubs(srt);
  assert.equal(cues[1]!.start, 3723004);
  assert.match(writeVtt(cues), /^WEBVTT\n\n00:00:01\.000 --> 00:00:03\.500\n<i>Xin<\/i> chào\n/);
  assert.deepEqual(parseSubs(writeVtt(cues)), cues);
  assert.deepEqual(parseSubs(writeSrt(cues)), cues);
});

test('a slimmed font keeps the letters asked for and the marks they are built from', () => {
  const font = new Uint8Array(readFileSync(new URL('../../../node_modules/@expo-google-fonts/tinos/400Regular/Tinos_400Regular.ttf', import.meta.url)));
  const table = (b: Uint8Array, name: string) => {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let i = 0; i < v.getUint16(4); i++) if (String.fromCharCode(...b.subarray(12 + i * 16, 16 + i * 16)) === name) return { at: v.getUint32(20 + i * 16), len: v.getUint32(24 + i * 16), v };
    return null;
  };
  const size = (b: Uint8Array, g: number) => {
    const l = table(b, 'loca')!;
    const long = l.v.getInt16(table(b, 'head')!.at + 50) === 1;
    return long ? l.v.getUint32(l.at + g * 4 + 4) - l.v.getUint32(l.at + g * 4) : (l.v.getUint16(l.at + g * 2 + 2) - l.v.getUint16(l.at + g * 2)) * 2;
  };
  // A glyph made of parts: found by its negative number of outlines.
  const n = table(font, 'maxp')!.v.getUint16(table(font, 'maxp')!.at + 4);
  const start = (g: number) => {
    const l = table(font, 'loca')!;
    const long = l.v.getInt16(table(font, 'head')!.at + 50) === 1;
    return table(font, 'glyf')!.at + (long ? l.v.getUint32(l.at + g * 4) : l.v.getUint16(l.at + g * 2) * 2);
  };
  const v = new DataView(font.buffer, font.byteOffset, font.byteLength);
  const made = Array.from({ length: n }, (_, g) => g).find((g) => size(font, g) > 0 && v.getInt16(start(g)) < 0)!;
  const part = v.getUint16(start(made) + 12);
  const slim = slimTtf(font, [made]);
  assert.ok(slim.length < font.length / 3);
  assert.ok(size(slim, made) > 0 && size(slim, part) > 0);
  assert.equal(size(slim, [...Array(n).keys()].find((g) => g > 40 && g !== made && g !== part && size(font, g) > 0)!), 0);
  assert.equal(table(slim, 'cmap'), null);
});

test('speech becomes subtitles a person can read: two short lines at most, in order, never overlapping', () => {
  const long = 'Hôm nay chúng ta học về giao dịch trong cơ sở dữ liệu, vì sao cần nó và chuyện gì xảy ra khi hai người cùng sửa một dòng ở cùng một lúc.';
  const cues = cuesOf([
    { s: 0, e: 2, t: 'Xin chào các bạn.' },
    { s: 1.9, e: 11.9, t: long },
    { s: 12, e: 12, t: 'Hết.' },
    { s: 13, e: 14, t: '' },
  ]);
  assert.equal(cues[0]!.end, 1900);
  assert.ok(cues.length > 3);
  for (const c of cues) assert.ok(c.text.split('\n').length <= 2 && c.text.split('\n').every((l) => l.length <= 50), c.text);
  cues.forEach((c, i) => assert.ok(c.end > c.start && (!i || c.start >= cues[i - 1]!.end)));
  assert.equal(cues.slice(1, -1).map((c) => c.text.replace('\n', ' ')).join(' '), long);
  assert.deepEqual(parseSubs(writeSrt(cues)), cues);
});

test('words can be taken from video and sound, next to the other formats', () => {
  for (const f of ['video', 'audio'] as const) {
    const t = targetsFor(f, ['a.mp4'], ALL).find((x) => x.id === 'speech')!;
    assert.equal(t.face, 0);
    assert.ok(t.asks, 'the language is set before it starts');
  }
});
