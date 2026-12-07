import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";

export const VERSION_HINT =
  "Tài liệu có thể được cập nhật nhiều phiên bản nhưng vẫn sử dụng chung một đường link. Vui lòng đối chiếu phiên bản trên Kaned với số phiên bản tại góc dưới bên trái của footer tài liệu của bạn. Phiên bản trên Kaned luôn là phiên bản mới nhất.";

const GAP = 8;
const MARGIN = 8;

/**
 * The little (i) next to "Phiên bản". Opens on hover, keyboard focus or tap and
 * closes on leave, blur, Escape or a tap elsewhere. The popover is drawn on the
 * page itself, so no card can clip it, and flips above or slides sideways at an edge.
 */
export function VersionHint() {
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const pointer = useRef<string>("mouse");
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  const place = () => {
    const b = btn.current?.getBoundingClientRect();
    const t = tip.current?.getBoundingClientRect();
    if (!b || !t) return;
    const left = Math.min(
      Math.max(MARGIN, b.left + b.width / 2 - t.width / 2),
      window.innerWidth - t.width - MARGIN,
    );
    const below = b.bottom + GAP;
    const top =
      below + t.height + MARGIN <= window.innerHeight ||
      b.top - GAP - t.height < MARGIN
        ? below
        : b.top - GAP - t.height;
    setPos({ left, top });
  };

  useLayoutEffect(() => {
    if (!open) return setPos(null);
    place();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!btn.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const move = () => place();
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", move);
    window.addEventListener("scroll", move, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", move);
      window.removeEventListener("scroll", move, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        className="vh-btn"
        aria-label="Giải thích về phiên bản"
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onPointerEnter={(e) => {
          pointer.current = e.pointerType;
          if (e.pointerType === "mouse") setOpen(true);
        }}
        onPointerLeave={(e) => e.pointerType === "mouse" && setOpen(false)}
        onPointerDown={(e) => (pointer.current = e.pointerType)}
        onFocus={(e) =>
          e.currentTarget.matches(":focus-visible") && setOpen(true)
        }
        onBlur={() => setOpen(false)}
        onClick={() =>
          setOpen((o) => (pointer.current === "mouse" ? true : !o))
        }
      >
        <Info className="ic ic-xs" aria-hidden />
      </button>
      {open &&
        createPortal(
          <div
            ref={tip}
            id={id}
            role="tooltip"
            className="vh-tip"
            style={
              pos
                ? { left: pos.left, top: pos.top }
                : { left: 0, top: 0, visibility: "hidden" }
            }
          >
            {VERSION_HINT}
          </div>,
          document.body,
        )}
    </>
  );
}
