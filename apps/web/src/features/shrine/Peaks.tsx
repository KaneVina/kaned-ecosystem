import { memo } from 'react';
/**
 * The heavenly range behind the temple, painted like a shan shui scroll in the guochao palette: far karst
 * spires in cold indigo fading into mist, a sea of cloud drifting between the ranges, jade crags in front with
 * brush-stroke rock texture, their far sides in shade and the side that faces the main hall rimmed in gold,
 * pines on the ridges, a thread of waterfall, a slender pagoda on a stone terrace, and two small mountains
 * floating in the sky. Drawn in the temple's own units (2600 wide, centred on the main hall), so it keeps its
 * place behind the halls at any screen size.
 */

import { band } from './silk';

const W = 2600;
const B = 520;
const C = W / 2;

type P = readonly [number, number];
const f = (n: number) => n.toFixed(1);

/** A smooth outline through profile points (fx −0.5…0.5 of the width, fy 0…1 of the height), foot on `base`. */
function outline(x: number, w: number, h: number, prof: readonly P[], base = B): string {
  const pts = prof.map(([fx, fy]) => [x + fx * w, base - fy * h] as const);
  let d = `M${f(pts[0]![0])} ${f(pts[0]![1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return `${d}Z`;
}
const mirror = (prof: readonly P[]): P[] => prof.map(([x, y]) => [-x, y] as const).reverse();

/** Karst profiles: steep sides, rounded summits, a shoulder or a second head. */
const SPIRE: P[] = [[-0.5, 0], [-0.4, 0.18], [-0.3, 0.55], [-0.2, 0.86], [-0.1, 0.98], [0.02, 1], [0.12, 0.9], [0.2, 0.66], [0.26, 0.7], [0.34, 0.45], [0.42, 0.16], [0.5, 0]];
const DOME: P[] = [[-0.5, 0], [-0.42, 0.3], [-0.3, 0.7], [-0.14, 0.94], [0, 1], [0.16, 0.95], [0.3, 0.72], [0.42, 0.32], [0.5, 0]];
const TWIN: P[] = [[-0.5, 0], [-0.4, 0.35], [-0.3, 0.8], [-0.2, 0.97], [-0.1, 0.9], [0, 0.72], [0.08, 0.78], [0.18, 0.86], [0.28, 0.7], [0.4, 0.32], [0.5, 0]];
const PLATEAU: P[] = [[-0.5, 0], [-0.4, 0.3], [-0.32, 0.7], [-0.26, 0.9], [-0.18, 0.97], [-0.08, 0.985], [0, 1], [0.1, 0.985], [0.2, 0.96], [0.28, 0.86], [0.36, 0.62], [0.44, 0.3], [0.5, 0]];
/** The twin peaks of the waterfall: the left one's right face and the right one's left face drop steeply into the cleft. */
const TWIN_L: P[] = [[-0.5, 0], [-0.42, 0.3], [-0.33, 0.66], [-0.22, 0.9], [-0.08, 1], [0.06, 0.96], [0.16, 0.84], [0.22, 0.66], [0.27, 0.44], [0.33, 0.2], [0.5, 0]];
const TWIN_R: P[] = [[-0.5, 0], [-0.36, 0.18], [-0.31, 0.42], [-0.26, 0.68], [-0.16, 0.9], [-0.02, 1], [0.12, 0.94], [0.26, 0.72], [0.38, 0.38], [0.5, 0]];
/** A sky island's top: steep sides, a near-level summit for a pavilion to stand on. */
const MESA: P[] = [[-0.5, 0], [-0.44, 0.28], [-0.36, 0.62], [-0.28, 0.86], [-0.18, 0.97], [-0.06, 1], [0.08, 1], [0.2, 0.97], [0.3, 0.84], [0.38, 0.58], [0.45, 0.26], [0.5, 0]];

/** The height of a profile at fx (straight between its points; the drawn curve is within a hair of it). */
function heightAt(prof: readonly P[], fx: number): number {
  for (let i = 0; i < prof.length - 1; i++) {
    const [x0, y0] = prof[i]!;
    const [x1, y1] = prof[i + 1]!;
    if (fx >= x0 && fx <= x1) return y0 + ((y1 - y0) * (fx - x0)) / (x1 - x0 || 1);
  }
  return 0;
}

/** Same numbers every render. */
function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

type Tone = 'far' | 'jade' | 'teal' | 'deep';

/**
 * One crag: tone gradient, the side away from the main hall in shade, brush-stroke texture inside, and a gold
 * rim on the edge that faces the hall's light.
 */
function Crag({ id, x, w, h, prof, tone, texture = 7, base = B }: { id: string; x: number; w: number; h: number; prof: readonly P[]; tone: Tone; texture?: number; base?: number }) {
  const left = x < C; // light comes from the main hall, at the centre
  const p = left ? prof : mirror(prof);
  const d = outline(x, w, h, p, base);
  const r = rng(Math.round(x * 7 + h));
  return (
    <g>
      <clipPath id={id}>
        <path d={d} />
      </clipPath>
      <path d={d} fill={`url(#mqp-${tone})`} />
      <g clipPath={`url(#${id})`}>
        <path d={d} fill={`url(#mqp-shade-${left ? 'l' : 'r'})`} />
        {/* cun: short curved strokes down the rock, denser on the shaded side */}
        {Array.from({ length: texture }, (_, i) => {
          const side = left ? -1 : 1;
          const sx = x + side * w * (0.06 + r() * 0.34);
          const sy = base - h * (0.55 + r() * 0.38);
          const len = h * (0.18 + r() * 0.3);
          return (
            <path
              key={i}
              d={`M${f(sx)} ${f(sy)}q${f(side * w * 0.05)} ${f(len * 0.45)} ${f(side * w * 0.02)} ${f(len)}`}
              fill="none"
              stroke={tone === 'far' ? '#2B3F78' : '#0E3B42'}
              strokeOpacity={tone === 'far' ? 0.22 : 0.3}
              strokeWidth={1.4 + r() * 1.6}
              strokeLinecap="round"
            />
          );
        })}
        {/* summit catching the light */}
        <ellipse cx={x + (left ? 1 : -1) * w * 0.08} cy={base - h * 0.96} rx={w * 0.22} ry={h * 0.1} fill="#FFF4D2" opacity={tone === 'far' ? 0.1 : 0.16} />
      </g>
      <path d={d} fill="none" stroke={`url(#mqp-rim-${left ? 'r' : 'l'})`} strokeWidth={tone === 'far' ? 1.2 : 2} />
    </g>
  );
}

/** A pine in the painted manner, standing upright: a trunk with a gentle sway and flat crowns tiered above it. */
function Pine({ x, y, s = 1, flip = false }: { x: number; y: number; s?: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <path d="M0 2C-1.6 -10 1.8 -18 0 -28C-1.4 -36 1.2 -43 0 -50" fill="none" stroke="#2A1F18" strokeWidth="2.8" strokeLinecap="round" />
      <path d="M-0.5 -20L-11 -24M0.6 -31L10 -34M-0.4 -40L-7 -43" stroke="#2A1F18" strokeWidth="1.5" strokeLinecap="round" />
      {[
        [-11, -25, 10, 3.4],
        [10, -34, 9.5, 3.3],
        [-7, -43, 8, 3],
        [3, -50, 7, 2.8],
        [0, -55, 4.6, 2.2],
      ].map(([cx, cy, rx, ry], i) => (
        <g key={i}>
          <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="#12424A" />
          <ellipse cx={cx! - 1} cy={cy! - 1.3} rx={rx! * 0.75} ry={ry! * 0.45} fill="#3E8C82" opacity=".7" />
        </g>
      ))}
    </g>
  );
}

/**
 * A seven-storey pagoda on a stone terrace cut into the peak: cream storeys narrowing upwards, each with a lit
 * arched window and a jade roof whose eaves sweep up at the tips, and a spire of rings, a lotus cup and a flaming
 * pearl rising straight out of the top roof.
 */
function Pagoda({ x, base }: { x: number; base: number }) {
  const tiers = 7;
  const storey = 18;
  const top = base - 12 - tiers * storey;
  return (
    <g className="mq-pagoda">
      <ellipse cx={x} cy={base + 32} rx="96" ry="9" fill="#FFFCEF" opacity=".35" filter="url(#mqp-soft)" />
      <path d={`M${x - 70} ${base + 14}Q${x} ${base + 6} ${x + 70} ${base + 14}L${x + 76} ${base + 30}H${x - 76}Z`} fill="#226E6E" opacity=".95" />
      {/* two-step terrace and the steps up its front */}
      <path d={`M${x - 56} ${base}H${x + 56}L${x + 62} ${base + 14}H${x - 62}Z`} fill="#F2E8CF" stroke="#C9B98E" strokeWidth=".8" />
      <path d={`M${x - 42} ${base - 12}H${x + 42}L${x + 46} ${base}H${x - 46}Z`} fill="#FBF3DC" stroke="#C9B98E" strokeWidth=".8" />
      <path d={`M${x - 10} ${base + 14}H${x + 10}L${x + 14} ${base + 30}H${x - 14}Z`} fill="#E9DCBC" />
      {[0, 1, 2].map((k) => (
        <path key={k} d={`M${x - 11 - k} ${base + 18 + k * 4}H${x + 11 + k}`} stroke="#C9B98E" strokeWidth=".8" />
      ))}
      {Array.from({ length: tiers }, (_, i) => {
        const w = 40 - i * 3.6;
        const y = base - 12 - i * storey;
        const eave = w / 2 + 11 - i * 0.4;
        return (
          <g key={i}>
            {/* storey wall, shaded on the far side, with its lit window */}
            <rect x={x - w / 2} y={y - 11} width={w} height="11" fill="#FBF3DC" />
            <rect x={x + w * 0.12} y={y - 11} width={w * 0.38} height="11" fill="#E6D8B4" opacity=".75" />
            <path d={`M${x - 2.6} ${y - 1}v-5a2.6 2.6 0 0 1 5.2 0v5z`} fill={i === 0 ? '#C98E2E' : '#FFD98A'} className="mq-pagoda-lamp" />
            {/* roof: a concave slope out to eaves that lift at the tips */}
            <path
              d={`M${x - w / 2 + 2} ${y - 18}H${x + w / 2 - 2}Q${x + w / 2 + 3} ${y - 13} ${x + eave} ${y - 11.5}L${x + eave + 2.5} ${y - 14.5}L${x + eave + 1} ${y - 10}H${x - eave - 1}L${x - eave - 2.5} ${y - 14.5}L${x - eave} ${y - 11.5}Q${x - w / 2 - 3} ${y - 13} ${x - w / 2 + 2} ${y - 18}Z`}
              fill="url(#mqp-roof)"
            />
            <path d={`M${x - eave - 1} ${y - 10}H${x + eave + 1}`} stroke="#F2C862" strokeWidth="1.5" />
            <path d={`M${x - w / 2 + 2} ${y - 18}H${x + w / 2 - 2}`} stroke="#0E3B42" strokeWidth="1" />
          </g>
        );
      })}
      {/* spire: rings narrowing upwards from the top roof, a lotus cup, the flaming pearl */}
      <rect x={x - 1.4} y={top - 32} width="2.8" height="34" fill="#F2C862" />
      {[0, 1, 2, 3, 4].map((k) => (
        <ellipse key={k} cx={x} cy={top - 4 - k * 5} rx={5.4 - k * 0.7} ry="1.5" fill="#F2C862" stroke="#B87A1C" strokeWidth=".4" />
      ))}
      <path d={`M${x - 5} ${top - 30}q5 5 10 0q-2 4 -5 4.5q-3 -0.5 -5 -4.5z`} fill="#F2C862" />
      <circle cx={x} cy={top - 35} r="3.6" fill="#FFE7A0" className="mq-pagoda-pearl" />
      <path d={`M${x} ${top - 44}q2.6 3.4 1.2 5.4q-1.2 -1 -1.2 -1q0 0 -1.2 1q-1.4 -2 1.2 -5.4z`} fill="#FFB547" />
      <Pine x={x - 84} y={base + 26} s={0.9} />
      <Pine x={x + 86} y={base + 28} s={0.95} flip />
    </g>
  );
}

/**
 * A sky island (đảo trời) drifting above the clouds: a jade summit with a near-level top where the pavilion and
 * the pines stand upright, a craggy root of layered rock tapering underneath with roots and vines hanging from
 * it, two loose stones floating below, and soft mist wrapping its lower corner.
 */
function Isle({ id, x, y, w, pavilion = false, delay = 0, mist = 'left' }: { id: string; x: number; y: number; w: number; pavilion?: boolean; delay?: number; mist?: 'left' | 'right' }) {
  const h = w * 0.78;
  const left = x < C;
  const prof = left ? MESA : mirror(MESA);
  const top = (fx: number) => y - heightAt(prof, fx) * h;
  // the root: ledges of rock stepping in to a point well below the rim
  const k = w / 100;
  const root = [
    `M${f(x - 50 * k)} ${f(y - 3)}`,
    `L${f(x - 47 * k)} ${f(y + 8 * k)}L${f(x - 38 * k)} ${f(y + 12 * k)}L${f(x - 36 * k)} ${f(y + 22 * k)}`,
    `L${f(x - 26 * k)} ${f(y + 28 * k)}L${f(x - 22 * k)} ${f(y + 42 * k)}L${f(x - 12 * k)} ${f(y + 50 * k)}`,
    `L${f(x - 6 * k)} ${f(y + 66 * k)}L${f(x - 1 * k)} ${f(y + 80 * k)}L${f(x + 4 * k)} ${f(y + 64 * k)}`,
    `L${f(x + 12 * k)} ${f(y + 52 * k)}L${f(x + 18 * k)} ${f(y + 38 * k)}L${f(x + 30 * k)} ${f(y + 30 * k)}`,
    `L${f(x + 34 * k)} ${f(y + 18 * k)}L${f(x + 44 * k)} ${f(y + 12 * k)}L${f(x + 50 * k)} ${f(y - 3)}Z`,
  ].join('');
  const strata = [
    `M${f(x - 38 * k)} ${f(y + 12 * k)}L${f(x + 44 * k)} ${f(y + 12 * k)}`,
    `M${f(x - 26 * k)} ${f(y + 28 * k)}L${f(x + 30 * k)} ${f(y + 30 * k)}`,
    `M${f(x - 12 * k)} ${f(y + 50 * k)}L${f(x + 12 * k)} ${f(y + 52 * k)}`,
  ];
  const vines = [
    `M${f(x - 30 * k)} ${f(y + 26 * k)}q${f(-3 * k)} ${f(14 * k)} ${f(1 * k)} ${f(26 * k)}`,
    `M${f(x + 22 * k)} ${f(y + 34 * k)}q${f(4 * k)} ${f(12 * k)} ${f(-1 * k)} ${f(22 * k)}`,
    `M${f(x - 8 * k)} ${f(y + 56 * k)}q${f(-2 * k)} ${f(8 * k)} ${f(1 * k)} ${f(16 * k)}`,
  ];
  const mx = mist === 'left' ? -1 : 1;
  return (
    <g className="mq-isle" style={{ animationDelay: `${-delay}s` }}>
      <Crag id={id} x={x} w={w} h={h} prof={MESA} tone="jade" texture={5} base={y} />
      <path d={root} fill="url(#mqp-root)" stroke="#0B2A33" strokeWidth=".8" strokeLinejoin="round" />
      {strata.map((d, i) => (
        <path key={i} d={d} stroke="#3E8C82" strokeOpacity=".35" strokeWidth="1.2" />
      ))}
      {vines.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="#2F7D6E" strokeOpacity=".7" strokeWidth="1.2" strokeLinecap="round" />
      ))}
      {/* the rim where root meets summit, catching the light */}
      <path d={`M${f(x - 50 * k)} ${f(y - 3)}H${f(x + 50 * k)}`} stroke="#7FD8C0" strokeOpacity=".35" strokeWidth="1.6" />
      {/* loose stones drifting under it */}
      <path d={`M${f(x - 20 * k)} ${f(y + 92 * k)}l${f(5 * k)} ${f(-4 * k)}l${f(6 * k)} ${f(2 * k)}l${f(-3 * k)} ${f(7 * k)}z`} fill="url(#mqp-root)" opacity=".85" />
      <path d={`M${f(x + 16 * k)} ${f(y + 84 * k)}l${f(4 * k)} ${f(-3 * k)}l${f(4 * k)} ${f(2 * k)}l${f(-3 * k)} ${f(5 * k)}z`} fill="url(#mqp-root)" opacity=".75" />
      {/* upright pines on the summit, and the pavilion on its level top */}
      <Pine x={x + (left ? -0.24 : 0.24) * w} y={top(left ? -0.24 : 0.24) + 2} s={0.42} />
      <Pine x={x + (left ? 0.3 : -0.3) * w} y={top(left ? 0.3 : -0.3) + 3} s={0.34} flip />
      {pavilion && (
        <g transform={`translate(${f(x)} ${f(Math.min(top(-0.04), top(0.04)) + 1)})`}>
          <rect x="-11" y="-2" width="22" height="3" fill="#E9DCBC" />
          <rect x="-7.5" y="-10" width="15" height="8" fill="#FBF3DC" />
          <rect x="2" y="-10" width="5.5" height="8" fill="#E6D8B4" opacity=".7" />
          <path d="M-2 -2v-5a2 2 0 0 1 4 0v5z" fill="#FFD98A" className="mq-pagoda-lamp" />
          <path d="M-6 -16H6Q7.5 -12 13 -10.6L14.8 -12.6L14 -9.6H-14L-14.8 -12.6L-13 -10.6Q-7.5 -12 -6 -16Z" fill="url(#mqp-roof)" />
          <path d="M-14 -9.6H14" stroke="#F2C862" strokeWidth="1.1" />
          <path d="M0 -16v-5" stroke="#F2C862" strokeWidth="1.3" />
          <circle cx="0" cy="-22.5" r="1.8" fill="#FFE7A0" />
        </g>
      )}
      {/* soft mist wrapping its lower corner */}
      <ellipse cx={x + mx * w * 0.34} cy={y + w * 0.16} rx={w * 0.46} ry={w * 0.1} fill="#FFFCEF" opacity=".72" filter="url(#mqp-soft)" />
      <ellipse cx={x + mx * w * 0.12} cy={y + w * 0.34} rx={w * 0.3} ry={w * 0.07} fill="#FFFCEF" opacity=".45" filter="url(#mqp-soft)" />
      <ellipse cx={x - mx * w * 0.36} cy={y - w * 0.02} rx={w * 0.22} ry={w * 0.05} fill="#FFFCEF" opacity=".35" filter="url(#mqp-soft)" />
    </g>
  );
}

/** A band of cloud sea: a soft rolling top edge, drifting slowly sideways. */
function CloudSea({ y, amp, opacity, k, className }: { y: number; amp: number; opacity: number; k: number; className?: string }) {
  let d = `M-200 ${y + 160}V${y}`;
  for (let x = -200; x <= W + 200; x += 40) {
    const t = x / W;
    const yy = y - amp * (0.55 * Math.sin(t * 14 + k) + 0.3 * Math.sin(t * 31 + k * 2) + 0.15 * Math.sin(t * 57 + k * 3));
    d += `L${x} ${f(yy)}`;
  }
  d += `V${y + 160}Z`;
  return <path className={className} d={d} fill="url(#mqp-cloud)" opacity={opacity} filter="url(#mqp-soft)" />;
}

/**
 * The waterfall in the cleft (thác nước): a narrow first drop from a notch high between the twin peaks onto a
 * rock ledge that throws up spray, then a wider second drop of many threads into the cloud sea, where mist and
 * spray billow round its foot. A dark gorge behind gives it depth.
 */
function Fall({ x, top, ledge, foot }: { x: number; top: number; ledge: number; foot: number }) {
  const upper = band([[x - 1, top - 2], [x + 2, top + 10], [x + 1, (top + ledge) / 2], [x - 1, ledge]], [2.5, 7, 10, 12], 8);
  const lower = band([[x - 2, ledge + 2], [x - 4, (ledge + foot) / 2], [x - 5, foot]], [14, 24, 36], 8);
  const strandsUp = [-2, 0, 2];
  const strandsLow = [-12, -7, -3, 1, 5, 9];
  return (
    <g className="mq-fall">
      <path d={`M${x - 2} ${top + 6}L${x + 4} ${top + 6}L${x + 18} ${foot}L${x - 24} ${foot}Z`} fill="url(#mqp-gorge)" />
      <path d={upper} fill="url(#mqp-fall)" />
      {strandsUp.map((dx, i) => (
        <path
          key={dx}
          className="mq-fall-strand"
          style={{ animationDuration: `${1 + i * 0.25}s` }}
          d={`M${x + dx * 0.5} ${top + 4}Q${x + 3 + dx * 1.2} ${top + 18} ${x + dx * 1.3} ${(top + ledge) / 2}T${x - 1 + dx * 1.5} ${ledge}`}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeDasharray="14 22"
          opacity=".85"
        />
      ))}
      {/* the ledge that breaks the fall */}
      <path d={`M${x - 24} ${ledge + 3}Q${x - 14} ${ledge - 4} ${x - 2} ${ledge - 1}Q${x + 10} ${ledge - 5} ${x + 20} ${ledge + 2}L${x + 14} ${ledge + 9}H${x - 18}Z`} fill="#174F59" />
      <path d={`M${x - 22} ${ledge + 2}Q${x - 12} ${ledge - 4} ${x - 2} ${ledge - 1}Q${x + 10} ${ledge - 5} ${x + 18} ${ledge + 1}`} fill="none" stroke="#7FD8C0" strokeOpacity=".45" strokeWidth="1.2" />
      <path d={lower} fill="url(#mqp-fall)" />
      {strandsLow.map((dx, i) => (
        <path
          key={dx}
          className="mq-fall-strand"
          style={{ animationDuration: `${0.9 + (i % 3) * 0.3}s`, animationDelay: `${-i * 0.3}s` }}
          d={`M${x - 2 + dx * 0.5} ${ledge + 4}Q${x - 4 + dx * 1.1} ${(ledge + foot) / 2} ${x - 5 + dx * 1.7} ${foot}`}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={i % 2 ? 1.2 : 1.8}
          strokeLinecap="round"
          strokeDasharray="14 22"
          opacity=".8"
        />
      ))}
      {/* spray off the ledge and round the foot */}
      {[
        [x - 9, ledge - 2, 6, 0],
        [x + 6, ledge - 3, 5, -0.6],
        [x - 1, ledge - 6, 4, -1.1],
        [x - 22, foot - 10, 9, -0.3],
        [x + 14, foot - 12, 8, -0.9],
        [x - 6, foot - 18, 7, -1.5],
      ].map(([cx, cy, r, d], i) => (
        <circle key={i} className="mq-fall-spray" style={{ animationDelay: `${d}s` }} cx={cx} cy={cy} r={r * 1.6} fill="url(#mqp-spray)" />
      ))}
      <g className="mq-fall-mist">
        <ellipse cx={x - 6} cy={foot - 4} rx="70" ry="18" fill="#FFFCEF" opacity=".85" filter="url(#mqp-soft)" />
        <ellipse cx={x + 30} cy={foot - 22} rx="40" ry="12" fill="#FFFCEF" opacity=".5" filter="url(#mqp-soft)" />
        <ellipse cx={x - 40} cy={foot - 26} rx="34" ry="10" fill="#FFFCEF" opacity=".45" filter="url(#mqp-soft)" />
        <ellipse cx={x - 2} cy={ledge + 4} rx="26" ry="7" fill="#FFFCEF" opacity=".55" filter="url(#mqp-soft)" />
      </g>
    </g>
  );
}

/** Far spires, cold and hazy: [dx, w, h, profile]. */
const FAR: Array<[number, number, number, readonly P[]]> = [
  [-1250, 260, 300, SPIRE], [-1080, 200, 390, SPIRE], [-930, 240, 300, DOME], [-790, 180, 420, SPIRE], [-640, 220, 340, TWIN],
  [-480, 170, 380, SPIRE], [-330, 210, 290, DOME], [-170, 180, 260, SPIRE], [0, 260, 230, DOME], [170, 190, 270, SPIRE],
  [330, 200, 310, TWIN], [480, 170, 390, SPIRE], [620, 220, 330, DOME], [900, 200, 410, SPIRE], [1060, 240, 330, TWIN], [1230, 260, 300, SPIRE],
];

/** Jade crags in front: [dx, w, h, profile, tone]. */
const MID: Array<[number, number, number, readonly P[], Tone]> = [
  [-1180, 300, 360, TWIN, 'teal'],
  [-960, 250, 440, SPIRE, 'jade'],
  [-560, 220, 330, DOME, 'teal'],
  [-420, 200, 290, TWIN, 'jade'],
  [420, 210, 300, TWIN, 'jade'],
  [560, 190, 350, SPIRE, 'teal'],
  [950, 250, 430, SPIRE, 'jade'],
  [1120, 240, 350, TWIN, 'teal'],
  [1270, 260, 300, DOME, 'jade'],
];

function PeaksView() {
  return (
    <svg className="mq-peaks" viewBox={`0 0 ${W} 520`} preserveAspectRatio="none" aria-hidden>
      <defs>
        <filter id="mqp-soft" x="-10%" y="-60%" width="120%" height="220%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
        {/* the animated spray gets a soft gradient instead of a blur filter, which would be redrawn every frame */}
        <radialGradient id="mqp-spray">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity=".7" />
          <stop offset=".55" stopColor="#FFFFFF" stopOpacity=".35" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="mqp-far" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8197D2" />
          <stop offset=".45" stopColor="#4F69A8" />
          <stop offset="1" stopColor="#9DB6CF" stopOpacity=".55" />
        </linearGradient>
        <linearGradient id="mqp-jade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7FD8C0" />
          <stop offset=".45" stopColor="#3AA393" />
          <stop offset="1" stopColor="#1C6A6C" />
        </linearGradient>
        <linearGradient id="mqp-teal" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5FBFB0" />
          <stop offset=".5" stopColor="#2A8682" />
          <stop offset="1" stopColor="#174F59" />
        </linearGradient>
        <linearGradient id="mqp-deep" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3C9A90" />
          <stop offset=".5" stopColor="#1B5E63" />
          <stop offset="1" stopColor="#0F3A45" />
        </linearGradient>
        <linearGradient id="mqp-root" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1B5E63" />
          <stop offset="1" stopColor="#0F2E3C" />
        </linearGradient>
        <linearGradient id="mqp-roof" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2E8C7E" />
          <stop offset="1" stopColor="#14504F" />
        </linearGradient>
        {/* shade on the side away from the main hall */}
        <linearGradient id="mqp-shade-l" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#071F2E" stopOpacity=".55" />
          <stop offset=".55" stopColor="#071F2E" stopOpacity=".12" />
          <stop offset="1" stopColor="#071F2E" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mqp-shade-r" x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="#071F2E" stopOpacity=".55" />
          <stop offset=".55" stopColor="#071F2E" stopOpacity=".12" />
          <stop offset="1" stopColor="#071F2E" stopOpacity="0" />
        </linearGradient>
        {/* gold rim on the edge facing the hall */}
        <linearGradient id="mqp-rim-r" x1="0" y1="0" x2="1" y2="0">
          <stop offset=".35" stopColor="#FFE7A8" stopOpacity="0" />
          <stop offset=".75" stopColor="#FFE7A8" stopOpacity=".75" />
          <stop offset="1" stopColor="#F2C862" stopOpacity=".95" />
        </linearGradient>
        <linearGradient id="mqp-rim-l" x1="1" y1="0" x2="0" y2="0">
          <stop offset=".35" stopColor="#FFE7A8" stopOpacity="0" />
          <stop offset=".75" stopColor="#FFE7A8" stopOpacity=".75" />
          <stop offset="1" stopColor="#F2C862" stopOpacity=".95" />
        </linearGradient>
        <linearGradient id="mqp-cloud" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFCEF" stopOpacity=".95" />
          <stop offset=".4" stopColor="#F3F6EE" stopOpacity=".8" />
          <stop offset="1" stopColor="#E4EEE8" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mqp-haze" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#B9CCE6" stopOpacity="0" />
          <stop offset="1" stopColor="#E9EFEA" stopOpacity=".9" />
        </linearGradient>
        <linearGradient id="mqp-gorge" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#06202A" stopOpacity=".65" />
          <stop offset=".7" stopColor="#0B2E38" stopOpacity=".35" />
          <stop offset="1" stopColor="#0B2E38" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mqp-fall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity=".1" />
          <stop offset=".2" stopColor="#FFFFFF" stopOpacity=".85" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity=".2" />
        </linearGradient>
      </defs>

      {/* far spires, cold and hazy */}
      <g opacity=".66">
        {FAR.map(([dx, w, h, prof], i) => (
          <Crag key={dx} id={`mqp-f-${i}`} x={C + dx} w={w} h={h} prof={prof} tone="far" texture={4} />
        ))}
      </g>
      <rect y="250" width={W} height="270" fill="url(#mqp-haze)" />
      <CloudSea y={330} amp={18} opacity={0.55} k={1.2} className="mq-cloudsea is-far" />

      {/* the pagoda's peak, standing clear above the right-hand hall */}
      <Crag id="mqp-pagoda" x={C + 730} w={250} h={370} prof={PLATEAU} tone="jade" texture={6} />
      <Pagoda x={C + 730} base={B - 356} />

      {MID.map(([dx, w, h, prof, tone], i) => (
        <Crag key={dx} id={`mqp-m-${i}`} x={C + dx} w={w} h={h} prof={prof} tone={tone} texture={8} />
      ))}

      {/* twin peaks standing close, and the waterfall pouring out of the cleft between them */}
      <Crag id="mqp-twin-l" x={C - 800} w={250} h={460} prof={TWIN_L} tone="deep" texture={10} />
      <Crag id="mqp-twin-r" x={C - 690} w={226} h={400} prof={TWIN_R} tone="teal" texture={9} />
      {/* the faces of the two peaks cross high up, at about (C − 744, B − 292): the water comes out of that cleft */}
      <Fall x={C - 744} top={B - 290} ledge={B - 214} foot={B - 92} />
      {(
        [
          [C - 800, 250, 460, TWIN_L, -0.1, 1.05, false],
          [C - 800, 250, 460, TWIN_L, 0.1, 0.8, true],
          [C - 690, 226, 400, TWIN_R, 0.02, 0.9, true],
          [C - 690, 226, 400, TWIN_R, 0.2, 0.7, false],
        ] as const
      ).map(([x, w, h, prof, fx, k, flip], i) => (
        <Pine key={i} x={x + fx * w} y={B - heightAt(prof, fx) * h + 3} s={k} flip={flip} />
      ))}
      <Pine x={C - 990} y={B - 418} s={1} flip />
      <Pine x={C + 935} y={B - 418} s={1} />
      <Pine x={C + 1000} y={B - 380} s={0.85} flip />
      <Pine x={C + 545} y={B - 338} s={0.8} flip />

      {/* two small mountains floating in the sky */}
      <Isle id="mqp-isle-l" x={C - 470} y={104} w={120} pavilion delay={0} mist="left" />
      <Isle id="mqp-isle-r" x={C + 520} y={96} w={84} delay={4} mist="right" />

      {/* cloud sea over the feet of the crags */}
      <CloudSea y={420} amp={22} opacity={0.9} k={0.4} className="mq-cloudsea is-near" />
      <rect y="460" width={W} height="60" fill="#F6F2E2" opacity=".7" />
    </svg>
  );
}

/** Memoised: the ceremony's phase changes re-render the page, not this drawing. */
export const Peaks = memo(PeaksView);
