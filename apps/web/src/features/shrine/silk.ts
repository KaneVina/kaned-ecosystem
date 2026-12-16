/**
 * Silk and mist shapes: a smooth band (a tapered ribbon along a Catmull-Rom centre line) and three waving
 * shapes of one band for SMIL morphing. Used by the fairy's scarves and the drifting veils of mist.
 */

export type Pt = [number, number];


/** A point on a Catmull-Rom spline through p1..p2. */
function cr(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const t2 = t * t;
  const t3 = t2 * t;
  const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
}

/** Points along a smooth centre line with the unit tangent, the unit normal (to the right of travel) and the width there. */
export interface SpinePoint {
  p: Pt;
  t: Pt;
  n: Pt;
  w: number;
}
export function spine(pts: Pt[], ws: number[], steps = 10): SpinePoint[] {
  const n = pts.length;
  const at = (i: number) => pts[Math.max(0, Math.min(n - 1, i))]!;
  const line: Pt[] = [];
  const width: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < steps; j++) {
      const t = j / steps;
      line.push(cr(at(i - 1), at(i), at(i + 1), at(i + 2), t));
      const e = t * t * (3 - 2 * t);
      width.push(ws[i]! + (ws[i + 1]! - ws[i]!) * e);
    }
  }
  line.push(at(n - 1));
  width.push(ws[n - 1]!);
  return line.map((p, i) => {
    const a = line[Math.max(0, i - 1)]!;
    const b = line[Math.min(line.length - 1, i + 1)]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    return { p, t: [dx / len, dy / len], n: [-dy / len, dx / len], w: width[i]! };
  });
}

/** The outline of a silk band along a smooth centre line, with the given width at each control point. */
export function band(pts: Pt[], ws: number[], steps = 10): string {
  const n = pts.length;
  const at = (i: number) => pts[Math.max(0, Math.min(n - 1, i))]!;
  const line: Pt[] = [];
  const width: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < steps; j++) {
      const t = j / steps;
      line.push(cr(at(i - 1), at(i), at(i + 1), at(i + 2), t));
      const e = t * t * (3 - 2 * t);
      width.push(ws[i]! + (ws[i + 1]! - ws[i]!) * e);
    }
  }
  line.push(at(n - 1));
  width.push(ws[n - 1]!);
  const left: string[] = [];
  const right: string[] = [];
  line.forEach((p, i) => {
    const a = line[Math.max(0, i - 1)]!;
    const b = line[Math.min(line.length - 1, i + 1)]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const h = width[i]! / 2;
    left.push(`${(p[0] + nx * h).toFixed(1)} ${(p[1] + ny * h).toFixed(1)}`);
    right.push(`${(p[0] - nx * h).toFixed(1)} ${(p[1] - ny * h).toFixed(1)}`);
  });
  return `M${left.join('L')}L${right.reverse().join('L')}Z`;
}

/**
 * Three shapes of one scarf for its wave: the points away from where it is held swing further, and the band
 * narrows and widens a little, as silk turning in the air.
 */
export function wave(pts: Pt[], ws: number[], amp: number, twist = 0.25): [string, string, string] {
  const n = pts.length;
  return [0, 1, 2].map((k) => {
    const moved = pts.map(([x, y], i): Pt => {
      const reach = Math.pow(i / (n - 1), 1.25) * amp;
      const th = i * 0.85 + (k * Math.PI * 2) / 3;
      return [x + Math.sin(th) * reach, y + Math.cos(th) * reach * 0.6];
    });
    const turned = ws.map((w, i) => w * (1 - twist + twist * (0.5 + 0.5 * Math.sin(i * 1.3 + k * 2.1))));
    return band(moved, turned);
  }) as [string, string, string];
}


/** The SMIL attributes that morph a band through its three shapes and back, smoothly. */
export const WAVE_SPLINE = '.45 0 .55 1;.45 0 .55 1;.45 0 .55 1';
export const waveValues = (v: [string, string, string]) => `${v[0]};${v[1]};${v[2]};${v[0]}`;
