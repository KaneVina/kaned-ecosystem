import { memo } from 'react';
import { MistDefs, MistVeils, type Veil } from './Mist';

/**
 * Floating lotus lamps for the empty sides of the courtyard, beside the prayer form: small lotus-shaped
 * lanterns with a warm flame, drifting on a pond of mist among lotus leaves, each glowing gold and mirrored
 * faintly on the water. They bob and their flames breathe softly, out of step. Uses the lotus and flame
 * gradients of the temple drawing, which is always on the page.
 */

const PETAL = 'M0 0C-9 -11 -8 -29 0 -40C8 -29 9 -11 0 0Z';

function Lamp({ x, y, s, delay, id }: { x: number; y: number; s: number; delay: number; id: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g className="mq-lamp" style={{ animationDelay: `${delay}s` }}>
        <ellipse cx="0" cy="-10" rx="70" ry="56" fill={`url(#${id}-glow)`} className="mq-lamp-glow" style={{ animationDelay: `${delay * 0.7}s` }} />
        {/* reflection on the water */}
        <ellipse cx="0" cy="26" rx="14" ry="34" fill={`url(#${id}-reflect)`} opacity=".6" />
        <ellipse cx="0" cy="4" rx="32" ry="7" fill="#2E8C87" />
        <ellipse cx="0" cy="3" rx="30" ry="5.5" fill="#5DBBA6" />
        {[-62, -36, -12, 12, 36, 62].map((a) => (
          <path key={a} d={PETAL} fill="url(#mq-lotusBack)" stroke="#E2B05E" strokeOpacity=".4" strokeWidth=".7" transform={`rotate(${a})`} />
        ))}
        <ellipse cx="0" cy="-12" rx="9" ry="10" fill={`url(#${id}-core)`} />
        <path d="M0 -30C5 -22 5 -16 0 -12C-5 -16 -5 -22 0 -30Z" fill="url(#mq-flame)" className="mq-lamp-flame" style={{ animationDelay: `${delay * 1.3}s` }} />
        {[-40, -14, 14, 40].map((a) => (
          <path key={a} d={PETAL} fill="url(#mq-lotusFront)" stroke="#E8BD6E" strokeOpacity=".45" strokeWidth=".7" transform={`rotate(${a}) scale(.74 .68)`} />
        ))}
      </g>
    </g>
  );
}

function Pad({ x, y, rx, rot }: { x: number; y: number; rx: number; rot: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <ellipse rx={rx} ry={rx * 0.28} fill="url(#mq-leaf)" opacity=".92" />
      <path d={`M0 0L${rx * 0.95} ${-rx * 0.04}`} stroke="#FFF5D8" strokeOpacity=".6" strokeWidth="1.2" />
    </g>
  );
}

const VEILS: Veil[] = [
  { tone: 'jade', pts: [[-40, 150], [90, 130], [200, 160], [360, 136]], ws: [4, 30, 40, 4], amp: 10, dur: 20, opacity: 0.55 },
  { tone: 'gold', pts: [[-40, 330], [110, 306], [230, 338], [360, 316]], ws: [3, 16, 22, 3], amp: 8, dur: 16, opacity: 0.6 },
  { tone: 'cream', pts: [[-40, 470], [120, 446], [240, 476], [360, 452]], ws: [4, 34, 46, 4], amp: 12, dur: 22, opacity: 0.7 },
];

/** One side's pond: lamps at different depths, smaller and fainter further up. */
function Pond({ side, still }: { side: 'left' | 'right'; still: boolean }) {
  const id = `mql${side[0]}`;
  const lamps: Array<[number, number, number, number]> =
    side === 'left'
      ? [[90, 120, 0.62, 0], [230, 200, 0.74, -1.8], [120, 300, 0.9, -3.1], [250, 400, 1, -0.9], [80, 470, 1.12, -2.4]]
      : [[240, 112, 0.6, -1.2], [100, 196, 0.76, -2.7], [220, 292, 0.92, -0.4], [90, 392, 1.02, -3.4], [250, 476, 1.1, -1.6]];
  const pads: Array<[number, number, number, number]> =
    side === 'left'
      ? [[180, 150, 30, -8], [40, 240, 34, 6], [210, 330, 40, -4], [150, 440, 46, 8], [290, 500, 40, -6]]
      : [[150, 146, 30, 8], [270, 232, 34, -6], [110, 334, 40, 4], [180, 436, 46, -8], [40, 506, 40, 6]];
  return (
    <svg className={`mq-pond-side mq-pond-${side}`} viewBox="0 0 330 540" preserveAspectRatio="xMidYMin meet" aria-hidden>
      <defs>
        <MistDefs id={`mqp${side[0]}`} />
        <radialGradient id={`${id}-glow`}>
          <stop offset="0" stopColor="#FFD27A" stopOpacity=".75" />
          <stop offset=".4" stopColor="#F6B54E" stopOpacity=".3" />
          <stop offset="1" stopColor="#F6B54E" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-reflect`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFD98A" stopOpacity=".8" />
          <stop offset="1" stopColor="#FFD98A" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`${id}-core`}>
          <stop offset="0" stopColor="#FFF8DC" />
          <stop offset="1" stopColor="#F6C966" />
        </radialGradient>
      </defs>
      {/* ripples on the pond */}
      <g fill="none" stroke="#C99A4B" strokeOpacity=".22">
        {[90, 180, 270, 360, 450, 520].map((y, i) => (
          <path key={y} d={`M${10 + (i % 2) * 30} ${y}q40 -6 80 0t80 0t80 0`} />
        ))}
      </g>
      <MistVeils id={`mqp${side[0]}`} veils={VEILS} still={still} />
      {pads.map(([x, y, r, rot], i) => (
        <Pad key={i} x={x} y={y} rx={r} rot={rot} />
      ))}
      {lamps.map(([x, y, s, d], i) => (
        <Lamp key={i} x={x} y={y} s={s} delay={d} id={id} />
      ))}
    </svg>
  );
}

function LotusLampsView({ still }: { still: boolean }) {
  return (
    <>
      <Pond side="left" still={still} />
      <Pond side="right" still={still} />
    </>
  );
}

/** Memoised: the ceremony's phase changes re-render the page, not this drawing. */
export const LotusLamps = memo(LotusLampsView);
