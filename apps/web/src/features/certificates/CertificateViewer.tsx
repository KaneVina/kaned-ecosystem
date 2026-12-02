import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileImage, Loader2 } from 'lucide-react';
import type { CertificateDto } from '@kaned/shared';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/providers/ToastProvider';
import { cn } from '@/lib/cn';
import { Certificate, CertificateFrame } from './Certificate';
import { downloadPdf, downloadPng } from './exportCert';

export const certTitle = (c: CertificateDto) => (c.kind === 'expert' ? `Chứng chỉ chuyên gia ${c.subjectCode}` : `Giấy chứng nhận hoàn thành ${c.subjectCode}`);

/** Width of an element, kept up to date; works for elements that mount later (inside a modal). */
export function useWidth<T extends HTMLElement>() {
  const [w, setW] = useState(0);
  const ro = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: T | null) => {
    ro.current?.disconnect();
    ro.current = null;
    if (!el) return;
    setW(Math.floor(el.getBoundingClientRect().width));
    ro.current = new ResizeObserver(([e]) => setW(Math.floor(e!.contentRect.width)));
    ro.current.observe(el);
  }, []);
  useEffect(() => () => ro.current?.disconnect(), []);
  return [ref, w] as const;
}

/** Full-size copy off screen, used as the source for PNG and PDF. */
export function useExport(c: CertificateDto | undefined) {
  const toast = useToast();
  const [busy, setBusy] = useState<'png' | 'pdf' | null>(null);
  const node = useRef<HTMLDivElement>(null);
  const stage = c
    ? createPortal(
        <div className="cert-offstage" aria-hidden>
          <div ref={node}>
            <Certificate c={c} />
          </div>
        </div>,
        document.body,
      )
    : null;
  const run = async (kind: 'png' | 'pdf') => {
    const el = node.current?.firstElementChild as HTMLElement | null;
    if (!c || !el || busy) return;
    setBusy(kind);
    try {
      await (kind === 'pdf' ? downloadPdf(el, c) : downloadPng(el, c));
      toast.success(kind === 'pdf' ? 'Đã tải file PDF' : 'Đã tải ảnh PNG', certTitle(c));
    } catch {
      toast.error('Chưa tải được', 'Thử lại sau giây lát.');
    } finally {
      setBusy(null);
    }
  };
  return { stage, busy, run };
}

export function DownloadButtons({ busy, run, compact }: { busy: 'png' | 'pdf' | null; run: (k: 'png' | 'pdf') => void; compact?: boolean }) {
  return (
    <div className={cn('cv-dl', compact && 'is-compact')}>
      <button type="button" className="btn btn-primary" onClick={() => run('pdf')} disabled={Boolean(busy)}>
        {busy === 'pdf' ? <Loader2 className="ic ic-sm cv-spin" /> : <Download className="ic ic-sm" />}
        Tải PDF
      </button>
      <button type="button" className="btn btn-secondary" onClick={() => run('png')} disabled={Boolean(busy)}>
        {busy === 'png' ? <Loader2 className="ic ic-sm cv-spin" /> : <FileImage className="ic ic-sm" />}
        Tải ảnh PNG
      </button>
    </div>
  );
}

/** Shows one or more certificates full width, with tabs and downloads. */
export function CertificateViewer({ items, start = 0, open, onClose }: { items: CertificateDto[]; start?: number; open: boolean; onClose: () => void }) {
  const [i, setI] = useState(start);
  useEffect(() => {
    if (open) setI(start);
  }, [open, start]);
  const c = items[i];
  const [box, w] = useWidth<HTMLDivElement>();
  const { stage, busy, run } = useExport(open ? c : undefined);
  return (
    <Modal open={open} onClose={onClose} size="xl" className="cv-modal" title={c ? certTitle(c) : 'Chứng nhận'} description={c ? `${c.holderName} · cấp ngày ${new Date(c.issuedAt).toLocaleDateString('vi-VN')} · mã ${c.code}` : undefined} footer={<DownloadButtons busy={busy} run={run} />}>
      {items.length > 1 && (
        <div className="cv-tabs" role="tablist">
          {items.map((x, k) => (
            <button key={x.id} type="button" role="tab" aria-selected={k === i} className={cn(k === i && 'is-on')} onClick={() => setI(k)}>
              {x.kind === 'expert' ? 'Chứng chỉ chuyên gia' : 'Giấy chứng nhận hoàn thành'}
            </button>
          ))}
        </div>
      )}
      <div ref={box} className="cv-box">
        {c && w > 0 && <CertificateFrame key={c.id} c={c} width={w} className="cv-cert" />}
      </div>
      {stage}
    </Modal>
  );
}
