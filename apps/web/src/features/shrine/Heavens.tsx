import { memo } from 'react';
/**
 * What makes the sky above the shrine feel sacred: a slow nebula and two silk ribbons of aurora in the upper
 * sky, the six stars of Văn Xương (the scholar's constellation) traced faintly in gold, and, behind the main hall,
 * a great golden Bát quái seal turning very slowly with a pillar of light falling from heaven onto the roof.
 * The seal and the pillar wake when the incense is lit.
 */

/**
 * Văn Xương (文昌, the Wenchang palace): the six stars in front of the Big Dipper's bowl, in Ursa Major, plotted
 * from their real places (J2000) and joined in their old order: 23 UMa, υ, φ, θ, 15 and 18 UMa. The figure is
 * turned a quarter so it lies along the sky (it turns through the night anyway); sizes follow brightness.
 * [x, y, size] in a 100 × 60 box.
 */
const WENCHANG: Array<[number, number, number]> = [
  [8, 29.1, 2.0], // 文昌一 23 UMa, mag 3.7
  [37.5, 47.4, 1.9], // 文昌二 υ UMa, 3.8
  [74, 51.1, 1.5], // 文昌三 φ UMa, 4.6
  [91.4, 30.4, 2.4], // 文昌四 θ UMa, 3.2
  [92, 8.9, 1.5], // 文昌五 15 UMa, 4.5
  [74.3, 12.4, 1.3], // 文昌六 18 UMa, 4.8
];

/** Lotus lanterns rising from the cloud sea: [left %, size px, seconds, delay]. */
const LANTERNS: Array<[number, number, number, number]> = [
  [7, 38, 38, 0], [16, 28, 44, -14], [27, 34, 36, -26], [72, 34, 40, -6], [83, 28, 46, -20], [92, 38, 37, -31], [40, 24, 50, -38], [61, 24, 48, -9],
];

function LotusLantern() {
  return (
    <svg viewBox="-20 -24 40 34" aria-hidden>
      <ellipse cx="0" cy="-6" rx="7" ry="8" fill="#FFE7A8" opacity=".9" />
      {[-48, -24, 24, 48].map((a) => (
        <path key={a} d="M0 4C-6 -2 -6 -12 0 -20C6 -12 6 -2 0 4Z" fill="#F7B8C8" stroke="#FFF3E6" strokeWidth=".6" transform={`rotate(${a} 0 4)`} />
      ))}
      <path d="M0 4C-5 -2 -5 -12 0 -19C5 -12 5 -2 0 4Z" fill="#FBD3DC" stroke="#FFF3E6" strokeWidth=".6" />
      <path d="M-12 4Q0 9 12 4" fill="none" stroke="#7DD3BC" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

function HeavensView() {
  return (
    <>
      <div className="mq-nebula" />
      <div className="mq-lanterns">
        {LANTERNS.map(([x, s, t, d], i) => (
          <span key={i} className="mq-lotus-lantern" style={{ left: `${x}%`, width: s, animationDuration: `${t}s`, animationDelay: `${d}s` }}>
            <LotusLantern />
          </span>
        ))}
      </div>
      <svg className="mq-aurora" viewBox="0 0 1440 400" preserveAspectRatio="none">
        <defs>
          <linearGradient id="mqa-a" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#5FD3C4" stopOpacity="0" />
            <stop offset=".3" stopColor="#5FD3C4" stopOpacity=".5" />
            <stop offset=".6" stopColor="#8E7BE0" stopOpacity=".45" />
            <stop offset="1" stopColor="#F2C862" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="mqa-b" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#F2C862" stopOpacity="0" />
            <stop offset=".4" stopColor="#E7A9D8" stopOpacity=".35" />
            <stop offset=".75" stopColor="#6FB8E8" stopOpacity=".4" />
            <stop offset="1" stopColor="#6FB8E8" stopOpacity="0" />
          </linearGradient>
          <filter id="mqa-blur" x="-5%" y="-80%" width="110%" height="260%">
            <feGaussianBlur stdDeviation="14" />
          </filter>
        </defs>
        <path className="mq-aurora-a" d="M-60 150C200 60 420 210 700 120S1180 40 1500 140L1500 190C1180 100 980 250 700 175S200 120 -60 210Z" fill="url(#mqa-a)" />
        <path className="mq-aurora-b" d="M-60 70C260 150 560 20 860 90S1260 170 1500 60L1500 95C1260 200 1060 120 860 130S280 200 -60 110Z" fill="url(#mqa-b)" />
      </svg>
      <svg className="mq-wenchang" viewBox="0 0 100 60" aria-hidden>
        <path d={`M${WENCHANG.map(([x, y]) => `${x} ${y}`).join('L')}`} fill="none" stroke="#F2D58A" strokeOpacity=".34" strokeWidth=".35" strokeDasharray="1.2 1.4" />
        <text x="42" y="24" className="mq-wc-name" textAnchor="middle" fill="#F2D58A">
          文昌
        </text>
        {WENCHANG.map(([x, y, k], i) => (
          <g key={i} className="mq-wc-star" style={{ animationDelay: `${-i * 0.9}s` }}>
            <circle cx={x} cy={y} r={k * 2.2} fill="#FFE7A8" opacity=".14" />
            <path d={`M${x} ${y - k * 1.8}L${x + k * 0.25} ${y - k * 0.25}L${x + k * 1.8} ${y}L${x + k * 0.25} ${y + k * 0.25}L${x} ${y + k * 1.8}L${x - k * 0.25} ${y + k * 0.25}L${x - k * 1.8} ${y}L${x - k * 0.25} ${y - k * 0.25}Z`} fill="#FFF3CC" />
          </g>
        ))}
      </svg>
    </>
  );
}

/** Fu Xi's order round the circle from the top, clockwise: the name in Hán and the lines from the inside out (1 = unbroken). */
const TRIGRAMS: Array<[string, [number, number, number]]> = [
  ['乾', [1, 1, 1]],
  ['巽', [0, 1, 1]],
  ['坎', [0, 1, 0]],
  ['艮', [0, 0, 1]],
  ['坤', [0, 0, 0]],
  ['震', [1, 0, 0]],
  ['離', [1, 0, 1]],
  ['兌', [1, 1, 0]],
];

/**
 * The aureole behind the moon (hào quang): a soft glow, a crown of fine light rays, a luminous inner ring, and a
 * slowly turning band with the eight trigrams written in Hán and drawn in hairlines between gilt rings. Faint at
 * rest; once the incense is lit it blooms and breathes (shrine.css).
 */
function SealView({ style }: { style: React.CSSProperties }) {
  const rays = Array.from({ length: 96 }, (_, i) => i * 3.75);
  const ticks = Array.from({ length: 120 }, (_, i) => i * 3);
  return (
    <svg className="mq-bagua" style={style} viewBox="-100 -100 200 200" aria-hidden>
      <defs>
        <radialGradient id="mqs-aura">
          <stop offset=".3" stopColor="#FFE9B0" stopOpacity="0" />
          <stop offset=".38" stopColor="#FFE9B0" stopOpacity=".42" />
          <stop offset=".55" stopColor="#FFD98A" stopOpacity=".14" />
          <stop offset="1" stopColor="#FFD98A" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="mqs-ray" cx="0" cy="0" r="100" gradientUnits="userSpaceOnUse">
          <stop offset=".36" stopColor="#FFF4D0" stopOpacity=".95" />
          <stop offset=".6" stopColor="#FFE3A0" stopOpacity=".35" />
          <stop offset="1" stopColor="#FFE3A0" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="mqs-gold" x1="0" y1="-1" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF3C8" />
          <stop offset=".55" stopColor="#F2C862" />
          <stop offset="1" stopColor="#C98E2E" />
        </linearGradient>
        <filter id="mqs-bloom" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="1.4" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <circle r="100" fill="url(#mqs-aura)" className="mq-aureole-breath" />
      {/* the crown of light: short and long hairline rays, turning slowly the other way */}
      <g className="mq-bagua-inner" stroke="url(#mqs-ray)" strokeLinecap="round">
        {rays.map((a, i) => (
          <path key={a} d={`M0 -38V${i % 4 === 0 ? -99 : i % 2 ? -52 : -60}`} strokeWidth={i % 4 === 0 ? 0.55 : 0.32} transform={`rotate(${a})`} />
        ))}
      </g>
      {/* the luminous ring round the moon */}
      <g fill="none" filter="url(#mqs-bloom)">
        <circle r="36.5" stroke="#FFF2C8" strokeWidth=".9" />
        <circle r="39.5" stroke="#F4D488" strokeWidth=".3" strokeDasharray=".5 1.6" />
      </g>
      {/* the trigram band: gilt rings, the names in Hán, the lines in hairlines, lozenges between */}
      <g className="mq-bagua-outer">
        <g fill="none" stroke="#F4D488">
          <circle r="62" strokeWidth=".45" />
          <circle r="64" strokeWidth=".2" />
          <circle r="88" strokeWidth=".2" />
          <circle r="90" strokeWidth=".5" />
          {ticks.map((a) => (
            <path key={a} d={`M0 -90.5V${a % 45 === 0 ? -95 : -92.5}`} strokeWidth={a % 45 === 0 ? 0.55 : 0.22} transform={`rotate(${a})`} />
          ))}
          <circle r="96.5" strokeWidth=".25" strokeDasharray=".4 2.2" />
        </g>
        {TRIGRAMS.map(([name, lines], k) => (
          <g key={name} transform={`rotate(${k * 45})`}>
            <text y="-70.5" textAnchor="middle" dominantBaseline="central" className="mq-bagua-name" fill="url(#mqs-gold)">
              {name}
            </text>
            {lines.map((yang, j) => {
              const y = -(78.5 + j * 2.6);
              return yang ? (
                <path key={j} d={`M-5.5 ${y}H5.5`} stroke="#F4D488" strokeWidth=".95" strokeLinecap="round" />
              ) : (
                <path key={j} d={`M-5.5 ${y}H-1.2M1.2 ${y}H5.5`} stroke="#F4D488" strokeWidth=".95" strokeLinecap="round" />
              );
            })}
            {/* a lozenge halfway to the next trigram */}
            <path d="M0 -79l1.6 3-1.6 3-1.6-3z" fill="#F2C862" transform="rotate(22.5)" />
            <circle cy="-70.5" r=".9" fill="#F2C862" transform="rotate(22.5)" />
          </g>
        ))}
      </g>
    </svg>
  );
}

/** Memoised: the ceremony's phase changes re-render the page, not this drawing. */
export const Heavens = memo(HeavensView);

/** Memoised: the ceremony's phase changes re-render the page, not this drawing. */
export const Seal = memo(SealView);
