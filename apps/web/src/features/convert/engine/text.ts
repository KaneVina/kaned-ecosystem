import DOMPurify from 'dompurify';
import { stemOf, extOf, type Options } from '../formats';
import { htmlToDocx } from './docx';
import { openRoom, PAPER, printFlow } from './layout';
import { decodeText } from './sheet';
import { inert, type Ctx } from './types';

/*
 * Written documents meet in the middle as HTML: Markdown, plain text, web pages, Word, slides and tables are read into
 * it, and PDF, Word, Markdown, plain text and web pages are written from it.
 */

const clean = (html: string): HTMLElement => {
  const doc = inert();
  const root = doc.createElement('div');
  root.innerHTML = DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'form', 'button', 'iframe', 'object', 'embed', 'video', 'audio', 'link'], ADD_ATTR: ['target'], FORCE_BODY: true });
  // Pictures on other sites are not fetched: the file stays on this device.
  for (const img of root.querySelectorAll('img')) if (!/^data:image\//i.test(img.getAttribute('src') ?? '')) img.replaceWith(doc.createTextNode(img.alt ? `[${img.alt}]` : ''));
  return root;
};
export { clean as cleanHtml };

export async function readWritten(file: File): Promise<HTMLElement> {
  const text = decodeText(new Uint8Array(await file.arrayBuffer())).replace(/^\ufeff/, '');
  const ext = extOf(file.name);
  if (ext === 'html' || ext === 'htm') return clean(text);
  if (ext === 'md' || ext === 'markdown') {
    const { marked } = await import('marked');
    // The front matter some editors put on top is about the file, not part of it.
    return clean(await marked.parse(text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, ''), { gfm: true }));
  }
  const doc = inert();
  const root = doc.createElement('div');
  for (const line of text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n')) {
    const p = root.appendChild(doc.createElement('p'));
    p.className = 'line';
    p.textContent = line.replace(/\t/g, '    ').replace(/^ +| {2,}/g, (s) => '\u00a0'.repeat(s.length));
  }
  return root;
}

export async function readWord(file: File): Promise<HTMLElement> {
  const { convertToHtml } = await import('mammoth/mammoth.browser');
  const { value } = await convertToHtml(
    { arrayBuffer: await file.arrayBuffer() },
    { styleMap: ['u => u', 'strike => s', "p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => h2:fresh", "p[style-name='Quote'] => blockquote > p:fresh"] },
  );
  return clean(value);
}

/* ── out of HTML ───────────────────────────────────────────────────── */

const SKIP = /^(STYLE|SCRIPT|TITLE|HEAD)$/;
const LINE = /^(P|DIV|H[1-6]|LI|TR|PRE|BLOCKQUOTE|SECTION|ARTICLE|UL|OL|TABLE|HR|FIGURE|FIGCAPTION|DT|DD|DL|HEADER|FOOTER)$/;

/** Only the words, one paragraph to a line, list signs and table columns kept. */
export function toPlain(root: Element): string {
  let out = '';
  const nl = (n: number) => {
    out = out.replace(/[ \t]+$/, '');
    const have = /\n*$/.exec(out)![0].length;
    if (out) out += '\n'.repeat(Math.max(0, n - have));
  };
  const walk = (el: Element, depth: number) => {
    let n = Number(el.getAttribute('start')) || 1;
    for (const c of el.childNodes) {
      if (c.nodeType === 3) {
        const t = (c.nodeValue ?? '').replace(el.closest('pre') ? /$^/ : /[ \t\r\n]+/g, ' ');
        out += /(^|\n|\t)$/.test(out) && !el.closest('pre') ? t.replace(/^ /, '') : t;
        continue;
      }
      if (c.nodeType !== 1) continue;
      const e = c as HTMLElement;
      const t = e.tagName;
      if (SKIP.test(t)) continue;
      if (t === 'BR') {
        out += '\n';
        continue;
      }
      if (t === 'IMG') continue;
      if (t === 'INPUT') {
        out += e.hasAttribute('checked') ? '[x]' : '[ ]';
        continue;
      }
      if (t === 'TD' || t === 'TH') {
        if (e.previousElementSibling) out = `${out.replace(/ +$/, '')}\t`;
        out += toPlain(e).replace(/\s*\n\s*/g, ' ').trim();
        continue;
      }
      const block = LINE.test(t);
      const gap = e.className === 'line' || t === 'LI' || t === 'TR' || e.closest('li,td,th') ? 1 : 2;
      if (block) nl(gap);
      if (t === 'LI') out += '  '.repeat(Math.max(0, depth - 1)) + (el.tagName === 'OL' ? `${n++}. ` : '- ');
      if (e.className === 'line' && !e.textContent) out += '\n';
      walk(e, depth + (t === 'UL' || t === 'OL' ? 1 : 0));
      if (block) nl(gap);
    }
  };
  walk(root, 0);
  return out.replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim() + (root.nodeName === 'DIV' ? '\n' : '');
}

export async function toMarkdown(root: Element): Promise<string> {
  const { default: Turndown } = await import('turndown');
  const t = new Turndown({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', hr: '---', emDelimiter: '*' });
  t.addRule('strike', { filter: ['s', 'del'], replacement: (c) => `~~${c}~~` });
  t.addRule('keep', { filter: ['u', 'sub', 'sup'], replacement: (c, n) => (c.trim() ? `<${n.nodeName.toLowerCase()}>${c}</${n.nodeName.toLowerCase()}>` : c) });
  t.addRule('box', { filter: (n) => n.nodeName === 'INPUT', replacement: (_c, n) => (n.hasAttribute('checked') ? '[x]' : '[ ]') });
  t.addRule('item', {
    filter: 'li',
    replacement: (c, n) => {
      const list = n.parentElement!;
      const sign = list.nodeName === 'OL' ? `${(Number(list.getAttribute('start')) || 1) + [...list.children].indexOf(n)}. ` : '- ';
      return `${sign}${c.trim().replace(/\n/g, `\n${' '.repeat(sign.length)}`)}${n.nextElementSibling ? '\n' : ''}`;
    },
  });
  t.addRule('line', { filter: (n) => n.nodeName === 'P' && n.className === 'line', replacement: (c) => `\n${c}\n` });
  t.addRule('table', {
    filter: 'table',
    replacement: (_c, n) => {
      const rows = [...(n as HTMLTableElement).rows].map((r) =>
        [...r.cells].flatMap((c) => [
          [...c.childNodes].some((x) => /^(STRONG|B|EM|I|A|CODE|P)$/.test(x.nodeName)) ? t.turndown(c.innerHTML).replace(/\s*\n+\s*/g, '<br>') : (c.textContent ?? '').trim().replace(/\s*\n\s*/g, ' '),
          ...Array.from({ length: Math.max(0, c.colSpan - 1) }, () => ''),
        ]),
      );
      const cols = Math.max(0, ...rows.map((r) => r.length));
      if (!cols) return '';
      const line = (r: string[]) => `| ${Array.from({ length: cols }, (_, i) => (r[i] ?? '').replace(/(?<!\\)\|/g, '\\|')).join(' | ')} |`;
      return `\n\n${line(rows[0]!)}\n|${' --- |'.repeat(cols)}\n${rows.slice(1).map(line).join('\n')}\n\n`;
    },
  });
  t.remove(['style', 'script', 'title']);
  // A picture's data is thousands of letters long; Markdown keeps it as text only when it is a link.
  return `${t.turndown(root.innerHTML).replace(/!\[([^\]]*)\]\(data:[^)]*\)/g, (_m, alt: string) => (alt ? `*[Hình: ${alt}]*` : '*[Hình]*')).replace(/^(#+ [\d.]*\d)\\\./gm, '$1.').replace(/\n[ \t]+\n/g, '\n\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

const FACE = { serif: '"Times New Roman", Times, serif', sans: 'Arial, Helvetica, sans-serif' } as const;
export const looks = (font: string, size: number) => `
.doc{font-family:${font};font-size:${size}pt;line-height:1.5;color:#000;overflow-wrap:anywhere}
.doc p{margin:0 0 .55em}.doc p.line{margin:0;min-height:1.5em}
.doc h1,.doc h2,.doc h3,.doc h4,.doc h5,.doc h6{line-height:1.3;margin:1em 0 .45em;font-weight:700}
.doc>:first-child{margin-top:0}
.doc h1{font-size:1.6em}.doc h2{font-size:1.32em}.doc h3{font-size:1.14em}.doc h4,.doc h5,.doc h6{font-size:1em}
.doc ul,.doc ol{margin:0 0 .55em;padding-left:1.7em}.doc li{margin:.15em 0}.doc li>p{margin:0 0 .25em}
.doc table{border-collapse:collapse;margin:.4em 0 1em;max-width:100%;font-size:.94em;line-height:1.35}
.doc th,.doc td{border:1px solid #8a8f9c;padding:.28em .5em;vertical-align:middle;text-align:left}
.doc th{background:#eef1f6;font-weight:700;text-align:center}
.doc img{max-width:100%;height:auto}
.doc a{color:#0b57c4;text-decoration:underline}
.doc blockquote{margin:0 0 .7em;padding:.1em 0 .1em .9em;border-left:3px solid #bfc7d9;color:#404040;font-style:italic}
.doc pre{background:#f4f5f8;border:1px solid #e1e4ec;padding:.6em .8em;margin:0 0 .8em;white-space:pre-wrap;font-family:"Courier New",monospace;font-size:.85em;line-height:1.45}
.doc code{font-family:"Courier New",monospace;font-size:.92em}.doc pre code{font-size:1em}
.doc hr{border:0;border-top:1px solid #a6a6a6;margin:1.1em 0}
.doc u{text-decoration:underline}.doc s,.doc del{text-decoration:line-through}`;

export const toWebPage = (root: Element, title: string) =>
  `<!doctype html>\n<html lang="vi">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</title>\n<style>body{margin:0;background:#fff}${looks(FACE.sans, 12)}\n.doc{max-width:46em;margin:0 auto;padding:2.5em 1.25em}</style>\n</head>\n<body>\n<main class="doc">\n${root.innerHTML}\n</main>\n</body>\n</html>\n`;

/** List signs are not text to the browser, so each one is written in as a word of its own. */
function writeMarkers(root: HTMLElement) {
  const doc = root.ownerDocument;
  for (const list of root.querySelectorAll<HTMLElement>('ul,ol')) {
    let n = Number(list.getAttribute('start')) || 1;
    let depth = 0;
    for (let p = list.parentElement; p; p = p.parentElement) if (p.tagName === list.tagName) depth++;
    list.style.listStyle = 'none';
    for (const li of list.children) {
      if (li.tagName !== 'LI') continue;
      const m = doc.createElement('span');
      const i = n++;
      m.textContent = list.tagName === 'OL' ? `${depth % 3 === 1 ? letter(i) : depth % 3 === 2 ? roman(i) : i}.` : ['•', '–', '▪'][depth % 3]!;
      m.style.cssText = 'position:absolute;right:100%;margin-right:.45em;white-space:nowrap;top:0';
      (li as HTMLElement).style.position = 'relative';
      li.prepend(m);
    }
  }
  for (const box of root.querySelectorAll('input[type=checkbox]')) box.replaceWith(doc.createTextNode((box as HTMLInputElement).hasAttribute('checked') ? '[x] ' : '[ ] '));
}
export const letter = (n: number): string => (n > 26 ? letter(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(97 + ((n - 1) % 26));
export function roman(n: number): string {
  let out = '';
  for (const [v, s] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']] as const) for (; n >= v; n -= v) out += s;
  return out;
}

export async function toPdf(root: Element, title: string, o: Options, ctx: Ctx, kind: 'text' | 'table' = 'text'): Promise<Uint8Array> {
  const room = await openRoom();
  try {
    const { doc } = room;
    const style = doc.createElement('style');
    style.textContent = looks(FACE[o.font], kind === 'table' ? 10 : o.fontSize);
    doc.head.appendChild(style);
    const box = doc.createElement('div');
    box.className = 'doc';
    box.append(...[...root.childNodes].map((n) => doc.importNode(n, true)));
    writeMarkers(box);
    // A flow root, so margins at the two ends count.
    box.style.display = 'flow-root';
    doc.body.appendChild(box);
    let [width, height] = PAPER[o.paper] as readonly [number, number];
    const margin: [number, number, number, number] = kind === 'table' ? [45, 45, 57, 45] : o.paper === 'a5' ? [57, 57, 64, 57] : [76, 76, 76, 95];
    // Seven pixels to a letter at 10 pt: a table lies on its side only when it does not fit upright.
    const widest = Math.max(0, ...[...box.querySelectorAll<HTMLElement>('table')].map((t) => (t.dataset.cols ?? '').split(',').reduce((a, c) => a + Number(c), 0) * 7.2));
    if (o.wide === true || (o.wide === 'auto' && widest > width - margin[1] - margin[3])) [width, height] = [height, width];
    // Tables wider than the page: the whole sheet is set smaller until it fits, down to half size.
    if (kind === 'table') {
      const inner = width - margin[1] - margin[3];
      box.style.width = `${inner}px`;
      for (const t of box.querySelectorAll<HTMLElement>('table')) {
        const cols = (t.dataset.cols ?? '').split(',').map(Number);
        const natural = cols.reduce((a, b) => a + b, 0) * 7.2;
        const k = Math.max(0.5, Math.min(1, inner / Math.max(1, natural)));
        t.style.fontSize = `${10 * k}pt`;
        if (natural > inner * 0.7) {
          t.style.width = '100%';
          t.style.tableLayout = 'fixed';
          const g = doc.createElement('colgroup');
          for (const c of cols) g.appendChild(doc.createElement('col')).style.width = `${(c / (natural / 7.2)) * 100}%`;
          t.prepend(g);
        }
      }
    }
    return await printFlow(room, box, { title, width, height, margin, numbers: true }, ctx);
  } finally {
    room.close();
  }
}

export const toWord = (root: Element, name: string, o: Options, extra?: { font?: string; size?: number; page?: { w: number; h: number; margin: [number, number, number, number] }; lineHeight?: number }) =>
  htmlToDocx(root, { title: stemOf(name), font: extra?.font ?? (o.font === 'sans' ? 'Arial' : 'Times New Roman'), size: extra?.size ?? o.fontSize, page: extra?.page, lineHeight: extra?.lineHeight });
