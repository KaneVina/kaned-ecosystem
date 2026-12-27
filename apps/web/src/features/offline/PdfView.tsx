import { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** One page: drawn when it comes near the screen, let go when it is far away, so long files stay light on phones. */
function Page({ doc, n, width, ratio }: { doc: PDFDocumentProxy; n: number; width: number; ratio: number }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  const [shape, setShape] = useState(ratio);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setNear(Boolean(e?.isIntersecting)), { rootMargin: '1200px 0px' });
    io.observe(box.current!);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const c = canvas.current;
    if (!near || !c || !width) return;
    let stop: (() => void) | null = null;
    let dead = false;
    void doc
      .getPage(n)
      .then((page) => {
        if (dead) return;
        const one = page.getViewport({ scale: 1 });
        setShape(one.height / one.width);
        const viewport = page.getViewport({ scale: (width / one.width) * Math.min(window.devicePixelRatio || 1, 2) });
        c.width = Math.floor(viewport.width);
        c.height = Math.floor(viewport.height);
        const task = page.render({ canvas: c, canvasContext: c.getContext('2d')!, viewport });
        stop = () => task.cancel();
        return task.promise;
      })
      .catch(() => undefined);
    return () => {
      dead = true;
      stop?.();
      c.width = c.height = 0;
    };
  }, [doc, n, near, width]);

  return (
    <div ref={box} className="ofl-pdf-page" style={{ width, height: width * shape }} aria-label={`Trang ${n}`}>
      <canvas ref={canvas} />
    </div>
  );
}

/** A PDF drawn by pdf.js, because phones cannot show one inside a page and nothing here may depend on a network. */
export default function PdfView({ blob, onReady, onFail }: { blob: Blob; onReady: () => void; onFail: () => void }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [ratio, setRatio] = useState(1.414);
  const [room, setRoom] = useState(0);
  const [zoom, setZoom] = useState(1);
  const calls = useRef({ onReady, onFail });
  calls.current = { onReady, onFail };

  useEffect(() => {
    let dead = false;
    let task: ReturnType<typeof pdfjs.getDocument> | null = null;
    void (async () => {
      try {
        task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
        const d = await task.promise;
        const first = (await d.getPage(1)).getViewport({ scale: 1 });
        if (dead) return;
        setRatio(first.height / first.width);
        setDoc(d);
        calls.current.onReady();
      } catch {
        if (!dead) calls.current.onFail();
      }
    })();
    return () => {
      dead = true;
      void task?.destroy();
    };
  }, [blob]);

  useEffect(() => {
    const el = scroller.current!;
    const ro = new ResizeObserver(() => setRoom(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const width = Math.round(Math.min(room - 24, 900) * zoom);
  const step = (d: number) => setZoom((z) => Math.min(3, Math.max(0.5, Math.round((z + d) * 100) / 100)));
  return (
    <>
      <div ref={scroller} className="ofl-pdf" tabIndex={0} role="document">
        {doc && width > 0 && Array.from({ length: doc.numPages }, (_, i) => <Page key={i} doc={doc} n={i + 1} width={width} ratio={ratio} />)}
      </div>
      {doc && (
        <div className="lv-zoom" role="group" aria-label="Thu phóng">
          <button type="button" onClick={() => step(-0.25)} disabled={zoom <= 0.5} aria-label="Thu nhỏ">
            <Minus className="ic ic-sm" />
          </button>
          <button type="button" className="lv-zoom-n" onClick={() => setZoom(1)} title="Vừa khung">
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" onClick={() => step(0.25)} disabled={zoom >= 3} aria-label="Phóng to">
            <Plus className="ic ic-sm" />
          </button>
        </div>
      )}
    </>
  );
}
