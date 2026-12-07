import { useRef, useState } from "react";
import { FileText, Film, Maximize2 } from "lucide-react";
import {
  linkProviderLabel,
  type DocumentDetailDto,
  type LinkProviderId,
  type ProtectedEmbedDto,
} from "@kaned/shared";
import { ProviderIcon } from "./LinkViewer";
import { cn } from "@/lib/cn";
import { Watermark } from "./Watermark";
import { DocxView } from "./DocxView";
import {
  AmbientToggle,
  AmbientVideo,
  ImageGlow,
} from "@/components/ui/Ambient";
import { useAmbient, useAmbientPage } from "@/lib/ambientPref";
import { BASE_URL } from "@/lib/api";

/**
 * An internal document, shown through Kaned's own embed page (see the API's
 * embed.ts): no original address, no "open in new tab", no download. Links
 * run in a sandbox that cannot open pop-ups or leave the page.
 */
export function ProtectedViewer({
  doc,
  embed,
}: {
  doc: DocumentDetailDto;
  embed: ProtectedEmbedDto;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  /** Word files are drawn in the page; if that fails, the server's reading page takes over. */
  const [docxFailed, setDocxFailed] = useState(false);
  const asDocx = Boolean(embed.docx) && !docxFailed;
  const asVideo = Boolean(embed.video);
  const [videoFailed, setVideoFailed] = useState(false);
  const isFile = embed.provider === "file";
  const provider = isFile ? null : (embed.provider as LinkProviderId);
  const [ambient] = useAmbient();
  // A video gets the soft light around it, from the cover Kaned serves itself (the original address stays hidden).
  const canGlow = provider === "youtube" && Boolean(doc.thumbnailUrl);
  const glow = canGlow && ambient;
  // Videos are shown like a theatre: no box, the title bar only on hover, the page dark when the light is on.
  const theater = asVideo || provider === "youtube";
  useAmbientPage(theater && ambient);

  return (
    <section
      className={cn("panel link-viewer is-protected", theater && "is-theater")}
      aria-label="Xem tài liệu"
    >
      <header className="lv-bar">
        <span className={cn("lv-ic", provider && `is-${provider}`)}>
          {provider ? (
            <ProviderIcon
              p={{
                id: provider,
                label: linkProviderLabel(provider),
                host: "",
                embedUrl: null,
                ratio: 1,
              }}
            />
          ) : asVideo ? (
            <Film className="ic ic-sm" />
          ) : (
            <FileText className="ic ic-sm" />
          )}
        </span>
        <div className="lv-where">
          <b>{embed.label}</b>
          <span className="clamp-1">{doc.title}</span>
        </div>
        <span className="spacer" />
        {theater && <AmbientToggle />}
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => box.current?.requestFullscreen?.()}
        >
          <Maximize2 className="ic ic-sm" />
          Toàn màn hình
        </button>
      </header>
      <div
        className={cn(
          "lv-stage",
          embed.tall && "is-tall",
          asVideo && "is-video",
          theater && ambient && "is-ambient",
        )}
        ref={box}
      >
        <div
          className={cn("lv-frame", loaded && "is-loaded")}
          style={
            asVideo
              ? undefined
              : isFile
                ? { height: "min(86vh, 1100px)" }
                : { aspectRatio: String(embed.ratio) }
          }
        >
          {glow && (
            <ImageGlow srcs={[`${BASE_URL}/api/documents/${doc.id}/cover`]} />
          )}
          <div className="lv-loading" aria-hidden>
            <span className="spin" />
            Đang mở {embed.label.toLowerCase()}…
          </div>
          {asVideo ? (
            videoFailed ? (
              <div className="lv-loading" style={{ opacity: 1 }}>
                Không mở được video này.
              </div>
            ) : (
              <AmbientVideo
                src={embed.video!}
                poster={
                  doc.thumbnailUrl
                    ? `${BASE_URL}/api/documents/${doc.id}/cover`
                    : undefined
                }
                protect
                onReady={() => setLoaded(true)}
                onFail={() => setVideoFailed(true)}
              />
            )
          ) : asDocx ? (
            <DocxView
              src={embed.docx!}
              onReady={() => setLoaded(true)}
              onFail={() => setDocxFailed(true)}
            />
          ) : (
            <iframe
              src={embed.src}
              title={doc.title}
              // The browser's PDF viewer refuses to run sandboxed; files get their own guards in the embed page.
              sandbox={
                isFile
                  ? undefined
                  : "allow-scripts allow-same-origin allow-presentation"
              }
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              onLoad={() => setLoaded(true)}
            />
          )}
          <Watermark />
        </div>
      </div>
    </section>
  );
}
