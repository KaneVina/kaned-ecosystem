import { PDFHexString, type PDFFont } from 'pdf-lib';

/*
 * Only the letters a PDF uses go into it. Glyph numbers stay the same (unused outlines are emptied), so nothing else
 * in the PDF has to change; the subsetter that comes with the PDF library loses some Vietnamese letters.
 */

/** A TrueType font with the outlines of `keep` (and the parts they are built from) and no others. */
export function slimTtf(src: Uint8Array, keep: Iterable<number>): Uint8Array {
  const v = new DataView(src.buffer, src.byteOffset, src.byteLength);
  const tables = new Map<string, { at: number; len: number }>();
  for (let i = 0, n = v.getUint16(4); i < n; i++) {
    const e = 12 + i * 16;
    tables.set(String.fromCharCode(src[e]!, src[e + 1]!, src[e + 2]!, src[e + 3]!), { at: v.getUint32(e + 8), len: v.getUint32(e + 12) });
  }
  const glyf = tables.get('glyf');
  const loca = tables.get('loca');
  const head = tables.get('head');
  const maxp = tables.get('maxp');
  if (!glyf || !loca || !head || !maxp) return src;
  const long = v.getInt16(head.at + 50) === 1;
  const count = v.getUint16(maxp.at + 4);
  const at = (g: number) => (long ? v.getUint32(loca.at + g * 4) : v.getUint16(loca.at + g * 2) * 2);

  const used = new Set<number>();
  const todo = [0, ...keep];
  while (todo.length) {
    const g = todo.pop()!;
    if (used.has(g)) continue;
    used.add(g);
    if (g >= count || at(g + 1) <= at(g)) continue;
    let p = glyf.at + at(g);
    if (v.getInt16(p) >= 0) continue;
    // Made of other glyphs: a letter and its accents.
    p += 10;
    for (;;) {
      const flags = v.getUint16(p);
      todo.push(v.getUint16(p + 2));
      p += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0);
      if (!(flags & 0x20)) break;
    }
  }

  const parts: Uint8Array[] = [];
  const where = new Uint32Array(count + 1);
  let size = 0;
  for (let g = 0; g < count; g++) {
    where[g] = size;
    if (!used.has(g)) continue;
    const a = at(g);
    const len = at(g + 1) - a;
    if (len <= 0) continue;
    const d = new Uint8Array((len + 3) & ~3);
    d.set(src.subarray(glyf.at + a, glyf.at + a + len));
    parts.push(d);
    size += d.length;
  }
  where[count] = size;
  const newGlyf = new Uint8Array(size);
  let o = 0;
  for (const d of parts) {
    newGlyf.set(d, o);
    o += d.length;
  }
  const newLoca = new Uint8Array((count + 1) * 4);
  const lv = new DataView(newLoca.buffer);
  where.forEach((x, i) => lv.setUint32(i * 4, x));
  const newHead = src.slice(head.at, head.at + head.len);
  new DataView(newHead.buffer).setInt16(50, 1);

  // Inside a PDF, letters are looked up by glyph number: names and character maps are not needed.
  const names = ['cvt ', 'fpgm', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp', 'prep'].filter((n) => tables.has(n));
  const data = names.map((n) => (n === 'glyf' ? newGlyf : n === 'loca' ? newLoca : n === 'head' ? newHead : src.subarray(tables.get(n)!.at, tables.get(n)!.at + tables.get(n)!.len)));
  let pos = 12 + names.length * 16;
  const out = new Uint8Array(pos + data.reduce((a, d) => a + ((d.length + 3) & ~3), 0));
  const w = new DataView(out.buffer);
  const pow = Math.floor(Math.log2(names.length));
  w.setUint32(0, 0x00010000);
  w.setUint16(4, names.length);
  w.setUint16(6, 16 << pow);
  w.setUint16(8, pow);
  w.setUint16(10, names.length * 16 - (16 << pow));
  names.forEach((n, i) => {
    const d = data[i]!;
    out.set(d, pos);
    let sum = 0;
    for (let k = pos; k < pos + d.length; k += 4) sum = (sum + w.getUint32(k)) >>> 0;
    const e = 12 + i * 16;
    for (let k = 0; k < 4; k++) out[e + k] = n.charCodeAt(k);
    w.setUint32(e + 4, sum);
    w.setUint32(e + 8, pos);
    w.setUint32(e + 12, d.length);
    pos += (d.length + 3) & ~3;
  });
  return out;
}

interface Glyph {
  id: number;
}
interface Embedder {
  font: { layout(text: string, features?: unknown): { glyphs: Glyph[] } };
  fontFeatures?: unknown;
  fontData: Uint8Array;
  glyphCache: { access(): Glyph[]; invalidate(): void };
  encodeText(text: string): PDFHexString;
}

/** Notes every glyph a font writes; call the result before saving to leave the others out. */
export function trackGlyphs(font: PDFFont): () => void {
  const e = (font as unknown as { embedder: Embedder }).embedder;
  const used = new Map<number, Glyph>();
  e.encodeText = (text) => {
    let hex = '';
    for (const g of e.font.layout(text, e.fontFeatures).glyphs) {
      used.set(g.id, g);
      hex += g.id.toString(16).padStart(4, '0');
    }
    return PDFHexString.of(hex.toUpperCase());
  };
  return () => {
    e.fontData = slimTtf(new Uint8Array(e.fontData), used.keys());
    const list = [...used.values()].sort((a, b) => a.id - b.id);
    e.glyphCache = { access: () => list, invalidate: () => undefined };
  };
}
