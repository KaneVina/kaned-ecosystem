// Nhận dạng chữ ngay trên máy: PP-OCRv6 (det + rec) chạy bằng onnxruntime-web (WASM).
// PP-OCRv6 không có chữ tiếng Việt nhiều dấu (ố, ệ, ạ…), nên rec.onnx có thêm một đầu ra "vi" huấn luyện riêng cho Kaned.
import * as ort from './ort/ort.wasm.min.mjs';
import { loadWords, spell } from './viet.js';

ort.env.wasm.wasmPaths = new URL('./ort/', import.meta.url).href;
ort.env.wasm.numThreads = 1;
ort.env.logLevel = 'error';

const DET_MAX = 1312;
let det, rec, dict, dictVi;

async function load() {
  const get = async (p) => (await fetch(new URL(p, import.meta.url))).arrayBuffer();
  const opt = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
  const [d, r, j, v] = await Promise.all([get('./models/det.onnx'), get('./models/rec.onnx'), get('./models/dict.json'), get('./models/dict-vi.json'), loadWords()]);
  dict = JSON.parse(new TextDecoder().decode(j)); dictVi = JSON.parse(new TextDecoder().decode(v));
  det = await ort.InferenceSession.create(d, opt);
  rec = await ort.InferenceSession.create(r, opt);
}

// RGBA -> tensor BGR, chuẩn hoá về [-1, 1]
function toTensor(rgba, w, h, padW = w) {
  const out = new Float32Array(3 * h * padW);
  const plane = h * padW;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (y * w + x) * 4, t = y * padW + x;
    out[t] = rgba[s + 2] / 127.5 - 1;
    out[plane + t] = rgba[s + 1] / 127.5 - 1;
    out[2 * plane + t] = rgba[s] / 127.5 - 1;
  }
  return new ort.Tensor('float32', out, [1, 3, h, padW]);
}

function draw(src, sx, sy, sw, sh, w, h, lighten = false) {
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  if (lighten) for (let i = 0; i < d.length; i++) d[i] = Math.min(255, d[i] * 1.19); // watermark và nền nhạt thành trắng
  return d;
}

// Tìm các vùng có chữ
async function detect(bmp) {
  const W = bmp.width, H = bmp.height;
  const s = Math.min(DET_MAX / Math.max(W, H), 2);
  const w = Math.max(32, Math.round(W * s / 32) * 32), h = Math.max(32, Math.round(H * s / 32) * 32);
  const res = await det.run({ x: toTensor(draw(bmp, 0, 0, W, H, w, h, true), w, h) });
  const p = res[det.outputNames[0]].data;
  const seen = new Uint8Array(w * h), stack = [], boxes = [];
  for (let i = 0; i < p.length; i++) {
    if (seen[i] || p[i] <= 0.3) continue;
    let x0 = w, y0 = h, x1 = 0, y1 = 0, n = 0, sum = 0;
    stack.push(i); seen[i] = 1;
    while (stack.length) {
      const q = stack.pop(), x = q % w, y = (q - x) / w;
      n++; sum += p[q];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const k = Y * w + X;
        if (!seen[k] && p[k] > 0.3) { seen[k] = 1; stack.push(k); }
      }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (bw < 4 || bh < 3 || sum / n < 0.5) continue;
    const d = bw * bh * 1.6 / (2 * (bw + bh));
    boxes.push({
      x0: Math.max(0, (x0 - d) * W / w), y0: Math.max(0, (y0 - d) * H / h),
      x1: Math.min(W, (x1 + 1 + d) * W / w), y1: Math.min(H, (y1 + 1 + d) * H / h),
    });
  }
  return join(boxes);
}

// Một dòng chữ đôi khi bị tách thành nhiều mảnh sát nhau: nối lại trước khi đọc
function join(boxes) {
  const out = [];
  for (const b of boxes.sort((a, c) => a.x0 - c.x0)) {
    const h = b.y1 - b.y0;
    const p = out.find((p) => {
      const H = p.y1 - p.y0, m = Math.min(h, H);
      return Math.min(p.y1, b.y1) - Math.max(p.y0, b.y0) > 0.6 * m && Math.max(h, H) < 1.9 * m && b.x0 - p.x1 < 0.4 * m;
    });
    if (p) { p.y0 = Math.min(p.y0, b.y0); p.y1 = Math.max(p.y1, b.y1); p.x1 = Math.max(p.x1, b.x1); } else out.push(b);
  }
  return out;
}

// Dòng sát nhau: đuôi chữ "g", "y" của dòng trên lọt vào khung và bị đọc thành dấu. Xoá các mảnh chỉ chạm mép trên hoặc mép dưới.
function dropNeighbours(px, w) {
  const H = 48, lum = (k) => px[k] * 0.3 + px[k + 1] * 0.59 + px[k + 2] * 0.11, seen = new Uint8Array(w * H);
  for (const edge of [0, H - 1]) for (let x = 0; x < w; x++) {
    if (seen[edge * w + x] || lum((edge * w + x) * 4) > 190) continue;
    const comp = [edge * w + x]; seen[comp[0]] = 1; let far = 0;
    for (let q = 0; q < comp.length; q++) {
      const cx = comp[q] % w, cy = (comp[q] - cx) / w; far = Math.max(far, Math.abs(cy - edge));
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = cx + dx, Y = cy + dy, k = Y * w + X;
        if (X >= 0 && Y >= 0 && X < w && Y < H && !seen[k] && lum(k * 4) <= 205) { seen[k] = 1; comp.push(k); }
      }
    }
    if (far > 7 || comp.length > 260) continue;
    for (const k of comp) for (let c = 0; c < 3; c++) px[k * 4 + c] = 255;
  }
  return px;
}

async function recognize(bmp, b) {
  const bw = b.x1 - b.x0, bh = b.y1 - b.y0;
  const w = Math.max(16, Math.min(3200, Math.round(48 * bw / bh)));
  const padW = Math.max(320, Math.ceil(w / 8) * 8);
  const px = dropNeighbours(draw(bmp, b.x0, b.y0, bw, bh, w, 48), w);
  const out = await rec.run({ x: toTensorPad(px, w, padW), frames: new ort.Tensor('int64', [BigInt(Math.min(padW >> 3, (w >> 3) + 3))], [1]) });
  const en = decode(out[rec.outputNames[0]], dict, padW, px, w), vi = decode(out.vi, dictVi, padW, px, w, spell);
  return { ...b, text: en.text, score: en.score, vi: vi.text.normalize('NFC'), viScore: vi.score };
}

function decode(t, dict, padW, px, w, fix) {
  const [, T, C] = t.dims, a = t.data;
  const chars = [], step = 8;
  let prev = 0, sum = 0, n = 0;
  for (let i = 0; i < T; i++) {
    let best = 0, v = -1;
    for (let c = 0, o = i * C; c < C; c++) if (a[o + c] > v) { v = a[o + c]; best = c; }
    if (best && best !== prev) { chars.push({ c: dict[best], x: (i + 0.5) * step, p: v, alt: null }); sum += v; n++; }
    if (fix && best && v < 0.995) { // ghi lại các chữ xếp sau để soát chính tả
      const k = chars[chars.length - 1]; k.alt ||= new Map();
      for (let c = 0, o = i * C; c < C; c++) if (c !== best && a[o + c] > 0.004) k.alt.set(dict[c], Math.max(a[o + c], k.alt.get(dict[c]) || 0));
    }
    if (fix && !best && v < 0.97) { // suýt đọc ra một chữ rồi bỏ qua: để dành cho phần soát chính tả
      let c = 1; for (let q = 2, o = i * C; q < C; q++) if (a[o + q] > a[o + c]) c = q;
      const before = chars.findLast((x) => x.c), d = dict[c];
      if (a[i * C + c] > 0.03 && before?.c !== d) chars.push({ c: '', x: (i + 0.5) * step, p: v, alt: new Map([[d, a[i * C + c]]]) });
    }
    prev = best;
  }
  if (fix) fix(chars);
  return { text: spaced(chars.filter((c) => c.c), px, w).trim(), score: n ? sum / n : 0 };
}
// Mô hình hay bỏ sót dấu cách ("npmimongoose"): đo khoảng trắng thật trên ảnh rồi chèn lại
function spaced(chars, px, w) {
  const ink = new Uint8Array(w);
  let bg = 0; for (let x = 0; x < w; x++) for (const y of [1, 46]) { const k = (y * w + x) * 4; bg += px[k] * 0.3 + px[k + 1] * 0.59 + px[k + 2] * 0.11; }
  bg /= 2 * w; if (bg < 128) return chars.map((c) => c.c).join('');
  for (let x = 0; x < w; x++) for (let y = 4; y < 44; y++) { const k = (y * w + x) * 4; if (px[k] * 0.3 + px[k + 1] * 0.59 + px[k + 2] * 0.11 < bg * 0.68) { ink[x] = 1; break; } }
  const gaps = []; let s = -1;
  for (let x = 0; x <= w; x++) { if (x < w && !ink[x]) { if (s < 0) s = x; } else if (s >= 0) { if (s > 0 && x < w) gaps.push([s, x]); s = -1; } }
  const known = [];
  chars.forEach((c, i) => { if (c.c === ' ' && i && chars[i + 1]) { const g = gaps.filter(([a, z]) => (a + z) / 2 > chars[i - 1].x && (a + z) / 2 < chars[i + 1].x).sort((p, q) => q[1] - q[0] - p[1] + p[0])[0]; if (g) known.push(g[1] - g[0]); } });
  known.sort((a, z) => a - z);
  const min = known.length > 1 ? Math.max(6.5, known[known.length >> 1] * 0.72) : 8.5;
  let out = '', added = 0;
  const plain = chars.map((c) => c.c).join('');
  chars.forEach((c, i) => {
    out += c.c; const n = chars[i + 1];
    if (n && c.c !== ' ' && n.c !== ' ' && /[\p{L}0-9,;:?!)=>}]/u.test(c.c) && /[\p{L}0-9(=<{]/u.test(n.c)
      && gaps.some(([a, z]) => z - a >= min && (a + z) / 2 > c.x && (a + z) / 2 < n.x)) { out += ' '; added++; }
  });
  return added > 2 && added > plain.length / 6 ? plain : out; // chữ quá nhạt thì phép đo không tin được
}
function toTensorPad(rgba, w, padW) { return toTensor(rgba, w, 48, padW); }

// Các nét ngang đậm và mảnh: chỗ trống "_____" trong câu điền khuyết
function underlines(bmp) {
  const W = bmp.width, H = bmp.height, d = draw(bmp, 0, 0, W, H, W, H), runs = [];
  const minLen = Math.max(28, W * 0.018), maxLen = W * 0.4;
  for (let y = 0; y < H; y++) {
    let start = -1;
    for (let x = 0; x <= W; x++) {
      const k = (y * W + x) * 4;
      const dark = x < W && d[k] * 0.3 + d[k + 1] * 0.59 + d[k + 2] * 0.11 < 150;
      if (dark && start < 0) start = x;
      if (!dark && start >= 0) {
        const len = x - start;
        if (len >= minLen && len <= maxLen) {
          const r = runs.find((r) => y - r.y1 <= 2 && Math.abs(r.x0 - start) < 6 && Math.abs(r.x1 - x) < 6);
          if (r) r.y1 = y; else runs.push({ x0: start, x1: x, y0: y, y1: y });
        }
        start = -1;
      }
    }
  }
  return runs.filter((r) => r.y1 - r.y0 <= 5);
}

const ready = load();
ready.then(() => postMessage({ ready: true }), (e) => postMessage({ fatal: String(e?.message || e) }));

onmessage = async ({ data: { id, blob } }) => {
  try {
    await ready;
    const bmp = await createImageBitmap(blob);
    const boxes = [];
    const t0 = performance.now(), found = await detect(bmp), t1 = performance.now();
    for (const b of found) {
      const r = await recognize(bmp, b);
      if (r.text && r.score >= 0.5) boxes.push(r);
    }
    postMessage({ id, result: { w: bmp.width, h: bmp.height, boxes, lines: underlines(bmp) } });
    if (self.TIMES) console.log(Math.round(t1 - t0), Math.round(performance.now() - t1), found.length);
    bmp.close();
  } catch (e) { postMessage({ id, error: String(e?.message || e) }); }
};
