/**
 * The heavenly mountains behind the temple, drawn in the guochao manner of the reference picture: tall,
 * round-topped peaks in bands of azure, jade, mint and lime, each with a fine gold contour, mist lying
 * between them, and a slender jade pagoda on a far peak. No sun, moon or stars: this is a timeless realm.
 */

const B = 520;

/** A round-topped peak, its foot on the base line. */
const peak = (x: number, w: number, h: number) =>
  `M${x - w / 2} ${B}C${x - w / 2} ${B - h * 0.62} ${x - w * 0.32} ${B - h} ${x} ${B - h}C${x + w * 0.32} ${B - h} ${x + w / 2} ${B - h * 0.62} ${x + w / 2} ${B}Z`;

/** A peak with inner bands, like the striped hills of the picture. */
function Banded({ x, w, h, fill, bands }: { x: number; w: number; h: number; fill: string; bands: string[] }) {
  return (
    <g>
      <path d={peak(x, w, h)} fill={fill} />
      {bands.map((c, i) => {
        const k = 1 - (i + 1) * 0.2;
        return <path key={c + i} d={peak(x, w * k, h * (k + 0.08))} fill={c} opacity=".55" />;
      })}
      <path d={peak(x, w, h)} fill="none" stroke="url(#mqp-gold)" strokeWidth="1.6" strokeOpacity=".85" />
      <path d={peak(x, w * 0.8, h * 0.88)} fill="none" stroke="url(#mqp-gold)" strokeWidth="1" strokeOpacity=".45" />
    </g>
  );
}

/** A slender pagoda: tiers of jade roofs with gold edges over cream bands, a gilt spire on top. */
function Pagoda({ x, base }: { x: number; base: number }) {
  const tiers = 7;
  return (
    <g className="mq-pagoda">
      {Array.from({ length: tiers }, (_, i) => {
        const w = 62 - i * 6;
        const y = base - i * 17;
        return (
          <g key={i}>
            <rect x={x - w / 2 + 6} y={y - 9} width={w - 12} height="9" fill="#FBF3DC" />
            <path d={`M${x - w / 2 - 6} ${y - 9}Q${x - w / 2} ${y - 13} ${x - w / 2 + 6} ${y - 17}H${x + w / 2 - 6}Q${x + w / 2} ${y - 13} ${x + w / 2 + 6} ${y - 9}Z`} fill="url(#mqp-jade)" />
            <path d={`M${x - w / 2 - 6} ${y - 9}H${x + w / 2 + 6}`} stroke="#F2C862" strokeWidth="1.6" />
          </g>
        );
      })}
      <path d={`M${x} ${base - tiers * 17 - 24}V${base - tiers * 17}`} stroke="#F2C862" strokeWidth="2.4" />
      <circle cx={x} cy={base - tiers * 17 - 26} r="3.4" fill="#FFE7A0" />
    </g>
  );
}

export function Peaks() {
  return (
    <svg className="mq-peaks" viewBox="0 0 1440 520" preserveAspectRatio="xMidYMax slice" aria-hidden>
      <defs>
        <linearGradient id="mqp-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF0C0" />
          <stop offset="1" stopColor="#D9A23F" />
        </linearGradient>
        <linearGradient id="mqp-azure" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9FC0E8" />
          <stop offset="1" stopColor="#5D86C2" stopOpacity=".4" />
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
        <linearGradient id="mqp-mist" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFCEF" stopOpacity="0" />
          <stop offset=".6" stopColor="#FFFCEF" stopOpacity=".75" />
          <stop offset="1" stopColor="#FFFCEF" stopOpacity=".95" />
        </linearGradient>
      </defs>

      {/* far range, azure and misty */}
      <g opacity=".75">
        {[
          [70, 240, 330],
          [250, 260, 380],
          [470, 300, 300],
          [720, 320, 260],
          [960, 300, 320],
          [1190, 260, 390],
          [1390, 240, 320],
        ].map(([x, w, h]) => (
          <path key={x} d={peak(x!, w!, h!)} fill="url(#mqp-azure)" />
        ))}
      </g>
      <rect y="300" width="1440" height="220" fill="url(#mqp-mist)" opacity=".5" />

      {/* the pagoda on a far right peak */}
      <Banded x={1300} w={170} h={300} fill="url(#mqp-jade)" bands={['#9BDCC5', '#D8EFC0']} />
      <Pagoda x={1300} base={B - 296} />

      {/* jade peaks either side, tall on the left, softer on the right */}
      <Banded x={140} w={190} h={400} fill="url(#mqp-jade)" bands={['#8FD6BF', '#CDEBB4']} />
      <Banded x={330} w={170} h={330} fill="url(#mqp-mint)" bands={['#B9E4CF', '#EEF0B4']} />
      <Banded x={20} w={150} h={300} fill="url(#mqp-lime)" bands={['#DCE6A0', '#FFF6D2']} />
      <Banded x={1430} w={170} h={370} fill="url(#mqp-jade)" bands={['#8FD6BF', '#CDEBB4']} />
      <Banded x={1120} w={160} h={320} fill="url(#mqp-mint)" bands={['#B9E4CF', '#EEF0B4']} />

      {/* mist lying over the feet of the peaks */}
      <rect y="400" width="1440" height="120" fill="url(#mqp-mist)" />
    </svg>
  );
}
