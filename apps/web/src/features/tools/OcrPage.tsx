import { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, Download, Loader2, ScanText, Trash2 } from 'lucide-react';
import type { Worker } from 'tesseract.js';
import { OCR_LIMITS, fitScale } from '@kaned/shared';
import { PageHead } from '@/components/ui/Panel';
import { EmptyState } from '@/components/ui/Feedback';
import { useToast } from '@/providers/ToastProvider';
import { DropZone, fmtMB, saveBlob } from './DropZone';
import { filesInfo, logTool } from '@/lib/track';
import './tools.css';

type Lang = 'vie' | 'eng' | 'vie+eng';
const LANGS: { id: Lang; label: string }[] = [
  { id: 'vie', label: 'Tiếng Việt' },
  { id: 'eng', label: 'Tiếng Anh' },
  { id: 'vie+eng', label: 'Cả hai' },
];

interface Img {
  id: string;
  name: string;
  url: string;
  file: File;
}

/** Scales an image down under the pixel cap (memory), as a canvas tesseract can read. */
async function prepared(file: File): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file);
  const s = fitScale(bmp.width, bmp.height, OCR_LIMITS.maxPixels);
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s);
  c.height = Math.round(bmp.height * s);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c;
}

/**
 * "Ảnh thành chữ": OCR in the browser with tesseract.js. The worker, its WebAssembly and the language data come from
 * Kaned (/vendor/ocr), not a CDN. Images are read one by one and the job can be cancelled.
 */
export function OcrPage() {
  const toast = useToast();
  const [images, setImages] = useState<Img[]>([]);
  const [lang, setLang] = useState<Lang>('vie');
  const [text, setText] = useState('');
  const [progress, setProgress] = useState<{ label: string; value: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const worker = useRef<Worker | null>(null);
  const stopped = useRef(false);

  useEffect(
    () => () => {
      void worker.current?.terminate();
      images.forEach((i) => URL.revokeObjectURL(i.url));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const add = useCallback((files: File[]) => {
    const errs: string[] = [];
    const ok = files.filter((f) => {
      if (!f.type.startsWith('image/')) return errs.push(`“${f.name}” không phải ảnh.`), false;
      if (f.size > OCR_LIMITS.fileBytes) return errs.push(`“${f.name}” lớn hơn ${fmtMB(OCR_LIMITS.fileBytes)}.`), false;
      return true;
    });
    setImages((cur) => {
      const room = OCR_LIMITS.images - cur.length;
      if (ok.length > room) errs.push(`Tối đa ${OCR_LIMITS.images} ảnh mỗi lần.`);
      return [...cur, ...ok.slice(0, Math.max(0, room)).map((file, i) => ({ id: `${Date.now()}-${i}`, name: file.name || 'Ảnh dán', url: URL.createObjectURL(file), file }))];
    });
    setError(errs.length ? errs.join(' ') : null);
  }, []);

  const run = async () => {
    logTool('ocr', 'read', { lang, ...filesInfo(images.map((i) => ({ name: i.name, size: i.file.size }))) });
    stopped.current = false;
    setError(null);
    setProgress({ label: 'Đang tải dữ liệu ngôn ngữ…', value: 0 });
    try {
      const { createWorker } = await import('tesseract.js');
      let current = 0;
      const w = await createWorker(lang.split('+'), 1, {
        workerPath: '/vendor/ocr/worker/worker.min.js',
        corePath: '/vendor/ocr/core',
        langPath: '/vendor/ocr/lang',
        gzip: true,
        cacheMethod: 'none',
        logger: (m) => {
          if (m.status === 'recognizing text') setProgress({ label: `Đang đọc ảnh ${current + 1}/${images.length}…`, value: (current + m.progress) / images.length });
        },
        errorHandler: () => undefined,
      }).catch(() => {
        throw new Error('Không tải được dữ liệu ngôn ngữ. Kiểm tra kết nối rồi thử lại.');
      });
      worker.current = w;
      const parts: string[] = [];
      for (current = 0; current < images.length; current++) {
        if (stopped.current) break;
        const img = images[current]!;
        const canvas = await prepared(img.file).catch(() => null);
        if (!canvas) {
          parts.push(`[Không đọc được “${img.name}”]`);
          continue;
        }
        const { data } = await w.recognize(canvas);
        parts.push(images.length > 1 ? `— ${img.name} —\n${data.text.trim()}` : data.text.trim());
        setText(parts.join('\n\n'));
      }
      await w.terminate();
      worker.current = null;
      if (stopped.current) toast.info('Đã dừng', 'Phần đã đọc vẫn được giữ.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setProgress(null);
    }
  };

  const stop = () => {
    stopped.current = true;
    void worker.current?.terminate();
    worker.current = null;
    setProgress(null);
  };

  return (
    <div className="container bt-page">
      <PageHead
        crumbs={[{ label: 'Công cụ' }, { label: 'Ảnh thành chữ' }]}
        title="Ảnh thành chữ"
        description="Lấy chữ từ ảnh chụp, ảnh màn hình hay trang sách. Ảnh được đọc ngay trong trình duyệt, không tải lên máy chủ."
      />
      <DropZone accept="image/*" onFiles={add} title="Kéo thả, chọn hoặc dán ảnh (Ctrl+V)" hint={`Tối đa ${OCR_LIMITS.images} ảnh, ${fmtMB(OCR_LIMITS.fileBytes)} mỗi ảnh.`} paste />

      {images.length > 0 && (
        <ul className="ocr-thumbs" aria-label="Ảnh đã chọn">
          {images.map((i) => (
            <li key={i.id}>
              <img src={i.url} alt={i.name} />
              <button
                type="button"
                className="icon-btn"
                aria-label={`Bỏ ${i.name}`}
                disabled={Boolean(progress)}
                onClick={() => {
                  URL.revokeObjectURL(i.url);
                  setImages((cur) => cur.filter((x) => x.id !== i.id));
                }}
              >
                <Trash2 className="ic ic-sm" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="bt-bar">
        <div className="seg" role="radiogroup" aria-label="Ngôn ngữ">
          {LANGS.map((l) => (
            <button key={l.id} type="button" role="radio" aria-checked={lang === l.id} className={lang === l.id ? 'is-on' : undefined} onClick={() => setLang(l.id)} disabled={Boolean(progress)}>
              {l.label}
            </button>
          ))}
        </div>
        <span className="spacer" />
        {progress ? (
          <button type="button" className="btn btn-secondary" onClick={stop}>
            Dừng
          </button>
        ) : (
          <button type="button" className="btn btn-primary" disabled={!images.length} onClick={() => void run()}>
            <ScanText className="ic ic-sm" /> Đọc chữ
          </button>
        )}
      </div>

      {progress && (
        <div className="bt-busy" role="status" aria-live="polite">
          <Loader2 className="ic spin" />
          <span>{progress.label}</span>
          <progress max={1} value={progress.value} aria-label="Tiến độ" />
        </div>
      )}
      {error && (
        <div className="bt-errors" role="alert">
          <p>{error}</p>
        </div>
      )}

      {text || progress ? (
        <section className="ocr-result">
          <label htmlFor="ocr-text" className="t-h4">
            Kết quả (sửa được)
          </label>
          <textarea id="ocr-text" className="input" value={text} onChange={(e) => setText(e.target.value)} rows={14} spellCheck={false} />
          <div className="bt-bar">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={!text}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(text);
                  toast.success('Đã sao chép');
                } catch {
                  toast.error('Trình duyệt chặn sao chép');
                }
              }}
            >
              <Copy className="ic ic-sm" /> Sao chép
            </button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={!text} onClick={() => saveBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), 'anh-thanh-chu.txt')}>
              <Download className="ic ic-sm" /> Tải .txt
            </button>
          </div>
        </section>
      ) : (
        !images.length && <EmptyState compact title="Chưa có ảnh" description="Ảnh rõ, thẳng và đủ sáng sẽ cho kết quả tốt nhất." />
      )}
    </div>
  );
}

export default OcrPage;
