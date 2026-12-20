/** What "Đặt lại bộ lọc" wipes: ticked rows, pills and chips, in the filter panel and under the results bar. */
const MARKED = ['.filters .check:has(input:checked)', '.filters .pill[aria-pressed="true"]', '.filters .fchip[aria-pressed="true"]', '.active-chips .chip'].join(',');
const TOTAL_MS = 420;

/**
 * Clear-all with a short wipe: a highlight sweeps over everything that is marked, which then fades out
 * in a quick stagger, and only then does `onClear` run. Never longer than ~0.4 s, runs once, and the state
 * clears from a timer, so an interrupted animation cannot leave filters behind.
 */
export function wipeClear(trigger: HTMLElement | null, onClear: () => void) {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const marked = reduce ? [] : Array.from(document.querySelectorAll<HTMLElement>(MARKED));
  if (!marked.length) return onClear();
  if (trigger?.classList.contains('is-wiping')) return;
  const step = Math.min(28, 130 / marked.length);
  marked.forEach((el, i) => {
    el.style.setProperty('--wd', `${(i * step).toFixed(0)}ms`);
    el.classList.add('is-wiped');
  });
  trigger?.classList.add('is-wiping');
  window.setTimeout(() => {
    marked.forEach((el) => {
      el.classList.remove('is-wiped');
      el.style.removeProperty('--wd');
    });
    trigger?.classList.remove('is-wiping');
    onClear();
  }, TOTAL_MS);
}
