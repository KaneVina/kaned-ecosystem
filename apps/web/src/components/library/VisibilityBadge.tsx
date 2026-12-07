import { Link2, Lock } from "lucide-react";
import { cn } from "@/lib/cn";

/** Marks a document or deck that is not public: "Không công khai" (link only) or "Riêng tư". */
export function VisibilityBadge({
  value,
  className,
}: {
  value?: "public" | "unlisted" | "private" | null;
  className?: string;
}) {
  if (!value || value === "public") return null;
  const priv = value === "private";
  return (
    <span
      className={cn(
        "vis-badge",
        priv ? "is-private" : "is-unlisted",
        className,
      )}
      title={
        priv
          ? "Riêng tư: chỉ người được cấp quyền mới xem được"
          : "Không công khai: chỉ người có liên kết mới mở được"
      }
    >
      {priv ? <Lock className="ic ic-xs" /> : <Link2 className="ic ic-xs" />}
      {priv ? "Riêng tư" : "Không công khai"}
    </span>
  );
}
