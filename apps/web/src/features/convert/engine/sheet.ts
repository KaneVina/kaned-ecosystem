import { strToU8, zipSync, type Zippable } from 'fflate';
import { extOf, stemOf } from '../formats';
import { all, attr, one, Package, relId } from './ooxml';
import { ConvertError } from './types';

/*
 * Tables: Excel (.xlsx), OpenDocument (.ods), CSV / TSV and JSON in; Excel, CSV, JSON and HTML out. Values are read as
 * Excel shows them (dates, percents, thousands), and kept as numbers where the result can hold numbers.
 */

export interface Cell {
  /** The value itself. */
  v: string | number | boolean | null;
  /** How it looks, when that differs from the value. */
  t?: string;
  bold?: boolean;
  /** Merged over this many columns and rows. */
  cols?: number;
  rows?: number;
  /** Covered by a merged cell. */
  under?: boolean;
}
export interface Table {
  name: string;
  rows: Cell[][];
  /** Column widths in characters. */
  widths: number[];
}

export const shown = (c: Cell | undefined): string => (!c || c.v === null ? '' : (c.t ?? (typeof c.v === 'boolean' ? (c.v ? 'TRUE' : 'FALSE') : String(c.v))));

/* ── text with an unknown encoding ─────────────────────────────────── */

/** UTF-8, UTF-16, or the old Vietnamese Windows code page. */
export function decodeText(raw: Uint8Array): string {
  if (raw[0] === 0xff && raw[1] === 0xfe) return new TextDecoder('utf-16le').decode(raw);
  if (raw[0] === 0xfe && raw[1] === 0xff) return new TextDecoder('utf-16be').decode(raw);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(raw);
  } catch {
    return new TextDecoder('windows-1258').decode(raw).normalize('NFC');
  }
}

/* ── CSV ───────────────────────────────────────────────────────────── */

export function parseCsv(text: string, sep?: string): string[][] {
  const s = text.replace(/^\ufeff/, '');
  const hint = /^sep=(.)\r?\n/i.exec(s);
  const body = hint ? s.slice(hint[0].length) : s;
  const d = hint?.[1] ?? sep ?? guessSeparator(body);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < body.length; i++) {
    const c = body[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (body[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      quoted = true;
      cell = '';
    } else if (c === d) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && body[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  while (rows.length && rows[rows.length - 1]!.every((x) => !x)) rows.pop();
  return rows;
}
/** The separator that splits the first lines into the same number of columns most often. */
function guessSeparator(text: string): string {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 20);
  let best = ',';
  let score = 0;
  for (const d of [',', ';', '\t', '|']) {
    const counts = lines.map((l) => l.replace(/"(?:[^"]|"")*"/g, '').split(d).length - 1);
    const min = Math.min(...counts);
    const same = counts.filter((n) => n === counts[0]).length / Math.max(1, counts.length);
    const s = min > 0 ? min * same + 1 : 0;
    if (s > score) {
      score = s;
      best = d;
    }
  }
  return best;
}
/** "001" and long codes stay text; "12.5" becomes a number. */
export function typed(s: string): Cell {
  const t = s.trim();
  if (/^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(t) && t.replace(/\D/g, '').length <= 15) return { v: Number(t), t };
  return { v: s === '' ? null : s };
}
export function writeCsv(t: Table, sep: string): string {
  const q = (s: string) => (s.includes(sep) || /["\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  // Numbers go in bare, without thousands marks. Excel set to Vietnamese splits columns at ";" and writes decimals
  // with a comma: 5.1 there would be read as the 5th of January.
  const text = (c: Cell) => {
    if (typeof c.v !== 'number' || (c.t && !/^-?[\d.,\s]+$/.test(c.t))) return shown(c);
    const n = c.t && Number(c.t) === c.v ? c.t : String(c.v);
    return sep === ';' ? n.replace('.', ',') : n;
  };
  // The mark at the front makes Excel read Vietnamese correctly.
  return `\ufeff${t.rows.map((r) => r.map((c) => q(text(c))).join(sep)).join('\r\n')}\r\n`;
}

/* ── JSON ──────────────────────────────────────────────────────────── */

const plain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
function flat(v: Record<string, unknown>, prefix = '', out: Record<string, Cell> = {}): Record<string, Cell> {
  for (const [k, x] of Object.entries(v)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (plain(x) && Object.keys(x).length) flat(x, key, out);
    else out[key] = { v: x === null || x === undefined ? null : typeof x === 'object' ? JSON.stringify(x) : (x as string | number | boolean) };
  }
  return out;
}
function jsonTable(name: string, v: unknown): Table {
  const list = Array.isArray(v) ? v : [v];
  if (list.length && list.every(Array.isArray)) return finish(name, (list as unknown[][]).map((r) => r.map((x) => ({ v: typeof x === 'object' && x !== null ? JSON.stringify(x) : (x as string) ?? null }))));
  const items = list.map((x) => (plain(x) ? flat(x) : { 'giá trị': { v: x as string } }));
  const keys = [...new Set(items.flatMap((i) => Object.keys(i)))];
  return finish(name, [keys.map((k) => ({ v: k, bold: true })), ...items.map((i) => keys.map((k) => i[k] ?? { v: null }))]);
}
export function parseJson(text: string, name: string): Table[] {
  let v: unknown;
  try {
    v = JSON.parse(text.replace(/^\ufeff/, ''));
  } catch {
    // One object to a line (JSON Lines).
    try {
      v = text.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l) as unknown);
    } catch {
      throw new ConvertError('Tệp JSON này bị lỗi cú pháp.');
    }
  }
  // {"lop": [...], "mon": [...]} is several tables.
  if (plain(v)) {
    const lists = Object.entries(v).filter(([, x]) => Array.isArray(x) && x.some(plain));
    if (lists.length && lists.length === Object.keys(v).length) return lists.map(([k, x]) => jsonTable(k, x));
    if (lists.length === 1) return [jsonTable(lists[0]![0], lists[0]![1])];
  }
  return [jsonTable(name, v)];
}
/** Rows under the first row's names, numbers as numbers. */
export function toObjects(t: Table): Record<string, unknown>[] {
  const head = t.rows.findIndex((r) => r.some((c) => shown(c)));
  if (head < 0) return [];
  const used = new Set<string>();
  const keys = t.rows[head]!.map((c, i) => {
    let k = shown(c).trim() || `cot_${i + 1}`;
    for (let n = 2; used.has(k); n++) k = `${shown(c).trim() || `cot_${i + 1}`}_${n}`;
    used.add(k);
    return k;
  });
  return t.rows.slice(head + 1).filter((r) => r.some((c) => shown(c))).map((r) => Object.fromEntries(keys.map((k, i) => {
    const c = r[i];
    return [k, !c || c.v === null ? null : typeof c.v === 'number' && c.t && !/^-?[\d.,\s]+$/.test(c.t) ? c.t : c.v];
  })));
}

/* ── Excel ─────────────────────────────────────────────────────────── */

const BUILT_IN: Record<number, string> = { 9: '0%', 10: '0.00%', 3: '#,##0', 4: '#,##0.00', 1: '0', 2: '0.00', 14: 'dd/mm/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'dd/mm/yyyy h:mm', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss' };

/** A number the way its Excel format shows it (dates, times, percents, thousands, decimals). */
export function formatNumber(v: number, format: string | undefined, from1904 = false): string {
  const general = () => String(Number(v.toPrecision(12)));
  if (!format || /^general$/i.test(format)) return general();
  const parts = format.split(';');
  const f = (v < 0 && parts[1] ? parts[1] : v === 0 && parts[2] ? parts[2] : parts[0]!).replace(/\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, '');
  const bare = f.replace(/"[^"]*"|\\./g, '');
  if (/[ymdhs]/i.test(bare) && !/[0#]\s*%?$/.test(bare.replace(/[ymdhs:/\-., ]/gi, ''))) {
    if (v < 0) return general();
    const days = Math.floor(v + 1e-9);
    const secs = Math.round((v - days) * 86400);
    const d = new Date(Date.UTC(from1904 ? 1904 : 1899, from1904 ? 0 : 11, (from1904 ? 1 : 30) + days, 0, 0, secs));
    const two = (n: number) => String(n).padStart(2, '0');
    const pm = /AM\/PM|A\/P/i.test(f);
    const H = d.getUTCHours();
    let hour = false;
    return f
      .replace(/"([^"]*)"|\\(.)|\[h+\]|AM\/PM|A\/P|y+|m+|d+|h+|s+(\.0+)?|_.|\*./gi, (m, lit?: string, one?: string) => {
        if (lit !== undefined) return lit;
        if (one !== undefined) return one;
        const c = m[0]!.toLowerCase();
        if (m === '[h]' || m === '[hh]') return String(Math.floor(v * 24 + 1e-9));
        if (/^a/i.test(m)) return H < 12 ? 'AM' : 'PM';
        if (c === 'y') return m.length <= 2 ? two(d.getUTCFullYear() % 100) : String(d.getUTCFullYear());
        if (c === 'd') return m.length === 1 ? String(d.getUTCDate()) : m.length === 2 ? two(d.getUTCDate()) : ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][d.getUTCDay()]!;
        if (c === 'h') {
          hour = true;
          const h = pm ? H % 12 || 12 : H;
          return m.length === 1 ? String(h) : two(h);
        }
        if (c === 's') return two(d.getUTCSeconds());
        if (c === 'm') {
          if (hour || /^m+:s/i.test(f.slice(f.indexOf(m)))) {
            hour = false;
            return m.length === 1 ? String(d.getUTCMinutes()) : two(d.getUTCMinutes());
          }
          return m.length === 1 ? String(d.getUTCMonth() + 1) : m.length === 2 ? two(d.getUTCMonth() + 1) : `Th${d.getUTCMonth() + 1}`;
        }
        return '';
      })
      .trim();
  }
  if (/[0#?]/.test(bare)) {
    const pct = bare.includes('%');
    const num = /[0#?][0#?,.]*/.exec(bare)![0];
    const dec = (num.split('.')[1] ?? '').replace(/[^0#?]/g, '').length;
    const min = (num.split('.')[1] ?? '').replace(/[^0]/g, '').length;
    const lead = (num.split('.')[0] ?? '').replace(/[^0]/g, '').length;
    if (/e[+-]/i.test(bare)) return general();
    let abs = Math.abs(v) * (pct ? 100 : 1);
    if (/,(\.|$)/.test(num)) abs /= 1000;
    let s = abs.toLocaleString('en-US', { useGrouping: /,[0#?]/.test(num), minimumFractionDigits: min, maximumFractionDigits: dec });
    if (lead > 1) s = s.replace(/^\d+/, (x) => x.padStart(lead, '0'));
    const text = f.replace(/_.|\*./g, '').replace(/"([^"]*)"|\\(.)|[0#?][0#?,.]*/g, (_m, lit?: string, one?: string) => lit ?? one ?? s);
    return (v < 0 && !parts[1] ? '-' : '') + text.trim();
  }
  return f === '@' ? general() : general();
}

const colOf = (ref: string) => [...(/^[A-Z]+/i.exec(ref)?.[0] ?? 'A').toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const colName = (i: number): string => (i >= 26 ? colName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

/** Trims empty edges and gives every row the same length. */
function finish(name: string, rows: Cell[][], widths: number[] = []): Table {
  while (rows.length && !(rows[rows.length - 1] ?? []).some((c) => c && (c.v !== null || c.under))) rows.pop();
  let cols = 0;
  for (const r of rows) for (let i = r.length - 1; i >= cols; i--) if (r[i] && (r[i]!.v !== null || r[i]!.under || r[i]!.cols)) { cols = i + 1; break; }
  const full = rows.map((r) => Array.from({ length: cols }, (_, i) => r?.[i] ?? { v: null }));
  const w = Array.from({ length: cols }, (_, i) => widths[i] ?? Math.min(48, Math.max(8, ...full.slice(0, 200).map((r) => (r[i]!.cols ? 0 : Math.max(...shown(r[i]).split('\n').map((l) => l.length)) + 2)))));
  return { name, rows: full, widths: w };
}

const MAX_CELLS = 2_000_000;

async function readXlsx(file: File): Promise<Table[]> {
  const p = await Package.open(file, 'Excel (.xlsx)');
  const top = [...p.links('').values()].find((l) => l.type === 'officeDocument')?.to ?? 'xl/workbook.xml';
  const book = p.xml(top);
  if (!book) throw new ConvertError('Tệp bị hỏng hoặc không phải Excel (.xlsx).');
  const links = p.links(top);
  const part = (type: string) => p.xml([...links.values()].find((l) => l.type === type)?.to ?? '');
  const text = (si: Element) => all(si, 't').filter((t) => (t.parentNode as Element).localName !== 'rPh').map((t) => t.textContent ?? '').join('');
  const strings = all(part('sharedStrings'), 'si').map(text);
  const styles = part('styles');
  const formats = new Map(all(styles, 'numFmt').map((n) => [Number(attr(n, 'numFmtId')), attr(n, 'formatCode') ?? '']));
  const fonts = all(one(styles, 'fonts'), 'font').map((f) => Boolean(one(f, 'b')) && attr(one(f, 'b'), 'val') !== '0');
  const xfs = all(one(styles, 'cellXfs'), 'xf').map((x) => {
    const id = Number(attr(x, 'numFmtId') ?? 0);
    return { format: formats.get(id) ?? BUILT_IN[id], bold: fonts[Number(attr(x, 'fontId') ?? 0)] ?? false };
  });
  const y1904 = /^(1|true)$/.test(attr(one(book, 'workbookPr'), 'date1904') ?? '');
  const out: Table[] = [];
  let cells = 0;
  for (const s of all(one(book, 'sheets'), 'sheet')) {
    if (/hidden/i.test(attr(s, 'state') ?? '')) continue;
    const link = links.get(relId(s) ?? '');
    const doc = link && /worksheet/.test(link.type) ? p.xml(link.to) : null;
    if (!doc) continue;
    const rows: Cell[][] = [];
    let y = -1;
    for (const r of all(one(doc, 'sheetData'), 'row')) {
      y = attr(r, 'r') ? Number(attr(r, 'r')) - 1 : y + 1;
      const row: Cell[] = (rows[y] = []);
      let x = -1;
      for (const c of r.children) {
        x = attr(c, 'r') ? colOf(attr(c, 'r')!) : x + 1;
        if (++cells > MAX_CELLS) throw new ConvertError('Bảng tính này quá lớn để đổi trong trình duyệt.');
        const kind = attr(c, 't') ?? 'n';
        const raw = one(c, 'v')?.textContent ?? '';
        const st = xfs[Number(attr(c, 's') ?? 0)];
        let cell: Cell;
        if (kind === 's') cell = { v: strings[Number(raw)] ?? '' };
        else if (kind === 'inlineStr') cell = { v: text(one(c, 'is') ?? c) };
        else if (kind === 'str' || kind === 'e' || kind === 'd') cell = { v: raw };
        else if (kind === 'b') cell = { v: raw === '1' };
        else if (raw === '') cell = { v: null };
        else {
          const n = Number(raw);
          cell = { v: n };
          const t = formatNumber(n, st?.format, y1904);
          if (t !== String(n)) cell.t = t;
        }
        if (cell.v === '') cell.v = null;
        if (st?.bold) cell.bold = true;
        row[x] = cell;
      }
    }
    for (let i = 0; i < rows.length; i++) rows[i] ??= [];
    for (const m of all(doc, 'mergeCell')) {
      const [a, b] = (attr(m, 'ref') ?? '').split(':');
      if (!a || !b) continue;
      const [x0, y0, x1, y1] = [colOf(a), Number(/\d+/.exec(a)![0]) - 1, colOf(b), Number(/\d+/.exec(b)![0]) - 1];
      if (!rows[y0]?.[x0] || (x1 - x0 + 1) * (y1 - y0 + 1) > 5000) continue;
      rows[y0]![x0]!.cols = x1 - x0 + 1;
      rows[y0]![x0]!.rows = y1 - y0 + 1;
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) if (j !== y0 || i !== x0) (rows[j] ??= [])[i] = { v: null, under: true };
    }
    const widths: number[] = [];
    for (const c of all(one(doc, 'cols'), 'col')) for (let i = Number(attr(c, 'min')) - 1; i < Math.min(Number(attr(c, 'max')), 200); i++) widths[i] = Math.min(80, Math.max(3, Number(attr(c, 'width')) || 9));
    out.push(finish(attr(s, 'name') ?? `Trang ${out.length + 1}`, rows, widths));
  }
  return out;
}

async function readOds(file: File): Promise<Table[]> {
  const p = await Package.open(file, 'bảng tính .ods');
  const doc = p.xml('content.xml');
  if (!doc) throw new ConvertError('Tệp bị hỏng hoặc không phải bảng tính .ods.');
  return all(one(doc, 'spreadsheet'), 'table').map((t, k) => {
    const rows: Cell[][] = [];
    for (const r of all(t, 'table-row')) {
      const row: Cell[] = [];
      for (const c of r.children) {
        if (!/^(covered-)?table-cell$/.test(c.localName)) continue;
        const kind = attr(c, 'value-type');
        const say = all(c, 'p').map((x) => x.textContent ?? '').join('\n');
        const cell: Cell = c.localName.startsWith('covered') ? { v: null, under: true } : kind && /^(float|currency|percentage)$/.test(kind) ? { v: Number(attr(c, 'value')), t: say } : { v: say || null };
        const cs = Number(attr(c, 'number-columns-spanned') ?? 1);
        const rs = Number(attr(c, 'number-rows-spanned') ?? 1);
        if (cs > 1 || rs > 1) Object.assign(cell, { cols: cs, rows: rs });
        const n = Math.min(Number(attr(c, 'number-columns-repeated') ?? 1), cell.v === null ? 256 : 4096);
        for (let i = 0; i < n; i++) row.push({ ...cell });
      }
      const n = Number(attr(r, 'number-rows-repeated') ?? 1);
      const some = row.some((c) => c.v !== null);
      for (let i = 0; i < Math.min(n, some ? 5000 : 100); i++) rows.push(row.map((c) => ({ ...c })));
    }
    return finish(attr(t, 'name') ?? `Trang ${k + 1}`, rows);
  });
}

export async function readTables(file: File): Promise<Table[]> {
  const ext = extOf(file.name);
  let out: Table[];
  if (ext === 'ods') out = await readOds(file);
  else if (ext === 'csv' || ext === 'tsv') out = [finish(stemOf(file.name), parseCsv(decodeText(new Uint8Array(await file.arrayBuffer())), ext === 'tsv' ? '\t' : undefined).map((r) => r.map(typed)))];
  else if (ext === 'json') out = parseJson(decodeText(new Uint8Array(await file.arrayBuffer())), stemOf(file.name));
  else out = await readXlsx(file);
  out = out.filter((t) => t.rows.length);
  if (!out.length) throw new ConvertError('Bảng tính này không có dữ liệu.');
  return out;
}

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** An Excel file: the first row bold and kept in view, columns as wide as their text. */
export function writeXlsx(tables: Table[]): Uint8Array {
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const used = new Set<string>();
  const names = tables.map((t, i) => {
    const base = t.name.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 28) || `Trang ${i + 1}`;
    let n = base;
    for (let k = 2; used.has(n.toLowerCase()); k++) n = `${base} ${k}`;
    used.add(n.toLowerCase());
    return n;
  });
  const files: Zippable = {
    '[Content_Types].xml': strToU8(`${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${tables.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`),
    '_rels/.rels': strToU8(`${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`${XML}<workbook xmlns="${M}" xmlns:r="${R}"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${tables.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rIdS" Type="${R}/styles" Target="styles.xml"/></Relationships>`),
    'xl/styles.xml': strToU8(`${XML}<styleSheet xmlns="${M}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAF0FF"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`),
  };
  tables.forEach((t, k) => {
    const merges: string[] = [];
    const rows = t.rows.map((r, y) => {
      const cells = r.map((c, x) => {
        const ref = `${colName(x)}${y + 1}`;
        if (c.cols || c.rows) merges.push(`<mergeCell ref="${ref}:${colName(x + (c.cols ?? 1) - 1)}${y + (c.rows ?? 1)}"/>`);
        const s = y === 0 ? ' s="1"' : c.bold ? ' s="2"' : '';
        if (c.v === null) return y === 0 ? `<c r="${ref}"${s}/>` : '';
        // A number shown as a date or a percent stays as it is shown; a bare number stays a number.
        if (typeof c.v === 'number' && Number.isFinite(c.v) && (!c.t || /^-?[\d.,\s]+$/.test(c.t))) return `<c r="${ref}"${s}><v>${c.v}</v></c>`;
        if (typeof c.v === 'boolean') return `<c r="${ref}"${s} t="b"><v>${c.v ? 1 : 0}</v></c>`;
        return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(shown(c).slice(0, 32767))}</t></is></c>`;
      });
      return `<row r="${y + 1}">${cells.join('')}</row>`;
    });
    files[`xl/worksheets/sheet${k + 1}.xml`] = strToU8(
      `${XML}<worksheet xmlns="${M}"><sheetViews><sheetView workbookViewId="0"${k ? '' : ' tabSelected="1"'}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${t.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w.toFixed(1)}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.join('')}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : ''}</worksheet>`,
    );
  });
  return zipSync(files);
}

/** The tables as HTML, one heading each when there are several. */
export function tablesToHtml(tables: Table[], doc: Document): HTMLElement {
  const root = doc.createElement('div');
  tables.forEach((t) => {
    if (tables.length > 1) root.appendChild(doc.createElement('h2')).textContent = t.name;
    const table = root.appendChild(doc.createElement('table'));
    table.dataset.cols = t.widths.map((w) => w.toFixed(1)).join(',');
    // A first row merged downwards cannot sit in a head of its own (it would be cut there).
    const titled = t.rows.length > 1;
    const head = titled && !t.rows[0]!.some((c) => (c.rows ?? 1) > 1) ? table.createTHead() : null;
    const body = table.createTBody();
    t.rows.forEach((r, y) => {
      const tr = (y === 0 && head ? head : body).insertRow();
      for (const c of r) {
        if (c.under) continue;
        const td = tr.appendChild(doc.createElement(y === 0 && titled ? 'th' : 'td'));
        if (c.cols && c.cols > 1) td.colSpan = c.cols;
        if (c.rows && c.rows > 1) td.rowSpan = c.rows;
        if (typeof c.v === 'number' && y) td.style.textAlign = 'right';
        if (c.bold && y) td.style.fontWeight = 'bold';
        shown(c).split('\n').forEach((line, i) => {
          if (i) td.appendChild(doc.createElement('br'));
          td.append(line);
        });
      }
    });
  });
  return root;
}
