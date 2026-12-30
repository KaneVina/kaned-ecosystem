import { strToU8, zipSync, type Zippable } from 'fflate';

/*
 * HTML to a Word file: headings (with real Word styles, so a table of contents can be made), paragraphs, nested
 * lists with real numbering, tables with merged cells, pictures, links, quotes, code, and bold / italic / underline /
 * strike / colour / size on any piece of text.
 */

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const TW = 20; // twips to the point
const EMU = 9525; // to the CSS pixel

export interface DocxOptions {
  title: string;
  font: string;
  /** Points. */
  size: number;
  /** Points; A4 with the margins Vietnamese reports use when left out. */
  page?: { w: number; h: number; margin: [number, number, number, number] };
  lineHeight?: number;
}

interface Look {
  b?: boolean;
  i?: boolean;
  u?: boolean;
  s?: boolean;
  v?: 'superscript' | 'subscript';
  code?: boolean;
  color?: string;
  mark?: string;
  size?: number;
  link?: string;
}

function hex(css: string): string | undefined {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(css.trim());
  if (m) return (m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!).toUpperCase();
  const r = /rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(css);
  return r ? [r[1], r[2], r[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase() : undefined;
}
const points = (css: string) => {
  const m = /^([\d.]+)(pt|px)$/.exec(css.trim());
  return m ? Number(m[1]) * (m[2] === 'px' ? 0.75 : 1) : undefined;
};

const BLOCK = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'table', 'pre', 'blockquote', 'hr', 'section', 'article', 'header', 'footer', 'main', 'figure', 'figcaption', 'dl', 'dt', 'dd', 'aside', 'nav', 'address', 'details', 'summary', 'form', 'center', 'body']);
const isBlock = (n: Node) => n.nodeType === 1 && BLOCK.has((n as Element).tagName.toLowerCase());
const hasBlock = (el: Element): boolean => [...el.children].some((c) => isBlock(c) || hasBlock(c));

/** Pictures ready to go in, keyed by their src. */
interface Media {
  id: string;
  file: string;
  data: Uint8Array;
  w: number;
  h: number;
}

async function loadMedia(root: Element): Promise<Map<string, Media>> {
  const out = new Map<string, Media>();
  for (const img of root.querySelectorAll('img')) {
    const src = img.getAttribute('src') ?? '';
    if (out.has(src) || !/^(data:image|blob:)/.test(src)) continue;
    try {
      const blob = await (await fetch(src)).blob();
      const bmp = await createImageBitmap(blob);
      let data = new Uint8Array(await blob.arrayBuffer());
      let ext = data[0] === 0xff && data[1] === 0xd8 ? 'jpeg' : data[0] === 0x89 && data[1] === 0x50 ? 'png' : '';
      if (!ext) {
        const c = document.createElement('canvas');
        c.width = bmp.width;
        c.height = bmp.height;
        c.getContext('2d')!.drawImage(bmp, 0, 0);
        data = new Uint8Array(await (await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'))).arrayBuffer());
        ext = 'png';
      }
      const n = out.size + 1;
      out.set(src, { id: `rImg${n}`, file: `media/image${n}.${ext}`, data, w: bmp.width, h: bmp.height });
    } catch {
      /* a picture that cannot be read is left out */
    }
  }
  return out;
}

class Writer {
  body: string[] = [];
  links: string[] = [];
  /** One entry per top-level list, so numbers start again. */
  lists: { ordered: boolean; start: number }[] = [];
  private pic = 0;
  constructor(
    private o: DocxOptions,
    private media: Map<string, Media>,
    private room: number,
  ) {}

  private rPr(k: Look): string {
    const p: string[] = [];
    if (k.link) p.push('<w:rStyle w:val="Hyperlink"/>');
    if (k.code) p.push('<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/>');
    if (k.b) p.push('<w:b/>');
    if (k.i) p.push('<w:i/>');
    if (k.s) p.push('<w:strike/>');
    if (k.color && k.color !== '000000') p.push(`<w:color w:val="${k.color}"/>`);
    if (k.size) p.push(`<w:sz w:val="${Math.round(k.size * 2)}"/><w:szCs w:val="${Math.round(k.size * 2)}"/>`);
    if (k.u) p.push('<w:u w:val="single"/>');
    if (k.mark && k.mark !== 'FFFFFF') p.push(`<w:shd w:val="clear" w:color="auto" w:fill="${k.mark}"/>`);
    if (k.v) p.push(`<w:vertAlign w:val="${k.v}"/>`);
    return p.length ? `<w:rPr>${p.join('')}</w:rPr>` : '';
  }

  private look(el: HTMLElement, k: Look): Look {
    const t = el.tagName.toLowerCase();
    const n: Look = { ...k };
    if (t === 'b' || t === 'strong' || t === 'th') n.b = true;
    if (t === 'i' || t === 'em' || t === 'cite') n.i = true;
    if (t === 'u' || t === 'ins') n.u = true;
    if (t === 's' || t === 'del' || t === 'strike') n.s = true;
    if (t === 'sup') n.v = 'superscript';
    if (t === 'sub') n.v = 'subscript';
    if (t === 'code' || t === 'kbd' || t === 'samp' || t === 'tt') n.code = true;
    if (t === 'mark') n.mark = 'FFF2A8';
    if (t === 'a') {
      const href = el.getAttribute('href') ?? '';
      if (/^(https?:|mailto:)/i.test(href)) n.link = href;
    }
    const s = el.style;
    if (s) {
      if (s.fontWeight) n.b = s.fontWeight === 'bold' || Number(s.fontWeight) >= 600;
      if (s.fontStyle) n.i = s.fontStyle === 'italic';
      if (s.textDecoration.includes('underline')) n.u = true;
      if (s.textDecoration.includes('line-through')) n.s = true;
      if (s.color) n.color = hex(s.color) ?? n.color;
      if (s.backgroundColor) n.mark = hex(s.backgroundColor) ?? n.mark;
      if (s.fontSize) n.size = points(s.fontSize) ?? n.size;
    }
    return n;
  }

  private picture(el: HTMLImageElement): string {
    const m = this.media.get(el.getAttribute('src') ?? '');
    if (!m) return el.alt ? `<w:r><w:t xml:space="preserve">[${esc(el.alt)}]</w:t></w:r>` : '';
    let w = Number(el.getAttribute('width')) || parseFloat(el.style.width) || m.w;
    let h = Number(el.getAttribute('height')) || (w * m.h) / m.w;
    const s = Math.min(1, this.room / w, 860 / h);
    w = Math.round(w * s * EMU);
    h = Math.round(h * s * EMU);
    const id = ++this.pic;
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${w}" cy="${h}"/><wp:docPr id="${id}" name="Hinh ${id}" descr="${esc(el.alt ?? '')}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Hinh ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${m.id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }

  /** The runs of a piece of text. `pre`: line breaks and spaces are kept. */
  private runs(nodes: Iterable<Node>, k: Look, pre = false): string {
    let out = '';
    for (const n of nodes) {
      if (n.nodeType === 3) {
        const raw = n.nodeValue ?? '';
        if (!pre) {
          const t = raw.replace(/[ \t\r\n]+/g, ' ');
          if (t) out += `<w:r>${this.rPr(k)}<w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
          continue;
        }
        raw.split('\n').forEach((line, i) => {
          if (i) out += '<w:r><w:br/></w:r>';
          line.split('\t').forEach((t, j) => {
            if (j) out += '<w:r><w:tab/></w:r>';
            if (t) out += `<w:r>${this.rPr(k)}<w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
          });
        });
        continue;
      }
      if (n.nodeType !== 1) continue;
      const el = n as HTMLElement;
      const t = el.tagName.toLowerCase();
      if (t === 'br') out += '<w:r><w:br/></w:r>';
      else if (t === 'img') out += this.picture(el as HTMLImageElement);
      else if (t === 'input') out += `<w:r><w:t xml:space="preserve">${(el as HTMLInputElement).hasAttribute('checked') ? '☑' : '☐'} </w:t></w:r>`;
      else if (t === 'style' || t === 'script' || t === 'title') continue;
      else {
        const next = this.look(el, k);
        const inner = this.runs(el.childNodes, next, pre || t === 'pre');
        if (t === 'a' && next.link && next.link !== k.link && inner) {
          this.links.push(next.link);
          out += `<w:hyperlink r:id="rLink${this.links.length}">${inner}</w:hyperlink>`;
        } else out += inner;
      }
    }
    return out;
  }

  private para(props: string, runs: string) {
    return `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}${trimRuns(runs)}</w:p>`;
  }

  private align(el: HTMLElement | null): string {
    for (let e = el; e; e = e.parentElement) {
      const a = e.style?.textAlign || e.getAttribute?.('align') || (e.tagName === 'CENTER' ? 'center' : '');
      if (a) return a === 'center' ? '<w:jc w:val="center"/>' : a === 'right' || a === 'end' ? '<w:jc w:val="right"/>' : a === 'justify' ? '<w:jc w:val="both"/>' : '';
      if (/^(TD|TH|TABLE)$/.test(e.tagName)) return e.tagName === 'TH' ? '<w:jc w:val="center"/>' : '';
    }
    return '';
  }

  /** Extra spacing and indents carried by inline styles (the PDF reader writes them). */
  private spacing(el: HTMLElement): string {
    const s = el.style;
    if (!s) return '';
    const first = points(s.textIndent);
    const left = points(s.marginLeft);
    const ind = first || left ? `<w:ind${left ? ` w:left="${Math.round(left * TW)}"` : ''}${first ? ` w:firstLine="${Math.round(first * TW)}"` : ''}/>` : '';
    return `${s.breakBefore === 'page' ? '<w:pageBreakBefore/>' : ''}${ind}`;
  }

  /** Children of a container: runs of inline content become paragraphs, blocks are written on their own. */
  flow(el: Element, k: Look, props = '', out = this.body) {
    let inline: Node[] = [];
    const flush = () => {
      const runs = this.runs(inline, k);
      inline = [];
      if (/<w:t|<w:drawing|<w:br/.test(runs) && runs.replace(/<[^>]+>/g, '').trim() + (runs.includes('<w:drawing') ? 'x' : '')) out.push(this.para(props + this.align(el as HTMLElement), runs));
    };
    for (const n of el.childNodes) {
      if (isBlock(n) || (n.nodeType === 1 && hasBlock(n as Element))) {
        flush();
        this.block(n as HTMLElement, k, props, out);
      } else inline.push(n);
    }
    flush();
  }

  block(el: HTMLElement, k: Look, props: string, out: string[]) {
    const t = el.tagName.toLowerCase();
    const h = /^h([1-6])$/.exec(t);
    if (h) {
      const look = this.look(el, k);
      out.push(this.para(`<w:pStyle w:val="Heading${h[1]}"/>${this.spacing(el)}${this.align(el)}`, this.runs(el.childNodes, look)));
      return;
    }
    if (t === 'ul' || t === 'ol') return this.list(el, k, 0, out);
    if (t === 'table') return this.table(el as HTMLTableElement, k, out);
    if (t === 'hr') {
      out.push(el.style.breakAfter === 'page' ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' : '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="A6A6A6"/></w:pBdr></w:pPr></w:p>');
      return;
    }
    if (t === 'pre') {
      out.push(this.para('<w:pStyle w:val="Code"/>', this.runs(el.childNodes, { ...k, code: true }, true)));
      return;
    }
    if (t === 'blockquote') return this.flow(el, { ...k }, '<w:pStyle w:val="Quote"/>', out);
    if (t === 'dt') return this.flow(el, { ...k, b: true }, props, out);
    if (t === 'dd') return this.flow(el, k, '<w:ind w:left="567"/>', out);
    const look = this.look(el, k);
    if (hasBlock(el)) return this.flow(el, look, props, out);
    const runs = this.runs(el.childNodes, look);
    if (runs || t === 'p') out.push(this.para(props + this.spacing(el) + this.align(el), runs));
  }

  private list(el: HTMLElement, k: Look, depth: number, out: string[], id?: number) {
    const ordered = el.tagName === 'OL';
    // A list inside a list of the other kind needs its own numbering.
    if (id === undefined || this.lists[id - 1]!.ordered !== ordered) {
      this.lists.push({ ordered, start: Number(el.getAttribute('start')) || 1 });
      id = this.lists.length;
    }
    for (const li of el.children) {
      if (li.tagName !== 'LI') continue;
      const lvl = Math.min(depth, 8);
      let first = true;
      let inline: Node[] = [];
      const flush = () => {
        const runs = this.runs(inline, k);
        inline = [];
        if (!runs.replace(/<[^>]+>/g, '').trim() && !runs.includes('<w:drawing')) return;
        out.push(this.para(first ? `<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="${lvl}"/><w:numId w:val="${id}"/></w:numPr>` : `<w:pStyle w:val="ListParagraph"/><w:ind w:left="${(lvl + 1) * 454}"/>`, runs));
        first = false;
      };
      for (const n of li.childNodes) {
        const tag = n.nodeType === 1 ? (n as Element).tagName : '';
        if (tag === 'UL' || tag === 'OL') {
          flush();
          this.list(n as HTMLElement, k, depth + 1, out, id);
        } else if (tag === 'P' || (tag === 'DIV' && !hasBlock(n as Element))) {
          flush();
          inline = [...n.childNodes];
          flush();
        } else if (isBlock(n)) {
          flush();
          this.block(n as HTMLElement, k, `<w:ind w:left="${(lvl + 1) * 454}"/>`, out);
        } else inline.push(n);
      }
      flush();
    }
  }

  private table(el: HTMLTableElement, k: Look, out: string[]) {
    const rows = [...el.rows];
    // Lay the cells on a grid first, so merged cells line up.
    const grid: ({ cell: HTMLTableCellElement; top: boolean; left: boolean } | undefined)[][] = rows.map(() => []);
    rows.forEach((row, y) => {
      let x = 0;
      for (const cell of row.cells) {
        while (grid[y]![x]) x++;
        const cs = Math.max(1, cell.colSpan);
        const rs = Math.max(1, Math.min(cell.rowSpan || 1, rows.length - y));
        for (let dy = 0; dy < rs; dy++) for (let dx = 0; dx < cs; dx++) grid[y + dy]![x + dx] = { cell, top: !dy, left: !dx };
        x += cs;
      }
    });
    const cols = Math.max(0, ...grid.map((r) => r.length));
    if (!cols) return;
    const total = Math.round(this.room * 0.75 * TW);
    const given = (el.dataset.cols ?? '').split(',').map(Number).filter((n) => n > 0);
    const weight = given.length === cols ? given : Array.from({ length: cols }, (_, x) => {
      const len = Math.max(...grid.slice(0, 60).map((r) => (r[x]?.left && r[x]!.cell.colSpan === 1 ? Math.min(60, (r[x]!.cell.textContent ?? '').trim().length) : 0)));
      return Math.max(6, len) ** 0.75;
    });
    const sum = weight.reduce((a, b) => a + b, 0);
    const width = weight.map((w) => Math.round((w / sum) * total));
    const xml = grid.map((row, y) => {
      const head = rows[y]!.parentElement?.tagName === 'THEAD';
      let cells = '';
      for (let x = 0; x < cols; ) {
        const g = row[x];
        const span = g ? Math.min(g.cell.colSpan || 1, cols - x) : 1;
        const w = width.slice(x, x + span).reduce((a, b) => a + b, 0);
        const inner: string[] = [];
        let props = `<w:tcW w:w="${w}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}`;
        if (g) {
          if ((g.cell.rowSpan || 1) > 1) props += g.top ? '<w:vMerge w:val="restart"/>' : '<w:vMerge/>';
          const fill = g.cell.style.backgroundColor ? hex(g.cell.style.backgroundColor) : g.cell.tagName === 'TH' ? 'EEF1F6' : undefined;
          if (fill) props += `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>`;
          props += '<w:vAlign w:val="center"/>';
          if (g.top) this.flow(g.cell, this.look(g.cell, k), '<w:spacing w:before="20" w:after="20" w:line="252" w:lineRule="auto"/>', inner);
        }
        cells += `<w:tc><w:tcPr>${props}</w:tcPr>${inner.join('')}${inner.length && !inner[inner.length - 1]!.startsWith('<w:tbl>') ? '' : '<w:p/>'}</w:tc>`;
        x += span;
      }
      return `<w:tr><w:trPr><w:cantSplit/>${head ? '<w:tblHeader/>' : ''}</w:trPr>${cells}</w:tr>`;
    });
    const side = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="${el.dataset.open ? 'nil' : 'single'}" w:sz="4" w:space="0" w:color="7F7F7F"/>`).join('');
    out.push(`<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/><w:tblBorders>${side}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="85" w:type="dxa"/><w:right w:w="85" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${width.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${xml.join('')}</w:tbl>`, '<w:p><w:pPr><w:spacing w:before="0" w:after="60" w:line="120" w:lineRule="exact"/></w:pPr></w:p>');
  }
}

/** Spaces at the two ends of a paragraph come from the way the HTML was typed. */
const trimRuns = (runs: string) => runs.replace(/^(<w:r>(?:<w:rPr>(?:(?!<\/w:rPr>).)*<\/w:rPr>)?<w:t xml:space="preserve">) +/, '$1').replace(/ +(<\/w:t><\/w:r>)$/, '$1');

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

export async function htmlToDocx(root: Element, o: DocxOptions): Promise<Uint8Array> {
  const page = o.page ?? { w: 595.3, h: 841.9, margin: [56.7, 56.7, 56.7, 85.05] as [number, number, number, number] };
  const [mt, mr, mb, ml] = page.margin;
  const media = await loadMedia(root);
  const w = new Writer(o, media, (page.w - ml - mr) / 0.75);
  w.flow(root, {});
  if (!w.body.length) w.body.push('<w:p/>');

  const heads = [1.5, 1.25, 1.1, 1, 1, 1].map(
    (k, i) =>
      `<w:style w:type="paragraph" w:styleId="Heading${i + 1}"><w:name w:val="heading ${i + 1}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${i ? 200 : 280}" w:after="100"/><w:outlineLvl w:val="${i}"/></w:pPr><w:rPr><w:b/>${i > 3 ? '<w:i/>' : ''}<w:sz w:val="${Math.round(o.size * k * 2)}"/><w:szCs w:val="${Math.round(o.size * k * 2)}"/></w:rPr></w:style>`,
  );
  const styles = `${XML}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${o.font}" w:hAnsi="${o.font}" w:eastAsia="${o.font}" w:cs="${o.font}"/><w:sz w:val="${o.size * 2}"/><w:szCs w:val="${o.size * 2}"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="${Math.round((o.lineHeight ?? 1.25) * 240)}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${heads.join('')}<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="60"/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="10" w:color="BFC7D9"/></w:pBdr><w:ind w:left="340"/></w:pPr><w:rPr><w:i/><w:color w:val="404040"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F4F5F8"/><w:spacing w:line="252" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:style><w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style></w:styles>`;

  const BUL = ['•', '–', '▪'];
  const FMT = ['decimal', 'lowerLetter', 'lowerRoman'];
  const numbering = `${XML}<w:numbering ${NS}>${w.lists
    .map((l, i) => `<w:abstractNum w:abstractNumId="${i}"><w:multiLevelType w:val="hybridMultilevel"/>${Array.from({ length: 9 }, (_, n) => `<w:lvl w:ilvl="${n}"><w:start w:val="${n ? 1 : l.start}"/><w:numFmt w:val="${l.ordered ? FMT[n % 3] : 'bullet'}"/><w:lvlText w:val="${l.ordered ? `%${n + 1}.` : BUL[n % 3]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${(n + 1) * 454}" w:hanging="340"/></w:pPr>${l.ordered ? '' : '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/></w:rPr>'}</w:lvl>`).join('')}</w:abstractNum>`)
    .join('')}${w.lists.map((_, i) => `<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${i}"/></w:num>`).join('')}</w:numbering>`;

  const t = (n: number) => Math.round(n * TW);
  const document = `${XML}<w:document ${NS}><w:body>${w.body.join('')}<w:sectPr><w:pgSz w:w="${t(page.w)}" w:h="${t(page.h)}"${page.w > page.h ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${t(mt)}" w:right="${t(mr)}" w:bottom="${t(mb)}" w:left="${t(ml)}" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;

  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const files: Zippable = {
    '[Content_Types].xml': strToU8(`${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`),
    '_rels/.rels': strToU8(`${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`),
    'docProps/core.xml': strToU8(`${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(o.title)}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`),
    'word/document.xml': strToU8(document),
    'word/styles.xml': strToU8(styles),
    'word/numbering.xml': strToU8(numbering),
    'word/_rels/document.xml.rels': strToU8(
      `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rSty" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rNum" Type="${REL}/numbering" Target="numbering.xml"/>${[...media.values()].map((m) => `<Relationship Id="${m.id}" Type="${REL}/image" Target="${m.file}"/>`).join('')}${w.links.map((l, i) => `<Relationship Id="rLink${i + 1}" Type="${REL}/hyperlink" Target="${esc(l)}" TargetMode="External"/>`).join('')}</Relationships>`,
    ),
  };
  for (const m of media.values()) files[`word/${m.file}`] = [m.data, { level: 0 }];
  return zipSync(files);
}
