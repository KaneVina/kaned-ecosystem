import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bookmark,
  BookmarkCheck,
  Download,
  ExternalLink,
  Eye,
  FileQuestion,
  Lock,
  ShieldCheck,
  X,
} from "lucide-react";
import type { DocumentSummaryDto } from "@kaned/shared";
import { Modal } from "@/components/ui/Modal";
import { FileIcon } from "@/components/ui/FileBadge";
import { RatingInline } from "@/components/ui/Stars";
import { GithubViewer } from "@/components/library/GithubViewer";
import { EmbedFrame, LinkViewer } from "@/components/library/LinkViewer";
import { FileViewer, fileEmbedUrl } from "@/components/library/FileViewer";
import { VideoViewer } from "@/components/library/VideoViewer";
import { Skeleton } from "@/components/ui/Feedback";
import {
  detectLinkProvider,
  googleFileEmbed,
  isPreviewableLink,
} from "@kaned/shared";
import { useGithubDocument } from "@/components/library/useGithubDocument";
import { useDocument, useDownload } from "@/features/library/queries";
import { fmtBytes, fmtInt, timeAgo } from "@/lib/format";
import { cn } from "@/lib/cn";

/** Honest stand-in when the real file cannot be shown here: the facts we know, and the ways to open it. */
function NoPreview({
  doc,
  onDownload,
  link,
}: {
  doc: DocumentSummaryDto;
  onDownload: () => void;
  link?: boolean;
}) {
  return (
    <div className="pv-nopv">
      <FileQuestion className="ic" aria-hidden />
      <div>
        <b>
          {link
            ? "Tài liệu này nằm ở trang khác"
            : "Chưa có bản xem trước cho tệp này"}
        </b>
        <p>
          {link
            ? "Trang chứa tài liệu không cho hiển thị bên trong Kaned. Mở liên kết gốc để xem."
            : "Kaned chưa dựng được bản xem trước. Tải tệp về hoặc mở trang chi tiết để xem."}
        </p>
        <dl className="pv-facts">
          <div>
            <dt>Tên</dt>
            <dd>{doc.title}</dd>
          </div>
          <div>
            <dt>Định dạng</dt>
            <dd>{doc.format === "LINK" ? "Liên kết" : doc.format}</dd>
          </div>
          {!link && doc.fileBytes > 0 && (
            <div>
              <dt>Dung lượng</dt>
              <dd>{fmtBytes(doc.fileBytes)}</dd>
            </div>
          )}
          {doc.pages ? (
            <div>
              <dt>Số trang</dt>
              <dd>{fmtInt(doc.pages)}</dd>
            </div>
          ) : null}
          <div>
            <dt>Người đăng</dt>
            <dd>{doc.uploader.name}</dd>
          </div>
        </dl>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={onDownload}
        >
          {link ? (
            <ExternalLink className="ic ic-sm" />
          ) : (
            <Download className="ic ic-sm" />
          )}
          {link ? "Mở liên kết gốc" : "Tải xuống"}
        </button>
      </div>
    </div>
  );
}

/** A Google Drive, Docs, Slides or Sheets file in a sandboxed frame, with a way out if it is private. */
function GoogleEmbed({
  doc,
  url,
  onOpen,
}: {
  doc: DocumentSummaryDto;
  url: string;
  onOpen: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const [late, setLate] = useState(false);
  useEffect(() => {
    setLoaded(false);
    setLate(false);
    const t = window.setTimeout(() => setLate(true), 9000);
    return () => window.clearTimeout(t);
  }, [url]);
  const provider = detectLinkProvider(url);
  return (
    <div className="pv-link">
      <section className="panel link-viewer" aria-label="Xem tài liệu">
        <EmbedFrame
          provider={provider}
          title={doc.title}
          sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-presentation"
          onLoaded={() => setLoaded(true)}
        />
        <p className={cn("lv-note pv-private", late && !loaded && "is-late")}>
          <Lock className="ic ic-xs" aria-hidden />
          <span>
            Tài liệu chưa mở quyền xem công khai? Nếu khung trống, chủ tài liệu
            cần bật “Bất kỳ ai có đường liên kết”.
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onOpen}
          >
            <ExternalLink className="ic ic-sm" />
            Mở liên kết gốc
          </button>
        </p>
      </section>
    </div>
  );
}

/** An uploaded file shown the way its detail page shows it; no drawn pages. */
function FilePreview({
  doc,
  onDownload,
}: {
  doc: DocumentSummaryDto;
  onDownload: () => void;
}) {
  const detail = useDocument(doc.id);
  if (detail.isLoading) {
    return (
      <div className="pv-link">
        <Skeleton style={{ height: "min(60vh, 520px)", borderRadius: 14 }} />
      </div>
    );
  }
  if (detail.data?.format === "VIDEO") {
    return (
      <div className="pv-link">
        <VideoViewer doc={detail.data} onDownload={onDownload} />
      </div>
    );
  }
  const embed = detail.data ? fileEmbedUrl(detail.data) : null;
  if (detail.data && embed) {
    return (
      <div className="pv-link">
        <FileViewer
          doc={detail.data}
          embedUrl={embed}
          onDownload={onDownload}
        />
      </div>
    );
  }
  return <NoPreview doc={doc} onDownload={onDownload} />;
}

/** Full-size preview in a modal, opened from the eye button on a card. */
export function QuickPreview({
  doc,
  onClose,
  onToggleBookmark,
  onDownload,
  downloading,
}: {
  doc: DocumentSummaryDto | null;
  onClose: () => void;
  onToggleBookmark: (id: string) => void;
  onDownload: (doc: DocumentSummaryDto) => void;
  downloading?: boolean;
}) {
  // A GitHub document previews as its real file list, and downloads from GitHub.
  const { mutate: count } = useDownload();
  const docId = doc?.id;
  const onCount = useCallback(() => docId && count(docId), [docId, count]);
  const gh = useGithubDocument(
    doc?.format === "GITHUB"
      ? { format: doc.format, fileUrl: doc.linkUrl ?? "" }
      : null,
    onCount,
  );
  const ghBusy = Boolean(gh.job && gh.target && gh.job.path === gh.target.path);

  return (
    <Modal open={Boolean(doc)} onClose={onClose} title="" size="xl" bare>
      {doc && (
        <div className="preview-modal-inner">
          <div className="pv-head">
            <FileIcon format={doc.format} />
            <div className="pv-titles">
              <h2 className="t-h3 clamp-2">{doc.title}</h2>
              <p className="t-small">
                {doc.subject.nameVi}, {doc.university.name}. {doc.uploader.name}{" "}
                chia sẻ {timeAgo(doc.createdAt)}
              </p>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              aria-label="Đóng xem trước"
            >
              <X className="ic" />
            </button>
          </div>
          {doc.internal ? (
            <div className="pv-internal">
              <ShieldCheck className="ic" />
              <div>
                <b>Tài liệu lưu hành nội bộ</b>
                <p>
                  Mở trang tài liệu để xem.{" "}
                  {doc.allowDownload
                    ? ""
                    : "Chỉ xem trong Kaned, không tải về hay mở liên kết gốc."}
                </p>
                <Link
                  to={`/app/library/${doc.id}`}
                  className="btn btn-primary btn-sm"
                  onClick={onClose}
                >
                  Mở trang tài liệu
                </Link>
              </div>
            </div>
          ) : gh.target ? (
            <div className="pv-github">
              <GithubViewer gh={gh} />
            </div>
          ) : doc.format === "LINK" &&
            doc.linkUrl &&
            isPreviewableLink(doc.linkUrl) ? (
            <div className="pv-link">
              <LinkViewer
                doc={doc}
                url={doc.linkUrl}
                onOpen={() => onDownload(doc)}
              />
            </div>
          ) : doc.format === "LINK" &&
            doc.linkUrl &&
            googleFileEmbed(doc.linkUrl) ? (
            <GoogleEmbed
              doc={doc}
              url={doc.linkUrl}
              onOpen={() => onDownload(doc)}
            />
          ) : doc.format === "LINK" ? (
            <NoPreview doc={doc} link onDownload={() => onDownload(doc)} />
          ) : (
            <FilePreview doc={doc} onDownload={() => onDownload(doc)} />
          )}
          <div className="modal-foot">
            <div className="pv-stats">
              <RatingInline value={doc.ratingAvg} count={doc.ratingCount} />
              <span className="stat-inline">
                <Download className="ic" />
                {fmtInt(doc.downloads)}
              </span>
              <span className="stat-inline">
                <Eye className="ic" />
                {fmtInt(doc.views)}
              </span>
            </div>
            <span className="spacer" />
            <Link
              className="btn btn-ghost"
              to={`/app/library/${doc.id}`}
              onClick={onClose}
            >
              Mở chi tiết
            </Link>
            <button
              type="button"
              className={cn("btn btn-secondary", doc.isBookmarked && "is-on")}
              aria-pressed={Boolean(doc.isBookmarked)}
              onClick={() => onToggleBookmark(doc.id)}
            >
              {doc.isBookmarked ? (
                <BookmarkCheck className="ic ic-sm" />
              ) : (
                <Bookmark className="ic ic-sm" />
              )}
              {doc.isBookmarked ? "Đã lưu" : "Lưu"}
            </button>
            {gh.target && gh.primary ? (
              <button
                type="button"
                className={cn("btn btn-primary", ghBusy && "is-loading")}
                onClick={gh.primary.run}
                disabled={Boolean(gh.job)}
              >
                <Download className="ic ic-sm" />
                {gh.primary.label}
              </button>
            ) : doc.allowDownload === false ? null : (
              <button
                type="button"
                className={cn("btn btn-primary", downloading && "is-loading")}
                onClick={() => onDownload(doc)}
              >
                <Download className="ic ic-sm" />
                Tải xuống
              </button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
