/**
 * The heavenly mountains behind the temple, in the guochao manner of the reference picture: tall, round-topped
 * peaks in bands of azure, jade, mint and lime with fine gold contours, shaded on their far side so they read as
 * solid rock, mist lying between them, and a slender jade pagoda standing on a stone terrace cut into a far
 * peak, with trees round its foot. The range is drawn in the temple's own units (2600 wide, centred on the
 * main hall), so it keeps its place behind the halls at any screen size.
 */

const W = 2600;
const B = 520;

/** A round-topped peak with a shoulder on one side, its foot on the base line. */
const peak = (x: number, w: number, h: number, lean = 0) => {
  const l = x - w / 2;
  const r = x + w / 2;
  const top = B - h;
  const sx = x + lean * w * 0.18;
  return `M${l} ${B}C${l} ${B - h * 0.5} ${x - w * 0.36} ${B - h * 0.92} ${sx - w * 0.06} ${top + h * 0.02}C${sx} ${top - h * 0.015} ${sx + w * 0.08} ${top} ${x + w * 0.16} ${top + h * 0.1}C${x + w * 0.3} ${top + h * 0.2} ${r} ${B - h * 0.55} ${r} ${B}Z`;
};

/** A peak with inner bands, a shaded far side and gold contours. */
function Banded({ id, x, w, h, fill, bands, lean = 0 }: { id: string; x: number; w: number; h: number; fill: string; bands: string[]; lean?: number }) {
  return (
    <g>
      <clipPath id={id}>
        <path d={peak(x, w, h, lean)} />
      </clipPath>
      <path d={peak(x, w, h, lean)} fill={fill} />
      <g clipPath={`url(#${id})`}>
        {bands.map((c, i) => {
          const k = 1 - (i + 1) * 0.2;
          return <path key={c + i} d={peak(x, w * k, h * (k + 0.08), lean)} fill={c} opacity=".5" />;
        })}
        {/* the far side in shade, the near edge catching the light */}
        <rect x={x + w * 0.04} y={B - h - 10} width={w} height={h + 10} fill="url(#mqp-shade)" />
        <path d={peak(x, w * 0.97, h * 0.985, lean)} fill="none" stroke="#FFFBEA" strokeOpacity=".35" strokeWidth="5" transform={`translate(${-w * 0.02} 2)`} />
        {/* rock strata */}
        {[0.3, 0.52, 0.72].map((t) => (
          <path key={t} d={`M${x - w * 0.42} ${B - h * t}q${w * 0.2} ${-h * 0.05} ${w * 0.42} 0t${w * 0.42} 0`} fill="none" stroke="#0F4A4A" strokeOpacity=".14" strokeWidth="2" />
        ))}
      </g>
      <path d={peak(x, w, h, lean)} fill="none" stroke="url(#mqp-gold)" strokeWidth="1.6" strokeOpacity=".85" />
      <path d={peak(x, w * 0.8, h * 0.88, lean)} fill="none" stroke="url(#mqp-gold)" strokeWidth="1" strokeOpacity=".4" />
    </g>
  );
}

/** A rounded tree crown: a few overlapping puffs, dark under, lit above. */
function Tree({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x="-1.6" y="-4" width="3.2" height="12" fill="#3B2A1C" />
      {[
        [-9, -10, 10],
        [8, -11, 10],
        [0, -20, 12],
        [-4, -6, 9],
        [6, -4, 8],
      ].map(([cx, cy, r], i) => (
        <circle key={i} cx={cx} cy={cy} r={r} fill={i === 2 ? '#2F8C7E' : '#1F6E66'} />
      ))}
      <circle cx="-3" cy="-24" r="5" fill="#7DCDB8" opacity=".55" />
    </g>
  );
}

/** A slender pagoda on a two-step stone terrace cut into the peak, with steps up its front. */
function Pagoda({ x, base }: { x: number; base: number }) {
  const tiers = 7;
  const top = base - 16 - tiers * 17;
  return (
    <g className="mq-pagoda">
      {/* the terrace: a level cut in the rock, two stone steps and a stair */}
      <path d={`M${x - 70} ${base + 14}Q${x} ${base + 4} ${x + 70} ${base + 14}L${x + 76} ${base + 30}H${x - 76}Z`} fill="#2A7F7C" opacity=".9" />
      <path d={`M${x - 56} ${base}H${x + 56}L${x + 62} ${base + 14}H${x - 62}Z`} fill="#F2E8CF" stroke="#C9B98E" strokeWidth=".8" />
      <path d={`M${x - 44} ${base - 10}H${x + 44}L${x + 48} ${base}H${x - 48}Z`} fill="#FBF3DC" stroke="#C9B98E" strokeWidth=".8" />
      <path d={`M${x - 10} ${base + 14}H${x + 10}L${x + 14} ${base + 30}H${x - 14}Z`} fill="#E9DCBC" />
      {[0, 1, 2].map((k) => (
        <path key={k} d={`M${x - 11 - k} ${base + 18 + k * 4}H${x + 11 + k}`} stroke="#C9B98E" strokeWidth=".8" />
      ))}
      {/* the tiers, the far side of each in shade, a lit window in each */}
      {Array.from({ length: tiers }, (_, i) => {
        const w = 66 - i * 6.5;
        const y = base - 10 - i * 17;
        return (
          <g key={i}>
            <rect x={x - w / 2 + 6} y={y - 9} width={w - 12} height="9" fill="#FBF3DC" />
            <rect x={x + (w - 12) * 0.15} y={y - 9} width={(w - 12) * 0.35} height="9" fill="#E6D8B4" opacity=".7" />
            <rect x={x - 2.5} y={y - 8} width="5" height="7" rx="2.5" fill={i === 0 ? '#C98E2E' : '#FFD98A'} opacity={i === 0 ? 1 : 0.85} />
            <path d={`M${x - w / 2 - 7} ${y - 9}Q${x - w / 2} ${y - 13} ${x - w / 2 + 6} ${y - 17}H${x + w / 2 - 6}Q${x + w / 2} ${y - 13} ${x + w / 2 + 7} ${y - 9}Z`} fill="url(#mqp-jade)" />
            <path d={`M${x - w / 2 - 7} ${y - 9}q-3 -2 -2 -5M${x + w / 2 + 7} ${y - 9}q3 -2 2 -5`} fill="none" stroke="#F2C862" strokeWidth="1.2" strokeLinecap="round" />
            <path d={`M${x - w / 2 - 7} ${y - 9}H${x + w / 2 + 7}`} stroke="#F2C862" strokeWidth="1.6" />
          </g>
        );
      })}
      <path d={`M${x} ${top - 26}V${top}`} stroke="#F2C862" strokeWidth="2.4" />
      {[top - 6, top - 12, top - 18].map((y) => (
        <circle key={y} cx={x} cy={y} r="2.6" fill="#F2C862" />
      ))}
      <circle cx={x} cy={top - 28} r="3.6" fill="#FFE7A0" />
      {/* trees round its foot, and a wisp of mist across it */}
      <Tree x={x - 78} y={base + 18} s={1.1} />
      <Tree x={x - 98} y={base + 30} s={0.9} />
      <Tree x={x + 80} y={base + 20} s={1.15} />
      <Tree x={x + 100} y={base + 34} s={0.85} />
      <ellipse cx={x} cy={base + 34} rx="150" ry="14" fill="#FFFCEF" opacity=".55" />
    </g>
  );
}

const FAR: Array<[number, number, number]> = [
  [-1220, 300, 300], [-990, 280, 360], [-760, 300, 320], [-520, 280, 380], [-250, 300, 300], [0, 320, 260],
  [250, 300, 320], [500, 260, 390], [760, 300, 330], [1000, 280, 360], [1230, 300, 300],
];

/** Jade peaks either side, tall at the outer edges, softer towards the temple: [dx, w, h, fill, bands, lean]. */
const NEAR: Array<[number, number, number, string, string[], number]> = [
  [-1150, 230, 360, 'mint', ['#B9E4CF', '#EEF0B4'], -0.2],
  [-940, 200, 420, 'jade', ['#8FD6BF', '#CDEBB4'], 0.2],
  [-720, 200, 340, 'lime', ['#DCE6A0', '#FFF6D2'], -0.3],
  [-560, 190, 400, 'jade', ['#8FD6BF', '#CDEBB4'], 0.25],
  [-380, 170, 330, 'mint', ['#B9E4CF', '#EEF0B4'], -0.15],
  [420, 180, 320, 'mint', ['#B9E4CF', '#EEF0B4'], 0.2],
  [880, 190, 330, 'jade', ['#8FD6BF', '#CDEBB4'], -0.25],
  [1040, 210, 420, 'jade', ['#8FD6BF', '#CDEBB4'], 0.2],
  [1220, 230, 350, 'lime', ['#DCE6A0', '#FFF6D2'], -0.2],
];

export function Peaks() {
  const c = W / 2;
  return (
    <svg className="mq-peaks" viewBox={`0 0 ${W} 520`} preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id="mqp-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF0C0" />
          <stop offset="1" stopColor="#D9A23F" />
        </linearGradient>
        <linearGradient id="mqp-azure" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8FB0DC" />
          <stop offset="1" stopColor="#4D74B0" stopOpacity=".45" />
        </linearGradient>
        <linearGradient id="mqp-jade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7DD3BC" />
          <stop offset=".6" stopColor="#3CA394" />
          <stop offset="1" stopColor="#2A7F7C" />
        </linearGradient>
        <linearGradient id="mqp-mint" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#D5F0DF" />
          <stop offset="1" stopColor="#8CCFB6" />
        </linearGradient>
        <linearGradient id="mqp-lime" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#EEF0B4" />
          <stop offset="1" stopColor="#B7CB6E" />
        </linearGradient>
        <linearGradient id="mqp-shade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#0B2F3A" stopOpacity="0" />
          <stop offset=".35" stopColor="#0B2F3A" stopOpacity=".22" />
          <stop offset="1" stopColor="#0B2F3A" stopOpacity=".34" />
        </linearGradient>
        <linearGradient id="mqp-mist" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFCEF" stopOpacity="0" />
          <stop offset=".6" stopColor="#FFFCEF" stopOpacity=".75" />
          <stop offset="1" stopColor="#FFFCEF" stopOpacity=".95" />
        </linearGradient>
      </defs>

      {/* far range, azure and misty */}
      <g opacity=".72">
        {FAR.map(([dx, w, h]) => (
          <path key={dx} d={peak(c + dx, w, h, 0.2)} fill="url(#mqp-azure)" />
        ))}
      </g>
      <rect y="300" width={W} height="220" fill="url(#mqp-mist)" opacity=".5" />

      {/* the pagoda's peak, standing clear above the right-hand hall */}
      <Banded id="mqp-c-pagoda" x={c + 730} w={240} h={370} fill="url(#mqp-jade)" bands={['#9BDCC5', '#D8EFC0']} lean={0.3} />
      <Pagoda x={c + 730} base={B - 356} />

      {NEAR.map(([dx, w, h, fill, bands, lean], i) => (
        <Banded key={dx} id={`mqp-c-${i}`} x={c + dx} w={w} h={h} fill={`url(#mqp-${fill})`} bands={bands} lean={lean} />
      ))}

      {/* mist lying over the feet of the peaks */}
      <rect y="400" width={W} height="120" fill="url(#mqp-mist)" />
    </svg>
  );
}
