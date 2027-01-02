import { isSymbolFont, plainSigns, signAt } from '@/lib/symbolSigns';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
export const PAGE_MARK = '[[KANED-PAGE]]';
export const PAGES_MARK = '[[KANED-PAGES]]';

/**
 * docx-preview drops page-number fields (PAGE / NUMPAGES), so headers and footers
 * lose their numbers. Before rendering, each such field's visible result is swapped
 * for a marker, and the markers are filled in per page afterwards.
 */
function markPageFields(root: Element) {
  const doc = root.ownerDocument;
  const kind = (instr: string) => {
    const m = /^\s*(NUMPAGES|PAGE)\b/i.exec(instr);
    return m ? (m[1].toUpperCase() === 'PAGE' ? PAGE_MARK : PAGES_MARK) : null;
  };
  const textRun = (mark: string, from: Element | null) => {
    const r = doc.createElementNS(W, 'w:r');
    const pr = from?.getElementsByTagNameNS(W, 'rPr')[0];
    if (pr) r.appendChild(pr.cloneNode(true));
    const t = doc.createElementNS(W, 'w:t');
    t.textContent = mark;
    r.appendChild(t);
    return r;
  };
  // Simple fields: <w:fldSimple w:instr=" PAGE ">…</w:fldSimple>
  for (const f of Array.from(root.getElementsByTagNameNS(W, 'fldSimple'))) {
    const mark = kind(f.getAttributeNS(W, 'instr') ?? f.getAttribute('w:instr') ?? '');
    if (mark) f.parentNode?.replaceChild(textRun(mark, f.getElementsByTagNameNS(W, 'r')[0] ?? null), f);
  }
  // Complex fields: begin … instrText … separate … result runs … end
  type Field = { instr: string; mark: string | null; phase: 'instr' | 'result'; begin: Element; result: Element[] };
  const stack: Field[] = [];
  for (const run of Array.from(root.getElementsByTagNameNS(W, 'r'))) {
    const ch = run.getElementsByTagNameNS(W, 'fldChar')[0];
    const type = ch ? (ch.getAttributeNS(W, 'fldCharType') ?? ch.getAttribute('w:fldCharType')) : null;
    const top = stack[stack.length - 1];
    if (type === 'begin') {
      stack.push({ instr: '', mark: null, phase: 'instr', begin: run, result: [] });
    } else if (type === 'separate' && top) {
      top.mark = kind(top.instr);
      top.phase = 'result';
    } else if (type === 'end' && top) {
      stack.pop();
      if (top.mark || (top.phase === 'instr' && kind(top.instr))) {
        const mark = top.mark ?? kind(top.instr)!;
        const [first, ...rest] = top.result;
        if (first) {
          for (const t of Array.from(first.getElementsByTagNameNS(W, 't'))) t.remove();
          const t = doc.createElementNS(W, 'w:t');
          t.textContent = mark;
          first.appendChild(t);
          for (const r of rest) for (const t of Array.from(r.getElementsByTagNameNS(W, 't'))) t.remove();
        } else {
          run.parentNode?.insertBefore(textRun(mark, top.begin), run.nextSibling);
        }
      }
    } else if (top) {
      const instr = run.getElementsByTagNameNS(W, 'instrText')[0];
      if (instr && top.phase === 'instr') top.instr += instr.textContent ?? '';
      else if (top.phase === 'result' && top.mark) top.result.push(run);
    }
  }
}

/** Fills the markers: each page gets its own number, and the total. */
export function fillPageNumbers(host: HTMLElement) {
  const pages = [...host.querySelectorAll<HTMLElement>('section.docx')];
  pages.forEach((page, i) => {
    const walk = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const v = n.nodeValue ?? '';
      if (v.includes('[[KANED-')) n.nodeValue = v.split(PAGE_MARK).join(String(i + 1)).split(PAGES_MARK).join(String(pages.length));
    }
  });
}

/** How Word files are drawn, in the viewer and when they are turned into PDF. */
export const DOCX_OPTIONS = {
  className: 'docx',
  inWrapper: true,
  breakPages: true,
  // Break pages where Word itself did, so pages and page numbers match the original file.
  ignoreLastRenderedPageBreak: false,
  renderHeaders: true,
  renderFooters: true,
  renderFootnotes: true,
  renderEndnotes: true,
  experimental: true,
  useBase64URL: true,
  keepOrigin: true,
};

interface Part {
  rootElement?: { type?: string };
  _xmlDocument?: Document;
  parseXml: (root: Element) => void;
}
interface Node {
  type?: string;
  children?: Node[];
  break?: string;
  sectionProps?: { type?: string };
}
/**
 * A new section starts on a new page unless the file says it goes on ("continuous"). docx-preview only sees that one
 * section too late, so a sheet lying on its side was drawn on the upright page before it.
 */
function breakSections(parsed: unknown) {
  const body = (parsed as { documentPart?: { body?: Node & { props?: { type?: string } } } }).documentPart?.body;
  const ends = (body?.children ?? []).filter((p) => p.sectionProps);
  ends.forEach((p, i) => {
    const next = ends[i + 1]?.sectionProps ?? body?.props;
    const has = p.children?.some((r) => r.children?.some((b) => b.type === 'break' && b.break !== 'textWrapping'));
    if (next?.type !== 'continuous' && !has) p.children = [...(p.children ?? []), { type: 'run', children: [{ type: 'break', break: 'page' }] }];
  });
}

interface Numbering {
  levelText?: string;
  rStyle?: Record<string, string>;
}
interface SymbolNode {
  type?: string;
  font?: string;
  char?: string;
  children?: SymbolNode[];
}
/** Bullets and inserted signs written in Word's symbol fonts, as signs every machine can draw. */
function plainBullets(parsed: unknown) {
  const { numberingPart, documentPart, parts } = parsed as { numberingPart?: { domNumberings?: Numbering[] }; documentPart?: { body?: SymbolNode }; parts?: { rootElement?: SymbolNode }[] };
  for (const n of numberingPart?.domNumberings ?? []) {
    if (!n.levelText || n.levelText.includes('%')) continue;
    const inSymbols = isSymbolFont(n.rStyle?.['font-family']);
    const text = plainSigns(inSymbols ? n.levelText.replace(/[\x21-\xff]/g, (c) => String.fromCharCode(0xf000 + c.charCodeAt(0))) : n.levelText);
    if (!inSymbols && text === n.levelText) continue;
    n.levelText = text;
    if (n.rStyle) delete n.rStyle['font-family'];
  }
  const walk = (n: SymbolNode | undefined) => {
    if (!n) return;
    const sign = n.type === 'symbol' && isSymbolFont(n.font) && n.char ? signAt(parseInt(n.char, 16)) : null;
    if (sign) Object.assign(n, { char: sign.codePointAt(0)!.toString(16), font: '' });
    n.children?.forEach(walk);
  };
  walk(documentPart?.body);
  parts?.forEach((p) => walk(p.rootElement));
}

/** Puts right what docx-preview would get wrong; call it between parsing and rendering. */
export function prepareDocx(parsed: { parts?: Part[] }) {
  plainBullets(parsed);
  breakSections(parsed);
  fixPageFields(parsed);
}

interface DocStyle {
  isDefault?: boolean;
  target?: string;
  cssName?: string;
}
/**
 * docx-preview writes the document's default paragraph and table styles for elements that carry their name, but never
 * puts the name on them, so plain text falls back to Word's factory size (11 pt) instead of the file's own.
 */
export function nameDefaultStyles(parsed: unknown, host: HTMLElement) {
  const styles = (parsed as { stylesPart?: { styles?: DocStyle[] } }).stylesPart?.styles ?? [];
  for (const tag of ['p', 'table']) {
    const name = styles.find((s) => s.isDefault && s.target === tag)?.cssName;
    if (name) for (const el of host.querySelectorAll(tag)) if (![...el.classList].some((c) => c.startsWith('docx_'))) el.classList.add(name);
  }
}

/** Page numbers in headers and footers become markers that `fillPageNumbers` can fill in. */
function fixPageFields(parsed: { parts?: Part[] }) {
  for (const part of parsed.parts ?? []) {
    const kind = part.rootElement?.type;
    if ((kind === 'header' || kind === 'footer') && part._xmlDocument?.firstElementChild) {
      markPageFields(part._xmlDocument.firstElementChild);
      part.parseXml(part._xmlDocument.firstElementChild);
    }
  }
}
