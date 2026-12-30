/**
 * How far down the window the site header reaches once the page is scrolled, for bars that pin themselves under it.
 * The pill floats and changes size, so its small form is what counts (`--nav-h` in pill.css); phones measure theirs.
 */
export function headerBottom(): number {
  if (document.querySelector('.pz')) return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 0;
  const header = document.querySelector<HTMLElement>('header.nav');
  if (!header) return 0;
  const { position } = getComputedStyle(header);
  return position === 'sticky' || position === 'fixed' ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
}
