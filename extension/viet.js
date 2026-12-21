// Soát chính tả nhẹ cho chữ tiếng Việt đọc từ ảnh: chỉ sửa khi bộ đọc phân vân và chữ mới có trong từ điển.
let syl = new Set(), pair = new Set(), used = new Set(), grown = new Map(); // grown: từ -> các từ hơn nó một chữ
export async function loadWords() {
  const t = await (await fetch(new URL('./models/viet.txt', import.meta.url))).text(); // dòng 1: âm tiết; các dòng sau: âm tiết + các âm tiết hay đi liền sau
  const [a, ...rest] = t.split('\n');
  syl = new Set(a.split(' '));
  for (const l of rest) { const [h, ...n] = l.split(' '); used.add(h); for (const x of n) { pair.add(h + ' ' + x); used.add(x); } }
  for (const t of used) if (t.length > 2) for (let i = 0; i < t.length; i++) { const k = t.slice(0, i) + t.slice(i + 1); if (!grown.has(k)) grown.set(k, new Set()); grown.get(k).add(t); }
}
// Các chữ dễ lẫn khi ảnh mờ: khác nhau đúng một nét dấu
const NEAR = {};
for (const g of ['uư', 'ùừ', 'úứ', 'ủử', 'ũữ', 'ụự', 'oơ', 'òờ', 'óớ', 'ỏở', 'õỡ', 'ọợ', 'ôơ', 'ồờ', 'ốớ', 'ổở', 'ỗỡ', 'ộợ', 'aăâ', 'âầấẩẫậ', 'ăằắẳẵặ', 'êềếểễệ', 'ôồốổỗộ', 'eê', 'ủũ', 'ửữ', 'ỉĩ', 'ảã', 'ẩẫ', 'ểễ', 'ổỗ', 'ởỡ', 'dđ', 'ộọ', 'ậạ', 'ệẹ']) for (const c of g) for (const d of g) if (c !== d) (NEAR[c] ||= new Set()).add(d);

const lower = (c) => c.toLowerCase();
export function spell(chars) {
  const words = [];
  let cur = null, ahead = null;
  chars.forEach((c, i) => {
    if (!c.c) { // chữ suýt đọc ra: thuộc từ đang dở, hoặc từ ngay sau dấu cách
      if (cur) cur.at.push(i); else (ahead ||= []).push(i);
      return;
    }
    if (/\p{L}/u.test(c.c)) { if (!cur) { words.push(cur = { at: ahead || [] }); } ahead = null; cur.at.push(i); } else { if (cur && c.c !== ' ') cur.end = true; cur = null; ahead = null; }
  });
  const text = (w) => w.at.map((i) => lower(chars[i].c)).join('');
  words.forEach((w, k) => {
    const now = text(w);
    if (!now || w.at.length < 2 || w.at.length > 9 || now.length > 8) return;
    const prev = k && !words[k - 1].end ? text(words[k - 1]) : '', next = !w.end && words[k + 1] ? text(words[k + 1]) : '';
    const lm = (t) => (syl.has(t) ? 4 : 0) + (used.has(t) ? 2.4 : 0) + (prev && pair.has(prev + ' ' + t) ? (next ? 2.6 : 3.6) : 0) + (next && pair.has(t + ' ' + next) ? (prev ? 2.6 : 3.6) : 0);
    // các cách đổi một hoặc hai chữ
    const opts = w.at.map((i) => {
      const c = chars[i], m = new Map();
      for (const [d, p] of c.alt || []) if (d === '' || /\p{L}/u.test(d)) m.set(lower(d), Math.log(p / c.p) - (d && c.c ? 0 : 1.5)); // thêm hay bớt chữ thì khắt khe hơn
      for (const d of NEAR[lower(c.c)] || []) if (!m.has(d)) m.set(d, c.p > 0.995 ? -6.5 : Math.log(0.01 / c.p));
      m.delete(lower(c.c)); return [...m];
    });
    let best = lm(now), pick = null; const L = w.at.map((i) => lower(chars[i].c));
    opts.forEach((o, a) => o.forEach(([d, s]) => {
      const x = L.slice(); x[a] = d; let v = s + lm(x.join('')); if (v > best + 0.5) { best = v; pick = [[a, d]]; }
      for (let b = a + 1; b < opts.length; b++) for (const [e, r] of opts[b]) { const y = x.slice(); y[b] = e; v = s + r + lm(y.join('')); if (v > best + 0.5) { best = v; pick = [[a, d], [b, e]]; } }
    }));
    // rơi hẳn một chữ ("đối vi" -> "đối với"): chỉ thêm khi từ mới hợp với cả hai bên
    if (!pick && prev + next) for (const t of grown.get(now) || []) if (lm(t) - lm(now) > 4.9) { const c = chars[w.at[0]], up = c.c && c.c !== lower(c.c); w.at.forEach((i, n) => { chars[i].c = n ? '' : up ? t[0].toUpperCase() + t.slice(1) : t; }); break; }
    for (const [a, d] of pick || []) { const c = chars[w.at[a]]; c.c = c.c && c.c !== lower(c.c) ? d.toUpperCase() : d; }
  });
}
