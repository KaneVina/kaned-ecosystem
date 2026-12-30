import fontkit from '@pdf-lib/fontkit';
import { PDFArray, PDFDocument, PDFName, PDFString, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from 'pdf-lib';
import tinos from '@expo-google-fonts/tinos/400Regular/Tinos_400Regular.ttf?url';
import tinosI from '@expo-google-fonts/tinos/400Regular_Italic/Tinos_400Regular_Italic.ttf?url';
import tinosB from '@expo-google-fonts/tinos/700Bold/Tinos_700Bold.ttf?url';
import tinosBI from '@expo-google-fonts/tinos/700Bold_Italic/Tinos_700Bold_Italic.ttf?url';
import arimo from '@expo-google-fonts/arimo/400Regular/Arimo_400Regular.ttf?url';
import arimoI from '@expo-google-fonts/arimo/400Regular_Italic/Arimo_400Regular_Italic.ttf?url';
import arimoB from '@expo-google-fonts/arimo/700Bold/Arimo_700Bold.ttf?url';
import arimoBI from '@expo-google-fonts/arimo/700Bold_Italic/Arimo_700Bold_Italic.ttf?url';
import carlito from '@expo-google-fonts/carlito/400Regular/Carlito_400Regular.ttf?url';
import carlitoI from '@expo-google-fonts/carlito/400Regular_Italic/Carlito_400Regular_Italic.ttf?url';
import carlitoB from '@expo-google-fonts/carlito/700Bold/Carlito_700Bold.ttf?url';
import carlitoBI from '@expo-google-fonts/carlito/700Bold_Italic/Carlito_700Bold_Italic.ttf?url';
import cousine from '@expo-google-fonts/cousine/400Regular/Cousine_400Regular.ttf?url';
import cousineI from '@expo-google-fonts/cousine/400Regular_Italic/Cousine_400Regular_Italic.ttf?url';
import cousineB from '@expo-google-fonts/cousine/700Bold/Cousine_700Bold.ttf?url';
import cousineBI from '@expo-google-fonts/cousine/700Bold_Italic/Cousine_700Bold_Italic.ttf?url';
import { cutPages } from './cuts';
import { trackGlyphs } from './slimFont';
import { breathe, ConvertError, stop, type Ctx } from './types';

/*
 * HTML to PDF with real text. The browser lays the page out in a hidden frame; every word is then written into the
 * PDF exactly where the browser put it, in the same font, so it can be selected, searched and copied. Lines, fills
 * and pictures are drawn the same way. What no font here can write (emoji, formulas) goes in as a small picture.
 *
 * The four families have the same letter widths as Times New Roman, Arial, Calibri and Courier New and cover
 * Vietnamese, so a Word file breaks its lines where Word did.
 */

type Style = 0 | 1 | 2 | 3; // regular, italic, bold, bold italic
export type FontName = 'KTimes' | 'KArial' | 'KCalibri' | 'KCourier';
const FILES: Record<FontName, [string, string, string, string]> = {
  KTimes: [tinos, tinosI, tinosB, tinosBI],
  KArial: [arimo, arimoI, arimoB, arimoBI],
  KCalibri: [carlito, carlitoI, carlitoB, carlitoBI],
  KCourier: [cousine, cousineI, cousineB, cousineBI],
};
const bytes = new Map<string, Promise<ArrayBuffer>>();
const fontBytes = (url: string) => {
  let p = bytes.get(url);
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new ConvertError('Không tải được phông chữ. Kiểm tra kết nối rồi thử lại.');
      return r.arrayBuffer();
    });
    p.catch(() => bytes.delete(url));
    bytes.set(url, p);
  }
  return p;
};

/** The font here that is closest to a CSS font list. */
export function nearestFont(family: string): FontName {
  const f = family.toLowerCase();
  if (/courier|consol|mono|menlo|cascadia|source code|typewriter/.test(f)) return 'KCourier';
  if (/calibri|carlito|aptos|candara|corbel/.test(f)) return 'KCalibri';
  if (/arial|helvet|tahoma|verdana|segoe|roboto|open sans|inter|montserrat|lato|poppins|noto sans|be vietnam|sans-serif|system-ui|franklin|gothic|trebuchet/.test(f)) return 'KArial';
  return 'KTimes';
}

/* ── the hidden frame ──────────────────────────────────────────────── */

export interface Room {
  doc: Document;
  win: Window;
  close: () => void;
}

/** An empty page of its own: none of Kaned's styles reach it, and no script in it can run. */
export async function openRoom(): Promise<Room> {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:2400px;height:1600px;border:0;visibility:hidden;pointer-events:none';
  frame.srcdoc = '<!doctype html><html lang="vi"><head><meta charset="utf-8"></head><body></body></html>';
  await new Promise<void>((r) => {
    frame.onload = () => r();
    document.body.appendChild(frame);
  });
  const doc = frame.contentDocument!;
  const style = doc.createElement('style');
  style.textContent = `html,body{margin:0;padding:0;background:#fff;color:#000}
*{font-kerning:none!important;font-variant-ligatures:none!important;text-rendering:geometricPrecision;box-sizing:border-box;hyphens:manual!important}`;
  doc.head.appendChild(style);
  return { doc, win: frame.contentWindow!, close: () => frame.remove() };
}

const styleOf = (cs: CSSStyleDeclaration): Style => (((Number(cs.fontWeight) >= 600 ? 2 : 0) + (cs.fontStyle !== 'normal' ? 1 : 0)) as Style);

/** Puts every piece of text into one of the four families and waits until those are ready. */
export async function useOurFonts(room: Room, root: HTMLElement) {
  const need = new Map<string, [FontName, Style]>();
  const walk = room.doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const seen = new Set<Element>();
  const set: [HTMLElement, FontName][] = [];
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement;
    if (!el || seen.has(el) || !n.nodeValue?.trim()) continue;
    seen.add(el);
    const cs = room.win.getComputedStyle(el);
    const f = nearestFont(cs.fontFamily);
    set.push([el, f]);
    const s = styleOf(cs);
    need.set(`${f}${s}`, [f, s]);
  }
  for (const [el, f] of set) el.style.setProperty('font-family', f, 'important');
  if (!need.size) need.set('KTimes0', ['KTimes', 0]);
  const Face = (room.win as unknown as { FontFace: typeof FontFace }).FontFace;
  await Promise.all(
    [...need.values()].map(async ([f, s]) => {
      const face = new Face(f, await fontBytes(FILES[f][s]), { weight: s >= 2 ? '700' : '400', style: s % 2 ? 'italic' : 'normal' });
      await face.load();
      room.doc.fonts.add(face);
    }),
  );
  await room.doc.fonts.ready;
}

/* ── reading the page ──────────────────────────────────────────────── */

export type Op =
  | { k: 'text'; x: number; y: number; b: number; h: number; text: string; font: FontName; style: Style; size: number; color: string; space: number; link?: string; w: number }
  | { k: 'box'; x: number; y: number; w: number; h: number; color: string }
  | { k: 'pic'; x: number; y: number; w: number; h: number; el: HTMLImageElement | HTMLCanvasElement };

const clear = (c: string) => !c || c === 'transparent' || /^rgba\(.*,\s*0\)$/.test(c) || /\/\s*0\)$/.test(c);
function colorOf(c: string): { color: RGB; opacity: number } {
  const m = /rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\)/.exec(c);
  return m ? { color: rgb(Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255), opacity: m[4] === undefined ? 1 : Number(m[4]) } : { color: rgb(0, 0, 0), opacity: 1 };
}

/** Word's symbol fonts keep their signs at private places no other font knows. */
const SYMBOL: Record<number, string> = { 0xb7: '•', 0xa7: '▪', 0xa8: '□', 0xfc: '✓', 0xfe: '☑', 0xd8: '➢', 0x76: '❖', 0x71: '□', 0x6e: '■', 0x6c: '●', 0xe0: '→', 0xf0: '⇒', 0xb0: '°', 0xb1: '±', 0xb3: '≥', 0xa3: '≤', 0xb4: '×', 0x2d: '-', 0x6f: 'o' };
export const plainSigns = (s: string) => s.replace(/[\uF000-\uF0FF]/g, (c) => SYMBOL[c.charCodeAt(0) - 0xf000] ?? String.fromCharCode(c.charCodeAt(0) - 0xf000));

const HEAVY = new Set(['math', 'svg', 'canvas', 'video', 'object']);

export class Reader {
  private styles = new Map<Element, CSSStyleDeclaration>();
  private metrics = new Map<string, { up: number; down: number }>();
  constructor(private room: Room) {}

  private cs(el: Element) {
    let s = this.styles.get(el);
    if (!s) this.styles.set(el, (s = this.room.win.getComputedStyle(el)));
    return s;
  }
  /** How far the font reaches above and below its line at this size, in whole pixels as the browser rounds it. */
  private reach(font: FontName, style: Style, size: number) {
    const key = `${font}${style}@${size}`;
    let m = this.metrics.get(key);
    if (!m) {
      const { doc } = this.room;
      const probe = doc.createElement('span');
      probe.textContent = 'x';
      probe.style.cssText = `position:absolute;left:0;top:0;font:${style % 2 ? 'italic' : 'normal'} ${style >= 2 ? 700 : 400} ${size}px/normal ${font}`;
      const mark = doc.createElement('span');
      mark.style.cssText = 'display:inline-block;width:1px;height:0';
      probe.appendChild(mark);
      doc.body.appendChild(probe);
      const r = doc.createRange();
      r.selectNodeContents(probe.firstChild!);
      const box = r.getBoundingClientRect();
      m = { up: mark.getBoundingClientRect().bottom - box.top, down: box.bottom - mark.getBoundingClientRect().bottom };
      probe.remove();
      this.metrics.set(key, m);
    }
    return m;
  }

  /** Everything to draw under `root`, in page pixels from the top left of `origin`. */
  async read(root: Element, origin: DOMRect): Promise<Op[]> {
    const ops: Op[] = [];
    const { doc } = this.room;
    const range = doc.createRange();
    const visit = async (el: Element): Promise<void> => {
      const cs = this.cs(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      const tag = el.tagName.toLowerCase();
      if (tag === 'style' || tag === 'script') return;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        const inline = cs.display === 'inline';
        if (!clear(cs.backgroundColor)) for (const b of inline ? el.getClientRects() : [r]) ops.push({ k: 'box', x: b.left - origin.left, y: b.top - origin.top, w: b.width, h: b.height, color: cs.backgroundColor });
        if (!inline) this.borders(cs, r, origin, ops);
      }
      if (tag === 'img') {
        const img = el as HTMLImageElement;
        if (r.width > 1 && r.height > 1 && img.naturalWidth) ops.push({ k: 'pic', x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height, el: img });
        return;
      }
      if (HEAVY.has(tag)) {
        if (r.width > 1 && r.height > 1) {
          const pic = await this.photo(el as HTMLElement, r).catch(() => null);
          if (pic) ops.push({ k: 'pic', x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height, el: pic });
        }
        return;
      }
      for (const node of el.childNodes) {
        if (node.nodeType === 1) await visit(node as Element);
        else if (node.nodeType === 3 && node.nodeValue?.trim()) this.words(node as Text, el, cs, range, origin, ops);
      }
    };
    await visit(root);
    return ops;
  }

  private borders(cs: CSSStyleDeclaration, r: DOMRect, o: DOMRect, ops: Op[]) {
    const x = r.left - o.left;
    const y = r.top - o.top;
    const side = (name: 'Top' | 'Right' | 'Bottom' | 'Left') => {
      const w = parseFloat(cs[`border${name}Width`]);
      const st = cs[`border${name}Style`];
      const color = cs[`border${name}Color`];
      return w > 0 && st !== 'none' && st !== 'hidden' && !clear(color) ? { w: Math.max(w, 0.5), color } : null;
    };
    const t = side('Top');
    const b = side('Bottom');
    const l = side('Left');
    const e = side('Right');
    // Cells that share a border each hold half of it, so both draw it in the middle and it stays one line.
    const half = cs.display === 'table-cell' && cs.borderCollapse === 'collapse' ? 0.5 : 0;
    const in_ = (w: number) => w * half;
    if (t) ops.push({ k: 'box', x: x - in_(l?.w ?? 0), y: y - in_(t.w), w: r.width + in_(l?.w ?? 0) + in_(e?.w ?? 0), h: t.w, color: t.color });
    if (b) ops.push({ k: 'box', x: x - in_(l?.w ?? 0), y: y + r.height - b.w + in_(b.w), w: r.width + in_(l?.w ?? 0) + in_(e?.w ?? 0), h: b.w, color: b.color });
    if (l) ops.push({ k: 'box', x: x - in_(l.w), y, w: l.w, h: r.height, color: l.color });
    if (e) ops.push({ k: 'box', x: x + r.width - e.w + in_(e.w), y, w: e.w, h: r.height, color: e.color });
  }

  private words(node: Text, el: Element, cs: CSSStyleDeclaration, range: Range, o: DOMRect, ops: Op[]) {
    const size = parseFloat(cs.fontSize);
    if (!size || clear(cs.color)) return;
    const font = (/^"?(K\w+)/.exec(cs.fontFamily)?.[1] as FontName) ?? 'KTimes';
    const style = styleOf(cs);
    const { up } = this.reach(font, style, size);
    const space = cs.letterSpacing === 'normal' ? 0 : parseFloat(cs.letterSpacing) || 0;
    const link = (el.closest('a[href]') as HTMLAnchorElement | null)?.getAttribute('href') ?? undefined;
    const line = this.lines(el);
    const put = (from: number, to: number) => {
      range.setStart(node, from);
      range.setEnd(node, to);
      const rects = range.getClientRects();
      if (!rects.length) return;
      // A word broken over two lines is written letter by letter up to the break.
      if (rects.length > 1 && to - from > 1 && rects[0]!.top !== rects[rects.length - 1]!.top) {
        let at = from;
        let top: number | null = null;
        for (let i = from; i < to; i++) {
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const c = range.getClientRects()[0];
          if (!c) continue;
          if (top !== null && Math.abs(c.top - top) > 2) {
            put(at, i);
            at = i;
          }
          top = c.top;
        }
        if (at > from) put(at, to);
        return;
      }
      const r = rects[0]!;
      if (r.width <= 0 || r.height <= 0) return;
      let text = plainSigns(node.data.slice(from, to));
      if (cs.textTransform === 'uppercase') text = text.toUpperCase();
      else if (cs.textTransform === 'lowercase') text = text.toLowerCase();
      if (cs.fontVariantCaps === 'small-caps') text = text.toUpperCase();
      const x = r.left - o.left;
      const y = r.top - o.top;
      ops.push({ k: 'text', x, y, b: y + up, h: r.height, w: r.width, text, font, style, size, color: cs.color, space, link: link && /^(https?:|mailto:)/i.test(link) ? link : undefined });
      if (line.under) ops.push({ k: 'box', x, y: y + up + size * 0.09, w: r.width, h: Math.max(0.6, size * 0.055), color: line.under });
      if (line.through) ops.push({ k: 'box', x, y: y + up - size * 0.27, w: r.width, h: Math.max(0.6, size * 0.055), color: line.through });
    };
    for (const m of node.data.matchAll(/[^\s\u00a0]+[ \u00a0]?/g)) put(m.index, m.index + m[0].length);
  }

  private decor = new Map<Element, { under?: string; through?: string }>();
  private lines(el: Element): { under?: string; through?: string } {
    const known = this.decor.get(el);
    if (known) return known;
    const cs = this.cs(el);
    const up = el.parentElement && cs.display.startsWith('inline') && cs.display !== 'inline-block' ? this.lines(el.parentElement) : {};
    const d = cs.textDecorationLine;
    const out = { under: d.includes('underline') ? cs.color : up.under, through: d.includes('line-through') ? cs.color : up.through };
    this.decor.set(el, out);
    return out;
  }

  private async photo(el: HTMLElement, r: DOMRect): Promise<HTMLCanvasElement> {
    if (el.tagName.toLowerCase() === 'canvas') return el as HTMLCanvasElement;
    const { toCanvas } = await import('html-to-image');
    return toCanvas(el, { width: Math.ceil(r.width), height: Math.ceil(r.height), pixelRatio: 3, skipFonts: true });
  }
}

/* ── writing the PDF ───────────────────────────────────────────────── */

const PT = 0.75; // CSS pixels to points

export class Printer {
  private fonts = new Map<string, Promise<PDFFont>>();
  private sets = new Map<string, Set<number>>();
  private pics = new Map<unknown, Promise<PDFImage | null>>();
  private slim: (() => void)[] = [];
  private constructor(readonly pdf: PDFDocument) {}

  static async open(title: string) {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    pdf.setTitle(title, { showInWindowTitleBar: true });
    pdf.setProducer('Kaned · Đổi định dạng tệp');
    pdf.setLanguage('vi');
    return new Printer(pdf);
  }

  save(): Promise<Uint8Array> {
    for (const f of this.slim.splice(0)) f();
    return this.pdf.save();
  }

  private async font(f: FontName, s: Style): Promise<PDFFont> {
    const key = `${f}${s}`;
    let p = this.fonts.get(key);
    if (!p) {
      p = fontBytes(FILES[f][s])
        .then((b) => this.pdf.embedFont(b.slice(0), { features: { liga: false, clig: false, kern: false } }))
        .then((font) => (this.slim.push(trackGlyphs(font)), font));
      this.fonts.set(key, p);
    }
    const font = await p;
    if (!this.sets.has(key)) this.sets.set(key, new Set(font.getCharacterSet()));
    return font;
  }
  private can(f: FontName, s: Style, text: string) {
    const set = this.sets.get(`${f}${s}`)!;
    for (const ch of text) if (!set.has(ch.codePointAt(0)!)) return false;
    return true;
  }

  private picture(el: HTMLImageElement | HTMLCanvasElement): Promise<PDFImage | null> {
    const key = el instanceof HTMLCanvasElement || !('src' in el) ? el : el.src;
    let p = this.pics.get(key);
    if (!p) this.pics.set(key, (p = this.embed(el).catch(() => null)));
    return p;
  }
  private async embed(el: HTMLImageElement | HTMLCanvasElement): Promise<PDFImage> {
    if (el.tagName === 'IMG') {
      const src = (el as HTMLImageElement).src;
      const raw = /^(data|blob):/.test(src) ? new Uint8Array(await (await fetch(src)).arrayBuffer()) : null;
      if (raw?.[0] === 0xff && raw[1] === 0xd8) return this.pdf.embedJpg(raw);
      if (raw?.[0] === 0x89 && raw[1] === 0x50) {
        const ok = await this.pdf.embedPng(raw).catch(() => null);
        if (ok) return ok;
      }
      const c = document.createElement('canvas');
      c.width = (el as HTMLImageElement).naturalWidth;
      c.height = (el as HTMLImageElement).naturalHeight;
      c.getContext('2d')!.drawImage(el, 0, 0);
      return this.pdf.embedPng(c.toDataURL('image/png'));
    }
    return this.pdf.embedPng((el as HTMLCanvasElement).toDataURL('image/png'));
  }

  /** Draws `ops` whose top lies in [from, to) of the page's flow, moved so `from` lands on `top`. */
  async put(page: PDFPage, ops: Op[], from = -Infinity, to = Infinity, top = 0) {
    const H = page.getHeight();
    const dy = from === -Infinity ? 0 : top - from;
    for (const pass of ['box', 'pic', 'text'] as const) {
      for (const op of ops) {
        if (op.k !== pass) continue;
        if (op.k === 'box') {
          const y0 = Math.max(op.y, from);
          const y1 = Math.min(op.y + op.h, to);
          if (y1 <= y0) continue;
          const { color, opacity } = colorOf(op.color);
          page.drawRectangle({ x: op.x * PT, y: H - (y1 + dy) * PT, width: op.w * PT, height: (y1 - y0) * PT, color, opacity });
          continue;
        }
        const mid = op.k === 'text' ? op.b : op.y;
        if (mid < from || mid >= to) continue;
        if (op.k === 'pic') {
          const img = await this.picture(op.el);
          if (img) page.drawImage(img, { x: op.x * PT, y: H - (op.y + dy + op.h) * PT, width: op.w * PT, height: op.h * PT });
          continue;
        }
        await this.word(page, op, H, dy);
      }
    }
  }

  private async word(page: PDFPage, op: Extract<Op, { k: 'text' }>, H: number, dy: number) {
    const { color, opacity } = colorOf(op.color);
    const y = H - (op.b + dy) * PT;
    const size = op.size * PT;
    const text = op.text.replace(/\u00a0/g, ' ').replace(/[\u200b\u200c\u200d\ufeff\u00ad\r\n\t]/g, '');
    if (!text.trim()) return;
    let font: PDFFont | null = null;
    for (const f of [op.font, 'KArial', 'KTimes', 'KCourier'] as FontName[]) {
      const got = await this.font(f, op.style);
      if (this.can(f, op.style, text)) {
        font = got;
        break;
      }
    }
    if (font) {
      if (op.space) {
        let x = op.x * PT;
        for (const ch of text) {
          page.drawText(ch, { x, y, size, font, color, opacity });
          x += font.widthOfTextAtSize(ch, size) + op.space * PT;
        }
      } else page.drawText(text, { x: op.x * PT, y, size, font, color, opacity });
    } else {
      const c = document.createElement('canvas');
      const k = 4;
      c.width = Math.ceil((op.w + op.size) * k);
      c.height = Math.ceil(op.size * 1.6 * k);
      const g = c.getContext('2d')!;
      g.scale(k, k);
      g.font = `${op.style % 2 ? 'italic ' : ''}${op.style >= 2 ? 'bold ' : ''}${op.size}px serif`;
      g.fillStyle = op.color;
      g.fillText(text, 0, op.size * 1.15);
      const img = await this.pdf.embedPng(c.toDataURL('image/png'));
      page.drawImage(img, { x: op.x * PT, y: y - op.size * 0.45 * PT, width: (c.width / k) * PT, height: (c.height / k) * PT });
    }
    if (op.link) this.link(page, op.link, op.x * PT, y - size * 0.25, op.w * PT, size * 1.2);
  }

  private link(page: PDFPage, uri: string, x: number, y: number, w: number, h: number) {
    const { context } = this.pdf;
    const ref = context.register(context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [x, y, x + w, y + h], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(encodeURI(decodeURI(uri))) } }));
    const list = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (list) list.push(ref);
    else page.node.set(PDFName.of('Annots'), context.obj([ref]));
  }
}

/** Lines, pictures, table rows and headings with the line after them: what a page break must not split. */
export function solids(root: Element, ops: Op[], origin: DOMRect) {
  const out = ops.filter((o) => o.k !== 'box').map((o) => ({ y: o.y, h: o.h }));
  for (const el of root.querySelectorAll('tr')) {
    const r = el.getBoundingClientRect();
    out.push({ y: r.top - origin.top, h: r.height });
  }
  for (const el of root.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
    const r = el.getBoundingClientRect();
    const next = el.nextElementSibling?.getBoundingClientRect();
    out.push({ y: r.top - origin.top, h: r.height + (next ? Math.min(next.height, 40) + (next.top - r.bottom) : 0) });
  }
  return out;
}

/** The title rows of tables, to be drawn again on each page the table goes on to. */
function titleRows(root: Element, origin: DOMRect) {
  return [...root.querySelectorAll('table')].flatMap((t) => {
    const head = t.tHead?.getBoundingClientRect();
    const box = t.getBoundingClientRect();
    return head && head.height && head.height < 160 ? [{ top: head.top - origin.top, h: head.height, end: box.bottom - origin.top }] : [];
  });
}

export const PAPER = { a4: [793.7, 1122.5], a5: [559.4, 793.7], letter: [816, 1056] } as const;

/** One long piece of HTML printed on numbered pages of one size. */
export async function printFlow(room: Room, root: HTMLElement, o: { title: string; width: number; height: number; margin: [number, number, number, number]; numbers?: boolean }, ctx: Ctx): Promise<Uint8Array> {
  const [mt, mr, mb, ml] = o.margin;
  root.style.width = `${o.width - ml - mr}px`;
  await useOurFonts(room, root);
  await Promise.all([...room.doc.images].map((i) => i.decode().catch(() => undefined)));
  const origin = root.getBoundingClientRect();
  const reader = new Reader(room);
  const ops = await reader.read(root, origin);
  ctx.progress(0.5);
  const heads = titleRows(root, origin);
  const headAt = (y: number) => heads.find((h) => y > h.top + h.h + 1 && y < h.end - 1);
  const cuts = cutPages(solids(root, ops, origin), 0, Math.max(1, origin.height), o.height - mt - mb, (y) => headAt(y)?.h ?? 0);
  const printer = await Printer.open(o.title);
  for (const op of ops) op.x += ml;
  for (const [i, from] of cuts.entries()) {
    stop(ctx.signal);
    const page = printer.pdf.addPage([o.width * PT, o.height * PT]);
    const head = i ? headAt(from) : undefined;
    if (head) await printer.put(page, ops, head.top - 0.5, head.top + head.h, mt);
    await printer.put(page, ops, from, cuts[i + 1] ?? Infinity, mt + (head?.h ?? 0));
    if (o.numbers && cuts.length > 1) {
      const n = `${i + 1}`;
      await printer.put(page, [{ k: 'text', x: o.width / 2 - n.length * 3, y: o.height - mb / 2 - 10, b: o.height - mb / 2, h: 12, w: 10, text: n, font: nearestFont(room.win.getComputedStyle(root).fontFamily), style: 0, size: 13, color: 'rgb(90, 90, 90)', space: 0 }]);
    }
    ctx.progress(0.5 + (0.5 * (i + 1)) / cuts.length);
    await breathe();
  }
  return printer.save();
}
