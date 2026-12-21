/**
 * Work the tools keep in this browser (Trích dẫn, Bảng trắng) lasts 3 days from when it was made, then it is
 * deleted for good, like the tools' data on the server (apps/api/src/lib/retention.ts).
 */
export const TOOL_KEEP_DAYS = 3;
export const TOOL_KEEP_MS = TOOL_KEEP_DAYS * 86_400_000;
export const isExpired = (madeAt: number, now = Date.now()) => now - madeAt >= TOOL_KEEP_MS;
/** "còn 2 ngày", "còn 5 giờ" until it is deleted. */
export function keepLeft(madeAt: number, now = Date.now()) {
  const ms = Math.max(0, madeAt + TOOL_KEEP_MS - now);
  const h = Math.ceil(ms / 3_600_000);
  return h > 24 ? `còn ${Math.ceil(h / 24)} ngày` : `còn ${h} giờ`;
}
