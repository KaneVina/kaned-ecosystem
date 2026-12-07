import { useState } from 'react';
import { Download, Film } from 'lucide-react';
import type { DocumentDetailDto } from '@kaned/shared';
import { cn } from '@/lib/cn';
import { AmbientVideo } from '@/components/ui/Ambient';

/** A video file uploaded from a computer: plays in the page, with the light around it that follows the picture. */
export function VideoViewer({ doc, onDownload }: { doc: DocumentDetailDto; onDownload: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <section className="panel link-viewer" aria-label="Xem video">
      <header className="lv-bar">
        <span className="lv-ic">
          <Film className="ic ic-sm" />
        </span>
        <div className="lv-where">
          <b>Video</b>
          <span className="clamp-1">{doc.title}</span>
        </div>
        <span className="spacer" />
        <button type="button" className="btn btn-primary btn-sm" onClick={onDownload}>
          <Download className="ic ic-sm" />
          Tải về
        </button>
      </header>
      <div className={cn('lv-frame', loaded && 'is-loaded')} style={{ height: 'min(84vh, 820px)', maxHeight: 'none' }}>
        <div className="lv-loading" aria-hidden>
          <span className="spin" />
          Đang mở video…
        </div>
        {failed ? (
          <div className="lv-loading" style={{ opacity: 1 }}>
            Không phát được video. Bấm Tải về để xem.
          </div>
        ) : (
          <AmbientVideo src={doc.fileUrl} poster={doc.thumbnailUrl ?? undefined} onReady={() => setLoaded(true)} onFail={() => setFailed(true)} />
        )}
      </div>
    </section>
  );
}
