import { DOCX_OPTIONS, nameDefaultStyles, PAGE_MARK, PAGES_MARK, prepareDocx } from '@/components/library/docxFields';
import { stemOf } from '../formats';
import { cutPages } from './cuts';
import { openRoom, plainSigns, Printer, Reader, solids, useOurFonts, type Op, type Room } from './layout';
import { all, attr, one } from './ooxml';
import { letter, roman } from './text';
import { breathe, ConvertError, stop, type Ctx } from './types';

/*
 * Word to PDF: the page is laid out by the same renderer as Kaned's Word viewer (size, margins, headers, tables,
 * pictures), then printed with real text. A Word file does not always say where its pages end, so a section longer
 * than its paper is cut between two lines and its header and footer are drawn again on every page.
 */

/** List numbers are drawn by the style sheet, where they cannot be read as text; they are written into the page. */
function writeNumbers(room: Room, root: HTMLElement) {
  const { doc, win } = room;
  const counts = new Map<string, number>();
  const set = (decl: string, add: boolean) => {
    if (!decl || decl === 'none') return;
    const t = decl.split(/\s+/);
    for (let i = 0; i < t.length; i += 2) counts.set(t[i]!, add ? (counts.get(t[i]!) ?? 0) + Number(t[i + 1] ?? 1) : Number(t[i + 1] ?? 0));
  };
  const show = (n: number, style: string) =>
    style === 'lower-alpha' || style === 'lower-latin' ? letter(n) : style === 'upper-alpha' || style === 'upper-latin' ? letter(n).toUpperCase() : style === 'lower-roman' ? roman(n) : style === 'upper-roman' ? roman(n).toUpperCase() : style === 'decimal-leading-zero' ? String(n).padStart(2, '0') : style === 'none' ? '' : String(n);
  for (const el of root.querySelectorAll<HTMLElement>('.docx, p[class*="docx-num-"], .docx-wrapper')) set(win.getComputedStyle(el).counterReset, false);
  for (const p of root.querySelectorAll<HTMLElement>('p[class*="docx-num-"]')) {
    const own = win.getComputedStyle(p);
    const cs = win.getComputedStyle(p, '::before');
    set((own as unknown as { counterSet: string }).counterSet, false);
    set(cs.counterIncrement, true);
    if (!cs.content || cs.content === 'none' || cs.content === 'normal') continue;
    let text = '';
    for (const m of cs.content.matchAll(/"((?:[^"\\]|\\.)*)"|counter\(([^,)]+)(?:,\s*([\w-]+))?\)/g)) text += m[2] ? show(counts.get(m[2].trim()) ?? 0, m[3] ?? 'decimal') : (m[1] ?? '').replace(/\\([0-9a-f]{1,6}) ?|\\(.)/gi, (_x, h?: string, c?: string) => (h ? String.fromCodePoint(parseInt(h, 16)) : (c ?? '')));
    const tab = /\t$/.test(text);
    const span = doc.createElement('span');
    span.textContent = plainSigns(text.replace(/\t/g, '')).trim();
    span.style.cssText = `font:${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize}/1 ${/symbol|wingding/i.test(cs.fontFamily) ? 'Arial' : cs.fontFamily};color:${cs.color}`;
    if (tab) {
      // The tab after a number goes to where the text of the list starts (the hanging indent).
      const hang = -parseFloat(own.textIndent) || 0;
      span.style.display = 'inline-block';
      span.style.textIndent = '0';
      span.style.minWidth = `${Math.max(hang, 6)}px`;
      if (!hang) span.style.marginRight = '18px';
    } else span.append('\u00a0');
    p.classList.add('is-numbered');
    p.prepend(span);
  }
  const off = doc.createElement('style');
  off.textContent = '.is-numbered::before{content:none!important}.is-numbered{list-style:none!important;display:block!important}';
  doc.head.appendChild(off);
}

/** "Don't add space between paragraphs of the same style" (lists use it): the renderer leaves it out. */
function closeLists(parsed: unknown, host: HTMLElement) {
  const xml = (parsed as { stylesPart?: { _xmlDocument?: Document } }).stylesPart?._xmlDocument;
  const byId = new Map(all(xml, 'style').map((s) => [attr(s, 'styleId') ?? '', s]));
  const tight = (id: string, depth = 0): boolean => {
    const s = byId.get(id);
    if (!s || depth > 10) return false;
    const own = one(s, 'contextualSpacing');
    if (own) return !/^(0|false)$/.test(attr(own, 'val') ?? '');
    return tight(attr(one(s, 'basedOn'), 'val') ?? '', depth + 1);
  };
  const classes = new Set([...byId.keys()].filter((id) => tight(id)).map((id) => `docx_${id.replace(/[ .]+/g, '-').replace(/[&]+/g, 'and').toLowerCase()}`));
  for (const p of host.querySelectorAll<HTMLElement>('p')) {
    const name = [...p.classList].find((c) => classes.has(c));
    const next = p.nextElementSibling as HTMLElement | null;
    if (!name || next?.tagName !== 'P' || !next.classList.contains(name)) continue;
    p.style.marginBottom = '0';
    next.style.marginTop = '0';
  }
}

/** How tall one line of each font is by itself, in font sizes. */
const LINE = { KTimes: 1.15, KArial: 1.15, KCalibri: 1.2207, KCourier: 1.1328 } as const;
/** In Word "1.15 lines" is 1.15 times the font's own line; in a web page it is 1.15 times the letter size. */
function spreadLines(room: Room, host: HTMLElement) {
  const wide = (s: CSSStyleDeclaration) => {
    if (/^[\d.]+$/.test(s.lineHeight)) s.setProperty('line-height', `calc(${s.lineHeight} * var(--line, 1.15))`);
  };
  for (const sheet of room.doc.styleSheets) for (const rule of sheet.cssRules) if (rule.type === 1) wide((rule as CSSStyleRule).style);
  for (const p of host.querySelectorAll<HTMLElement>('p')) {
    wide(p.style);
    const first = [...p.querySelectorAll('span')].find((s) => s.textContent?.trim()) ?? p;
    const font = /K\w+/.exec(room.win.getComputedStyle(first).fontFamily)?.[0] as keyof typeof LINE | undefined;
    if (font && LINE[font]) p.style.setProperty('--line', String(LINE[font]));
  }
}

const PX = 0.75;

export async function wordToPdf(file: File, ctx: Ctx): Promise<Uint8Array> {
  const { parseAsync, renderDocument } = await import('docx-preview');
  const parsed = await parseAsync(file, DOCX_OPTIONS).catch(() => {
    throw new ConvertError('Tệp bị hỏng, có mật khẩu, hoặc không phải Word (.docx).');
  });
  prepareDocx(parsed);
  const room = await openRoom();
  try {
    const { doc } = room;
    const host = doc.createElement('div');
    const css = doc.createElement('div');
    doc.body.append(css, host);
    await renderDocument(parsed, host, css, { ...DOCX_OPTIONS, inWrapper: false });
    const flat = doc.createElement('style');
    flat.textContent = 'section.docx{box-shadow:none!important;margin:0!important;background:#fff}sup,sub{font-size:.66em;line-height:0}';
    doc.head.appendChild(flat);
    ctx.progress(0.2);
    nameDefaultStyles(parsed, host);
    closeLists(parsed, host);
    writeNumbers(room, host);
    await useOurFonts(room, host);
    spreadLines(room, host);
    await Promise.all([...doc.images].map((i) => i.decode().catch(() => undefined)));
    await breathe();
    ctx.progress(0.35);

    const sections = [...host.querySelectorAll<HTMLElement>('section.docx')];
    if (!sections.length) throw new ConvertError('Tệp Word này trống.');
    const reader = new Reader(room);
    // First pass: how many sheets each section takes.
    const plan = [];
    for (const s of sections) {
      const box = s.getBoundingClientRect();
      const cs = room.win.getComputedStyle(s);
      const paper = parseFloat(cs.minHeight) || 1122.5;
      const top = parseFloat(cs.paddingTop) || 0;
      const bottom = parseFloat(cs.paddingBottom) || 0;
      const head = s.querySelector<HTMLElement>(':scope > header');
      const foot = s.querySelector<HTMLElement>(':scope > footer');
      const flow = [...s.children].filter((c) => c !== head && c !== foot) as HTMLElement[];
      const y0 = Math.min(...flow.map((f) => f.getBoundingClientRect().top)) - box.top;
      const y1 = Math.max(...flow.map((f) => [...f.children].reduce((a, c) => Math.max(a, c.getBoundingClientRect().bottom), f.getBoundingClientRect().top))) - box.top;
      const footRoom = foot ? Math.max(bottom, foot.getBoundingClientRect().height + (parseFloat(room.win.getComputedStyle(foot).marginBottom) || 0) + bottom) : bottom;
      const ops: Op[] = [];
      for (const f of flow) ops.push(...(await reader.read(f, box)));
      const inner = Math.max(100, paper - y0 - footRoom);
      const fits = y1 - y0 <= inner + 6;
      const cuts = fits ? [y0] : cutPages(flow.flatMap((f) => solids(f, ops, box)), y0, y1, inner);
      plan.push({ s, box, paper, y0, y1, top, head, foot, ops, cuts, width: box.width });
    }
    const total = plan.reduce((a, p) => a + p.cuts.length, 0);
    const printer = await Printer.open(stemOf(file.name));
    let n = 0;
    for (const p of plan) {
      for (const [i, from] of p.cuts.entries()) {
        stop(ctx.signal);
        n++;
        const page = printer.pdf.addPage([p.width * PX, p.paper * PX]);
        const to = p.cuts[i + 1] ?? Infinity;
        await printer.put(page, p.ops, i ? from : -Infinity, to, p.y0);
        for (const part of [p.head, p.foot]) {
          if (!part) continue;
          const back = fill(part, n, total);
          const box = p.s.getBoundingClientRect();
          // A footer belongs at the foot of the paper, wherever the long section ended.
          const drop = part === p.foot ? p.paper - box.height : 0;
          const ops = await new Reader(room).read(part, box);
          for (const op of ops) {
            op.y += drop;
            if (op.k === 'text') op.b += drop;
          }
          await printer.put(page, ops);
          back();
        }
        ctx.progress(0.4 + (0.6 * n) / total);
        await breathe();
      }
    }
    return await printer.save();
  } finally {
    room.close();
  }
}

/** Writes the page number into a header or footer; the returned call puts the markers back. */
function fill(part: HTMLElement, n: number, total: number): () => void {
  const walk = part.ownerDocument.createTreeWalker(part, NodeFilter.SHOW_TEXT);
  const old: [Node, string][] = [];
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    const v = t.nodeValue ?? '';
    if (!v.includes('[[KANED-')) continue;
    old.push([t, v]);
    t.nodeValue = v.split(PAGE_MARK).join(String(n)).split(PAGES_MARK).join(String(total));
  }
  return () => old.forEach(([t, v]) => (t.nodeValue = v));
}
