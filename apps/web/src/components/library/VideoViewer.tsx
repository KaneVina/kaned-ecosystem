import { useState } from 'react';
import { Download, Film, RotateCw, VideoOff } from 'lucide-react';
import type { DocumentDetailDto } from '@kaned/shared';
import { cn } from '@/lib/cn';
import { AmbientToggle, AmbientVideo } from '@/components/ui/Ambient';
import { useAmbient, useAmbientPage } from '@/lib/ambientPref';

/**
 * Shown in the player's place when a video cannot play: it keeps the player's size, so nothing
 * collapses or spills over the page, and offers the ways forward (try again, download).
 */
export function VideoUnavailable({ onRetry, onDownload }: { onRetry?: () => void; onDownload?: () => void }) {
  return (
    <div className="lv-vfail" role="alert">
      <span className="lv-vfail-ic" aria-hidden>
        <VideoOff className="ic" />
      </span>
      <b>Không phát được video này</b>
      <p>{onDownload ? 'Trình phát chưa mở được tệp. Hãy thử lại sau ít phút, hoặc tải video về để xem trên máy.' : 'Trình phát chưa mở được tệp. Hãy thử lại sau ít phút.'}</p>
      {(onRetry || onDownload) && (
        <div className="lv-vfail-act">
          {onRetry && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
              <RotateCw className="ic ic-sm" />
              Thử lại
            </button>
          )}
          {onDownload && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onDownload}>
              <Download className="ic ic-sm" />
              Tải video về
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * A video file uploaded from a computer: plays in the page, with the light around it that follows the picture.
 * On the document page (`page`) it is shown like a theatre: no box, as wide as the page, its title bar under it,
 * and with "Ánh sáng nền" on the whole page goes dark so the light spreads over it.
 * `fill`: inside a box of fixed height (the quick preview modal), the player fits the room it is given.
 */
export function VideoViewer({ doc, page, fill, onDownload }: { doc: DocumentDetailDto; page?: boolean; fill?: boolean; onDownload?: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Bumped by "Thử lại", so the player is made again from scratch. */
  const [attempt, setAttempt] = useState(0);
  const [ambient] = useAmbient();
  useAmbientPage(Boolean(page) && ambient && !failed);
  const retry = () => {
    setFailed(false);
    setLoaded(false);
    setAttempt((n) => n + 1);
  };
  return (
    <section className={cn('panel link-viewer', page && 'is-theater', fill && 'is-fill')} aria-label="Xem video">
      <header className="lv-bar">
        <span className="lv-ic">
          <Film className="ic ic-sm" />
        </span>
        <div className="lv-where">
          <b>Video</b>
          <span className="clamp-1">{doc.title}</span>
        </div>
        <span className="spacer" />
        {!failed && <AmbientToggle />}
      </header>
      <div className={cn('lv-stage is-video', ambient && !failed && 'is-ambient')}>
        <div className={cn('lv-frame', loaded && 'is-loaded', failed && 'is-failed')}>
          {failed ? (
            <VideoUnavailable onRetry={retry} onDownload={onDownload} />
          ) : (
            <>
              <div className="lv-loading" aria-hidden>
                <span className="spin" />
                Đang mở video…
              </div>
              <AmbientVideo key={attempt} src={doc.fileUrl} poster={doc.thumbnailUrl ?? undefined} onReady={() => setLoaded(true)} onFail={() => setFailed(true)} />
            </>
          )}
        </div>
      </div>
    </section>
  );
}
