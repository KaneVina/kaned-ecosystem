import { PDFDocument } from 'pdf-lib';
import { zlibSync } from 'fflate';
import { fitScale } from '@kaned/shared';
import { extOf, stemOf, type Options } from '../formats';
import { blobOf, breathe, ConvertError, MIME, stop, type Ctx, type Out } from './types';

/** iPhones refuse larger canvases; pictures above this are brought down to it. */
const MAX_PIXELS = 32_000_000;

type Drawable = ImageBitmap | HTMLImageElement | HTMLCanvasElement;
export interface Picture {
  image: Drawable;
  width: number;
  height: number;
}

const canvasOf = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
export const context = (c: HTMLCanvasElement) => {
  const g = c.getContext('2d', { willReadFrequently: false });
  if (!g) throw new ConvertError('Ảnh quá lớn so với bộ nhớ của máy này.');
  g.imageSmoothingQuality = 'high';
  return g;
};

/** An SVG drawn at its own size, or large enough to stay sharp when it is only an icon. */
async function readSvg(file: File): Promise<Picture> {
  const doc = new DOMParser().parseFromString(await file.text(), 'image/svg+xml');
  const svg = doc.documentElement;
  if (svg.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) throw new ConvertError('Tệp SVG này bị lỗi cú pháp.');
  const box = (svg.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
  const size = (name: string, i: number) => {
    const raw = svg.getAttribute(name) ?? '';
    return /^[\d.]+(px)?$/.test(raw) ? parseFloat(raw) : box[i] || 0;
  };
  let w = size('width', 2) || 1024;
  let h = size('height', 3) || 1024;
  const up = Math.max(1, 1024 / Math.max(w, h));
  w *= up;
  h *= up;
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
  if (box.length !== 4) svg.setAttribute('viewBox', `0 0 ${w / up} ${h / up}`);
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = canvasOf(w, h);
    context(c).drawImage(img, 0, 0, w, h);
    return { image: c, width: c.width, height: c.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function readTiff(file: File): Promise<Picture[]> {
  const UTIF = await import('utif2');
  const buf = await file.arrayBuffer();
  const pages = UTIF.decode(buf);
  const out: Picture[] = [];
  for (const ifd of pages) {
    UTIF.decodeImage(buf, ifd);
    if (!ifd.width || !ifd.height) continue;
    const c = canvasOf(ifd.width, ifd.height);
    context(c).putImageData(new ImageData(new Uint8ClampedArray(UTIF.toRGBA8(ifd)), ifd.width, ifd.height), 0, 0);
    out.push({ image: c, width: c.width, height: c.height });
  }
  if (!out.length) throw new ConvertError('Không đọc được ảnh TIFF này.');
  return out;
}

const isHeic = (file: File) => /^hei[cf]$/.test(extOf(file.name)) || /hei[cf]/.test(file.type);

/** Every picture in the file (TIFF can hold several pages), the right way up. */
export async function readAll(file: File): Promise<Picture[]> {
  const ext = extOf(file.name);
  if (ext === 'svg' || file.type === 'image/svg+xml') return [await readSvg(file)];
  if (ext === 'tif' || ext === 'tiff') return readTiff(file);
  // Safari opens HEIC by itself; elsewhere a decoder is fetched once.
  let bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bmp && isHeic(file)) {
    const { heicTo } = await import('heic-to');
    bmp = await heicTo({ blob: file, type: 'bitmap' }).catch(() => null);
  }
  if (!bmp) throw new ConvertError(isHeic(file) ? 'Không đọc được ảnh HEIC này.' : 'Tệp này không phải ảnh đọc được, hoặc đã hỏng.');
  return [{ image: bmp, width: bmp.width, height: bmp.height }];
}
export const read = async (file: File) => (await readAll(file))[0]!;

export function draw(p: Picture, w = p.width, h = p.height, backdrop?: string): HTMLCanvasElement {
  const s = fitScale(w, h, MAX_PIXELS);
  // Halving step by step keeps thin lines and text when a picture is made much smaller.
  let src: Drawable = p.image;
  let sw = p.width;
  let sh = p.height;
  const tw = Math.max(1, Math.round(w * s));
  const th = Math.max(1, Math.round(h * s));
  while (sw / 2 > tw * 1.2 && sh / 2 > th * 1.2) {
    const half = canvasOf(sw / 2, sh / 2);
    context(half).drawImage(src, 0, 0, half.width, half.height);
    src = half;
    sw = half.width;
    sh = half.height;
  }
  const c = canvasOf(tw, th);
  const g = context(c);
  if (backdrop) {
    g.fillStyle = backdrop;
    g.fillRect(0, 0, tw, th);
  }
  g.drawImage(src, 0, 0, tw, th);
  return c;
}

export const encode = (c: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((ok, no) =>
    c.toBlob((b) => (b && b.type === type ? ok(b) : no(new ConvertError(b ? 'Trình duyệt này chưa ghi được định dạng này. Thử Chrome hoặc Edge.' : 'Ảnh quá lớn so với bộ nhớ của máy này.'))), type, quality),
  );

/** True when some pixel is see-through (looked at on a small copy). */
function hasAlpha(p: Picture): boolean {
  const s = Math.min(1, 256 / Math.max(p.width, p.height));
  const c = canvasOf(p.width * s, p.height * s);
  const g = context(c);
  g.drawImage(p.image, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < d.length; i += 4) if (d[i]! < 250) return true;
  return false;
}

/* ── writers the browser does not have ─────────────────────────────── */

function bmpOf(c: HTMLCanvasElement): Uint8Array {
  const { width: w, height: h } = c;
  const px = context(c).getImageData(0, 0, w, h).data;
  const row = Math.ceil((w * 3) / 4) * 4;
  const out = new Uint8Array(54 + row * h);
  const v = new DataView(out.buffer);
  v.setUint16(0, 0x424d);
  v.setUint32(2, out.length, true);
  v.setUint32(10, 54, true);
  v.setUint32(14, 40, true);
  v.setInt32(18, w, true);
  v.setInt32(22, h, true);
  v.setUint16(26, 1, true);
  v.setUint16(28, 24, true);
  v.setUint32(34, row * h, true);
  v.setInt32(38, 2835, true);
  v.setInt32(42, 2835, true);
  for (let y = 0; y < h; y++) {
    let o = 54 + (h - 1 - y) * row;
    for (let i = y * w * 4, end = i + w * 4; i < end; i += 4) {
      out[o++] = px[i + 2]!;
      out[o++] = px[i + 1]!;
      out[o++] = px[i]!;
    }
  }
  return out;
}

/** A Windows icon holding the usual sizes, each as a PNG, the picture centred on a clear square. */
async function icoOf(p: Picture): Promise<Uint8Array> {
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const images: Uint8Array[] = [];
  for (const n of sizes) {
    const s = Math.min(n / p.width, n / p.height);
    const small = draw(p, p.width * s, p.height * s);
    const c = canvasOf(n, n);
    context(c).drawImage(small, Math.round((n - small.width) / 2), Math.round((n - small.height) / 2));
    images.push(new Uint8Array(await (await encode(c, 'image/png')).arrayBuffer()));
  }
  const head = 6 + 16 * sizes.length;
  const out = new Uint8Array(head + images.reduce((a, b) => a + b.length, 0));
  const v = new DataView(out.buffer);
  v.setUint16(2, 1, true);
  v.setUint16(4, sizes.length, true);
  let at = head;
  images.forEach((img, i) => {
    const e = 6 + 16 * i;
    out[e] = sizes[i]! % 256;
    out[e + 1] = sizes[i]! % 256;
    v.setUint16(e + 4, 1, true);
    v.setUint16(e + 6, 32, true);
    v.setUint32(e + 8, img.length, true);
    v.setUint32(e + 12, at, true);
    out.set(img, at);
    at += img.length;
  });
  return out;
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  let c = 0xffffffff;
  for (let i = 4; i < 8 + data.length; i++) c = CRC[(c ^ out[i]!) & 255]! ^ (c >>> 8);
  v.setUint32(8 + data.length, (c ^ 0xffffffff) >>> 0);
  return out;
}

/** A PNG of at most 256 colours: a third of the size for screenshots and drawings, clear parts kept. */
async function smallPng(c: HTMLCanvasElement): Promise<Uint8Array> {
  const { quantize, applyPalette } = await import('gifenc');
  const { width: w, height: h } = c;
  const rgba = context(c).getImageData(0, 0, w, h).data;
  const palette = quantize(rgba, 256, { format: 'rgba4444', oneBitAlpha: false }) as number[][];
  const index = applyPalette(rgba, palette, 'rgba4444');
  const plte = new Uint8Array(palette.length * 3);
  const trns = new Uint8Array(palette.length);
  palette.forEach((p, i) => {
    plte.set([p[0]!, p[1]!, p[2]!], i * 3);
    trns[i] = p[3] ?? 255;
  });
  const raw = new Uint8Array((w + 1) * h);
  for (let y = 0; y < h; y++) raw.set(index.subarray(y * w, (y + 1) * w), y * (w + 1) + 1);
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, w);
  v.setUint32(4, h);
  ihdr[8] = 8;
  ihdr[9] = 3;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('PLTE', plte), chunk('tRNS', trns), chunk('IDAT', zlibSync(raw, { level: 9 })), chunk('IEND', new Uint8Array())];
  const out = new Uint8Array(parts.reduce((a, b) => a + b.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/* ── jobs ──────────────────────────────────────────────────────────── */

const BACK = { white: '#ffffff', black: '#000000' } as const;
/** The format a changed picture is saved in: its own when the browser can write it, else JPG (PNG when see-through). */
const ownType = (file: File, p: Picture): 'jpg' | 'png' | 'webp' => {
  const e = extOf(file.name);
  if (e === 'png' || e === 'webp') return e;
  if (/^(jpe?g|jfif|heic|heif|bmp|tiff?)$/.test(e)) return 'jpg';
  return hasAlpha(p) ? 'png' : 'jpg';
};
async function save(c: HTMLCanvasElement, type: 'jpg' | 'png' | 'webp', quality = 0.92): Promise<Blob> {
  if (type === 'webp') return encode(c, MIME.webp, quality).catch(() => encode(c, MIME.png));
  return encode(c, MIME[type], quality);
}

const many = (name: string, i: number, n: number, ext: string) => `${name}${n > 1 ? `-${i + 1}` : ''}.${ext}`;

export async function toPicture(file: File, kind: 'jpg' | 'png' | 'webp' | 'bmp' | 'ico', o: Options, ctx: Ctx): Promise<Out[]> {
  const list = await readAll(file);
  const out: Out[] = [];
  for (const [i, p] of list.entries()) {
    stop(ctx.signal);
    ctx.progress(0.3 + (0.6 * i) / list.length);
    await breathe();
    const back = kind === 'jpg' || kind === 'bmp' ? BACK[o.backdrop] : undefined;
    let blob: Blob;
    if (kind === 'ico') blob = blobOf(await icoOf(p), MIME.ico);
    else {
      const c = draw(p, p.width, p.height, back);
      blob = kind === 'bmp' ? blobOf(bmpOf(c), MIME.bmp) : await encode(c, MIME[kind], o.quality / 100);
    }
    out.push({ name: many(stemOf(file.name), i, list.length, kind), blob });
  }
  return out;
}

export async function resize(file: File, o: Options): Promise<Out[]> {
  const p = await read(file);
  const pct = /^([\d.]+)%$/.exec(o.resize);
  const s = pct ? Number(pct[1]) / 100 : Number(o.resize) / Math.max(p.width, p.height);
  if (!(s > 0)) throw new ConvertError('Cỡ ảnh chưa đúng.');
  const c = draw(p, p.width * s, p.height * s);
  const type = ownType(file, p);
  const blob = await save(type === 'jpg' ? draw({ image: c, width: c.width, height: c.height }, c.width, c.height, '#fff') : c, type);
  return [{ name: `${stemOf(file.name)}-${c.width}x${c.height}.${blob.type === MIME.png ? 'png' : type}`, blob }];
}

export async function turnPicture(file: File, o: Options): Promise<Out[]> {
  const p = await read(file);
  const side = o.turn === 90 || o.turn === 270;
  const base = draw(p);
  const c = canvasOf(side ? base.height : base.width, side ? base.width : base.height);
  const g = context(c);
  const type = ownType(file, p);
  if (type === 'jpg') {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
  }
  g.translate(c.width / 2, c.height / 2);
  if (o.turn === -1) g.scale(-1, 1);
  else g.rotate((o.turn * Math.PI) / 180);
  g.drawImage(base, -base.width / 2, -base.height / 2);
  const blob = await save(c, type);
  return [{ name: `${stemOf(file.name)}-${o.turn === -1 ? 'lat' : 'xoay'}.${type}`, blob }];
}

export async function gray(file: File): Promise<Out[]> {
  const p = await read(file);
  const type = ownType(file, p);
  const c = draw(p, p.width, p.height, type === 'jpg' ? '#fff' : undefined);
  const g = context(c);
  const d = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) d.data[i] = d.data[i + 1] = d.data[i + 2] = d.data[i]! * 0.299 + d.data[i + 1]! * 0.587 + d.data[i + 2]! * 0.114;
  g.putImageData(d, 0, 0);
  return [{ name: `${stemOf(file.name)}-den-trang.${type}`, blob: await save(c, type) }];
}

/** A part of the picture; the frame is in fractions of its width and height. */
export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}
export async function crop(file: File, f: Frame): Promise<Out[]> {
  const p = await read(file);
  const w = Math.max(1, Math.round(p.width * f.w));
  const h = Math.max(1, Math.round(p.height * f.h));
  const type = ownType(file, p);
  const c = canvasOf(w, h);
  const g = context(c);
  if (type === 'jpg') {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
  }
  g.drawImage(p.image, -Math.round(p.width * f.x), -Math.round(p.height * f.y), p.width, p.height);
  return [{ name: `${stemOf(file.name)}-cat.${type}`, blob: await save(c, type, 0.94) }];
}

/**
 * Lighter pictures. With no limit: one good setting, and the original is kept when it is already lighter.
 * With a limit: the best quality that fits, and only then a smaller picture.
 */
export async function shrink(file: File, o: Options, ctx: Ctx): Promise<Out[]> {
  const p = await read(file);
  const type = ownType(file, p);
  const clear = type !== 'jpg' && hasAlpha(p);
  const limit = o.limitKb * 1024;
  const name = `${stemOf(file.name)}-nen`;
  const same = extOf(file.name) === type || (type === 'jpg' && /^(jpe?g|jfif)$/.test(extOf(file.name)));
  if (limit && file.size <= limit && same) return [{ name: `${name}.${extOf(file.name)}`, blob: file }];
  const jpgAt = async (side: number, q: number) => {
    const s = Math.min(1, side / Math.max(p.width, p.height));
    const c = draw(p, p.width * s, p.height * s, '#fff');
    return encode(c, type === 'webp' ? MIME.webp : MIME.jpg, q).catch(() => encode(c, MIME.jpg, q));
  };
  const pngAt = async (side: number) => {
    const s = Math.min(1, side / Math.max(p.width, p.height));
    return blobOf(await smallPng(draw(p, p.width * s, p.height * s)), MIME.png);
  };
  const extFor = (b: Blob) => (b.type === MIME.png ? 'png' : b.type === MIME.webp ? 'webp' : 'jpg');
  if (!limit) {
    ctx.progress(0.4);
    const blob = type === 'png' ? await pngAt(4096) : await jpgAt(2560, 0.78);
    if (same && blob.size >= file.size * 0.97) return [{ name: `${name}.${extOf(file.name)}`, blob: file }];
    return [{ name: `${name}.${extFor(blob)}`, blob }];
  }
  let last: Blob | null = null;
  for (const [i, side] of [6000, 2560, 1920, 1440, 1080, 800, 600, 400].entries()) {
    if (i && side >= Math.max(p.width, p.height)) continue;
    stop(ctx.signal);
    ctx.progress(0.1 + i * 0.11);
    if (clear) {
      last = await pngAt(side);
      if (last.size <= limit) break;
      continue;
    }
    // A PNG without clear parts is a photo or a screenshot: 256 colours first, then JPG.
    if (type === 'png' && !i) {
      last = await pngAt(side);
      if (last.size <= limit) break;
    }
    let lo = 0.4;
    let hi = 0.92;
    let best: Blob | null = null;
    for (let k = 0; k < 5; k++) {
      const q = k ? (lo + hi) / 2 : hi;
      const b = await jpgAt(side, q);
      last = best ?? b;
      if (b.size <= limit) {
        best = b;
        if (!k) break;
        lo = q;
      } else hi = q;
    }
    if (best) {
      last = best;
      break;
    }
  }
  return [{ name: `${name}.${extFor(last!)}`, blob: last! }];
}

const A4 = { w: 595.28, h: 841.89 };
/** Pictures as PDF pages, each its own size or fitted on A4 (turned to match the picture). */
export async function picturesToPdf(files: File[], o: Options, ctx: Ctx): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setProducer('Kaned · Đổi định dạng tệp');
  for (const [i, file] of files.entries()) {
    for (const p of await readAll(file)) {
      stop(ctx.signal);
      const ext = extOf(file.name);
      const plain = /^(jpe?g|jfif)$/.test(ext) && p.width * p.height <= MAX_PIXELS;
      let img;
      if (ext === 'png' || hasAlpha(p)) img = await pdf.embedPng(await (await encode(draw(p), MIME.png)).arrayBuffer());
      else {
        // A JPG goes in as it is unless its camera turned it (PDF ignores that mark).
        const raw = plain ? new Uint8Array(await file.arrayBuffer()) : null;
        img = raw && !turnedJpeg(raw) ? await pdf.embedJpg(raw).catch(() => null) : null;
        img ??= await pdf.embedJpg(await (await encode(draw(p, p.width, p.height, '#fff'), MIME.jpg, 0.92)).arrayBuffer());
      }
      if (o.sheet === 'a4') {
        const wide = p.width > p.height;
        const W = wide ? A4.h : A4.w;
        const H = wide ? A4.w : A4.h;
        const s = Math.min((W - 40) / p.width, (H - 40) / p.height);
        const page = pdf.addPage([W, H]);
        page.drawImage(img, { x: (W - p.width * s) / 2, y: (H - p.height * s) / 2, width: p.width * s, height: p.height * s });
      } else {
        // 96 px to the inch, and never a page larger than PDF readers like.
        const s = Math.min(0.75, 1684 / Math.max(p.width, p.height));
        const page = pdf.addPage([p.width * s, p.height * s]);
        page.drawImage(img, { x: 0, y: 0, width: p.width * s, height: p.height * s });
      }
    }
    ctx.progress((i + 1) / files.length);
    await breathe();
  }
  return pdf.save();
}

/** Whether a JPG carries a camera turn (EXIF orientation other than 1). */
function turnedJpeg(b: Uint8Array): boolean {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let at = 2;
  while (at + 10 < b.length && b[at] === 0xff) {
    const mark = b[at + 1]!;
    const len = v.getUint16(at + 2);
    if (mark === 0xe1 && v.getUint32(at + 4) === 0x45786966) {
      const t = at + 10;
      const le = v.getUint16(t) === 0x4949;
      const dir = t + v.getUint32(t + 4, le);
      if (dir + 2 > b.length) return false;
      const n = v.getUint16(dir, le);
      for (let i = 0; i < n && dir + 2 + i * 12 + 12 <= b.length; i++) if (v.getUint16(dir + 2 + i * 12, le) === 0x0112) return v.getUint16(dir + 2 + i * 12 + 8, le) !== 1;
      return false;
    }
    if (mark === 0xda) break;
    at += 2 + len;
  }
  return false;
}

/** Pictures one after another as a moving GIF, 0.8 s each, on one white frame. */
export async function picturesToGif(files: File[], o: Options, ctx: Ctx): Promise<Uint8Array> {
  const { GIFEncoder, quantize, applyPalette } = await import('gifenc');
  const first = await read(files[0]!);
  const w = Math.min(o.gifWidth, first.width);
  const h = Math.max(1, Math.round((first.height * w) / first.width));
  const gif = GIFEncoder();
  for (const [i, file] of files.entries()) {
    stop(ctx.signal);
    const p = i ? await read(file) : first;
    const s = Math.min(w / p.width, h / p.height);
    const small = draw(p, p.width * s, p.height * s);
    const c = canvasOf(w, h);
    const g = context(c);
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    g.drawImage(small, (w - small.width) / 2, (h - small.height) / 2);
    const px = g.getImageData(0, 0, w, h).data;
    const palette = quantize(px, 256);
    gif.writeFrame(applyPalette(px, palette), w, h, { palette, delay: 800 });
    ctx.progress((i + 1) / files.length);
    await breathe();
  }
  gif.finish();
  return gif.bytes();
}
