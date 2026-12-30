import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Download, FileStack, Loader2, Repeat2, RotateCw, Scissors, Trash2, X } from 'lucide-react';
import { PDFDocument, degrees } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { zipSync } from 'fflate';
import { PDF_LIMITS, fitScale, moveItem, parsePageRanges, turn } from '@kaned/shared';
import { PageHead } from '@/components/ui/Panel';
import { EmptyState } from '@/components/ui/Feedback';
import { cn } from '@/lib/cn';
import { DropZone, fmtMB, saveBlob } from './DropZone';
import { useSentFiles } from './handoff';
import { filesInfo, logTool } from '@/lib/track';
import './tools.css';

const PdfExport = lazy(() => import('../convert/PdfExport'));

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

interface Source {
  id: string;
  name: string;
  kind: 'pdf' | 'image';
  bytes: Uint8Array;
  pageCount: number;
  /** For images: their own size, already scaled under the pixel cap. */
  image?: { width: number; height: number; png: boolean };
  title?: string;
  author?: string;
}
interface PageItem {
  key: string;
  src: string;
  index: number;
  rotation: number;
}

let seq = 0;
const nextId = () => `p${++seq}`;

/** Reads an image and re-encodes it as PNG/JPEG under the pixel cap, for pdf-lib. */
async function readImage(file: File): Promise<{ bytes: Uint8Array; width: number; height: number; png: boolean }> {
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error(`“${file.name}” không phải ảnh đọc được.`);
  });
  const s = fitScale(bmp.width, bmp.height, PDF_LIMITS.imagePixels);
  const native = (file.type === 'image/jpeg' || file.type === 'image/png') && s === 1;
  if (native) return { bytes: new Uint8Array(await file.arrayBuffer()), width: bmp.width, height: bmp.height, png: file.type === 'image/png' };
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s);
  c.height = Math.round(bmp.height * s);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob>((r, j) => c.toBlob((b) => (b ? r(b) : j(new Error('Không chuyển được ảnh.'))), 'image/png'));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: c.width, height: c.height, png: true };
}

/** Small preview of one page, rendered when it scrolls into view (pdf.js, page by page). */
function Thumb({ src, index, rotation }: { src: Source; index: number; rotation: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<'wait' | 'ok' | 'err'>('wait');
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let cancelled = false;
    let task: { cancel(): void } | null = null;
    const io = new IntersectionObserver(async ([e]) => {
      if (!e?.isIntersecting) return;
      io.disconnect();
      try {
        if (src.kind === 'image') {
          const url = URL.createObjectURL(new Blob([src.bytes.slice()]));
          const img = new Image();
          img.src = url;
          await img.decode();
          const s = Math.min(1, 220 / Math.max(img.width, img.height));
          canvas.width = img.width * s;
          canvas.height = img.height * s;
          canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
          URL.revokeObjectURL(url);
        } else {
          const doc = await pdfjs.getDocument({ data: src.bytes.slice() }).promise;
          const page = await doc.getPage(index + 1);
          if (cancelled) return void doc.destroy();
          const v = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: Math.min(1, 220 / Math.max(v.width, v.height)) });
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          const t = page.render({ canvasContext: canvas.getContext('2d')!, viewport, canvas });
          task = t;
          await t.promise;
          void doc.destroy();
        }
        if (!cancelled) setState('ok');
      } catch {
        if (!cancelled) setState('err');
      }
    });
    io.observe(canvas);
    return () => {
      cancelled = true;
      io.disconnect();
      task?.cancel();
    };
  }, [src, index]);
  return (
    <div className="pdf-thumb">
      <canvas ref={ref} style={{ transform: `rotate(${rotation}deg)` }} aria-hidden />
      {state === 'wait' && <Loader2 className="ic spin pdf-thumb-wait" aria-hidden />}
      {state === 'err' && <span className="pdf-thumb-err">Không xem trước được</span>}
    </div>
  );
}

/**
 * "Công cụ PDF": merge PDFs and images, reorder by drag (or arrow buttons), rotate, delete, extract a range, split
 * into one file per page (zip). Everything happens in this tab.
 */
export function PdfToolPage() {
  const [sources, setSources] = useState<Record<string, Source>>({});
  const [pages, setPages] = useState<PageItem[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [range, setRange] = useState('');
  const [drag, setDrag] = useState<number | null>(null);
  const cancel = useRef(false);
  /** The PDF as arranged now, on its way to be made lighter or into another format. */
  const [exporting, setExporting] = useState<File | null>(null);

  const add = useCallback(
    async (files: File[]) => {
      const errs: string[] = [];
      const newSources: Source[] = [];
      let total = pages.length;
      cancel.current = false;
      setBusy('Đang đọc tệp…');
      for (const file of files.slice(0, PDF_LIMITS.files)) {
        if (cancel.current) break;
        if (file.size > PDF_LIMITS.fileBytes) {
          errs.push(`“${file.name}” lớn hơn ${fmtMB(PDF_LIMITS.fileBytes)}.`);
          continue;
        }
        try {
          if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
            const bytes = new Uint8Array(await file.arrayBuffer());
            const doc = await PDFDocument.load(bytes, { updateMetadata: false }).catch((e: Error) => {
              throw new Error(/encrypt/i.test(e.message) ? `“${file.name}” có mật khẩu (đã mã hoá). Hãy mở khoá tệp trước.` : `“${file.name}” bị hỏng hoặc không phải PDF.`);
            });
            if (doc.isEncrypted) throw new Error(`“${file.name}” có mật khẩu (đã mã hoá). Hãy mở khoá tệp trước.`);
            let n = 0;
            try {
              n = doc.getPageCount();
              if (n > 0) doc.getPage(0);
            } catch {
              n = 0;
            }
            if (!n) throw new Error(`“${file.name}” bị hỏng hoặc không phải PDF.`);
            if (total + n > PDF_LIMITS.pages) throw new Error(`Tối đa ${PDF_LIMITS.pages} trang mỗi lần; “${file.name}” vượt quá.`);
            total += n;
            newSources.push({ id: nextId(), name: file.name, kind: 'pdf', bytes, pageCount: n, title: doc.getTitle(), author: doc.getAuthor() });
          } else if (file.type.startsWith('image/')) {
            if (total + 1 > PDF_LIMITS.pages) throw new Error(`Tối đa ${PDF_LIMITS.pages} trang mỗi lần.`);
            const img = await readImage(file);
            total += 1;
            newSources.push({ id: nextId(), name: file.name, kind: 'image', bytes: img.bytes, pageCount: 1, image: img });
          } else {
            errs.push(`“${file.name}” không phải PDF hay ảnh.`);
          }
        } catch (e) {
          errs.push((e as Error).message);
        }
      }
      if (files.length > PDF_LIMITS.files) errs.push(`Chỉ nhận ${PDF_LIMITS.files} tệp mỗi lần.`);
      setSources((s) => ({ ...s, ...Object.fromEntries(newSources.map((x) => [x.id, x])) }));
      setPages((p) => [...p, ...newSources.flatMap((s) => Array.from({ length: s.pageCount }, (_, i) => ({ key: nextId(), src: s.id, index: i, rotation: 0 })))]);
      setErrors(errs);
      setBusy(null);
    },
    [pages.length],
  );
  useSentFiles('/app/tools/pdf', add);

  /** Builds one PDF from the given pages, in order, keeping the first PDF's title and author. */
  const build = async (list: PageItem[]) => {
    const out = await PDFDocument.create();
    const firstPdf = list.map((p) => sources[p.src]).find((s) => s?.kind === 'pdf');
    if (firstPdf?.title) out.setTitle(firstPdf.title);
    if (firstPdf?.author) out.setAuthor(firstPdf.author);
    out.setProducer('Kaned · Công cụ PDF');
    const loaded = new Map<string, PDFDocument>();
    for (const p of list) {
      if (cancel.current) throw new Error('cancelled');
      const s = sources[p.src]!;
      if (s.kind === 'pdf') {
        let doc = loaded.get(s.id);
        if (!doc) {
          doc = await PDFDocument.load(s.bytes);
          loaded.set(s.id, doc);
        }
        const [copied] = await out.copyPages(doc, [p.index]);
        copied!.setRotation(degrees(turn(copied!.getRotation().angle, p.rotation)));
        out.addPage(copied!);
      } else {
        const img = s.image!.png ? await out.embedPng(s.bytes) : await out.embedJpg(s.bytes);
        const page = out.addPage([img.width, img.height]);
        page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
        page.setRotation(degrees(p.rotation));
      }
    }
    return out.save();
  };

  const run = async (label: string, fn: () => Promise<void>) => {
    cancel.current = false;
    setBusy(label);
    setErrors([]);
    try {
      await fn();
      logTool('pdf', label.replace(/^Đang |…$/g, ''), { ...filesInfo(Object.values(sources).map((s) => ({ name: s.name, size: s.bytes?.byteLength }))), pages: pages.length, chosen: selected.size });
    } catch (e) {
      if ((e as Error).message !== 'cancelled') setErrors([`Không tạo được tệp: ${(e as Error).message}`]);
    } finally {
      setBusy(null);
    }
  };

  const baseName = (Object.values(sources)[0]?.name ?? 'kaned').replace(/\.[^.]+$/, '');
  const chosen = pages.filter((p) => selected.has(p.key));
  const rangeIdx = range.trim() ? parsePageRanges(range, pages.length) : null;

  const exportAll = () => run('Đang ghép PDF…', async () => saveBlob(new Blob([(await build(pages)) as BlobPart], { type: 'application/pdf' }), `${baseName}-ghep.pdf`));
  const exportSome = () =>
    run('Đang tách trang…', async () => {
      const list = rangeIdx ? rangeIdx.map((i) => pages[i]!) : chosen;
      saveBlob(new Blob([(await build(list)) as BlobPart], { type: 'application/pdf' }), `${baseName}-trich.pdf`);
    });
  const exportAs = () => run('Đang chuẩn bị…', async () => setExporting(new File([(await build(pages)) as BlobPart], `${baseName}.pdf`, { type: 'application/pdf' })));
  const splitEach = () =>
    run('Đang tách từng trang…', async () => {
      const files: Record<string, Uint8Array> = {};
      for (let i = 0; i < pages.length; i++) {
        setBusy(`Đang tách trang ${i + 1}/${pages.length}…`);
        files[`${baseName}-trang-${String(i + 1).padStart(3, '0')}.pdf`] = await build([pages[i]!]);
      }
      saveBlob(new Blob([zipSync(files, { level: 0 }) as BlobPart], { type: 'application/zip' }), `${baseName}-tung-trang.zip`);
    });

  const rotate = (keys: string[], d: number) => setPages((ps) => ps.map((p) => (keys.includes(p.key) ? { ...p, rotation: turn(p.rotation, d) } : p)));
  const remove = (keys: string[]) => {
    setPages((ps) => ps.filter((p) => !keys.includes(p.key)));
    setSelected(new Set());
  };
  const move = (from: number, to: number) => setPages((ps) => moveItem(ps, from, to));
  const toggle = (key: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });

  return (
    <div className="container bt-page">
      <PageHead
        crumbs={[{ label: 'Công cụ' }, { label: 'Công cụ PDF' }]}
        title="Công cụ PDF"
        description="Ghép, tách, xoay, sắp xếp trang, chuyển ảnh thành PDF, nén nhẹ hoặc xuất ra ảnh, Word, PowerPoint. Tệp chỉ được xử lý trong trình duyệt của bạn, không tải lên máy chủ."
      />
      <DropZone accept="application/pdf,.pdf,image/png,image/jpeg,image/webp,image/gif,image/bmp" onFiles={add} title="Kéo thả PDF hoặc ảnh vào đây" hint={`Tối đa ${PDF_LIMITS.files} tệp, ${fmtMB(PDF_LIMITS.fileBytes)} mỗi tệp, ${PDF_LIMITS.pages} trang.`} paste />

      {errors.length > 0 && (
        <div className="bt-errors" role="alert">
          {errors.map((e) => (
            <p key={e}>{e}</p>
          ))}
        </div>
      )}

      {busy && (
        <div className="bt-busy" role="status" aria-live="polite">
          <Loader2 className="ic spin" />
          <span>{busy}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => (cancel.current = true)}>
            Huỷ
          </button>
        </div>
      )}

      {pages.length === 0 ? (
        !busy && <EmptyState compact title="Chưa có trang nào" description="Thêm PDF hoặc ảnh để bắt đầu. Ảnh sẽ thành mỗi ảnh một trang." />
      ) : (
        <>
          <div className="bt-bar">
            <span className="bt-count">
              {pages.length} trang{selected.size > 0 && ` · đã chọn ${selected.size}`}
            </span>
            {selected.size > 0 && (
              <>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => rotate([...selected], 90)}>
                  <RotateCw className="ic ic-sm" /> Xoay
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => remove([...selected])}>
                  <Trash2 className="ic ic-sm" /> Xoá
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected(new Set())}>
                  Bỏ chọn
                </button>
              </>
            )}
            <span className="spacer" />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setPages([]);
                setSources({});
                setSelected(new Set());
              }}
            >
              <X className="ic ic-sm" /> Làm lại
            </button>
          </div>

          <ol className="pdf-grid" aria-label="Các trang, kéo để sắp xếp">
            {pages.map((p, i) => {
              const src = sources[p.src]!;
              return (
                <li
                  key={p.key}
                  className={cn('pdf-page', selected.has(p.key) && 'is-on', drag === i && 'is-drag')}
                  draggable
                  onDragStart={(e) => {
                    setDrag(i);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (drag != null && drag !== i) move(drag, i);
                    setDrag(null);
                  }}
                  onDragEnd={() => setDrag(null)}
                >
                  <label className="pdf-pick">
                    <input type="checkbox" checked={selected.has(p.key)} onChange={() => toggle(p.key)} aria-label={`Chọn trang ${i + 1}`} />
                    <Thumb src={src} index={p.index} rotation={p.rotation} />
                  </label>
                  <div className="pdf-meta">
                    <b>{i + 1}</b>
                    <span title={src.name}>{src.name}</span>
                  </div>
                  <div className="pdf-acts">
                    <button type="button" className="icon-btn" aria-label={`Đưa trang ${i + 1} lên trước`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                      <ArrowLeft className="ic ic-sm" />
                    </button>
                    <button type="button" className="icon-btn" aria-label={`Xoay trang ${i + 1}`} onClick={() => rotate([p.key], 90)}>
                      <RotateCw className="ic ic-sm" />
                    </button>
                    <button type="button" className="icon-btn" aria-label={`Xoá trang ${i + 1}`} onClick={() => remove([p.key])}>
                      <Trash2 className="ic ic-sm" />
                    </button>
                    <button type="button" className="icon-btn" aria-label={`Đưa trang ${i + 1} ra sau`} disabled={i === pages.length - 1} onClick={() => move(i, i + 1)}>
                      <ArrowRight className="ic ic-sm" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>

          <div className="bt-out">
            <button type="button" className="btn btn-primary" disabled={Boolean(busy)} onClick={exportAll}>
              <FileStack className="ic ic-sm" /> Tải PDF ({pages.length} trang)
            </button>
            <button type="button" className="btn btn-soft" disabled={Boolean(busy)} onClick={exportAs}>
              <Repeat2 className="ic ic-sm" /> Nén hoặc đổi dạng
            </button>
            <div className="bt-range">
              <label htmlFor="pdf-range">Trích trang</label>
              <input id="pdf-range" className="input" placeholder={selected.size ? 'các trang đã chọn' : 'vd: 1-3, 5'} value={range} onChange={(e) => setRange(e.target.value)} aria-invalid={Boolean(range.trim() && !rangeIdx) || undefined} />
              <button type="button" className="btn btn-secondary" disabled={Boolean(busy) || (range.trim() ? !rangeIdx : !selected.size)} onClick={exportSome}>
                <Scissors className="ic ic-sm" /> Tải phần trích
              </button>
            </div>
            <button type="button" className="btn btn-secondary" disabled={Boolean(busy) || pages.length < 2} onClick={splitEach}>
              <Download className="ic ic-sm" /> Tách từng trang (.zip)
            </button>
            {range.trim() && !rangeIdx && (
              <p className="bt-field-err" role="alert">
                Danh sách trang chưa đúng (có {pages.length} trang).
              </p>
            )}
          </div>
        </>
      )}
      {exporting && (
        <Suspense fallback={null}>
          <PdfExport file={exporting} onClose={() => setExporting(null)} />
        </Suspense>
      )}
    </div>
  );
}

export default PdfToolPage;
