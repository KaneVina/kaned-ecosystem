/** One laurel branch in a 220 × 200 box: the stem and its leaves (x, y, angle), mirrored for the other side. */
export const STEM = 'M110 190C55 182 24 140 28 74';
const P = [
  [110, 190],
  [55, 182],
  [24, 140],
  [28, 74],
] as const;

function at(t: number) {
  const u = 1 - t;
  const x = u ** 3 * P[0][0] + 3 * u * u * t * P[1][0] + 3 * u * t * t * P[2][0] + t ** 3 * P[3][0];
  const y = u ** 3 * P[0][1] + 3 * u * u * t * P[1][1] + 3 * u * t * t * P[2][1] + t ** 3 * P[3][1];
  const dx = 3 * u * u * (P[1][0] - P[0][0]) + 6 * u * t * (P[2][0] - P[1][0]) + 3 * t * t * (P[3][0] - P[2][0]);
  const dy = 3 * u * u * (P[1][1] - P[0][1]) + 6 * u * t * (P[2][1] - P[1][1]) + 3 * t * t * (P[3][1] - P[2][1]);
  return { x, y, ang: (Math.atan2(dy, dx) * 180) / Math.PI };
}

export const LEAVES: Array<{ x: number; y: number; a: number }> = (() => {
  const out: Array<{ x: number; y: number; a: number }> = [];
  for (let i = 0; i < 8; i++) {
    const { x, y, ang } = at(0.12 + i * 0.115);
    for (const side of [-1, 1]) {
      const a = ang + side * 38;
      const r = (a * Math.PI) / 180;
      out.push({ x: x + Math.cos(r) * 9, y: y + Math.sin(r) * 9, a });
    }
  }
  const tip = at(1);
  const r = (tip.ang * Math.PI) / 180;
  out.push({ x: tip.x + Math.cos(r) * 8, y: tip.y + Math.sin(r) * 8, a: tip.ang });
  return out;
})();
