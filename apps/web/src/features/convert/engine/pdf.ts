import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef } from 'pdf-lib';
import { parsePageRanges } from '@kaned/shared';
import { stemOf, type Options } from '../formats';
import { context, encode } from './image';
import { readPage } from './pdfRead';
import type { PageContent } from './pdfText';
import { blobOf, breathe, ConvertError, MIME, stop, type Ctx, type Out } from './types';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const LOCKED = 'PDF này có mật khẩu. Hãy mở khoá tệp trước.';

/** Opened for reading. Fonts and picture decoders a file may lean on come from Kaned itself. */
export async function openPdf(file: File): Promise<PDFDocumentProxy> {
  const data = new Uint8Array(await file.arrayBuffer());
  return pdfjs
    .getDocument({ data, standardFontDataUrl: '/vendor/pdf/standard_fonts/', cMapUrl: '/vendor/pdf/cmaps/', cMapPacked: true, wasmUrl: '/vendor/pdf/wasm/', iccUrl: '/vendor/pdf/iccs/' })
    .promise.catch((e: Error) => {
      throw new ConvertError(e.name === 'PasswordException' ? LOCKED : 'Tệp bị hỏng hoặc không phải PDF.');
    });
}
async function openToEdit(file: File): Promise<PDFDocument> {
  const doc = await PDFDocument.load(new Uint8Array(await file.arrayBuffer()), { updateMetadata: false }).catch((e: Error) => {
    throw new ConvertError(/encrypt/i.test(e.message) ? LOCKED : 'Tệp bị hỏng hoặc không phải PDF.');
  });
  if (doc.isEncrypted) throw new ConvertError(LOCKED);
  return doc;
}

/** "1-3, 5" → page numbers from 1; all of them when nothing is written. */
function chosen(o: Options, count: number): number[] {
  if (!o.pages.trim()) return Array.from({ length: count }, (_, i) => i + 1);
  const list = parsePageRanges(o.pages, count);
  if (!list) throw new ConvertError(`Danh sách trang chưa đúng: tệp có ${count} trang. Viết như 1-3, 5.`);
  return list.map((i) => i + 1);
}

async function drawPage(page: PDFPageProxy, dpi: number): Promise<HTMLCanvasElement> {
  const one = page.getViewport({ scale: 1 });
  // Never more than 32 million dots: phones refuse larger canvases.
  const scale = Math.min(dpi / 72, Math.sqrt(32_000_000 / (one.width * one.height)));
  const viewport = page.getViewport({ scale });
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.floor(viewport.width));
  c.height = Math.max(1, Math.floor(viewport.height));
  await page.render({ canvas: c, canvasContext: context(c), viewport, background: '#ffffff' }).promise;
  return c;
}

export async function pdfToPictures(file: File, kind: 'jpg' | 'png', o: Options, ctx: Ctx, name = stemOf(file.name)): Promise<Out[]> {
  const doc = await openPdf(file);
  try {
    const pages = chosen(o, doc.numPages);
    const pad = String(doc.numPages).length;
    const out: Out[] = [];
    for (const [i, n] of pages.entries()) {
      stop(ctx.signal);
      const page = await doc.getPage(n);
      const c = await drawPage(page, o.dpi);
      out.push({ name: `${name}${doc.numPages > 1 ? `-trang-${String(n).padStart(pad, '0')}` : ''}.${kind}`, blob: await encode(c, MIME[kind], 0.9) });
      c.width = c.height = 0;
      page.cleanup();
      ctx.progress((i + 1) / pages.length);
    }
    return out;
  } finally {
    void doc.destroy();
  }
}

export async function pdfToSlides(file: File, o: Options, ctx: Ctx): Promise<Out[]> {
  const { writeSlides } = await import('./slide');
  const doc = await openPdf(file);
  try {
    const pages = chosen(o, doc.numPages);
    const first = (await doc.getPage(pages[0]!)).getViewport({ scale: 1 });
    const out: { jpg: Uint8Array; text: string }[] = [];
    for (const [i, n] of pages.entries()) {
      stop(ctx.signal);
      const page = await doc.getPage(n);
      const text = (await page.getTextContent()).items.map((t) => ('str' in t ? t.str + (t.hasEOL ? ' ' : '') : '')).join('');
      const raw = await drawPage(page, 200);
      // Pages of another shape are centred on the first one's.
      let c = raw;
      const shape = first.width / first.height;
      if (Math.abs(raw.width / raw.height - shape) > 0.01) {
        c = document.createElement('canvas');
        c.width = raw.width / raw.height > shape ? raw.width : Math.round(raw.height * shape);
        c.height = Math.round(c.width / shape);
        const g = context(c);
        g.fillStyle = '#fff';
        g.fillRect(0, 0, c.width, c.height);
        g.drawImage(raw, (c.width - raw.width) / 2, (c.height - raw.height) / 2);
      }
      out.push({ jpg: new Uint8Array(await (await encode(c, MIME.jpg, 0.88)).arrayBuffer()), text });
      page.cleanup();
      ctx.progress((i + 1) / pages.length);
    }
    return [{ name: `${stemOf(file.name)}.pptx`, blob: blobOf(writeSlides(out, first.width, first.height, stemOf(file.name)), MIME.pptx) }];
  } finally {
    void doc.destroy();
  }
}

/** Reads the words, tables and pictures back into a document. */
export async function readPdf(file: File, o: Options, ctx: Ctx, pictures: boolean): Promise<{ root: HTMLElement; size: number; page: { w: number; h: number; margin: [number, number, number, number] }; font: string }> {
  const { assemble } = await import('./pdfText');
  const doc = await openPdf(file);
  try {
    const pages = chosen(o, doc.numPages);
    const list: PageContent[] = [];
    for (const [i, n] of pages.entries()) {
      stop(ctx.signal);
      const page = await doc.getPage(n);
      list.push(await readPage(page, pictures));
      page.cleanup();
      ctx.progress((0.9 * (i + 1)) / pages.length);
      await breathe();
    }
    const letters = list.reduce((a, p) => a + p.items.reduce((b, t) => b + t.text.trim().length, 0), 0);
    if (letters < 8 * list.length && letters < 200) {
      throw new ConvertError('PDF này là ảnh quét nên không có chữ để lấy. Có thể đọc chữ từ hình các trang.', {
        to: '/app/tools/ocr',
        label: 'Lấy chữ từ ảnh',
        files: async () => (await pdfToPictures(file, 'jpg', { ...o, dpi: 150 }, { progress: () => undefined, signal: new AbortController().signal })).slice(0, 20).map((x) => new File([x.blob], x.name, { type: x.blob.type })),
      });
    }
    return assemble(list);
  } finally {
    void doc.destroy();
  }
}

/* ── the same PDF, changed ─────────────────────────────────────────── */

const pdfBlob = (b: Uint8Array) => blobOf(b, MIME.pdf);

export async function joinPdfs(files: File[], ctx: Ctx): Promise<Out[]> {
  const out = await PDFDocument.create();
  out.setProducer('Kaned · Đổi định dạng tệp');
  for (const [i, f] of files.entries()) {
    stop(ctx.signal);
    const doc = await openToEdit(f).catch((e: Error) => {
      throw new ConvertError(`“${f.name}”: ${e.message}`);
    });
    for (const p of await out.copyPages(doc, doc.getPageIndices())) out.addPage(p);
    ctx.progress((i + 1) / files.length);
    await breathe();
  }
  return [{ name: `${stemOf(files[0]!.name)}-ghep.pdf`, blob: pdfBlob(await out.save()) }];
}

export async function cutPdf(file: File, o: Options): Promise<Out[]> {
  const doc = await openToEdit(file);
  if (!o.pages.trim()) throw new ConvertError('Viết những trang cần giữ, như 1-3, 5.');
  const pages = chosen(o, doc.getPageCount());
  const out = await PDFDocument.create();
  for (const p of await out.copyPages(doc, pages.map((n) => n - 1))) out.addPage(p);
  return [{ name: `${stemOf(file.name)}-trang-${o.pages.replace(/[\s,;]+/g, '_')}.pdf`, blob: pdfBlob(await out.save()) }];
}

const SQUEEZE = { light: { dpi: 220, q: 0.82 }, normal: { dpi: 150, q: 0.7 }, strong: { dpi: 100, q: 0.5 } } as const;

/**
 * A lighter PDF: every picture inside is brought down to the dots a page of that size needs and saved again as JPG;
 * repeated and unused parts go. Words, fonts and links are not touched. The original comes back when nothing got lighter.
 */
export async function squeezePdf(file: File, o: Options, ctx: Ctx): Promise<Out[]> {
  const doc = await openToEdit(file);
  const { dpi, q } = SQUEEZE[o.squeeze];
  const inches = Math.max(...doc.getPages().map((p) => Math.max(p.getWidth(), p.getHeight()))) / 72;
  const most = Math.max(200, Math.round(inches * dpi));
  const name = (k: string) => PDFName.of(k);
  const todo: [PDFRef, PDFRawStream][] = [];
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) if (obj instanceof PDFRawStream && obj.dict.lookup(name('Subtype')) === name('Image')) todo.push([ref, obj]);
  for (const [i, [ref, img]] of todo.entries()) {
    stop(ctx.signal);
    ctx.progress((0.9 * i) / Math.max(1, todo.length));
    const next = await lighter(doc, img, most, q).catch(() => null);
    if (next) doc.context.assign(ref, next);
    await breathe();
  }
  // Only what the pages still use is written.
  const out = await PDFDocument.create();
  for (const p of await out.copyPages(doc, doc.getPageIndices())) out.addPage(p);
  if (doc.getTitle()) out.setTitle(doc.getTitle()!);
  if (doc.getAuthor()) out.setAuthor(doc.getAuthor()!);
  const bytes = await out.save({ useObjectStreams: true });
  const kept = bytes.length < file.size * 0.98;
  return [{ name: `${stemOf(file.name)}-nen.pdf`, blob: kept ? pdfBlob(bytes) : new Blob([file], { type: MIME.pdf }) }];
}

async function lighter(doc: PDFDocument, img: PDFRawStream, most: number, q: number): Promise<PDFRawStream | null> {
  const d = img.dict;
  const get = (k: string) => d.lookup(PDFName.of(k));
  const num = (k: string) => (get(k) instanceof PDFNumber ? (get(k) as PDFNumber).asNumber() : 0);
  const w = num('Width');
  const h = num('Height');
  if (w * h < 40_000 || get('ImageMask')?.toString() === 'true' || d.has(PDFName.of('Decode')) || d.has(PDFName.of('Mask'))) return null;
  let filter = get('Filter');
  if (filter instanceof PDFArray) {
    if (filter.size() !== 1) return null;
    filter = filter.lookup(0);
  }
  const kind = filter?.toString();
  const s = Math.min(1, most / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s));
  c.height = Math.max(1, Math.round(h * s));
  const g = context(c);
  let space = get('ColorSpace');
  let comps = space?.toString() === '/DeviceGray' ? 1 : space?.toString() === '/DeviceRGB' ? 3 : 0;
  if (space instanceof PDFArray && space.lookup(0)?.toString() === '/ICCBased') {
    const n = (space.lookup(1) as PDFRawStream).dict.lookup(PDFName.of('N'));
    comps = n instanceof PDFNumber ? n.asNumber() : 0;
    space = undefined;
  }
  if (kind === '/DCTDecode') {
    // Print colours (four inks) would shift in a browser, so those pictures stay.
    if (comps !== 1 && comps !== 3) return null;
    const bmp = await createImageBitmap(blobOf(img.contents, MIME.jpg), { imageOrientation: 'none' } as unknown as ImageBitmapOptions);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
  } else if (kind === '/FlateDecode' && comps && num('BitsPerComponent') === 8) {
    const { decodePDFRawStream } = await import('pdf-lib');
    const px = decodePDFRawStream(img).decode();
    const row = w * comps;
    if (px.length < row * h) return null;
    const rgba = new ImageData(w, h);
    for (let i = 0, j = 0; j < rgba.data.length; j += 4) {
      const r = px[i++]!;
      rgba.data[j] = r;
      rgba.data[j + 1] = comps === 3 ? px[i++]! : r;
      rgba.data[j + 2] = comps === 3 ? px[i++]! : r;
      rgba.data[j + 3] = 255;
    }
    g.drawImage(await createImageBitmap(rgba), 0, 0, c.width, c.height);
  } else return null;
  const data = new Uint8Array(await (await encode(c, MIME.jpg, q)).arrayBuffer());
  if (data.length > img.contents.length * 0.92) return null;
  const dict = PDFDict.withContext(doc.context);
  for (const [k, v] of d.entries()) if (!/^\/(Filter|DecodeParms|ColorSpace|Width|Height|BitsPerComponent|Length)$/.test(k.toString())) dict.set(k, v);
  dict.set(PDFName.of('Filter'), PDFName.of('DCTDecode'));
  dict.set(PDFName.of('ColorSpace'), PDFName.of('DeviceRGB'));
  dict.set(PDFName.of('Width'), PDFNumber.of(c.width));
  dict.set(PDFName.of('Height'), PDFNumber.of(c.height));
  dict.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8));
  dict.set(PDFName.of('Length'), PDFNumber.of(data.length));
  return PDFRawStream.of(dict, data);
}
