import { parseImage, parsePost, usePost, examOf } from './parse.js';
import { buildBank, blockOf, parseBlock, parseBank, toItem } from './bank.js';
import { parseDeck } from './kaned-check.js'; // chính bộ đọc file của Kaned, để kiểm tra trước khi tải

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const ORIGIN = 'https://fuexam.me';

let threads = [];        // [{title, url, code, mon, on, files?}]
let items = [];          // các câu đã đọc
let existing = '', existingName = '', running = false, stop = false, onlyFlag = true, shown = 20;

/* ---------- Bộ đọc chữ ---------- */
const N = Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 4) / 2)));
const pool = [], waiting = new Map(); let seq = 0, up = 0;
for (let i = 0; i < N; i++) {
  const w = new Worker('ocr-worker.js', { type: 'module' });
  w.onmessage = ({ data }) => {
    if (data.ready) { up++; engine(); return; }
    if (data.fatal) { $('engine').textContent = 'Không nạp được bộ đọc chữ: ' + data.fatal; return; }
    const p = waiting.get(data.id); waiting.delete(data.id);
    data.error ? p.reject(new Error(data.error)) : p.resolve(data.result);
  };
  w.onerror = (e) => { $('engine').textContent = 'Bộ đọc chữ gặp lỗi: ' + (e.message || 'không rõ'); };
  pool.push(w);
}
const engine = () => { if (up === 1 || up === N) $('engine').textContent = 'Bộ đọc chữ đã sẵn sàng, chạy trên máy này'; refresh(); autoRun(); };
const ocr = (w, blob) => new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); w.postMessage({ id, blob }); });

/* ---------- Nhớ kết quả ảnh đã đọc ---------- */
const db = new Promise((res) => {
  const r = indexedDB.open('anh-de', 2);
  r.onupgradeneeded = () => { const d = r.result; if (d.objectStoreNames.contains('ocr1')) d.deleteObjectStore('ocr1'); d.createObjectStore('ocr2'); };
  r.onsuccess = () => res(r.result); r.onerror = () => res(null);
});
async function cache(key, value) {
  const d = await db; if (!d || !key) return null;
  return new Promise((res) => {
    const s = d.transaction('ocr2', value ? 'readwrite' : 'readonly').objectStore('ocr2');
    const r = value ? s.put(value, key) : s.get(key);
    r.onsuccess = () => res(value || r.result || null); r.onerror = () => res(null);
  });
}

/* ---------- Đọc trang FuExam ---------- */
async function page(url) {
  const r = await fetch(url, { credentials: 'include' });
  if (!r.ok) throw new Error(r.status === 403 ? 'Trang này cần đăng nhập. Bạn đăng nhập FuExam rồi mở lại.' : `Trang trả về lỗi ${r.status}`);
  const d = new DOMParser().parseFromString(await r.text(), 'text/html');
  d.head.prepend(Object.assign(d.createElement('base'), { href: r.url }));
  return d;
}
const titleOf = (h) => { if (!h) return ''; const c = h.cloneNode(true); c.querySelectorAll('.label,.labelLink,.label-append').forEach((x) => x.remove()); return c.textContent.trim(); };
const thread = (title, url, on) => ({ title, url, on, ...examOf(title) });

async function openUrl(url) {
  msg(''); threads = threads.filter((t) => t.files); drawThreads();
  if (!url) return;
  let u; try { u = new URL(url); } catch { return msg('Link chưa đúng. Bạn chép cả địa chỉ trên thanh trình duyệt.'); }
  const plain = /^\/(threads|forums)\/([^/]+\.\d+|\d+)(?:\/|$)/.exec(u.pathname); // bỏ /unread, /page-2
  if (plain) u = new URL(`/${plain[1]}/${plain[2]}/`, u.origin);
  if (u.origin !== ORIGIN) return msg('Công cụ chỉ mở được link của fuexam.me. Ảnh ở nơi khác thì bạn lưu về rồi bấm “Thêm ảnh từ máy”.');
  try {
    if (/^\/threads\//.test(u.pathname)) {
      const d = await page(u.href.split('#')[0]);
      threads.push({ ...thread(titleOf(d.querySelector('.p-title-value')) || d.title, u.href, true), doc: d });
    } else if (/^\/forums\//.test(u.pathname)) {
      let next = u.href;
      for (let i = 0; next && i < 5; i++) {
        const d = await page(next);
        for (const a of d.querySelectorAll('.structItem-title a[href*="/threads/"]')) {
          const href = new URL(a.getAttribute('href'), u.origin).href.replace(/\/(unread|latest)$/, '/');
          if (threads.some((t) => t.url === href)) continue;
          const t = a.textContent.trim();
          threads.push(thread(t, href, /\bFE\b/i.test(t)));
        }
        next = d.querySelector('.pageNav-jump--next')?.getAttribute('href');
        if (next) next = new URL(next, u.origin).href;
      }
    } else return msg('Bạn mở trang một môn (forums) hoặc trang một đề (threads) rồi bấm lại biểu tượng.');
    if (!threads.length) msg('Trang này không có đề nào.');
  } catch (e) { msg('Không mở được trang: ' + e.message); }
  drawThreads();
}

function imagesIn(d) {
  const out = new Map();
  for (const a of d.querySelectorAll('.message-attachments a[href*="/attachments/"], .bbWrapper a.js-lbImage')) {
    const name = a.querySelector('img')?.alt || a.closest('.file')?.querySelector('.file-name')?.textContent.trim() || a.textContent.trim();
    if (!a.querySelector('img') && !/\.(webp|png|jpe?g|gif)$/i.test(name)) continue;
    const href = new URL(a.getAttribute('href'), ORIGIN).href;
    if (!out.has(href)) out.set(href, { url: href, name });
  }
  for (const i of d.querySelectorAll('.bbWrapper img.bbImage')) {
    const src = i.getAttribute('data-src') || i.getAttribute('data-url') || i.getAttribute('src');
    if (!src || src.startsWith('data:') || i.closest('a.js-lbImage')) continue;
    const href = new URL(src, ORIGIN).href; if (!out.has(href)) out.set(href, { url: href, name: i.alt || href.split('/').pop() });
  }
  return [...out.values()];
}

const postText = (d) => { const b = d.querySelector('article.message .bbWrapper')?.cloneNode(true); if (!b) return ''; b.querySelectorAll('.bbCodeBlock-expandLink, script, style').forEach((x) => x.remove()); b.querySelectorAll('br').forEach((x) => { if (x.nextSibling?.nodeType !== 3 || !x.nextSibling.data.startsWith('\n')) x.after('\n'); }); b.querySelectorAll('p,div,li,tr').forEach((x) => x.append('\n')); return b.textContent; };

/* ---------- Giao diện chọn đề ---------- */
function msg(t) { $('srcmsg').textContent = t; $('srcmsg').hidden = !t; }
function drawThreads() {
  $('threads').replaceChildren(...threads.map((t, i) => {
    const c = el('input', { type: 'checkbox', checked: t.on, id: 'th' + i, onchange: () => { t.on = c.checked; refresh(); } });
    const k = el('input', { className: 'code', value: t.code, title: 'Mã kỳ thi ghi trước câu hỏi', onchange: () => { t.code = k.value.trim().replace(/[[\]]/g, ''); } });
    k.setAttribute('aria-label', 'Mã kỳ thi của ' + t.title);
    return el('div', { className: 'th' }, c, el('label', { htmlFor: 'th' + i, textContent: t.title }), k);
  }));
  refresh();
}
function refresh() {
  const n = threads.filter((t) => t.on).length;
  $('go').disabled = running || !up || !n;
  $('go').textContent = n > 1 ? `Đọc ảnh của ${n} đề` : 'Đọc ảnh';
}

/* ---------- Chạy ---------- */
async function blobOf(im) {
  if (im.blob) return im.blob;
  for (let k = 0; ; k++) {
    try {
      const r = await fetch(im.url, { credentials: 'include' });
      if (!r.ok) throw new Error('máy chủ trả về lỗi ' + r.status);
      const b = await r.blob();
      if (/html/.test(b.type)) throw new Error('FuExam không trả về ảnh, có thể bạn chưa đăng nhập');
      return (im.blob = b);
    } catch (e) { if (k >= 2) throw e; await new Promise((s) => setTimeout(s, 800 * (k + 1))); }
  }
}

// [4, 5, 6, 9] -> "4-6, 9"
const ranges = (a) => a.reduce((o, n) => { const l = o.at(-1); if (l && l[1] === n - 1) l[1] = n; else o.push([n, n]); return o; }, []).map(([x, y]) => (x === y ? x : `${x}-${y}`)).join(', ');

async function run() {
  running = true; stop = false; items = []; refresh(); msg('');
  $('stop').hidden = $('prog').hidden = false; $('result').hidden = $('review').hidden = true;
  const jobs = [], problems = [];
  for (const t of threads.filter((t) => t.on)) {
    $('ptext').textContent = 'Đang lấy danh sách ảnh của ' + t.title;
    try {
      const doc = t.files ? null : (t.doc ||= await page(t.url)), list = t.files || imagesIn(doc);
      t.post = doc ? parsePost(postText(doc)) : new Map();
      if (!list.length) problems.push(`${t.title}: không thấy ảnh nào. Nếu đề bị ẩn, bạn đăng nhập FuExam rồi thử lại.`);
      list.forEach((im, i) => jobs.push({ t, im, i, ti: threads.indexOf(t) }));
    } catch (e) { problems.push(`${t.title}: ${e.message}`); }
  }
  let done = 0, at = 0; const t0 = performance.now(); let fresh = 0;
  const tick = () => {
    $('bar').max = jobs.length || 1; $('bar').value = done;
    const left = fresh > 3 ? Math.round((performance.now() - t0) / fresh * (jobs.length - done) / 1000) : 0;
    $('ptext').textContent = `${done}/${jobs.length} ảnh` + (left > 2 ? `, còn khoảng ${left < 90 ? left + ' giây' : Math.round(left / 60) + ' phút'}` : '');
  };
  tick();
  await Promise.all(pool.map(async (w) => {
    while (at < jobs.length && !stop) {
      const j = jobs[at++];
      try {
        const key = j.im.url && !j.t.files ? j.im.url : '';
        let r = await cache(key);
        if (!r) { r = await ocr(w, await blobOf(j.im)); fresh++; await cache(key, r); }
        const guess = +(/(\d+)\D*$/.exec(j.im.name.replace(/\.\w+$/, ''))?.[1] || j.i + 1);
        for (const raw of parseImage(r, guess)) {
          const q = usePost(raw, j.t.post.get(raw.num)), ex = examOf(q.exam || ''), code = j.t.code || ex.code;
          j.t.mon ||= ex.mon;
          items.push({ j, num: q.num, flags: q.flags, block: blockOf(toItem(q, code, '')), src: `${code || j.t.title} câu ${q.num}${items.some((o) => o.src === `${code || j.t.title} câu ${q.num}`) ? ` (${j.im.name})` : ''}`, use: q.options.length > 1 });
        }
      } catch (e) { problems.push(`${j.t.title}, ảnh ${j.im.name}: ${e.message}`); }
      done++; tick();
    }
  }));
  items.sort((a, b) => a.j.ti - b.j.ti || a.num - b.num || a.j.i - b.j.i);
  // Số câu bị thiếu trong từng đề
  for (const t of new Set(items.map((x) => x.j.t))) {
    const s = new Set(items.filter((x) => x.j.t === t).map((x) => x.num)), miss = [];
    for (let i = 1; i < Math.max(...s); i++) if (!s.has(i)) miss.push(i);
    if (miss.length && miss.length < 30) problems.push(`${t.title}: thiếu câu ${ranges(miss)}`);
  }
  running = false; $('stop').hidden = $('prog').hidden = true; refresh();
  if (problems.length) msg(problems.join(' · '));
  if (items.length) results();
}

/* ---------- Kết quả ---------- */
function results() {
  const ts = [...new Set(items.map((x) => x.j.t))], codes = ts.map((t) => t.code).filter(Boolean);
  const front = existing ? parseBank(existing).front : '';
  const field = (k) => new RegExp(`^${k}:\\s*(.*)$`, 'm').exec(front)?.[1];
  const mon = field('môn') || ts.find((t) => t.mon)?.mon || '';
  $('mon').value = mon; $('ten').value = field('tên') || [mon, codes.join(', ')].filter(Boolean).join(' - ');
  $('mota').value = field('mô tả') || `${items.filter((x) => x.use).length} câu, gộp từ ${codes.join(', ') || 'ảnh đề'}`;
  for (const i of ['mon', 'ten', 'mota']) $(i).disabled = !!front;
  $('result').hidden = $('review').hidden = false; shown = 20;
last = build(); onlyFlag = items.some(needs); drawReport(); drawCards();
}
let last = null;
const needs = (x) => x.flags.length > 0 || (x.use && last.report.open.has(x.src));
function build(keepOpen = false) {
  const list = items.filter((x) => x.use).map((x) => ({ ...parseBlock(x.block), src: x.src }));
  return buildBank(list, { mon: $('mon').value.trim(), ten: $('ten').value.trim(), mota: $('mota').value.trim() }, existing, keepOpen);
}
function drawReport() {
  last = build();
  const { report: r, total, md } = last, box = $('report');
  if (!existing) $('mota').value = $('mota').value.replace(/^\d+(?= câu)/, total || r.open.size);
  const issues = total ? parseDeck(md).issues : [], bad = issues.filter((x) => x.level === 'error'), warn = issues.filter((x) => x.level !== 'error');
  const list = (title, a) => (a.length ? [el('details', {}, el('summary', { textContent: `${title}: ${a.length}` }), el('ul', {}, ...a.map((t) => el('li', { textContent: t }))))] : []);
  const at = (x) => `dòng ${x.line}: ${x.message}`;
  const open = r.open.size;
  box.replaceChildren(
    el('p', { textContent: existing ? `File sẽ có ${total} câu, trong đó ${r.added} câu mới.` : total ? `File sẽ có ${total} câu.` : `Đọc được ${open} câu, chưa câu nào có đáp án.` }),
    ...(open ? [el('p', { className: 'msg', textContent: `${total ? `Còn ${open} câu chưa có đáp án. ` : ''}Bạn có thể tải về rồi điền sau (đổi “- [ ]” thành “- [x]”), bấm chữ cái đáp án ở từng câu bên dưới${existing ? '' : ', hoặc bấm “Gộp vào file .md có sẵn” để lấy đáp án từ bộ đề cũ'}. Kaned chỉ nhận câu đã có đáp án.` })] : []),
    ...(total ? [el('p', { className: bad.length ? 'msg' : 'good', textContent: bad.length ? `Kaned sẽ báo ${bad.length} lỗi khi nhập file này.` : 'Đã kiểm tra bằng bộ đọc của Kaned: không có lỗi.' })] : []),
    ...list('Lỗi cần sửa', bad.map(at)), ...list('Kaned nhắc xem lại', warn.map(at)),
    ...list('Câu trùng đã gộp mã kỳ', r.merged), ...list('Cùng câu hỏi nhưng khác đáp án, đã ghi “Đề khác”', r.conflict),
    ...list('Nhóm câu khác một chữ, đã tạo mẹo', r.pairs));
  $('save').disabled = $('copy').disabled = !total; $('save').hidden = $('copy').hidden = !total && open > 0;
  $('saveall').hidden = !open; $('saveall').className = total ? '' : 'main';
  $('saveall').textContent = total ? `Tải kèm ${open} câu chưa có đáp án` : `Tải file .md (${open} câu chưa có đáp án)`;
  $('f-flag').textContent = `Cần xem (${items.filter(needs).length})`; $('f-all').textContent = `Tất cả (${items.length})`;
}
function drawCards() {
  const list = onlyFlag ? items.filter(needs) : items;
  $('f-flag').setAttribute('aria-pressed', onlyFlag); $('f-all').setAttribute('aria-pressed', !onlyFlag);
  $('revmsg').textContent = list.length ? 'Sửa thẳng vào ô bên phải; file tải về sẽ theo bản đã sửa.' : 'Không có câu nào cần xem lại.';
  $('cards').replaceChildren(...list.slice(0, shown).map(card));
  $('more').hidden = list.length <= shown;
}
function card(x) {
  const img = el('img', { alt: 'Ảnh gốc của ' + x.src, loading: 'lazy' });
  blobOf(x.j.im).then((b) => { img.src = x.j.im.view ||= URL.createObjectURL(b); link.href = img.src; }, () => { img.alt = 'Không tải lại được ảnh gốc'; });
  const link = el('a', { target: '_blank', title: 'Mở ảnh lớn' }, img);
  const ta = el('textarea', { value: x.block, spellcheck: false, onchange: () => { x.block = ta.value; drawPick(); drawReport(); drawFlags(); } });
  // Bấm chữ cái để đánh dấu đáp án
  const pick = el('div', { className: 'pick' }), flags = el('p', { className: 'flags' });
  const drawPick = () => pick.replaceChildren(el('span', { textContent: 'Đáp án' }), ...parseBlock(x.block).options.map((o, i) => {
    const b = el('button', { type: 'button', textContent: 'ABCDEFGH'[i] || i + 1, title: o.text, onclick: () => {
      let n = -1; x.block = x.block.replace(/^(\s*[-*+] \[)( |x|X)(\])/gm, (m, a, c, z) => (++n === i ? a + (c === ' ' ? 'x' : ' ') + z : m));
      ta.value = x.block; drawPick(); drawReport(); drawFlags(); pick.querySelectorAll('button')[i].focus();
    } });
    b.setAttribute('aria-pressed', o.ok); return b;
  }));
  const drawFlags = () => { const f = [...x.flags, ...(last.report.open.has(x.src) ? ['Chưa có đáp án'] : [])]; flags.textContent = f.join(' · '); flags.hidden = !f.length; };
  drawPick(); drawFlags();
  ta.setAttribute('aria-label', 'Nội dung ' + x.src);
  const use = el('input', { type: 'checkbox', checked: x.use, onchange: () => { x.use = use.checked; root.classList.toggle('off', !x.use); drawReport(); drawFlags(); } });
  const root = el('article', { className: 'q' + (x.use ? '' : ' off') },
    el('div', { className: 'top' }, el('h3', { textContent: x.src }), el('div', { className: 'ok' }, el('label', {}, use, 'Đưa vào file'))),
    flags, link, el('div', { className: 'edit' }, ta, pick));
  return root;
}

/* ---------- Sự kiện ---------- */
$('open').onsubmit = (e) => { e.preventDefault(); openUrl($('url').value.trim()); };
$('go').onclick = run;
$('stop').onclick = () => { stop = true; $('ptext').textContent = 'Đang dừng…'; };
$('f-flag').onclick = () => { onlyFlag = true; shown = 20; drawCards(); };
$('f-all').onclick = () => { onlyFlag = false; shown = 20; drawCards(); };
$('more').onclick = () => { shown += 20; drawCards(); };
for (const i of ['mon', 'ten', 'mota']) $(i).onchange = drawReport;
function addFiles(list) {
  const f = [...list].filter((x) => x.type.startsWith('image/')).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (!f.length) return;
  threads.push({ title: `${f.length} ảnh từ máy`, code: '', mon: '', on: true, files: f.map((b) => ({ blob: b, name: b.name })) });
  drawThreads();
}
$('files').onchange = (e) => { addFiles(e.target.files); e.target.value = ''; };
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); addFiles(e.dataTransfer.files); });
addEventListener('paste', (e) => { if (e.clipboardData.files.length) addFiles(e.clipboardData.files); });
$('bank').onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  existing = await f.text(); existingName = f.name;
  $('bankname').textContent = `${f.name}: ${parseBank(existing).segs.filter((s) => s.q).length} câu`;
  if (items.length) results();
};
function saveFile(all) {
  drawReport(); const { md, total } = all ? build(true) : last;
  const name = existingName || ($('ten').value.trim() || 'bo-de').replace(/[^\p{L}\p{N}_ .-]+/gu, ' ').replace(/\s+/g, ' ').trim() + '.md', file = all ? name.replace(/(\.\w+)?$/, '-thieu-dap-an.md') : name;
  const a = el('a', { href: URL.createObjectURL(new Blob([md], { type: 'text/markdown;charset=utf-8' })), download: file }); a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  $('saved').textContent = `Đã tải ${file}, ${total} câu`;
}
$('save').onclick = () => saveFile(false);
$('saveall').onclick = () => saveFile(true);
$('copy').onclick = async () => { await navigator.clipboard.writeText(last.md); $('saved').textContent = 'Đã chép'; };
addEventListener('beforeunload', (e) => { if (running) e.preventDefault(); });

const from = new URLSearchParams(location.search).get('u') || '';
const auto = new URLSearchParams(location.search).get('auto') === '1'; let started = !auto;
if (from.startsWith(ORIGIN)) { $('url').value = from; openUrl(from).then(autoRun); }
// Mở từ Kaned với link một đề thì đọc luôn, không cần bấm thêm
function autoRun() { if (!started && up && threads.length === 1 && threads[0].on) { started = true; run(); } }
