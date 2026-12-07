import { useState } from "react";
import { Download, Film } from "lucide-react";
import type { DocumentDetailDto } from "@kaned/shared";
import { cn } from "@/lib/cn";
import { AmbientToggle, AmbientVideo } from "@/components/ui/Ambient";
import { useAmbient, useAmbientPage } from "@/lib/ambientPref";

/**
 * A video file uploaded from a computer: plays in the page, with the light around it that follows the picture.
 * On the document page (`page`) it is shown like a theatre: no box, the title bar only on hover, and with
 * "Ánh sáng nền" on the whole page goes dark so the light spreads over it.
 */
export function VideoViewer({
  doc,
  onDownload,
  page,
}: {
  doc: DocumentDetailDto;
  onDownload: () => void;
  page?: boolean;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ambient] = useAmbient();
  useAmbientPage(Boolean(page) && ambient);
  return (
    <section
      className={cn("panel link-viewer", page && "is-theater")}
      aria-label="Xem video"
    >
      <header className="lv-bar">
        <span className="lv-ic">
          <Film className="ic ic-sm" />
        </span>
        <div className="lv-where">
          <b>Video</b>
          <span className="clamp-1">{doc.title}</span>
        </div>
        <span className="spacer" />
        <AmbientToggle />
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={onDownload}
        >
          <Download className="ic ic-sm" />
          Tải về
        </button>
      </header>
      <div className={cn("lv-stage is-video", ambient && "is-ambient")}>
        <div className={cn("lv-frame", loaded && "is-loaded")}>
          <div className="lv-loading" aria-hidden>
            <span className="spin" />
            Đang mở video…
          </div>
          {failed ? (
            <div className="lv-loading" style={{ opacity: 1 }}>
              Không phát được video. Bấm Tải về để xem.
            </div>
          ) : (
            <AmbientVideo
              src={doc.fileUrl}
              poster={doc.thumbnailUrl ?? undefined}
              onReady={() => setLoaded(true)}
              onFail={() => setFailed(true)}
            />
          )}
        </div>
      </div>
    </section>
  );
}
