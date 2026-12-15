/**
 * The heavenly range behind the temple, painted like a shan shui scroll in the guochao palette: far karst
 * spires in cold indigo fading into mist, a sea of cloud drifting between the ranges, jade crags in front with
 * brush-stroke rock texture, their far sides in shade and the side that faces the main hall rimmed in gold,
 * pines on the ridges, a thread of waterfall, a slender pagoda on a stone terrace, and two small mountains
 * floating in the sky. Drawn in the temple's own units (2600 wide, centred on the main hall), so it keeps its
 * place behind the halls at any screen size.
 */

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
/** A tall cliff whose inner face drops sheer, for the waterfall. */
const CLIFF: P[] = [[-0.5, 0], [-0.44, 0.36], [-0.36, 0.74], [-0.26, 0.95], [-0.12, 1], [0.02, 0.96], [0.12, 0.9], [0.17, 0.72], [0.2, 0.42], [0.26, 0.16], [0.5, 0]];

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

/** A pine in the painted manner: a bent trunk and flat, layered crowns. */
function Pine({ x, y, s = 1, flip = false }: { x: number; y: number; s?: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <path d="M0 0C-2 -10 3 -18 -1 -28C-4 -36 2 -42 6 -48" fill="none" stroke="#2A1F18" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M-1 -22L-12 -26M2 -34L12 -38" stroke="#2A1F18" strokeWidth="1.6" strokeLinecap="round" />
      {[
        [-13, -27, 11, 3.6],
        [12, -39, 10, 3.4],
        [5, -49, 9, 3.2],
        [-4, -41, 8, 3],
      ].map(([cx, cy, rx, ry], i) => (
        <g key={i}>
          <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="#12424A" />
          <ellipse cx={cx! - 1} cy={cy! - 1.4} rx={rx! * 0.75} ry={ry! * 0.45} fill="#3E8C82" opacity=".7" />
        </g>
      ))}
    </g>
  );
}

/** A slender pagoda on a two-step stone terrace cut into the peak, with steps up its front. */
function Pagoda({ x, base }: { x: number; base: number }) {
  const tiers = 7;
  const top = base - 16 - tiers * 17;
  return (
    <g className="mq-pagoda">
      <path d={`M${x - 70} ${base + 14}Q${x} ${base + 4} ${x + 70} ${base + 14}L${x + 76} ${base + 30}H${x - 76}Z`} fill="#226E6E" opacity=".95" />
      <path d={`M${x - 56} ${base}H${x + 56}L${x + 62} ${base + 14}H${x - 62}Z`} fill="#F2E8CF" stroke="#C9B98E" strokeWidth=".8" />
      <path d={`M${x - 44} ${base - 10}H${x + 44}L${x + 48} ${base}H${x - 48}Z`} fill="#FBF3DC" stroke="#C9B98E" strokeWidth=".8" />
      <path d={`M${x - 10} ${base + 14}H${x + 10}L${x + 14} ${base + 30}H${x - 14}Z`} fill="#E9DCBC" />
      {[0, 1, 2].map((k) => (
        <path key={k} d={`M${x - 11 - k} ${base + 18 + k * 4}H${x + 11 + k}`} stroke="#C9B98E" strokeWidth=".8" />
      ))}
      {Array.from({ length: tiers }, (_, i) => {
        const w = 66 - i * 6.5;
        const y = base - 10 - i * 17;
        return (
          <g key={i}>
            <rect x={x - w / 2 + 6} y={y - 9} width={w - 12} height="9" fill="#FBF3DC" />
            <rect x={x + (w - 12) * 0.15} y={y - 9} width={(w - 12) * 0.35} height="9" fill="#E6D8B4" opacity=".7" />
            <rect x={x - 2.5} y={y - 8} width="5" height="7" rx="2.5" fill={i === 0 ? '#C98E2E' : '#FFD98A'} className="mq-pagoda-lamp" />
            <path d={`M${x - w / 2 - 7} ${y - 9}Q${x - w / 2} ${y - 13} ${x - w / 2 + 6} ${y - 17}H${x + w / 2 - 6}Q${x + w / 2} ${y - 13} ${x + w / 2 + 7} ${y - 9}Z`} fill="url(#mqp-roof)" />
            <path d={`M${x - w / 2 - 7} ${y - 9}q-3 -2 -2 -5M${x + w / 2 + 7} ${y - 9}q3 -2 2 -5`} fill="none" stroke="#F2C862" strokeWidth="1.2" strokeLinecap="round" />
            <path d={`M${x - w / 2 - 7} ${y - 9}H${x + w / 2 + 7}`} stroke="#F2C862" strokeWidth="1.6" />
          </g>
        );
      })}
      <path d={`M${x} ${top - 26}V${top}`} stroke="#F2C862" strokeWidth="2.4" />
      {[top - 6, top - 12, top - 18].map((y) => (
        <circle key={y} cx={x} cy={y} r="2.6" fill="#F2C862" />
      ))}
      <circle cx={x} cy={top - 28} r="3.6" fill="#FFE7A0" className="mq-pagoda-pearl" />
      <Pine x={x - 84} y={base + 26} s={0.9} />
      <Pine x={x + 86} y={base + 28} s={0.95} flip />
      <ellipse cx={x} cy={base + 36} rx="150" ry="13" fill="#FFFCEF" opacity=".5" />
    </g>
  );
}

/** A small mountain floating in the sky: a tall crag, its root of rock tapering below, cloud round its waist. */
function Isle({ id, x, y, w, pavilion = false, delay = 0 }: { id: string; x: number; y: number; w: number; pavilion?: boolean; delay?: number }) {
  const h = w * 0.95;
  // an uneven root, narrowing in steps to a point well below the rim
  const root = `M${f(x - w * 0.48)} ${y}C${f(x - w * 0.46)} ${f(y + w * 0.12)} ${f(x - w * 0.3)} ${f(y + w * 0.16)} ${f(x - w * 0.24)} ${f(y + w * 0.28)}C${f(x - w * 0.18)} ${f(y + w * 0.42)} ${f(x - w * 0.08)} ${f(y + w * 0.5)} ${f(x - w * 0.02)} ${f(y + w * 0.74)}C${f(x + w * 0.04)} ${f(y + w * 0.56)} ${f(x + w * 0.12)} ${f(y + w * 0.44)} ${f(x + w * 0.2)} ${f(y + w * 0.3)}C${f(x + w * 0.3)} ${f(y + w * 0.2)} ${f(x + w * 0.44)} ${f(y + w * 0.12)} ${f(x + w * 0.48)} ${y}Z`;
  return (
    <g className="mq-isle" style={{ animationDelay: `${-delay}s` }}>
      <path d={root} fill="url(#mqp-root)" />
      <path d={`M${f(x - w * 0.24)} ${f(y + w * 0.28)}q${f(w * 0.06)} ${f(w * 0.1)} ${f(w * 0.12)} ${f(w * 0.12)}M${f(x + w * 0.2)} ${f(y + w * 0.3)}q${f(-w * 0.05)} ${f(w * 0.12)} ${f(-w * 0.14)} ${f(w * 0.2)}`} fill="none" stroke="#3E8C82" strokeOpacity=".5" strokeWidth="1.4" strokeLinecap="round" />
      <Crag id={id} x={x} w={w} h={h} prof={SPIRE} tone="jade" texture={5} base={y} />
      <Pine x={x - w * 0.2} y={y - h * 0.82} s={0.5} />
      <Pine x={x + w * 0.24} y={y - h * 0.6} s={0.45} flip />
      {pavilion && (
        <g transform={`translate(${x + w * 0.02} ${y - h * 0.995})`}>
          <rect x="-7" y="-8" width="14" height="8" fill="#FBF3DC" />
          <rect x="-1.8" y="-7" width="3.6" height="6" rx="1.8" fill="#FFD98A" className="mq-pagoda-lamp" />
          <path d="M-14 -8Q-8 -11 -6 -16H6Q8 -11 14 -8Z" fill="url(#mqp-roof)" />
          <path d="M-14 -8H14" stroke="#F2C862" strokeWidth="1.2" />
          <path d="M0 -16v-6" stroke="#F2C862" strokeWidth="1.4" />
          <circle cx="0" cy="-23" r="1.8" fill="#FFE7A0" />
        </g>
      )}
      {/* cloud round its waist */}
      <ellipse cx={x - w * 0.1} cy={y + 4} rx={w * 0.62} ry={w * 0.07} fill="#FFFCEF" opacity=".7" filter="url(#mqp-soft)" />
      <ellipse cx={x + w * 0.3} cy={y - h * 0.18} rx={w * 0.3} ry={w * 0.045} fill="#FFFCEF" opacity=".45" filter="url(#mqp-soft)" />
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

export function Peaks() {
  return (
    <svg className="mq-peaks" viewBox={`0 0 ${W} 520`} preserveAspectRatio="none" aria-hidden>
      <defs>
        <filter id="mqp-soft" x="-10%" y="-60%" width="120%" height="220%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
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

      {/* a tall cliff on the left with a thread of waterfall down its sheer face */}
      <Crag id="mqp-cliff" x={C - 720} w={260} h={460} prof={CLIFF} tone="deep" texture={10} />
      <g className="mq-fall">
        <path d={`M${C - 680} ${B - 420}C${C - 676} ${B - 330} ${C - 674} ${B - 250} ${C - 670} ${B - 120}`} fill="none" stroke="url(#mqp-fall)" strokeWidth="6" strokeLinecap="round" opacity=".55" />
        <path className="mq-fall-flow" d={`M${C - 680} ${B - 420}C${C - 676} ${B - 330} ${C - 674} ${B - 250} ${C - 670} ${B - 120}`} fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeDasharray="14 22" opacity=".8" />
        <ellipse cx={C - 668} cy={B - 118} rx="40" ry="10" fill="#FFFCEF" opacity=".6" filter="url(#mqp-soft)" />
      </g>
      <Pine x={C - 820} y={B - 430} s={1.1} />
      <Pine x={C - 760} y={B - 452} s={0.9} flip />
      <Pine x={C - 990} y={B - 418} s={1} flip />
      <Pine x={C + 935} y={B - 418} s={1} />
      <Pine x={C + 1000} y={B - 380} s={0.85} flip />
      <Pine x={C + 545} y={B - 338} s={0.8} flip />

      {/* two small mountains floating in the sky */}
      <Isle id="mqp-isle-l" x={C - 600} y={130} w={120} pavilion delay={0} />
      <Isle id="mqp-isle-r" x={C + 560} y={120} w={80} delay={4} />

      {/* cloud sea over the feet of the crags */}
      <CloudSea y={420} amp={22} opacity={0.9} k={0.4} className="mq-cloudsea is-near" />
      <rect y="460" width={W} height="60" fill="#F6F2E2" opacity=".7" />
    </svg>
  );
}
