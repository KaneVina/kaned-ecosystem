import { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const PAGE_MARK = "[[KANED-PAGE]]";
const PAGES_MARK = "[[KANED-PAGES]]";

/**
 * docx-preview drops page-number fields (PAGE / NUMPAGES), so headers and footers
 * lose their numbers. Before rendering, each such field's visible result is swapped
 * for a marker, and the markers are filled in per page afterwards.
 */
function markPageFields(root: Element) {
  const doc = root.ownerDocument;
  const kind = (instr: string) => {
    const m = /^\s*(NUMPAGES|PAGE)\b/i.exec(instr);
    return m ? (m[1].toUpperCase() === "PAGE" ? PAGE_MARK : PAGES_MARK) : null;
  };
  const textRun = (mark: string, from: Element | null) => {
    const r = doc.createElementNS(W, "w:r");
    const pr = from?.getElementsByTagNameNS(W, "rPr")[0];
    if (pr) r.appendChild(pr.cloneNode(true));
    const t = doc.createElementNS(W, "w:t");
    t.textContent = mark;
    r.appendChild(t);
    return r;
  };
  // Simple fields: <w:fldSimple w:instr=" PAGE ">…</w:fldSimple>
  for (const f of Array.from(root.getElementsByTagNameNS(W, "fldSimple"))) {
    const mark = kind(
      f.getAttributeNS(W, "instr") ?? f.getAttribute("w:instr") ?? "",
    );
    if (mark)
      f.parentNode?.replaceChild(
        textRun(mark, f.getElementsByTagNameNS(W, "r")[0] ?? null),
        f,
      );
  }
  // Complex fields: begin … instrText … separate … result runs … end
  type Field = {
    instr: string;
    mark: string | null;
    phase: "instr" | "result";
    begin: Element;
    result: Element[];
  };
  const stack: Field[] = [];
  for (const run of Array.from(root.getElementsByTagNameNS(W, "r"))) {
    const ch = run.getElementsByTagNameNS(W, "fldChar")[0];
    const type = ch
      ? (ch.getAttributeNS(W, "fldCharType") ??
        ch.getAttribute("w:fldCharType"))
      : null;
    const top = stack[stack.length - 1];
    if (type === "begin") {
      stack.push({
        instr: "",
        mark: null,
        phase: "instr",
        begin: run,
        result: [],
      });
    } else if (type === "separate" && top) {
      top.mark = kind(top.instr);
      top.phase = "result";
    } else if (type === "end" && top) {
      stack.pop();
      if (top.mark || (top.phase === "instr" && kind(top.instr))) {
        const mark = top.mark ?? kind(top.instr)!;
        const [first, ...rest] = top.result;
        if (first) {
          for (const t of Array.from(first.getElementsByTagNameNS(W, "t")))
            t.remove();
          const t = doc.createElementNS(W, "w:t");
          t.textContent = mark;
          first.appendChild(t);
          for (const r of rest)
            for (const t of Array.from(r.getElementsByTagNameNS(W, "t")))
              t.remove();
        } else {
          run.parentNode?.insertBefore(
            textRun(mark, top.begin),
            run.nextSibling,
          );
        }
      }
    } else if (top) {
      const instr = run.getElementsByTagNameNS(W, "instrText")[0];
      if (instr && top.phase === "instr") top.instr += instr.textContent ?? "";
      else if (top.phase === "result" && top.mark) top.result.push(run);
    }
  }
}

/** Fills the markers: each page gets its own number, and the total. */
function fillPageNumbers(host: HTMLElement) {
  const pages = [...host.querySelectorAll<HTMLElement>("section.docx")];
  pages.forEach((page, i) => {
    const walk = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const v = n.nodeValue ?? "";
      if (v.includes("[[KANED-"))
        n.nodeValue = v
          .split(PAGE_MARK)
          .join(String(i + 1))
          .split(PAGES_MARK)
          .join(String(pages.length));
    }
  });
}

/**
 * Draws a Word file in its own layout — page size and margins, fonts, sizes,
 * colours, tables, headers and footers — using docx-preview (loaded only when
 * needed). Pages shrink to fit narrow screens. Copying, dragging and the
 * right-click menu are turned off: this is for reading inside Kaned.
 */
export function DocxView({
  src,
  onReady,
  onFail,
}: {
  src: string;
  onReady: () => void;
  onFail: () => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  /** The zoom that fits the page to the frame, and the reader's own zoom on top of it. */
  const fitRef = useRef(1);
  const [zoom, setZoom] = useState(1);
  const [ready, setReady] = useState(false);
  const zoomRef = useRef(1);
  zoomRef.current = zoom;
  const apply = () => {
    if (host.current)
      host.current.style.zoom = String(fitRef.current * zoomRef.current);
  };

  useEffect(() => {
    let dead = false;
    let ro: ResizeObserver | null = null;
    (async () => {
      try {
        const [{ parseAsync, renderDocument }, res] = await Promise.all([
          import("docx-preview"),
          fetch(src, { credentials: "same-origin" }),
        ]);
        if (!res.ok) throw new Error(String(res.status));
        const blob = await res.blob();
        if (dead || !host.current) return;
        const opts = {
          className: "docx",
          inWrapper: true,
          breakPages: true,
          // Break pages where Word itself did, so pages and page numbers match the original file.
          ignoreLastRenderedPageBreak: false,
          renderHeaders: true,
          renderFooters: true,
          renderFootnotes: true,
          renderEndnotes: true,
          experimental: true,
          useBase64URL: true,
          keepOrigin: true,
        };
        const parsed = await parseAsync(blob, opts);
        for (const part of parsed.parts ?? []) {
          const kind = part.rootElement?.type;
          if (
            (kind === "header" || kind === "footer") &&
            part._xmlDocument?.firstElementChild
          ) {
            markPageFields(part._xmlDocument.firstElementChild);
            part.parseXml(part._xmlDocument.firstElementChild);
          }
        }
        await renderDocument(parsed, host.current, undefined, opts);
        if (dead) return;
        fillPageNumbers(host.current);
        if (dead) return;
        // Shrink the pages to the frame's width when they do not fit (phones).
        const fit = () => {
          const box = scroller.current;
          const h = host.current;
          if (!box || !h) return;
          const pages = [...h.querySelectorAll<HTMLElement>("section.docx")];
          const w = Math.max(0, ...pages.map((p) => p.offsetWidth));
          if (!w) return;
          const room = box.clientWidth - 24;
          fitRef.current = Math.min(1, room / w);
          apply();
        };
        fit();
        ro = new ResizeObserver(fit);
        if (scroller.current) ro.observe(scroller.current);
        setReady(true);
        onReady();
      } catch {
        if (!dead) onFail();
      }
    })();
    return () => {
      dead = true;
      ro?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  useEffect(apply, [zoom]);

  const stop = (e: { preventDefault: () => void }) => e.preventDefault();
  const step = (d: number) =>
    setZoom((z) => Math.min(3, Math.max(0.5, Math.round((z + d) * 100) / 100)));
  return (
    <>
      <div
        ref={scroller}
        className="lv-docx"
        onContextMenu={stop}
        onCopy={stop}
        onCut={stop}
        onDragStart={stop}
      >
        <div ref={host} className="lv-docx-host" />
      </div>
      {ready && (
        <div className="lv-zoom" role="group" aria-label="Thu phóng">
          <button
            type="button"
            onClick={() => step(-0.25)}
            disabled={zoom <= 0.5}
            aria-label="Thu nhỏ"
          >
            <Minus className="ic ic-sm" />
          </button>
          <button
            type="button"
            className="lv-zoom-n"
            onClick={() => setZoom(1)}
            title="Vừa khung"
          >
            {Math.round(fitRef.current * zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => step(0.25)}
            disabled={zoom >= 3}
            aria-label="Phóng to"
          >
            <Plus className="ic ic-sm" />
          </button>
        </div>
      )}
    </>
  );
}
