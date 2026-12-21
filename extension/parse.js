// Ghép các dòng chữ đã nhận dạng thành câu hỏi có cấu trúc.
const HEAD = /(?:choice\s*question|^\s*question|\|\s*question|^\s*câu(?:\s*hỏi)?)\s*[:#]?\s*(\d{1,4})\s*[:.]?\s*$/i;
const CHOOSE_RE = /^\(?choose(\d+|[lI|])answers?\)?\.?$/i; // so khi đã bỏ hết dấu cách
const CHOOSE = { exec: (t) => CHOOSE_RE.exec(t.replace(/\s+/g, '')), test: (t) => CHOOSE_RE.test(t.replace(/\s+/g, '')) };
const ANSWER = /^[ĐDÐBPđ]\s*[aáàạảâă]\s*p\s*[aáàạảâă]\s*n(?:\s*tham\s*kh\S{1,3})?\s*[:：;.]?\s*(.*)$/i;
// Logo, watermark, nhãn và chân trang của các mẫu đề trên FuExam
const NOISE = [
  /^(?:f[ug]?\s*)?e?\s*xam(?:\s*fe)?$/i, /^fu\s*e?xam\w*$/i, /^multiple\s*choices?$/i, /^eos[\s-]*v?\d?$/i, /^eos\s*loader(?:\s*\|\s*\d.*)?$/i,
  /^h?\s*[aΛ∧]\s*wk?$/i, /^hawk$/i, /^pass\s+ib\b.*$/i,
];
const EXAM = /[A-Z]{2,4}\d{3}[a-z]?[_\s-]+(?:SP|SU|FA)\d{2}[A-Z0-9_\s-]*/;
const CONFUSE = { 8: 'B', 0: 'D', O: 'D', G: 'C', '€': 'C', '4': 'A' };
const CODEY = /[{};]\s*$|=>|<\/?[A-Za-z][^>]*>|^\s*(?:const|let|var|import|export|return|def|class|public|private|int|void|String|final|for|if|else)\b.*[=({;:]|^[\w.]+\(.*\)[;,]?$/;

// Chữ chỉ tiếng Việt mới có. Bộ đọc trả về hai bản: text (tiếng Anh, code) và vi (tiếng Việt).
const VIET = /[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/giu;
const vietIn = (s) => (s.match(VIET) || []).length;
/** Chọn bản tiếng Việt cho ảnh tiếng Việt, hoặc cho riêng dòng có chữ tiếng Việt trong đề tiếng Anh. */
export function pickText(boxes) {
  const body = boxes.filter((b) => b.vi && !ANSWER.test(b.text) && !CHOOSE.test(b.text) && !HEAD.test(b.text) && !NOISE.some((r) => r.test(b.text.trim())));
  const all = body.map((b) => b.vi).join(''), viet = vietIn(all) >= 3 && vietIn(all) / all.length > 0.03;
  return boxes.map((b) => (body.includes(b) && (viet || (vietIn(b.vi) > 1 && b.viScore > 0.93)) ? { ...b, text: b.vi, score: b.viScore } : b));
}

// Lỗi hay gặp: chữ I hoa bị đọc thành l thường (và ngược lại)
export function fixText(s) {
  s = s.normalize('NFC').replace(/[‘’`´]/g, "'").replace(/[“”]/g, '"').replace(/：/g, ':').replace(/，/g, ', ');
  s = s.replace(/(?<![\p{L}])([XVI]+)l+(?![\p{L}])/gu, (m, r) => r + 'I'.repeat(m.length - r.length)); // XVIIl -> XVIII
  if (vietIn(s)) return s.replace(/ -(?=\p{L})/gu, ' - ').replace(/\s+([,;?!])(?=\s|$)/g, '$1').replace(/ {2,}/g, ' ').trim();
  return s
    .replace(/([a-z])ltem/g, '$1Item').replace(/\bltem/g, 'Item')
    .replace(/([a-z])lnput/g, '$1Input').replace(/\blnput/g, 'Input')
    .replace(/([a-z])lmage/g, '$1Image').replace(/\blmage/g, 'Image')
    .replace(/([a-z])lndex/g, '$1Index').replace(/\blndex/g, 'Index')
    .replace(/([a-z])lcon\b/g, '$1Icon').replace(/([a-z])lnt\b/g, '$1Int')
    .replace(/([a-z])lnfo/g, '$1Info').replace(/([a-z])lnterval/g, '$1Interval')
    .replace(/\b(l)(nteger|nterface|nstance|nternet|nternal|nformation|nstall|nitial|dentif|mplement|mprov|ncreas|mport|solat|nherit|ndividual)/g, 'I$2')
    .replace(/\b(get|set|remove|merge)item\b/g, '$1Item').replace(/^_(?=[A-Z][a-z]* )/, '')
    .replace(/Byld\b/g, 'ById').replace(/\b(user|item|product|order|post|android|widget|key|element|student)ld\b/g, '$1Id')
    .replace(/\bAPIl\b/g, 'API').replace(/\b([A-Z]{0,3}[ABCDGPSU])l(s?)\b(?!>)/g, '$1I$2')
    .replace(/\blOS\b/g, 'iOS').replace(/\bl(n|f|t|s) (?=(?:the|a|an|this|is|it|you|which|React|Flutter|Dart)\b)/g, 'I$1 ')
    .replace(/\s+([,;?!])(?=\s|$)/g, '$1').replace(/ {2,}/g, ' ').trim();
}

// Chỗ trống luôn là 5 dấu gạch dưới
export function fixBlank(s) {
  return s.replace(/_{2,}(?:\s+_{2,})*/g, '_____').replace(/\s*(?:\.{4,}|…{2,})\s*/g, ' _____ ').replace(/_____ (?=["'”’).,;:?!]|$)/g, '_____').trimStart()
    .replace(/(^|[\s"'])(?:\.{2,}|…+)(?=\s|$|[.,?!"'])/g, '$1_____')
    .replace(/(^|\s)[([]\s+[)\]](?=\s|$|[.,?!])/g, '$1_____')
    .replace(/([^\s_"'(])_____/g, '$1 _____').replace(/_____([\p{L}0-9])/gu, '_____ $1');
}

const hOf = (b) => b.y1 - b.y0;
function toRows(boxes) {
  const rows = [];
  for (const b of [...boxes].sort((a, c) => (a.y0 + a.y1) - (c.y0 + c.y1))) {
    const r = rows.find((r) => Math.min(r.y1, b.y1) - Math.max(r.y0, b.y0) > 0.55 * Math.min(hOf(r), hOf(b))
      && !r.cells.some((c) => Math.min(c.x1, b.x1) - Math.max(c.x0, b.x0) > 0.3 * Math.min(c.x1 - c.x0, b.x1 - b.x0)));
    if (r) { r.cells.push(b); r.y0 = Math.min(r.y0, b.y0); r.y1 = Math.max(r.y1, b.y1); }
    else rows.push({ y0: b.y0, y1: b.y1, cells: [b] });
  }
  for (const r of rows) {
    r.cells.sort((a, b) => a.x0 - b.x0);
    r.x0 = r.cells[0].x0; r.x1 = Math.max(...r.cells.map((c) => c.x1));
  }
  return rows.sort((a, b) => a.y0 - b.y0);
}

function rowText(r, lines) {
  let out = '', used = [];
  const h = hOf(r);
  const blanks = lines.filter((l) => l.y1 > r.y0 + h * 0.4 && l.y0 < r.y1 + h * 0.15
    && !r.cells.some((c) => Math.min(c.x1, l.x1) - Math.max(c.x0, l.x0) > 0.35 * (l.x1 - l.x0)));
  const items = [...r.cells, ...blanks.map((l) => ({ x0: l.x0, x1: l.x1, text: '_____' }))].sort((a, b) => a.x0 - b.x0);
  for (const i of items) { if (i.text === '_____' && /_\s*$/.test(out)) continue; out += (out ? ' ' : '') + i.text; used.push(i); }
  return out;
}

function optLetter(text) {
  let m = /^\s*([A-H0-8abcdO G€])\s*[.)、,:]\s*(.*)$/.exec(text);
  if (m) return { L: CONFUSE[m[1]] || m[1].toUpperCase(), rest: m[2], dot: true };
  m = /^\s*([A-Hc])(?:\s+(.*))?$/.exec(text);
  return m ? { L: m[1].toUpperCase(), rest: m[2] || '', dot: false } : null;
}

function findOptions(rows) {
  let best = null;
  for (let i = 0; i < rows.length; i++) {
    const a = optLetter(rows[i].text);
    if (!a || a.L !== 'A') continue;
    const chain = [{ i, ...a }], h = hOf(rows[i]);
    for (let j = i + 1; j < rows.length; j++) {
      const o = optLetter(rows[j].text);
      if (o && o.L === 'ABCDEFGH'[chain.length] && Math.abs(rows[j].x0 - rows[i].x0) < h * 0.9) chain.push({ i: j, ...o });
    }
    if (chain.length > 1 && (!best || chain.length >= best.length)) best = chain;
  }
  return best;
}

function table(rows) {
  const top = rows.reduce((a, r) => (r.cells.length > a.cells.length ? r : a));
  const mid = (c) => (c.x0 + c.x1) / 2;
  const cols = top.cells.map((c) => ({ x: mid(c), x0: c.x0 }));
  const out = rows.map((r) => {
    const cells = cols.map(() => '');
    for (const c of r.cells) {
      let k = 0, d = Infinity;
      cols.forEach((o, i) => { const e = Math.min(Math.abs(o.x - mid(c)), Math.abs(o.x0 - c.x0)); if (e < d) { d = e; k = i; } });
      cells[k] = (cells[k] + ' ' + fixText(c.text).replace(/\|/g, '\\|')).trim();
    }
    return `| ${cells.join(' | ')} |`;
  });
  out.splice(1, 0, `|${cols.map(() => '---').join('|')}|`);
  return out.join('\n');
}

function questionText(rows) {
  if (!rows.length) return { text: '', hasTable: false };
  const right = Math.max(...rows.map((r) => r.x1)), left = Math.min(...rows.map((r) => r.x0));
  const wide = (r) => r.cells.length > 1 && r.cells.some((c, i) => i && c.x0 - r.cells[i - 1].x1 > hOf(r) * 0.9) && !CODEY.test(r.text) && !/_____/.test(r.text);
  const parts = []; let hasTable = false;
  for (let i = 0; i < rows.length; i++) {
    if (wide(rows[i])) {
      let j = i; while (j + 1 < rows.length && wide(rows[j + 1])) j++;
      if (j > i) { parts.push({ kind: 'table', text: table(rows.slice(i, j + 1)) }); hasTable = true; i = j; continue; }
    }
    const r = rows[i], prev = rows[i - 1], last = parts.at(-1), code = CODEY.test(r.text);
    let brk = !last || last.kind === 'table';
    if (!brk) {
      const cw = (r.x1 - r.x0) / Math.max(1, r.text.length);
      const firstWord = r.text.split(/\s+/)[0].length * cw;
      brk = prev.x1 + firstWord + cw * 3 < right - (right - left) * 0.03 || (code && (last.code || /[:.?]$/.test(prev.text)));
    }
    if (brk) parts.push({ kind: 'line', text: r.text, code, x0: r.x0, cw: (r.x1 - r.x0) / Math.max(1, r.text.length) });
    else last.text += ' ' + r.text;
  }
  // Từ hai dòng mã liên tiếp thì đặt trong khối ``` và giữ thụt đầu dòng
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.kind === 'table') { out.push('', p.text, ''); continue; }
    let j = i;
    if (p.code) while (parts[j + 1]?.kind === 'line' && (parts[j + 1].code || parts[j + 2]?.code)) j++;
    if (j > i) {
      const block = parts.slice(i, j + 1), x = Math.min(...block.map((b) => b.x0));
      const cw = block.map((b) => b.cw).sort((a, b) => a - b)[block.length >> 1];
      out.push('```', ...block.map((b) => ' '.repeat(Math.round((b.x0 - x) / cw)) + fixText(b.text)), '```');
      i = j;
    } else out.push(fixBlank(fixText(p.text)));
  }
  return { text: out.join('\n').replace(/\n{3,}/g, '\n\n').trim(), hasTable };
}

const letterOf = (t) => t.toUpperCase().replace(/8/g, 'B').replace(/0/g, 'D').replace(/[^A-H]/g, '');

// Mẫu "Câu n" có thêm một cột A B C D để tô đáp án ở bên trái: không phải phương án
function dropBubbles(boxes) {
  const dotted = boxes.filter((b) => /^[A-H]\s*[.)]/.test(b.text));
  if (dotted.length < 2) return boxes;
  const left = Math.min(...dotted.map((b) => b.x0)), mid = (b) => (b.x0 + b.x1) / 2;
  const lone = boxes.filter((b) => /^[A-Hc8]$/.test(b.text) && b.x1 < left);
  if (lone.length < 2) return boxes;
  const x = lone.map(mid).sort((a, b) => a - b)[lone.length >> 1], h = hOf(lone[0]);
  return boxes.filter((b) => !(b.text.length <= 2 && b.x1 < left && Math.abs(mid(b) - x) < h));
}

function parseOne(all, lines, head, num) {
  const flags = [];
  const q = { num, exam: '', text: '', options: [], choose: 0, flags, letters: null };
  q.exam = [head, ...all].map((b) => b && EXAM.exec(b.text)?.[0]).find(Boolean) || '';
  const startY = head ? head.y1 - hOf(head) * 0.3 : -1;
  let boxes = [];
  for (const b of all) {
    let m;
    if (b === head) continue;
    if ((m = CHOOSE.exec(b.text))) { q.choose ||= +m[1] || 1; continue; }
    if (q.letters === null && (m = ANSWER.exec(b.text)) && m[1].replace(/[^A-Za-z]/g, '').length <= 8) {
      let t = m[1];
      if (!letterOf(t)) { // chữ cái nằm ở mảnh ngay bên phải
        const r = all.find((o) => o !== b && o.x0 >= b.x1 - 4 && o.x0 - b.x1 < hOf(b) * 2 && Math.abs(o.y0 + o.y1 - b.y0 - b.y1) < hOf(b) && /^[{\s]*[A-H][A-H,\s}]*$/.test(o.text));
        if (r) { t = r.text; r.skip = true; }
      }
      q.letters = letterOf(t); continue;
    }
    boxes.push(b);
  }
  // có mẫu đặt tiêu đề ở cột trái, câu hỏi ở cột phải cùng hàng
  boxes = dropBubbles(boxes.filter((b) => !b.skip && (b.y0 >= startY || (b.x0 > head.x1 + hOf(head) * 2 && b.y1 > head.y0 - hOf(head) * 2))));
  const rest = toRows(boxes);
  for (const r of rest) r.text = rowText(r, lines);
  const letters = q.letters;
  const chain = findOptions(rest);
  if (!chain) {
    flags.push('Không tìm thấy các phương án');
    q.text = questionText(rest).text;
    return q;
  }
  const used = rest.slice(0, chain[0].i);
  const { text, hasTable } = questionText(rest.slice(0, chain[0].i));
  q.text = text;
  if (hasTable) flags.push('Có bảng: soát lại các cột');
  chain.forEach((c, k) => {
    const end = k + 1 < chain.length ? chain[k + 1].i : rest.length;
    let t = c.rest;
    used.push(rest[c.i]);
    for (let j = c.i + 1; j < end; j++) {
      if (k + 1 === chain.length && rest[j].y0 - rest[j - 1].y1 > hOf(rest[j - 1]) * 1.2) break;
      t += ' ' + rest[j].text; used.push(rest[j]);
    }
    t = fixText(t);
    if (!t) flags.push(`Phương án ${c.L} bị trống`);
    q.options.push({ text: t, ok: !!letters?.includes(c.L) });
  });
  if (!q.text) flags.push('Không đọc được câu hỏi');
  if (letters === '') flags.push('Không đọc được đáp án');
  else if (letters && [...letters].some((l) => 'ABCDEFGH'.indexOf(l) >= chain.length)) flags.push(`Đáp án ${letters} nằm ngoài các phương án đọc được`);
  const n = q.options.filter((o) => o.ok).length;
  if (n && q.choose && n !== q.choose) { flags.push(`Đề ghi chọn ${q.choose} nhưng đáp án có ${n}`); q.note = `Đề ghi chọn ${q.choose} đáp án nhưng ảnh chỉ đánh dấu ${n}.`; }
  const low = used.flatMap((r) => r.cells).filter((c) => c.score < 0.9 && c.text.length > 3);
  if (low.length) flags.push('Chữ mờ: ' + low.map((c) => `“${c.text.slice(0, 40)}”`).join(', '));
  return q;
}

export function parseImage(res, fallbackNum) {
  const boxes = pickText(res.boxes).filter((b) => !NOISE.some((r) => r.test(b.text.trim()))
    && !(b.text.length <= 2 && !/^\d/.test(b.text) && Math.abs((b.x0 + b.x1) / 2 - res.w / 2) < res.w * 0.04) // logo giữa ảnh
    && !(b.score < 0.75 && b.text.length <= 2)
    && !(b.x0 > res.w * 0.88 && b.y0 > res.h * 0.8 && b.text.length < 9))
    .map((b) => ({ ...b, text: b.text.replace(/\s+/g, ' ') }));
  const heads = boxes.filter((b) => HEAD.test(b.text));
  if (heads.length <= 1) {
    const h = heads[0];
    return [parseOne(boxes, res.lines, h, h ? +HEAD.exec(h.text)[1] : fallbackNum)];
  }
  return heads.sort((a, b) => +HEAD.exec(a.text)[1] - +HEAD.exec(b.text)[1]).map((h) => {
    const H = hOf(h), left = h.x0 - H;
    const right = Math.min(Infinity, ...heads.filter((o) => o.x0 > h.x0 + H * 3).map((o) => o.x0 - H));
    const bottom = Math.min(Infinity, ...heads.filter((o) => o.y0 > h.y1 && Math.abs(o.x0 - h.x0) < H * 3).map((o) => o.y0));
    const inside = (b) => b.x0 >= left && b.x0 < right && b.y0 >= h.y0 - 2 && b.y0 < bottom;
    return parseOne(boxes.filter(inside), res.lines.filter(inside), h, +HEAD.exec(h.text)[1]);
  });
}

// "MMA301 - FA26 - FE - RE" -> { mon: 'MMA301', code: 'FA26_B10_RE' }: đề FE không ghi block là block 10 tuần
export function examOf(title) {
  const t = title.toUpperCase().replace(/\b([BC]\d{1,2})(FE|PE)\b/g, '$1 $2').replace(/_([BC]\d{1,2})(FE|PE)(?=_|\b)/g, '_$1_$2').split(/[^A-Z0-9]+/).filter(Boolean);
  const mon = t.find((x) => /^[A-Z]{2,4}\d{3}[A-Z]?$/.test(x)) || '';
  const term = t.find((x) => /^(?:SP|SU|FA)\d{2}$/.test(x));
  if (!term) return { mon, code: '' };
  const after = t.slice(t.indexOf(term) + 1);
  const block = after.find((x) => /^B\d{1,2}$/.test(x)) || (after.includes('PE') ? '' : 'B10');
  const kind = after.filter((x) => /^(?:PE\d*|TE\d*|C\d+|NO\d+)$/.test(x));
  return { mon, code: [term, block, ...kind, after.includes('RE') ? 'RE' : ''].filter(Boolean).join('_') };
}

/* ---------- Bài viết có kèm chữ ---------- */
// Một số đề chép sẵn câu hỏi trong bài viết. Chữ ở đó chính xác tuyệt đối nên được dùng thay cho chữ đọc từ ảnh.
export function parsePost(text) {
  const out = new Map();
  const lines = text.replace(/\u200b/g, '').replace(/\r/g, '').split('\n').map((l) => l.trim());
  let cur = null, blank = false;
  const save = () => { if (cur && cur.text.length && cur.options.length > 1 && !out.has(cur.num)) out.set(cur.num, { num: cur.num, text: fixBlank(cur.text.join('\n').trim()), options: cur.options, letters: cur.letters }); cur = null; };
  for (const l of lines) {
    let m;
    if ((m = /^(?:question|câu)\s+(\d{1,3})\s*[:.]?$/i.exec(l)) || (m = /^(\d{1,3})\s*[.)]\s*(?=\(\s*choose)/i.exec(l))) { save(); cur = { num: +m[1], text: [], options: [], letters: null }; blank = false; continue; }
    if (!cur) continue;
    if (!l) { blank = true; continue; }
    if (/^(?:nhấn để mở rộng|bấm để xem|click to expand)/i.test(l)) { save(); continue; }
    if (CHOOSE.test(l) || /\|\s*multiple choice$/i.test(l)) continue;
    if ((m = ANSWER.exec(l))) { cur.letters = letterOf(m[1]); continue; }
    if ((m = /^([A-H])\s*[.)]\s+(.*)$/.exec(l)) && 'ABCDEFGH'[cur.options.length] === m[1]) cur.options.push(m[2]);
    else if (cur.options.length) { if (blank) save(); else cur.options[cur.options.length - 1] += ' ' + l; }
    else cur.text.push(l);
    blank = false;
  }
  save();
  return out;
}

const bigrams = (s) => { const t = s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''), m = new Map(); for (let i = 0; i < t.length - 1; i++) m.set(t.slice(i, i + 2), (m.get(t.slice(i, i + 2)) || 0) + 1); return [m, Math.max(0, t.length - 1), t]; };
function alike(a, b) {
  const [x, n, s] = bigrams(a), [y, k, t] = bigrams(b); if (s === t) return 1; if (!n || !k) return 0;
  let c = 0; for (const [g, v] of x) c += Math.min(v, y.get(g) || 0);
  return 2 * c / (n + k);
}
/** Lấy chữ của bài viết cho câu đọc từ ảnh, khi hai bên đúng là một câu. */
export function usePost(q, p) {
  if (!p) return q;
  const fits = q.options.length === p.options.length && alike(q.text, p.text) > 0.7 && p.options.every((o, i) => alike(o, q.options[i].text) > 0.5);
  if (q.options.length && !fits) return q;
  if (/```|\n\|/.test(q.text)) return q;
  const letters = q.letters || p.letters;
  return { ...q, letters, text: p.text, options: p.options.map((t, i) => ({ text: t, ok: !!letters?.includes('ABCDEFGH'[i]) })), flags: q.flags.filter((f) => !/^(Chữ mờ|Không tìm thấy|Phương án|Không đọc được câu)/.test(f)) };
}
