/*
 * A PDF only knows where each piece of text sits. This puts the pieces back together: words into lines, lines into
 * paragraphs, ruled boxes into tables, larger letters into headings, and leaves out what repeats on every page
 * (running heads, page numbers).
 */

export interface Piece {
  x: number;
  /** Baseline, from the top of the page. */
  y: number;
  w: number;
  size: number;
  text: string;
  bold: boolean;
  italic: boolean;
  font: string;
}
export interface Pic {
  x: number;
  y: number;
  w: number;
  h: number;
  src: string;
}
export interface Rule {
  /** 'h': y at `at`, from x `a` to `b`. 'v': x at `at`, from y `a` to `b`. */
  dir: 'h' | 'v';
  at: number;
  a: number;
  b: number;
}
export interface PageContent {
  w: number;
  h: number;
  items: Piece[];
  rules: Rule[];
  pics: Pic[];
}

/* ── putting it together ────────────────────────────────────── */

export interface Line {
  x: number;
  r: number;
  y: number;
  size: number;
  parts: Piece[];
  /** The pieces as they came, left to right. */
  raw: Piece[];
}
const words = (l: Line) => l.parts.map((p) => p.text).join('');

/** Pieces that share a baseline, left to right, with the spaces the PDF left out put back. */
export function toLines(items: Piece[]): Line[] {
  const list = items.filter((t) => t.text.trim() || t.w > 0).sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: Piece[][] = [];
  for (const t of list) {
    if (!t.text.trim()) continue;
    const near = rows.slice(-6).find((r) => {
      const big = Math.max(r[0]!.size, t.size);
      return Math.abs(r[0]!.y - t.y) < big * 0.42;
    });
    if (near) near.push(t);
    else rows.push([t]);
  }
  return rows.map((r) => {
    r.sort((a, b) => a.x - b.x);
    const parts: Piece[] = [];
    let end = -Infinity;
    for (const t of r) {
      const gap = t.x - end;
      let text = t.text.replace(/\s+/g, ' ');
      const last = parts[parts.length - 1];
      if (last && gap > t.size * 0.16 && !/\s$/.test(last.text) && !/^\s/.test(text)) text = ` ${text}`;
      if (last && last.bold === t.bold && last.italic === t.italic && Math.abs(last.size - t.size) < 0.6) last.text += text;
      else parts.push({ ...t, text });
      end = Math.max(end, t.x + t.w);
    }
    const main = r.reduce((a, b) => (b.text.length > a.text.length ? b : a));
    return { x: r[0]!.x, r: end, y: main.y, size: main.size, parts, raw: r };
  }).filter((l) => words(l).trim()).sort((a, b) => a.y - b.y);
}

interface Grid {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  xs: number[];
  ys: number[];
  rules: Rule[];
}

const TOL = 3;
const near = (list: number[], v: number) => list.findIndex((x) => Math.abs(x - v) <= TOL);

/** Ruled lines that touch each other and make at least two boxes. */
export function findGrids(rules: Rule[]): Grid[] {
  const groups: Rule[][] = [];
  const touch = (p: Rule, q: Rule) => {
    if (p.dir === q.dir) return Math.abs(p.at - q.at) <= TOL && p.a <= q.b + TOL && q.a <= p.b + TOL;
    const [h, v] = p.dir === 'h' ? [p, q] : [q, p];
    return v.at >= h.a - TOL && v.at <= h.b + TOL && h.at >= v.a - TOL && h.at <= v.b + TOL;
  };
  if (rules.length > 6000) return [];
  for (const r of rules) {
    const hit = groups.filter((g) => g.some((q) => touch(r, q)));
    const joined = [r, ...hit.flat()];
    for (const g of hit) groups.splice(groups.indexOf(g), 1);
    groups.push(joined);
  }
  const out: Grid[] = [];
  for (const g of groups) {
    const cluster = (dir: 'h' | 'v') => {
      const vals = g.filter((r) => r.dir === dir).map((r) => r.at).sort((a, b) => a - b);
      const c: number[] = [];
      for (const v of vals) if (!c.length || v - c[c.length - 1]! > TOL) c.push(v);
      return c;
    };
    const xs = cluster('v');
    const ys = cluster('h');
    if (xs.length < 2 || ys.length < 2 || (xs.length - 1) * (ys.length - 1) < 2 || xs.length > 60 || ys.length > 400) continue;
    out.push({ x0: xs[0]!, x1: xs[xs.length - 1]!, y0: ys[0]!, y1: ys[ys.length - 1]!, xs, ys, rules: g });
  }
  return out.sort((a, b) => a.y0 - b.y0);
}

interface Slot {
  cols: number;
  rows: number;
  items: Piece[];
}
/** The boxes of a grid; two boxes with no line between them are one merged cell. */
export function gridCells(g: Grid, items: Piece[]): (Slot | null)[][] {
  const R = g.ys.length - 1;
  const C = g.xs.length - 1;
  const covered = (dir: 'h' | 'v', at: number, a: number, b: number) => {
    let sum = 0;
    for (const r of g.rules) if (r.dir === dir && Math.abs(r.at - at) <= TOL) sum += Math.max(0, Math.min(b, r.b) - Math.max(a, r.a));
    return sum > (b - a) * 0.55;
  };
  const right = Array.from({ length: R }, (_, y) => Array.from({ length: C }, (_, x) => covered('v', g.xs[x + 1]!, g.ys[y]!, g.ys[y + 1]!)));
  const below = Array.from({ length: R }, (_, y) => Array.from({ length: C }, (_, x) => covered('h', g.ys[y + 1]!, g.xs[x]!, g.xs[x + 1]!)));
  const cells: (Slot | null)[][] = Array.from({ length: R }, () => Array<Slot | null>(C).fill(null));
  const taken = Array.from({ length: R }, () => Array<boolean>(C).fill(false));
  for (let y = 0; y < R; y++)
    for (let x = 0; x < C; x++) {
      if (taken[y]![x]) continue;
      let cols = 1;
      while (x + cols < C && !right[y]![x + cols - 1] && !taken[y]![x + cols]) cols++;
      let rows = 1;
      while (y + rows < R && Array.from({ length: cols }, (_, i) => i).every((i) => !below[y + rows - 1]![x + i] && !taken[y + rows]![x + i])) rows++;
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) taken[y + j]![x + i] = true;
      cells[y]![x] = { cols, rows, items: [] };
    }
  const home = (px: number, py: number) => {
    for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) {
      const c = cells[y]![x];
      if (c && px >= g.xs[x]! - 1 && px < g.xs[x + c.cols]! && py >= g.ys[y]! - 1 && py < g.ys[y + c.rows]!) return c;
    }
    return null;
  };
  for (const t of items) home(t.x + Math.min(t.w, 8) / 2, t.y - t.size * 0.3)?.items.push(t);
  return cells;
}

/** Pieces of a line with a wide gap between them, as in a table without ruled lines. */
function chunks(l: Line): Piece[][] {
  const out: Piece[][] = [];
  let end = -Infinity;
  for (const t of l.raw) {
    if (t.x - end > Math.max(5, l.size * 0.9)) out.push([t]);
    else out[out.length - 1]!.push(t);
    end = Math.max(end, t.x + t.w);
  }
  // The sign of a list item stands apart from its text, but it is not a column.
  if (out.length > 1 && /^\s*([•●○▪■◦‣⁃–—\-*+➢✓❖§·\uF000-\uF0FF]|\(?\w{1,3}[.)])\s*$/.test(out[0]!.map((t) => t.text).join(''))) out.splice(0, 2, [...out[0]!, ...out[1]!]);
  return out;
}
/** Letters that touch, kept together (some PDFs place every letter by itself). */
function runsOf(l: Line): Piece[][] {
  const out: Piece[][] = [];
  let end = -Infinity;
  for (const t of l.raw) {
    if (!t.text.trim()) continue;
    if (t.x - end > l.size * 0.16) out.push([t]);
    else out[out.length - 1]!.push(t);
    end = Math.max(end, t.x + t.w);
  }
  return out;
}
const middle = (r: Piece[]) => (r[0]!.x + Math.max(...r.map((t) => t.x + t.w))) / 2;

/**
 * Tables set only with spaces: three lines or more in a row whose words leave the same clear strips. Returns the
 * lines of each table with the places where its columns end.
 */
export function openTables(lines: Line[]): { from: number; to: number; edges: number[] }[] {
  const out: { from: number; to: number; edges: number[] }[] = [];
  const split = lines.map((l) => chunks(l).length > 1);
  for (let i = 0; i < lines.length; i++) {
    if (!split[i]) continue;
    let j = i;
    while (j + 1 < lines.length && split[j + 1] && lines[j + 1]!.y - lines[j]!.y < lines[j]!.size * 3.2) j++;
    const run = lines.slice(i, j + 1);
    if (run.length >= 3) {
      const x0 = Math.min(...run.map((l) => l.x));
      const x1 = Math.max(...run.map((l) => l.r));
      const cover = new Uint16Array(Math.ceil(x1 - x0) + 2);
      for (const l of run) for (const t of l.raw) if (t.text.trim()) for (let x = Math.floor(t.x - x0); x <= Math.min(cover.length - 1, Math.ceil(t.x + t.w - x0) - 1); x++) if (x >= 0) cover[x]!++;
      const few = run.length * 0.08;
      const edges: number[] = [];
      for (let x = 0; x < cover.length; ) {
        if (cover[x]! > few) {
          x++;
          continue;
        }
        const s = x;
        while (x < cover.length && cover[x]! <= few) x++;
        // Over many lines even a narrow strip is no accident.
        if (s > 2 && x < cover.length - 2 && x - s >= (run.length >= 8 ? 2 : 3)) edges.push(x0 + (s + x) / 2);
      }
      // Most lines must fill most columns: otherwise it is text that happens to have gaps.
      const full = run.reduce((a, l) => a + new Set(runsOf(l).map((r) => edges.filter((e) => e < middle(r)).length)).size, 0) / run.length;
      if (edges.length && full >= Math.min(edges.length + 1, 2 + (edges.length - 1) * 0.5)) out.push({ from: i, to: j, edges });
    }
    i = j;
  }
  return out;
}

/** Splits a page in two when a clear strip runs down its middle. */
function columns(items: Piece[], w: number): Piece[][] {
  const real = items.filter((t) => t.text.trim());
  if (real.length < 30) return [items];
  let best = { x: 0, hits: Infinity };
  for (let x = w * 0.36; x < w * 0.64; x += 3) {
    const hits = real.filter((t) => t.x < x + 5 && t.x + t.w > x - 5).length;
    if (hits < best.hits) best = { x, hits };
  }
  const left = real.filter((t) => t.x + t.w <= best.x + 5);
  const right = real.filter((t) => t.x >= best.x - 5);
  if (best.hits > real.length * 0.06 || left.length < real.length * 0.25 || right.length < real.length * 0.25) return [items];
  // Both sides must run side by side for most of their height, and be full lines rather than a label and a value.
  const span = (l: Piece[]) => [Math.min(...l.map((t) => t.y)), Math.max(...l.map((t) => t.y))] as const;
  const [a0, a1] = span(left);
  const [b0, b1] = span(right);
  const shared = Math.min(a1, b1) - Math.max(a0, b0);
  if (shared < 0.5 * Math.max(a1 - a0, b1 - b0)) return [items];
  const wide = (l: Piece[]) => {
    const lines = toLines(l);
    return lines.filter((q) => q.r - q.x > w * 0.26).length / Math.max(1, lines.length);
  };
  if (wide(left) < 0.5 || wide(right) < 0.5) return [items];
  const across = real.filter((t) => !left.includes(t) && !right.includes(t));
  const top = Math.max(a0, b0);
  return [across.filter((t) => t.y < top + 4), left, right, across.filter((t) => t.y >= top + 4)].filter((l) => l.length);
}

const BULLET = /^\s*([•●○▪■◦‣⁃–—\-*+➢✓❖§·]|[\uF0B7\uF0A7\uF0D8\uF0FC\uF076])\s+/;
const NUMBER = /^\s*(\(?\d{1,3}[.)]|\(?[a-zđ][.)]|[ivx]{1,4}[.)])\s+/;

interface Para {
  kind: 'p' | 'h1' | 'h2' | 'h3' | 'li';
  align: '' | 'center' | 'right' | 'justify';
  first: number;
  left: number;
  parts: Piece[];
  /** Last line reaches the right edge and does not end a sentence: it may go on over the page. */
  open: boolean;
  size: number;
  y: number;
}

function toParas(lines: Line[], x0: number, x1: number, body: number): Para[] {
  const out: Para[] = [];
  const width = x1 - x0;
  // The usual step between two lines of one paragraph.
  const steps = lines.slice(1).map((l, i) => (l.y - lines[i]!.y) / l.size).filter((s) => s > 0.8 && s < 2.6).sort((a, b) => a - b);
  const usual = steps[Math.floor(steps.length * 0.3)] ?? 1.3;
  let cur: { lines: Line[]; li: boolean } | null = null;
  const flush = () => {
    if (!cur) return;
    const ls = cur.lines;
    const parts: Piece[] = [];
    ls.forEach((l, i) => {
      l.parts.forEach((p, j) => {
        let text = p.text;
        if (i && !j) {
          const last = parts[parts.length - 1]!;
          if (!/\s$/.test(last.text) && !/^\s/.test(text)) text = ` ${text}`;
        }
        const last = parts[parts.length - 1];
        if (last && last.bold === p.bold && last.italic === p.italic && Math.abs(last.size - p.size) < 0.6) last.text += text;
        else parts.push({ ...p, text });
      });
    });
    const size = ls[0]!.size;
    const bold = ls.every((l) => l.parts.every((p) => p.bold || !p.text.trim()));
    const len = ls.reduce((a, l) => a + words(l).length, 0);
    const mid = ls.every((l) => Math.abs((l.x + l.r) / 2 - (x0 + x1) / 2) < width * 0.025 + 2 && l.r - l.x < width * 0.92);
    const right = !mid && ls.every((l) => x1 - l.r < 4 && l.x - x0 > width * 0.3);
    const full = ls.length > 1 && ls.slice(0, -1).every((l) => x1 - l.r < Math.max(3, width * 0.012));
    const last = ls[ls.length - 1]!;
    const inner = ls.length > 1 ? Math.min(...ls.slice(1).map((l) => l.x)) : ls[0]!.x;
    out.push({
      // "1. Giới thiệu" in bold on a line of its own is a heading, not the first item of a list.
      kind: cur.li && !(NUMBER.test(words(ls[0]!)) && bold && ls.length < 3 && len < 140) ? 'li' : len < 160 && size > body * 1.45 ? 'h1' : len < 180 && size > body * 1.2 ? 'h2' : len < 140 && bold && ls.length < 3 && (size > body * 1.05 || /^\s*(\d+(\.\d+)*[.)]?|[a-zđIVX]+[.)]|Chương|CHƯƠNG|Phần|PHẦN|Bài|BÀI)\s/.test(words(ls[0]!))) ? 'h3' : 'p',
      align: mid ? 'center' : right ? 'right' : full ? 'justify' : '',
      first: ls.length > 1 ? Math.max(0, ls[0]!.x - inner) : 0,
      left: mid || right ? 0 : Math.max(0, inner - x0),
      parts,
      open: x1 - last.r < width * 0.06 && !/[.!?:;”"]\s*$/.test(words(last)),
      size,
      y: ls[0]!.y,
    });
    cur = null;
  };
  for (const l of lines) {
    const t = words(l);
    const li = BULLET.test(t) || NUMBER.test(t);
    const p = cur?.lines[cur.lines.length - 1];
    const joins =
      p &&
      !li &&
      Math.abs(l.size - p.size) < Math.max(0.8, p.size * 0.08) &&
      l.y - p.y < p.size * usual * 1.32 &&
      // The line above had room for the next word: the paragraph ended there.
      x1 - p.r < Math.max(width * 0.14, firstWord(l) + p.size * 0.3) &&
      !(l.x - p.x > p.size * 0.9 && !cur!.li && cur!.lines.length > 1) &&
      Boolean(p.parts[0]!.bold && p.parts.every((x) => x.bold)) === Boolean(l.parts[0]!.bold && l.parts.every((x) => x.bold));
    const centred = p && !li && Math.abs((l.x + l.r) / 2 - (p.x + p.r) / 2) < 2 && l.x - x0 > width * 0.08 && Math.abs(l.size - p.size) < 0.6 && l.y - p.y < p.size * usual * 1.25 && l.size > body * 1.15;
    if (joins || centred) cur!.lines.push(l);
    else {
      flush();
      cur = { lines: [l], li };
    }
  }
  flush();
  return out;
}
const firstWord = (l: Line) => {
  const t = words(l).trim();
  return ((l.r - l.x) * (t.split(/\s/)[0]!.length + 1)) / Math.max(1, t.length);
};

/** What sits at the same place on most pages: running heads, page numbers. */
export function repeated(pages: PageContent[]): (p: PageContent, t: Line) => boolean {
  if (pages.length < 3) return () => false;
  const seen = new Map<string, number>();
  const key = (p: PageContent, l: Line) => `${Math.round(l.y / 4)}|${words(l).replace(/\d+/g, '#').trim()}`;
  const edge = (p: PageContent, l: Line) => l.y < p.h * 0.1 || l.y > p.h * 0.9;
  for (const p of pages) for (const k of new Set(toLines(p.items).filter((l) => edge(p, l)).map((l) => key(p, l)))) seen.set(k, (seen.get(k) ?? 0) + 1);
  return (p, l) => edge(p, l) && ((seen.get(key(p, l)) ?? 0) >= pages.length * 0.5 || /^\s*(-\s*)?\d{1,4}(\s*-)?(\s*\/\s*\d+)?\s*$/.test(words(l)));
}

const familyName = (f: string) => (/arial|helvet|liberation ?sans|arimo/i.test(f) ? 'Arial' : /calibri|carlito/i.test(f) ? 'Calibri' : /courier|consol|mono/i.test(f) ? 'Courier New' : /tahoma/i.test(f) ? 'Tahoma' : /segoe|roboto|inter|sans/i.test(f) ? 'Arial' : 'Times New Roman');

export function assemble(pages: PageContent[]) {
  const doc = document.implementation.createHTMLDocument('');
  const root = doc.createElement('div');
  const count = <T,>(vals: [T, number][]) => {
    const m = new Map<T, number>();
    for (const [v, n] of vals) m.set(v, (m.get(v) ?? 0) + n);
    return [...m].sort((a, b) => b[1] - a[1])[0]?.[0];
  };
  const every = pages.flatMap((p) => p.items);
  const body = count(every.map((t) => [Math.round(t.size * 2) / 2, t.text.length])) ?? 12;
  const font = familyName(count(every.map((t) => [t.font, t.text.length])) ?? '');
  const again = repeated(pages);

  const paint = (el: HTMLElement, parts: Piece[], base: number, plainBold = false) => {
    for (const [i, p] of parts.entries()) {
      let text = p.text;
      if (!i) text = text.replace(/^\s+/, '');
      if (i === parts.length - 1) text = text.replace(/\s+$/, '');
      if (!text) continue;
      let at: HTMLElement = el;
      if (p.bold && !plainBold) at = at.appendChild(doc.createElement('strong'));
      if (p.italic) at = at.appendChild(doc.createElement('em'));
      const size = Math.round(p.size * 2) / 2;
      if (Math.abs(size - base) >= 1) {
        at = at.appendChild(doc.createElement('span'));
        at.style.fontSize = `${size}pt`;
      }
      at.append(text);
    }
  };
  let list: HTMLElement | null = null;
  let hang: Para | null = null;
  let hangEl: HTMLElement | null = null;
  const addPara = (p: Para, box: HTMLElement, cell = false) => {
    if (p.kind === 'li' && !cell) {
      const t = p.parts.map((x) => x.text).join('');
      const bullet = BULLET.exec(t);
      const number = NUMBER.exec(t);
      const tag = bullet ? 'ul' : 'ol';
      const plain = number && /^\s*\d+[.)]/.test(t);
      if (bullet || plain) {
        const n = plain ? parseInt(/\d+/.exec(t)![0], 10) : 0;
        const goes = list && list.tagName.toLowerCase() === tag && list.parentElement === box && list === box.lastElementChild && (!plain || n === Number(list.dataset.next));
        if (!goes) {
          list = box.appendChild(doc.createElement(tag));
          if (plain && n !== 1) list.setAttribute('start', String(n));
        }
        if (plain) list!.dataset.next = String(n + 1);
        const li = list!.appendChild(doc.createElement('li'));
        let cut = (bullet ?? number)![0].length;
        const rest = p.parts.map((x) => {
          const k = Math.min(cut, x.text.length);
          cut -= k;
          return { ...x, text: x.text.slice(k) };
        }).filter((x) => x.text);
        paint(li, rest, body);
        hang = p;
        hangEl = li;
        return;
      }
    }
    const el = box.appendChild(doc.createElement(cell || p.kind === 'li' ? 'p' : p.kind));
    if (p.align && !(cell && p.align === 'justify')) el.style.textAlign = p.align;
    if (!cell && p.first > 8) el.style.textIndent = `${p.first.toFixed(1)}pt`;
    if (!cell && p.left > 14 && p.kind === 'p') el.style.marginLeft = `${p.left.toFixed(1)}pt`;
    paint(el, p.parts, p.kind[0] === 'h' && !cell ? Math.round(p.size * 2) / 2 : body, p.kind[0] === 'h' && !cell);
    if (p.kind[0] === 'h' && !cell) el.style.fontSize = `${Math.round(p.size * 2) / 2}pt`;
    hang = p;
    hangEl = el;
  };

  let fresh = false; // nothing of this page has been written yet
  /** A table that goes on over the page is one table; a row cut in the middle is one row. */
  const addTable = (table: HTMLTableElement) => {
    const last = root.lastElementChild as HTMLTableElement | null;
    const cols = (t: HTMLTableElement) => (t.dataset.cols ?? '').split(',').map(Number);
    const a = last?.tagName === 'TABLE' ? cols(last) : [];
    const b = cols(table);
    const same = a.length === b.length && last?.dataset.open === table.dataset.open && a.every((w, i) => Math.abs(w - b[i]!) < (table.dataset.open ? 14 : 4));
    if (fresh && same && last) {
      const rows = [...table.rows];
      const head = last.rows[0];
      // A title row repeated on the new page is not a row of its own.
      if (rows[0] && head && rows.length > 1 && rows[0].textContent === head.textContent) rows.shift();
      const end = last.rows[last.rows.length - 1]!;
      const cut = rows[0];
      if (cut && !table.dataset.open && cut.cells.length === end.cells.length && !cut.cells[0]!.textContent?.trim() && cut.textContent?.trim()) {
        [...cut.cells].forEach((c, i) => {
          const to = end.cells[i]!;
          const p = to.lastElementChild;
          const q = c.firstElementChild;
          if (p && q) p.append(' ', ...q.childNodes);
          to.append(...[...c.children].filter((x) => x.childNodes.length));
        });
        rows.shift();
      }
      last.tBodies[0]!.append(...rows);
    } else root.appendChild(table);
    hang = null;
    list = null;
  };

  let margins: [number, number, number, number] = [Infinity, Infinity, Infinity, Infinity];
  pages.forEach((page, n) => {
    const grids = findGrids(page.rules).filter((g) => page.items.some((t) => t.x >= g.x0 && t.x < g.x1 && t.y > g.y0 && t.y <= g.y1 + 2));
    const inGrid = (t: Piece) => grids.some((g) => t.x + 1 >= g.x0 && t.x < g.x1 && t.y > g.y0 && t.y <= g.y1 + 1);
    const gone = new Set(toLines(page.items).filter((l) => again(page, l)).flatMap((l) => page.items.filter((t) => Math.abs(t.y - l.y) < 1)));
    const free = page.items.filter((t) => !inGrid(t) && !gone.has(t));
    const used = page.items.filter((t) => t.text.trim() && !gone.has(t));
    const L = Math.min(...used.map((t) => t.x), ...grids.map((g) => g.x0));
    const R = Math.max(...used.map((t) => t.x + t.w), ...grids.map((g) => g.x1));
    if (used.length) margins = [Math.min(margins[0], Math.min(...used.map((t) => t.y - t.size))), Math.min(margins[1], page.w - R), Math.min(margins[2], page.h - Math.max(...used.map((t) => t.y + t.size * 0.3))), Math.min(margins[3], L)];

    const before = root.childNodes.length;
    const carried = hang;
    const blocks: { y: number; add: () => void }[] = [];
    let order = 0;
    for (const col of columns(free, page.w)) {
      const lines = toLines(col);
      const x0 = Math.min(...lines.map((l) => l.x));
      // One short column (a signature, a date) is measured against the page, not against itself.
      const x1 = lines.length > 4 ? Math.max(...lines.map((l) => l.r)) : R;
      const start = order++;
      let done = 0;
      const text = (part: Line[]) => {
        for (const p of toParas(part, col.length === free.length ? L : x0, x1, body)) blocks.push({ y: start * 1e5 + p.y, add: () => addPara(p, root) });
      };
      for (const t of openTables(lines)) {
        text(lines.slice(done, t.from));
        done = t.to + 1;
        const rows = lines.slice(t.from, done);
        const left = Math.min(...rows.map((l) => l.x));
        const right = Math.max(...rows.map((l) => l.r));
        const at = [left, ...t.edges, right];
        blocks.push({
          y: start * 1e5 + rows[0]!.y,
          add: () => {
            const table = doc.createElement('table');
            table.dataset.open = '1';
            table.dataset.cols = at.slice(1).map((x, i) => Math.max(8, x - at[i]!).toFixed(1)).join(',');
            // A column whose words end at the same place is set to the right.
            const toRight = at.slice(1).map((_x, c) => {
              const ends = rows.map((l) => runsOf(l).filter((r) => t.edges.filter((e) => e < middle(r)).length === c).flat()).filter((r) => r.length).map((r) => [r[0]!.x, Math.max(...r.map((p) => p.x + p.w))] as const);
              const spread = (k: 0 | 1) => {
                const v = ends.map((e) => e[k]).sort((p, q) => p - q);
                return v.length ? v[Math.floor(v.length * 0.9)]! - v[Math.floor(v.length * 0.1)]! : 0;
              };
              return spread(1) + 1 < spread(0);
            });
            for (const l of rows) {
              const tr = table.insertRow();
              for (let c = 0; c + 1 < at.length; c++) {
                const td = tr.insertCell();
                const own = runsOf(l).filter((r) => t.edges.filter((e) => e < middle(r)).length === c).flat();
                if (!own.length) continue;
                const line = toLines(own)[0]!;
                paint(td, line.parts, body);
                if (toRight[c]) td.style.textAlign = 'right';
              }
            }
            addTable(table);
          },
        });
      }
      text(lines.slice(done));
    }
    for (const g of grids) {
      blocks.push({
        y: g.y0,
        add: () => {
          const cells = gridCells(g, page.items);
          const table = doc.createElement('table');
          table.dataset.cols = g.xs.slice(1).map((x, i) => (x - g.xs[i]!).toFixed(1)).join(',');
          cells.forEach((row) => {
            const tr = table.insertRow();
            row.forEach((c, x) => {
              if (!c) return;
              const td = tr.insertCell();
              if (c.cols > 1) td.colSpan = c.cols;
              if (c.rows > 1) td.rowSpan = c.rows;
              const lines = toLines(c.items);
              for (const p of toParas(lines, g.xs[x]! + 4, g.xs[x + c.cols]! - 4, body)) addPara(p, td, true);
            });
          });
          addTable(table);
        },
      });
    }
    for (const pic of page.pics) {
      blocks.push({
        y: pic.y + pic.h * 0.02,
        add: () => {
          const p = root.appendChild(doc.createElement('p'));
          const img = p.appendChild(doc.createElement('img'));
          img.setAttribute('src', pic.src);
          img.setAttribute('width', String(Math.round(pic.w / 0.75)));
          if (Math.abs(pic.x + pic.w / 2 - page.w / 2) < page.w * 0.08) p.style.textAlign = 'center';
          hang = null;
        },
      });
    }
    blocks.sort((a, b) => a.y - b.y);
    fresh = n > 0;
    for (const b of blocks) {
      b.add();
      fresh = false;
    }

    // A sentence cut by the page break is joined again; a page that ended early starts a new one.
    const first = root.childNodes[before] as HTMLElement | undefined;
    if (n && first) {
      if (carried?.open && carried.kind !== 'li' && first.tagName === 'P' && first.previousElementSibling?.tagName === 'P' && /^\s*[a-zà-ỹđ(]/.test(first.textContent ?? '')) {
        const prev = first.previousElementSibling as HTMLElement;
        prev.append(' ', ...first.childNodes);
        if (hangEl === first) hangEl = prev;
        first.remove();
      } else {
        const last = pages[n - 1]!;
        const low = Math.max(0, ...last.items.filter((t) => t.text.trim() && t.y < last.h * 0.9).map((t) => t.y));
        if (low < last.h * 0.72 && /^(P|H[1-6])$/.test(first.tagName)) first.style.breakBefore = 'page';
      }
    }
  });
  void hangEl;
  const p0 = pages[0]!;
  const m = margins.map((v, i) => Math.round(Math.min(110, Math.max(28, Number.isFinite(v) ? v : [56, 56, 56, 85][i]!)))) as [number, number, number, number];
  return { root, size: body, font, page: { w: p0.w, h: p0.h, margin: m } };
}
