/**
 * Kaned's K: one ribbon, its stem and arm in front, the leg folded behind in a second tone. Drawn on a 64 grid; the
 * favicon (index.html), the tab badge (features/notices/useTabBadge.ts) and the files in public/icons are the same shape.
 */
export const K_LEG = 'M29.2 36.8 36.6 27.8 51.5 51H38.7z';
export const K_BODY = 'M15 13h10.6v15.2L37.7 13h13L25.6 43.6V51H15z';

/** In the colour of the text around it; `--k2` is the tone of the leg, a paler one of the same when it is not set. */
export function KMark({ className, size }: { className?: string; size?: number }) {
  return (
    <svg className={className} viewBox="0 0 64 64" width={size} height={size} fill="currentColor" aria-hidden>
      <path className="kmark-leg" d={K_LEG} style={{ fill: 'var(--k2, color-mix(in srgb, currentColor 58%, #fff))' }} />
      <path d={K_BODY} />
    </svg>
  );
}
