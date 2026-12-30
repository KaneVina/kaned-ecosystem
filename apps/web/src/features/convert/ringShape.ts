/*
 * Shapes of the format ring. Angles run clockwise from the top, in radians; slice 0 sits at the top.
 */
export const SIZE = 400;
const C = SIZE / 2;
export const OUTER = 186;
export const INNER = 84;

export const at = (r: number, a: number): [number, number] => [C + r * Math.sin(a), C - r * Math.cos(a)];
const p = ([x, y]: [number, number]) => `${x.toFixed(2)} ${y.toFixed(2)}`;

export const middleOf = (i: number, n: number) => (i * 2 * Math.PI) / n;

/** One slice with rounded corners and the same gap to its neighbours along its whole side. */
export function slicePath(i: number, n: number, gap = 6, round = 13, inner = INNER, outer = OUTER): string {
  if (n === 1) {
    const ring = (r: number, sweep: 0 | 1) => `M${p(at(r, 0))}A${r} ${r} 0 1 ${sweep} ${p(at(r, Math.PI))}A${r} ${r} 0 1 ${sweep} ${p(at(r, 2 * Math.PI))}Z`;
    return ring(outer, 1) + ring(inner, 0);
  }
  const half = Math.PI / n;
  const mid = middleOf(i, n);
  // The edge at radius r, kept half a gap away from the line between two slices.
  const edge = (r: number, side: -1 | 1) => mid + side * (half - gap / 2 / r);
  const big = half * 2 > Math.PI + 0.01 ? 1 : 0;
  const ri = Math.min(round, 7);
  return [
    `M${p(at(outer, edge(outer, -1) + round / outer))}`,
    `A${outer} ${outer} 0 ${big} 1 ${p(at(outer, edge(outer, 1) - round / outer))}`,
    `Q${p(at(outer, edge(outer, 1)))} ${p(at(outer - round, edge(outer - round, 1)))}`,
    `L${p(at(inner + ri, edge(inner + ri, 1)))}`,
    `Q${p(at(inner, edge(inner, 1)))} ${p(at(inner, edge(inner, 1) - ri / inner))}`,
    `A${inner} ${inner} 0 ${big} 0 ${p(at(inner, edge(inner, -1) + ri / inner))}`,
    `Q${p(at(inner, edge(inner, -1)))} ${p(at(inner + ri, edge(inner + ri, -1)))}`,
    `L${p(at(outer - round, edge(outer - round, -1)))}`,
    `Q${p(at(outer, edge(outer, -1)))} ${p(at(outer, edge(outer, -1) + round / outer))}`,
    'Z',
  ].join('');
}

/** The coloured mark along a slice's outer side. */
export function markPath(i: number, n: number, r = OUTER - 7): string {
  const mid = middleOf(i, n);
  const reach = Math.min((Math.PI / n) * 0.42, 0.3);
  return `M${p(at(r, mid - reach))}A${r} ${r} 0 0 1 ${p(at(r, mid + reach))}`;
}

/** Which slice holds a point (measured from the middle, on a ring `scale` times this size); -1 for the hole or outside. */
export function sliceAt(dx: number, dy: number, n: number, scale = 1, slack = 26): number {
  const d = Math.hypot(dx, dy) / scale;
  if (!n || d < INNER || d > OUTER + slack) return -1;
  const a = (Math.atan2(dx, -dy) + 2 * Math.PI) % (2 * Math.PI);
  return Math.floor((a + Math.PI / n) / ((2 * Math.PI) / n)) % n;
}

/** Where the ring's middle goes so that the whole ring stays on screen. */
export function keepInside(x: number, y: number, w: number, h: number, half: number): [number, number] {
  const fit = (v: number, max: number) => (max < half * 2 ? max / 2 : Math.min(Math.max(v, half), max - half));
  return [fit(x, w), fit(y, h)];
}
