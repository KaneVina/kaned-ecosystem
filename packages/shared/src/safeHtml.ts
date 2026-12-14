/**
 * URL policy for HTML made from untrusted text (a repository's README, say). DOMPurify does the parsing and
 * removes scripts and event handlers; these checks decide which link and image addresses may stay.
 */
const SCHEME = /^([a-z][a-z0-9+.-]*):/i;

/** Browsers ignore tabs, newlines and other control characters inside a scheme ("java\tscript:"), so drop them first. */
function squash(url: string): string {
  // eslint-disable-next-line no-control-regex
  return url.replace(/[\u0000- \u007f-\u009f]+/g, '');
}

/** A link target that may stay: http(s), mailto, or a relative / in-page address. Anything else (javascript:, data:, vbscript:) is null. */
export function safeLinkHref(href: string | null | undefined): string | null {
  if (href == null) return null;
  const s = squash(href);
  if (!s) return null;
  const m = SCHEME.exec(s);
  if (!m) return href.trim();
  return ['http', 'https', 'mailto'].includes(m[1]!.toLowerCase()) ? href.trim() : null;
}

/** An image source that may stay: http(s), relative, or an inline raster image (no SVG data, which can carry script). */
export function safeImageSrc(src: string | null | undefined): string | null {
  if (src == null) return null;
  const s = squash(src);
  if (!s) return null;
  const m = SCHEME.exec(s);
  if (!m) return src.trim();
  const scheme = m[1]!.toLowerCase();
  if (scheme === 'http' || scheme === 'https') return src.trim();
  if (scheme === 'data' && /^data:image\/(png|jpe?g|gif|webp|avif);/i.test(s)) return src.trim();
  return null;
}

/** rel for links that open untrusted pages: no access back to Kaned, no referrer. */
export const UNTRUSTED_LINK_REL = 'noopener noreferrer';
