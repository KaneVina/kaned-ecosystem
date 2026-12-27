import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, FileDown, FileText, Maximize2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { marked } from 'marked';
import { Panel } from '@/components/ui/Panel';
import { Button } from '@/components/ui/Button';
import { ErrorState, Skeleton } from '@/components/ui/Feedback';
import { DocxView } from '@/components/library/DocxView';
import { PAGE_CSS } from '@/components/library/FileViewer';
import { Watermark } from '@/components/library/Watermark';
import { cn } from '@/lib/cn';
import { useEntityTitle } from '@/lib/pageTitle';
import { useToast } from '@/providers/ToastProvider';
import { exportFile } from './exportFile';
import { offline, useOffline, type Opened } from './offline';
import { UnlockForm } from './Unlock';
import { VaultError } from './vault/crypto';
import { problem } from './wording';
import './offline.css';

const PdfView = lazy(() => import('./PdfView'));

/** Uploaded pages and notes are shown in a frame where nothing runs, as on the document's own page. */
function TextView({ opened, onReady }: { opened: Opened; onReady: () => void }) {
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void opened.blob.text().then(async (text) => {
      const page = opened.file.format === 'MD' ? `<!doctype html><meta charset="utf-8"><base target="_blank"><style>${PAGE_CSS}</style>${await marked.parse(text)}` : text;
      if (alive) setHtml(page);
    });
    return () => {
      alive = false;
    };
  }, [opened]);
  return html === null ? null : <iframe srcDoc={html} sandbox="allow-popups" title={opened.file.title} onLoad={onReady} />;
}

function Content({ opened, url }: { opened: Opened; url: string }) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const { file, blob } = opened;
  const onReady = () => setReady(true);
  const onFail = () => setFailed(true);
  const view =
    file.format === 'PDF' ? (
      <Suspense fallback={null}>
        <PdfView blob={blob} onReady={onReady} onFail={onFail} />
      </Suspense>
    ) : file.ext === 'docx' ? (
      <DocxView src={url} onReady={onReady} onFail={onFail} />
    ) : file.format === 'HTML' || file.format === 'MD' ? (
      <TextView opened={opened} onReady={onReady} />
    ) : file.format === 'VIDEO' ? (
      <video className="ofl-video" src={url} controls playsInline onLoadedMetadata={onReady} onError={onFail} />
    ) : null;

  if (!view || failed)
    return (
      <div className="ofl-noview">
        <FileText className="ic ic-xl" />
        <h2 className="t-h3">{failed ? 'Không hiển thị được tệp này' : `Chưa xem được ${file.format} khi ngoại tuyến`}</h2>
        <p className="t-small">Tệp vẫn nguyên vẹn. Xuất ra máy rồi mở bằng ứng dụng tương ứng.</p>
        <Button icon={<FileDown className="ic ic-sm" />} onClick={() => exportFile(opened)}>
          Xuất tệp gốc
        </Button>
      </div>
    );
  return (
    <div className={cn('lv-frame ofl-frame', ready && 'is-loaded')}>
      <div className="lv-loading" aria-hidden>
        <span className="spin" />
        Đang mở tài liệu…
      </div>
      {view}
      {file.internal && <Watermark />}
    </div>
  );
}

/** /app/offline/:id: one saved document, decrypted in memory after every piece has been checked. */
export default function OfflineViewerPage() {
  const { id = '' } = useParams();
  const { phase, jobs } = useOffline();
  const toast = useToast();
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<{ opened: Opened; url: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [round, setRound] = useState(0);
  useEntityTitle(view?.opened.file.title);

  useEffect(() => {
    if (phase !== 'open') return;
    let dead = false;
    let url = '';
    setError(null);
    offline.open(id).then(
      (opened) => {
        if (dead) return;
        url = URL.createObjectURL(opened.blob);
        setView({ opened, url });
        if (opened.repaired) toast.success('Đã vá phần bị hỏng', 'Dữ liệu trên máy không khớp nên Kaned đã tải lại từ máy chủ.');
      },
      (e) => !dead && setError(e),
    );
    return () => {
      dead = true;
      setView(null);
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, phase, round]);

  const back = (
    <Link to="/app/offline" className="link ofl-back">
      <ArrowLeft className="ic ic-sm" />
      Học ngoại tuyến
    </Link>
  );
  const frame = (children: React.ReactNode) => (
    <div className="container ofl-page">
      {back}
      {children}
    </div>
  );

  if (phase === 'locked') return frame(<Panel className="panel-pad ofl-locked"><UnlockForm onOpen={offline.unlock} /></Panel>);
  if (error || phase === 'none' || phase === 'damaged') {
    const tampered = error instanceof VaultError && error.code === 'TAMPERED';
    return frame(
      <Panel>
        {tampered ? (
          <div className="ofl-noview is-bad" role="alert">
            <ShieldAlert className="ic ic-xl" />
            <h2 className="t-h3">Dữ liệu trên máy đã bị thay đổi</h2>
            <p className="t-small">Kaned không mở để bạn không đọc phải nội dung sai. {navigator.onLine ? 'Hãy thử tải lại.' : 'Kết nối mạng rồi mở lại, phần hỏng sẽ được tự tải lại.'}</p>
            <Button onClick={() => setRound((n) => n + 1)}>Thử lại</Button>
          </div>
        ) : (
          <ErrorState title="Không mở được tài liệu" description={error ? problem(error) : 'Tài liệu này chưa được lưu trên máy.'} onRetry={error ? () => setRound((n) => n + 1) : undefined} />
        )}
      </Panel>,
    );
  }
  if (!view) {
    const share = jobs[id]?.share ?? 0;
    return frame(
      <>
        <p className="t-small" role="status">
          Đang giải mã và kiểm tra… {share ? `${Math.round(share * 100)}%` : ''}
        </p>
        <Skeleton style={{ height: '70vh', borderRadius: 14 }} />
      </>,
    );
  }
  const { opened, url } = view;
  const { file } = opened;
  return frame(
    <>
      <h1 className="t-h2 ofl-h">{file.title}</h1>
      <section className="panel link-viewer" aria-label="Xem tài liệu">
        <header className="lv-bar">
          <span className="lv-ic is-ok">
            <ShieldCheck className="ic ic-sm" />
          </span>
          <div className="lv-where">
            <b>Nguyên vẹn</b>
            <span title={`SHA-256: ${file.sha256}`}>
              {file.pieces.length > 1 ? `Khớp cả ${file.pieces.length} phần` : 'Khớp'} với bản trên máy chủ · {file.sha256.slice(0, 12)}
            </span>
          </div>
          <span className="spacer" />
          <Button variant="ghost" size="sm" icon={<FileDown className="ic ic-sm" />} onClick={() => exportFile(opened)}>
            Xuất tệp gốc
          </Button>
          <Button variant="secondary" size="sm" icon={<Maximize2 className="ic ic-sm" />} onClick={() => void box.current?.requestFullscreen?.()}>
            Toàn màn hình
          </Button>
        </header>
        <div ref={box} className="ofl-stage">
          <Content opened={opened} url={url} />
        </div>
      </section>
    </>,
  );
}
