import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { marked } from "marked";
import { Download, ExternalLink, X } from "lucide-react";
import { githubPageUrl, githubRawUrl, type GithubTarget } from "@kaned/shared";
import { fmtBytes } from "@/lib/format";
import { useScrollLock } from "@/lib/scrollLock";
import { AmbientVideo } from "@/components/ui/Ambient";
import "./githubPreview.css";

type Kind = "pdf" | "office" | "image" | "md" | "text" | "video" | "audio";
const EXT: Record<string, Kind> = {
  pdf: "pdf",
  doc: "office",
  docx: "office",
  ppt: "office",
  pptx: "office",
  xls: "office",
  xlsx: "office",
  png: "image",
  jpg: "image",
  jpeg: "image",
  gif: "image",
  webp: "image",
  svg: "image",
  bmp: "image",
  md: "md",
  markdown: "md",
  txt: "text",
  csv: "text",
  json: "text",
  xml: "text",
  yml: "text",
  yaml: "text",
  log: "text",
  sql: "text",
  ini: "text",
  env: "text",
  mp4: "video",
  webm: "video",
  mov: "video",
  mp3: "audio",
  wav: "audio",
  m4a: "audio",
  ogg: "audio",
};
const MAX_TEXT = 1_500_000;

/** What kind of inline preview a file gets, or null when it only opens on GitHub. */
export function previewKind(name: string, size?: number): Kind | null {
  const k = EXT[name.split(".").pop()?.toLowerCase() ?? ""] ?? null;
  if ((k === "text" || k === "md") && size && size > MAX_TEXT) return null;
  return k;
}

/** A file from the repository shown inside Kaned: PDF and Office through free viewers, the rest natively. */
export function GithubPreview({
  target,
  gitRef,
  path,
  size,
  onDownload,
  onClose,
}: {
  target: GithubTarget;
  gitRef: string | null;
  path: string;
  size?: number;
  onDownload: () => void;
  onClose: () => void;
}) {
  useScrollLock(true);
  const name = path.split("/").pop() ?? path;
  const kind = previewKind(name, size);
  const raw = githubRawUrl(target, path, gitRef);
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  useEffect(() => {
    if (kind !== "md" && kind !== "text") return;
    let alive = true;
    fetch(raw)
      .then((r) =>
        r.ok ? r.text() : Promise.reject(new Error(String(r.status))),
      )
      .then((t) => alive && setText(t))
      .catch(() => alive && setFailed(true))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [kind, raw]);

  // PDFs go through Google's viewer: phones (Android Chrome) can't show a PDF inside a page by themselves.
  const frame =
    kind === "pdf"
      ? `https://docs.google.com/viewer?embedded=true&url=${encodeURIComponent(raw)}`
      : kind === "office"
        ? `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(raw)}`
        : null;

  let body: React.ReactNode;
  if (failed) {
    body = (
      <div className="ghp-msg">
        <p>Không xem trước được tệp này.</p>
        <a
          className="btn btn-secondary btn-sm"
          href={githubPageUrl({ ...target, kind: "file", path }, gitRef)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Mở trên GitHub
        </a>
      </div>
    );
  } else if (frame) {
    body = (
      <iframe
        className="ghp-frame"
        src={frame}
        title={name}
        onLoad={() => setLoading(false)}
      />
    );
  } else if (kind === "image") {
    body = (
      <div className="ghp-img">
        <img
          src={raw}
          alt={name}
          onLoad={() => setLoading(false)}
          onError={() => setFailed(true)}
        />
      </div>
    );
  } else if (kind === "video") {
    body = (
      <AmbientVideo
        src={raw}
        toggle
        onReady={() => setLoading(false)}
        onFail={() => setFailed(true)}
      />
    );
  } else if (kind === "audio") {
    body = (
      <div className="ghp-msg">
        <audio
          src={raw}
          controls
          onLoadedData={() => setLoading(false)}
          onError={() => setFailed(true)}
        />
      </div>
    );
  } else if (kind === "md" && text != null) {
    body = (
      <article
        className="ghp-md md-body"
        dangerouslySetInnerHTML={{
          __html: marked.parse(text, { async: false }) as string,
        }}
      />
    );
  } else if (kind === "text" && text != null) {
    body = <pre className="ghp-text">{text}</pre>;
  } else body = null;

  return createPortal(
    <div
      className="ghp"
      role="dialog"
      aria-modal="true"
      aria-label={`Xem ${name}`}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="ghp-card">
        <header className="ghp-head">
          <div className="ghp-title">
            <b>{name}</b>
            <small>
              {path.includes("/")
                ? path.slice(0, path.lastIndexOf("/"))
                : target.repo}
              {size ? ` · ${fmtBytes(size)}` : ""}
            </small>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onDownload}
            aria-label={`Tải ${name}`}
            data-tip="Tải về"
          >
            <Download className="ic ic-sm" />
          </button>
          <a
            className="icon-btn"
            href={githubPageUrl({ ...target, kind: "file", path }, gitRef)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Mở trên GitHub"
            data-tip="Mở trên GitHub"
          >
            <ExternalLink className="ic ic-sm" />
          </a>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Đóng"
          >
            <X className="ic" />
          </button>
        </header>
        <div className="ghp-body">
          {loading && !failed && (
            <span className="ghp-spin spin" aria-label="Đang tải" />
          )}
          {body}
        </div>
      </div>
    </div>,
    document.body,
  );
}
