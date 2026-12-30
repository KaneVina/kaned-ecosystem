import { OPS, type PDFPageProxy } from 'pdfjs-dist';
import type { PageContent, Pic, Piece, Rule } from './pdfText';

// One page of a PDF: its pieces of text, its ruled lines and its pictures, measured from the top left.

type M = [number, number, number, number, number, number];
const mul = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];

export async function readPage(page: PDFPageProxy, pictures: boolean): Promise<PageContent> {
  const vp = page.getViewport({ scale: 1 });
  const base = vp.transform as M;
  const [text, list] = await Promise.all([page.getTextContent(), page.getOperatorList()]);

  const names = new Map<string, string>();
  const fontName = (id: string) => {
    let n = names.get(id);
    if (n === undefined) {
      try {
        n = (page.commonObjs.get(id) as { name?: string }).name ?? '';
      } catch {
        n = '';
      }
      names.set(id, n);
    }
    return n;
  };
  const items: Piece[] = [];
  for (const t of text.items) {
    if (!('str' in t) || !t.str) continue;
    const m = mul(base, t.transform as M);
    const size = Math.hypot(m[2], m[3]);
    // Text standing on its side (stamps, margin notes) would break the lines apart.
    if (Math.abs(m[1]) > Math.abs(m[0]) || size < 2) continue;
    const name = fontName(t.fontName);
    items.push({ x: m[4], y: m[5], w: t.width, size, text: t.str.normalize('NFC'), bold: /bold|black|heavy|semibold|demi|,b/i.test(name), italic: /ital|obliq/i.test(name), font: name.replace(/^[A-Z]{6}\+/, '') });
  }

  const rules: Rule[] = [];
  const pics: Pic[] = [];
  let ctm = base;
  const stack: M[] = [];
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    if (Math.abs(y0 - y1) < 1 && Math.abs(x1 - x0) > 6) rules.push({ dir: 'h', at: (y0 + y1) / 2, a: Math.min(x0, x1), b: Math.max(x0, x1) });
    else if (Math.abs(x0 - x1) < 1 && Math.abs(y1 - y0) > 4) rules.push({ dir: 'v', at: (x0 + x1) / 2, a: Math.min(y0, y1), b: Math.max(y0, y1) });
  };
  const shape = (op: number, d: Float32Array) => {
    const strokes = op === OPS.stroke || op === OPS.closeStroke || op === OPS.fillStroke || op === OPS.eoFillStroke || op === OPS.closeFillStroke;
    const fills = op === OPS.fill || op === OPS.eoFill || op === OPS.fillStroke || op === OPS.eoFillStroke;
    if (!strokes && !fills) return;
    let path: [number, number][] = [];
    const done = () => {
      if (path.length < 2) return void (path = []);
      const xs = path.map((p) => p[0]);
      const ys = path.map((p) => p[1]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      if (fills && !strokes) {
        // Word draws table lines as very thin filled boxes.
        if (y1 - y0 < 2.2 && x1 - x0 > 6) line(x0, (y0 + y1) / 2, x1, (y0 + y1) / 2);
        else if (x1 - x0 < 2.2 && y1 - y0 > 4) line((x0 + x1) / 2, y0, (x0 + x1) / 2, y1);
      } else for (let i = 1; i < path.length; i++) line(path[i - 1]![0], path[i - 1]![1], path[i]![0], path[i]![1]);
      path = [];
    };
    const at = (i: number): [number, number] => [ctm[0] * d[i]! + ctm[2] * d[i + 1]! + ctm[4], ctm[1] * d[i]! + ctm[3] * d[i + 1]! + ctm[5]];
    for (let i = 0; i < d.length; ) {
      const k = d[i++];
      if (k === 0) {
        done();
        path.push(at(i));
        i += 2;
      } else if (k === 1) {
        path.push(at(i));
        i += 2;
      } else if (k === 2) i += 6;
      else if (k === 3) i += 4;
      else if (k === 4) {
        if (path.length) path.push(path[0]!);
      } else break;
    }
    done();
  };
  for (let i = 0; i < list.fnArray.length; i++) {
    const fn = list.fnArray[i]!;
    const a = list.argsArray[i] as unknown[];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() ?? base;
    else if (fn === OPS.transform) ctm = mul(ctm, a as unknown as M);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(ctm);
      if (a?.[0]) ctm = mul(ctm, Array.from(a[0] as ArrayLike<number>) as M);
    } else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? base;
    else if (fn === OPS.constructPath) {
      const d = (a[1] as (Float32Array | null)[])?.[0];
      if (d && d.length) shape(a[0] as number, d);
    } else if (pictures && fn === OPS.paintImageXObject) {
      const w = Math.hypot(ctm[0], ctm[1]);
      const h = Math.hypot(ctm[2], ctm[3]);
      if (w < 16 || h < 16) continue;
      const src = await picture(page, a[0] as string).catch(() => null);
      if (src) pics.push({ x: Math.min(ctm[4], ctm[4] + ctm[0] + ctm[2]), y: Math.min(ctm[5], ctm[5] + ctm[1] + ctm[3]), w, h, src });
    }
  }
  // A picture covering the whole page is a background, or a scan with hidden text over it.
  return { w: vp.width, h: vp.height, items, rules, pics: pics.filter((p) => p.w * p.h < vp.width * vp.height * 0.85) };
}

async function picture(page: PDFPageProxy, id: string): Promise<string | null> {
  const from = id.startsWith('g_') ? page.commonObjs : page.objs;
  const img = await new Promise<{ width: number; height: number; bitmap?: ImageBitmap; data?: Uint8ClampedArray; kind?: number } | null>((r) => {
    setTimeout(() => r(null), 8000);
    (from as unknown as { get(id: string, cb: (x: never) => void): void }).get(id, r as never);
  });
  if (!img) return null;
  const s = Math.min(1, 1800 / Math.max(img.width, img.height));
  const full = document.createElement('canvas');
  full.width = img.width;
  full.height = img.height;
  const g = full.getContext('2d')!;
  if (img.bitmap) g.drawImage(img.bitmap, 0, 0);
  else if (img.data) {
    const px = g.createImageData(img.width, img.height);
    if (img.kind === 3) px.data.set(img.data);
    else if (img.kind === 2) for (let i = 0, j = 0; j < px.data.length; j += 4) {
      px.data[j] = img.data[i++]!;
      px.data[j + 1] = img.data[i++]!;
      px.data[j + 2] = img.data[i++]!;
      px.data[j + 3] = 255;
    } else {
      const row = (img.width + 7) >> 3;
      for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
        const v = (img.data[y * row + (x >> 3)]! >> (7 - (x & 7))) & 1 ? 255 : 0;
        px.data.set([v, v, v, 255], (y * img.width + x) * 4);
      }
    }
    g.putImageData(px, 0, 0);
  } else return null;
  let c = full;
  if (s < 1) {
    c = document.createElement('canvas');
    c.width = Math.round(img.width * s);
    c.height = Math.round(img.height * s);
    c.getContext('2d')!.drawImage(full, 0, 0, c.width, c.height);
  }
  // PNG for drawings with clear parts, JPG for the rest.
  const corner = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  let clear = false;
  for (let i = 3; i < corner.length; i += 4 * 37) if (corner[i]! < 250) clear = true;
  return clear ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.88);
}
