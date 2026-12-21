// Đọc và ghi file bộ đề theo quy tắc của Kaned; gộp câu trùng; tạo mẹo cho các câu chỉ khác một chữ.
const CODES = /^((?:\[(?:SP|SU|FA)\d{2}[A-Za-z0-9_ ,;-]*\]\s*)+)/i;
const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const norm = (s) => fold(s).replace(/true or false\s*:/, '').replace(/[^a-z0-9]+/g, '').replace(/[l1]/g, 'i').replace(/0/g, 'o');
const exact = (s) => s.toLowerCase().replace(/\s+/g, '').replace(/\.$/, '');
const words = (s) => fold(s).replace(/[^a-z0-9_]+/g, ' ').trim().split(' ').filter(Boolean); // giống cách Kaned tách chữ
const raws = (s) => s.split(/[^\p{L}\p{N}_]+/u).filter(Boolean);

const optKeys = (q) => {
  const n = q.options.map((o) => norm(o.text));
  return new Set(n).size === n.length && !n.includes('') ? n : q.options.map((o) => exact(o.text)); // phương án chỉ khác ký hiệu
};
// "Both A and B" phụ thuộc thứ tự phương án
const ordered = (q) => q.options.some((o) => /\b[A-H]\b\s*(?:,|and|or|&|và)\s*\b[A-H]\b/.test(o.text));
const optsKey = (q) => { const k = optKeys(q); return (ordered(q) ? k : k.slice().sort()).join('\u0001'); };
const ansKey = (q) => optKeys(q).filter((_, i) => q.options[i].ok).sort().join('\u0001');
const ansText = (q) => q.options.filter((o) => o.ok).map((o) => o.text.replace(/\.$/, '')).join('; ');

// Câu đúng/sai luôn mở đầu bằng "True or False:"
function finish(q) {
  const o = q.options.map((x) => x.text.replace(/[.\s]+$/, '').toLowerCase());
  if (o.length === 2 && o.includes('true') && o.includes('false')) {
    q.options.forEach((x) => { x.text = /true/i.test(x.text) ? 'True' : 'False'; });
    q.text = 'True or False: ' + q.text.replace(/^\s*[([]?\s*(?:true\s*(?:or|\/)\s*false|t\s*\/\s*f)\s*[)\]]?\s*[:.?-]?\s*/i, '').replace(/\s*[([]\s*true\s*(?:or|\/)\s*false\s*[)\]]\s*[.?]?\s*$/i, '');
  }
  return q;
}

export function blockOf(q) {
  const out = [`${(q.codes || []).map((c) => `[${c}]`).join('')}${q.codes?.length && q.text ? ' ' : ''}${q.text}`];
  for (const o of q.options) out.push(`- [${o.ok ? 'x' : ' '}] ${o.text}`);
  for (const [k, v] of q.notes || []) out.push(`> ${k}: ${v}`);
  if (q.meo?.length) out.push(`Mẹo: ${q.meo.join(', ')}`);
  if (q.nham?.length) out.push(`Dễ nhầm: ${q.nham.join(', ')}`);
  return out.join('\n');
}

export function parseBlock(body) {
  const q = { text: '', codes: [], options: [], notes: [], meo: [], nham: [] }, text = [];
  let fence = false;
  for (const l of body.split('\n')) {
    let m;
    if (/^```/.test(l)) fence = !fence;
    if (!fence && (m = /^\s*[-*+] \[( |x|X)\]\s*(.*)$/.exec(l))) q.options.push({ ok: m[1] !== ' ', text: m[2].trim() });
    else if (!fence && (m = /^>\s?([^:]{1,24}):\s*(.*)$/.exec(l))) q.notes.push([m[1], m[2]]);
    else if (!fence && /^>/.test(l)) { if (q.notes.length) q.notes.at(-1)[1] += '\n' + l; }
    else if (!fence && (m = /^Mẹo:\s*(.*)$/.exec(l))) q.meo = m[1].match(/\d+/g) || [];
    else if (!fence && (m = /^Dễ nhầm:\s*(.*)$/.exec(l))) q.nham = m[1].match(/\d+(?:\.\d+)?/g) || [];
    else if (!q.options.length) text.push(l);
  }
  q.text = text.join('\n').trim();
  const c = CODES.exec(q.text);
  if (c) { q.codes = [...c[1].matchAll(/\[([^\]]+)\]/g)].flatMap((x) => x[1].split(/\s*[,;]\s*/)); q.text = q.text.slice(c[0].length); }
  return q;
}

// Tách file có sẵn thành các đoạn; đoạn không động tới được giữ nguyên từng chữ
export function parseBank(md) {
  md = md.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '').normalize('NFC');
  let front = '';
  const f = /^\s*---\n[\s\S]*?\n---[ \t]*\n?/.exec(md);
  if (f) { front = f[0].trim(); md = md.slice(f[0].length); }
  const segs = []; let cur = { raw: [] }, fence = false;
  const push = () => { if (cur.raw.join('').trim()) segs.push(cur); };
  for (const l of md.split('\n')) {
    if (/^```/.test(l)) fence = !fence;
    const m = !fence && /^(#{1,2}) (.*)$/.exec(l);
    if (m) {
      push(); cur = { raw: [l] };
      const c = m[1] === '##' && /^Câu\s+([\d.]+?)\s*[:.]?(?:\s|$)/i.exec(m[2]), t = m[1] === '##' && /^Mẹo\s+(\d+)/i.exec(m[2]);
      if (c) cur.cau = c[1]; if (t) cur.meoNo = +t[1];
      if (m[1] === '#') { cur.chapter = true; if (/^PE(?![A-Za-z0-9])/i.test(m[2])) cur.pe = true; }
    } else cur.raw.push(l);
  }
  push();
  for (const s of segs) if (s.cau) s.q = parseBlock(s.raw.slice(1).join('\n').trim());
  return { front, segs };
}

/* Sửa một câu trong file có sẵn mà không viết lại phần khác của câu đó */
function patch(raw, q, was) {
  let out = raw.join('\n').trimEnd().split('\n');
  const codes = q.codes.filter((c) => !was.codes.includes(c));
  if (codes.length) {
    let i = 1; while (i < out.length && !out[i].trim()) i++;
    const tag = codes.map((c) => `[${c}]`).join(''), m = CODES.exec(out[i]);
    out[i] = m ? m[1].trimEnd() + tag + ' ' + out[i].slice(m[0].length) : /^```/.test(out[i]) ? `${tag}\n${out[i]}` : `${tag} ${out[i].trimStart()}`;
  }
  const alt = q.notes.find((n) => n[0] === 'Đề khác')?.[1], had = was.notes.find((n) => n[0] === 'Đề khác')?.[1];
  if (alt && alt !== had) {
    const i = out.findIndex((l) => /^>\s?Đề khác:/.test(l));
    if (i >= 0) out[i] = `> Đề khác: ${alt.split('\n')[0]}`;
    else { let j = out.length; while (/^(Mẹo|Dễ nhầm):/.test(out[j - 1])) j--; out.splice(j, 0, `> Đề khác: ${alt}`); }
  }
  for (const [label, now, old] of [['Mẹo', q.meo, was.meo], ['Dễ nhầm', q.nham, was.nham]]) {
    if (now.length === old.length) continue;
    const i = out.findIndex((l) => l.startsWith(label + ':')), line = `${label}: ${now.join(', ')}`;
    if (i >= 0) out[i] = line;
    else { const d = label === 'Mẹo' ? out.findIndex((l) => l.startsWith('Dễ nhầm:')) : -1; out.splice(d >= 0 ? d : out.length, 0, line); }
  }
  return out.join('\n');
}

const copy = (q) => ({ text: q.text, src: q.src, options: q.options.map((o) => ({ ...o })), codes: [...(q.codes || [])], notes: (q.notes || []).map((n) => [...n]), meo: [...(q.meo || [])], nham: [...(q.nham || [])] });
const addAlt = (q, t) => { const n = q.notes.find((x) => x[0] === 'Đề khác'); if (!n) q.notes.push(['Đề khác', t]); else if (!n[1].includes(t)) n[1] += '; ' + t; };

/**
 * items: các câu theo thứ tự. existing: nội dung .md có sẵn hoặc ''.
 * Câu chưa có đáp án không được ghi vào file (Kaned từ chối câu như vậy), trừ khi trùng câu khác đã có đáp án,
 * hoặc khi keepOpen: file để người dùng điền đáp án sau.
 */
export function buildBank(items, { mon = '', ten = '', mota = '' } = {}, existing = '', keepOpen = false) {
  const base = existing ? parseBank(existing) : { front: '', segs: [] };
  const old = base.segs.filter((s) => s.q);
  const all = old.map((s) => ({ no: s.cau, q: copy(s.q), was: s.q, seg: s }));
  const merged = [], conflicts = [], owner = new Map();
  for (const it of items) {
    const q = finish(copy(it)), k = norm(q.text), ok = optsKey(q), a = ansKey(q);
    const same = q.options.length > 1 ? all.filter((e) => norm(e.q.text) === k && optsKey(e.q) === ok) : [];
    const hit = same.find((e) => ansKey(e.q) === a) || same.find((e) => !a || !ansKey(e.q));
    if (hit) {
      if (a && !ansKey(hit.q)) { const keys = optKeys(q).filter((_, i) => q.options[i].ok); optKeys(hit.q).forEach((x, i) => { hit.q.options[i].ok = keys.includes(x); }); }
      hit.q.codes = [...new Set([...hit.q.codes, ...q.codes])];
      for (const n of q.notes) if (!hit.q.notes.some((m) => m[0] === n[0])) hit.q.notes.push(n);
      merged.push([it.src, hit]); owner.set(it.src, hit);
    } else if (same.length) {
      addAlt(same[0].q, `${q.codes.join(', ') || 'đề khác'} chọn “${ansText(q)}”`);
      conflicts.push([it.src, same[0]]); owner.set(it.src, same[0]);
    } else { const e = { q, fresh: true, src: it.src }; all.push(e); owner.set(it.src, e); }
  }

  const done = (e) => !e.fresh || (e.q.options.length > 1 && e.q.options.some((o) => o.ok));
  const open = new Set([...owner].filter(([, e]) => !done(e)).map(([src]) => src));
  const kept = all.filter((e) => done(e) || (keepOpen && e.q.options.length > 1));
  let next = Math.max(0, ...old.map((s) => parseInt(s.cau, 10))) + 1;
  for (const e of kept) if (e.fresh) e.no = String(next++);

  // Các câu chỉ khác nhau một chữ mà khác đáp án: một mẹo cho cả nhóm, các câu ghi "Dễ nhầm" cho nhau
  const W = new Map(kept.map((e) => [e, words(e.q.text)])), groups = new Map(), pairs = [], tips = [];
  for (const e of kept) {
    const w = W.get(e); if (w.length < 4 || e.q.options.length < 2 || !ansKey(e.q)) continue;
    w.forEach((_, j) => { const m = `${w.length}|${w.slice(0, j).join(' ')}|*|${w.slice(j + 1).join(' ')}`; groups.set(m, [...(groups.get(m) || []), [e, j]]); });
  }
  let meoNo = Math.max(0, ...base.segs.map((s) => s.meoNo || 0)) + 1;
  for (const g of groups.values()) {
    if (g.length < 2 || !g.some(([e]) => e.fresh)) continue;
    if (new Set(g.map(([e]) => ansKey(e.q))).size < 2 || new Set(g.map(([e, j]) => norm(W.get(e)[j]))).size < 2) continue;
    const lone = g.filter(([e, j], i) => g.findIndex(([x, y]) => norm(W.get(x)[y]) === norm(W.get(e)[j])) === i);
    const label = ([e, j]) => { const r = raws(e.q.text), w = r.length === W.get(e).length ? r[j] : W.get(e)[j]; return /^\p{Lu}\p{Ll}+$/u.test(w) && j === (/^true or false/i.test(e.q.text) ? 3 : 0) ? w.toLowerCase() : w; };
    tips.push(`## Mẹo ${meoNo}: ${lone.map(label).join(' hay ')}\n${lone.map((x, i) => `${i ? 'gặp' : 'Gặp'} **${label(x)}** → ${ansText(x[0].q)}`).join(', ')}.`);
    for (const [e] of g) {
      e.q.meo.push(String(meoNo));
      for (const [o] of g) if (o !== e && ansKey(o.q) !== ansKey(e.q) && !e.q.nham.includes(o.no)) e.q.nham.push(o.no);
    }
    pairs.push(`câu ${g.map(([e]) => e.no).join(', ')}: ${lone.map((x) => `“${label(x)}”`).join(' / ')}`); meoNo++;
  }

  const added = kept.filter((e) => e.fresh), total = kept.length;
  const fresh = added.map((e) => `## Câu ${e.no}\n${blockOf(e.q)}`);
  const report = {
    added: added.length, open, pairs,
    merged: merged.filter(([, e]) => done(e)).map(([s, e]) => `${s} → câu ${e.no}`),
    conflict: conflicts.filter(([, e]) => done(e)).map(([s, e]) => `${s} khác đáp án với câu ${e.no}`),
  };
  const out = [];
  if (existing) {
    let front = base.front;
    if (added.length) front = front.replace(new RegExp(`(^|\\D)${old.length}(?= câu)`, 'g'), `$1${total}`);
    const segs = base.segs.map((s) => { const e = s.q && all.find((x) => x.seg === s); return e ? patch(s.raw, e.q, e.was) : s.raw.join('\n').trim(); });
    let at = base.segs.findIndex((s) => s.pe); if (at < 0) at = segs.length;
    const extra = [...tips, ...fresh];
    if (extra.length && base.segs.some((s) => s.chapter)) extra.unshift('# Câu mới thêm');
    out.push(front, ...segs.slice(0, at), ...extra, ...segs.slice(at));
  } else {
    out.push(`---\nmôn: ${mon}\ntên: ${ten}\nmô tả: ${mota.replace(/^\d+(?= câu)/, total)}\n---`, ...fresh, ...tips);
  }
  return { md: out.filter(Boolean).join('\n\n') + '\n', report, total };
}

/** Kết quả đọc ảnh -> câu để đưa vào buildBank */
export function toItem(q, code, src) {
  return finish({ text: q.text, options: q.options.map((o) => ({ ...o })), codes: code ? [code] : [], notes: q.note ? [['Lưu ý đáp án', q.note]] : [], src });
}
