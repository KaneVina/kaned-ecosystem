import { forwardRef, memo, useId, type Ref } from 'react';
import { FRONT_VEILS, MistDefs, MistVeils } from './Mist';
import { band, spine, type Pt } from './silk';

/**
 * The temple's drawing space. The main hall is drawn in 0–1200; the side halls reach out to −200 and
 * 1400, so the whole compound spans 1600 units.
 */
export const VB = { x: -200, w: 1600, h: 800 };
/** The burner's three slots, left to right, in drawing units: where each stick stands. */
export const SLOTS = [574, 600, 626];
const STICK_BASE = 676;
const STICK_TIP = 588;
/** How far the main hall stands above the terrace and the side halls, on its podium. */
export const RAISE = 32;

const UPPER = ['Xuân', 'phong', 'cập', 'đệ', 'thư', 'sơn', 'lãm', 'thắng', 'tầm', 'nhã', 'thú'];
const LOWER = ['Thụy', 'khí', 'doanh', 'môn', 'học', 'hải', 'dương', 'phàm', 'phú', 'tân', 'thi'];

/** One couplet board, hung in front of a pillar: black lacquer, gold rim, gold brush letters. */
function Couplet({ x, words, side }: { x: number; words: string[]; side: 'left' | 'right' }) {
  const top = 362;
  const h = 264;
  const w = 64;
  const row = (h - 26) / words.length;
  return (
    <g className={`mq-couplet mq-couplet-${side}`}>
      <rect x={x - w / 2 + 3} y={top + 5} width={w} height={h} rx="4" fill="#000" opacity=".35" />
      <rect x={x - w / 2} y={top} width={w} height={h} rx="4" fill="url(#mq-lacquer)" />
      <rect x={x - w / 2 + 4} y={top + 4} width={w - 8} height={h - 8} rx="2" fill="none" stroke="url(#mq-gold)" strokeWidth="2.4" />
      <rect x={x - w / 2 + 8} y={top + 8} width={w - 16} height={h - 16} rx="1" fill="none" stroke="#E7C06A" strokeOpacity=".35" strokeWidth="1" />
      {/* cloud scrolls at the head and foot */}
      {[top + 2, top + h - 2].map((y, i) => (
        <path
          key={y}
          d={`M${x - 20} ${y}q10 ${i ? -9 : 9} 20 0q10 ${i ? -9 : 9} 20 0`}
          fill="none"
          stroke="url(#mq-gold)"
          strokeWidth="2"
          strokeLinecap="round"
        />
      ))}
      {words.map((word, i) => (
        <text
          key={i}
          x={x}
          y={top + 13 + row * (i + 0.5)}
          className="mq-brush"
          fontSize="21"
          textAnchor="middle"
          dominantBaseline="central"
          fill="url(#mq-goldText)"
        >
          {word}
        </text>
      ))}
    </g>
  );
}

/*
 * Depth on the roofs: light from above and the moon behind (bright at the ridge, shadowed at the eave), the two
 * hip ends turning away (darker towards the sides), and raised hip ridges (垂脊) running from the ridge ends down
 * along each roof's outline to the upturned corners, so each roof reads as a volume rather than a flat shape.
 */
function RoofDepth({ d, hips, box }: { d: string; hips: [string, string]; box: [number, number, number, number] }) {
  // Tile courses across the roof, sagging in the middle and lifting at the ends: the concave sweep of the roof.
  const [x0, y0, x1, y1] = box;
  const id = `mq-roofClip${useId().replace(/:/g, '')}`;
  const xm = (x0 + x1) / 2;
  return (
    <g aria-hidden>
      <clipPath id={id}>
        <path d={d} />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        {[0.18, 0.34, 0.5, 0.66, 0.82].map((t) => {
          const y = y0 + t * (y1 - y0);
          const c = `M${x0} ${y - 14 * t}Q${xm} ${y + 8 * t} ${x1} ${y - 14 * t}`;
          return (
            <g key={t}>
              <path d={c} fill="none" stroke="#021316" strokeOpacity={0.14 + t * 0.12} strokeWidth="2.2" />
              <path d={c} fill="none" stroke="#BFF5E4" strokeOpacity=".09" strokeWidth="1" transform="translate(0 -2)" />
            </g>
          );
        })}
      </g>
      <path d={d} fill="url(#mq-roofShade)" />
      <path d={d} fill="url(#mq-roofSides)" />
      {hips.map((h) => (
        <g key={h}>
          <path d={h} fill="none" stroke="#06252A" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
          <path d={h} fill="none" stroke="#1F6F6A" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d={h} fill="none" stroke="#F2C862" strokeOpacity=".6" strokeWidth="1.2" strokeLinecap="round" transform="translate(0 -1.8)" />
        </g>
      ))}
    </g>
  );
}

/**
 * The eave's thickness seen from below: a dark soffit strip and, under every tile row (the tile pattern repeats
 * every 14 units from x = 0), the squared end of a rafter with a gilt cap, so they line up with the tiles above.
 */
function Soffit({ a, b, y, h = 9 }: { a: number; b: number; y: number; h?: number }) {
  const ends: number[] = [];
  for (let x = Math.ceil((a - 2) / 14) * 14 + 2; x + 5 <= b; x += 14) ends.push(x);
  return (
    <g aria-hidden>
      <rect x={a} y={y} width={b - a} height={h} fill="url(#mq-soffit)" />
      {ends.map((x) => (
        <g key={x}>
          <rect x={x} y={y + 1} width="5" height={h - 2.5} rx=".8" fill="#0F3A40" />
          <rect x={x} y={y + h - 3} width="5" height="1.6" rx=".6" fill="#D9AC4E" opacity=".85" />
        </g>
      ))}
      <rect x={a} y={y + h - 1.2} width={b - a} height="1.2" fill="#000" opacity=".35" />
    </g>
  );
}

/** A round lattice window set into the wall: the reveal throws a crescent of shadow inside it. */
function RoundWindow({ cx, cy }: { cx: number; cy: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r="27" fill="#173540" stroke="url(#mq-gold)" strokeWidth="3" />
      <circle cx={cx} cy={cy} r="22" fill="url(#mq-lattice)" />
      <path d={`M${cx - 22} ${cy}A22 22 0 0 1 ${cx + 22} ${cy}A22 19 0 0 0 ${cx - 22} ${cy}Z`} fill="#000" opacity=".38" />
      <circle cx={cx} cy={cy} r="29.5" fill="none" stroke="#3A2A10" strokeOpacity=".22" strokeWidth="2" />
    </g>
  );
}

/**
 * A lotus bed behind each side hall, along the line where the terrace meets the far mist, so that line is hidden
 * by foliage: a back row of tall leaves held up on their stems, blooms and buds rising among them, a lower front
 * row of leaves over the stems, leaves lying on the water, and mist at the foot. Dense rather than tall, a little
 * hazier than the lotus in front, so it reads as further away. Built for the left side; the right is its mirror.
 */
type Standing = [number, number, number, number, number];
const BED_BACK: Standing[] = Array.from({ length: 17 }, (_, i) => {
  const x = -730 + i * 34 + ((i * 17) % 3) * 6;
  return [x, 660, 96 + ((i * 37) % 5) * 11, 30 + ((i * 13) % 4) * 4, i % 2 ? 7 + (i % 3) * 3 : -(6 + (i % 4) * 3)];
});
const BED_MID: Standing[] = Array.from({ length: 15 }, (_, i) => {
  const x = -714 + i * 38 + ((i * 7) % 3) * 7;
  return [x, 664, 62 + ((i * 23) % 4) * 10, 28 + ((i * 11) % 3) * 4, i % 2 ? -(5 + (i % 3) * 3) : 6 + (i % 4) * 2];
});
const BED_FRONT: Standing[] = Array.from({ length: 15 }, (_, i) => {
  const x = -700 + i * 36 + ((i * 11) % 3) * 5;
  return [x, 668, 22 + ((i * 17) % 4) * 8, 26 + ((i * 7) % 3) * 4, i % 2 ? -(6 + (i % 3) * 2) : 7 + (i % 4) * 2];
});
const BED_FLOWERS: Array<{ x: number; h: number; s: number; lean: number; bud?: boolean; d: number }> = Array.from({ length: 9 }, (_, j) => ({
  x: -694 + j * 62 + ((j * 23) % 3) * 8,
  h: 112 + ((j * 29) % 4) * 14,
  s: 0.5 + ((j * 7) % 3) * 0.06,
  lean: j % 2 ? 4 : -4,
  bud: j % 3 === 1,
  d: -j * 0.7,
}));

/**
 * A lotus leaf lifted on its stem, seen a little from above as it tips towards us: a broad jade pad with its
 * cupped centre, pale rim and veins, on a stem that bends a little.
 */
function StandingLeaf({ x, y, h, w, tilt }: { x: number; y: number; h: number; w: number; tilt: number }) {
  const top = y - h;
  const cx = x + tilt * 0.6;
  return (
    <g>
      <path d={`M${x} ${y}Q${x + tilt} ${y - h * 0.5} ${cx} ${top}`} fill="none" stroke="#2A7F76" strokeWidth="2.6" strokeLinecap="round" />
      <g transform={`translate(${cx} ${top}) rotate(${tilt * 0.8})`}>
        <ellipse cx="0" cy="2.4" rx={w} ry={w * 0.36} fill="#11474A" opacity=".55" />
        <ellipse rx={w} ry={w * 0.36} fill="url(#mq-leaf)" />
        <ellipse rx={w} ry={w * 0.36} fill="none" stroke="#CDEBD9" strokeOpacity=".6" strokeWidth="1.2" />
        {Array.from({ length: 8 }, (_, i) => {
          const a = (i / 8) * Math.PI * 2 + 0.4;
          return <path key={i} d={`M0 0L${(Math.cos(a) * w * 0.9).toFixed(1)} ${(Math.sin(a) * w * 0.33).toFixed(1)}`} stroke="#1E6E66" strokeOpacity=".4" strokeWidth=".9" />;
        })}
        <ellipse rx={w * 0.16} ry={w * 0.07} fill="#1E6E66" opacity=".55" />
      </g>
    </g>
  );
}

function BackLotus({ flip = false }: { flip?: boolean }) {
  return (
    <g className="mq-backlotus" transform={flip ? `translate(${VB.x * 2 + VB.w} 0) scale(-1 1)` : undefined} aria-hidden>
      <ellipse cx="-440" cy="672" rx="300" ry="24" fill="url(#mq-pondWater)" />
      <g opacity=".88">
        {BED_BACK.map(([x, y, h, w, t]) => (
          <StandingLeaf key={x} x={x} y={y} h={h} w={w} tilt={t} />
        ))}
      </g>
      <g opacity=".94">
        {BED_MID.map(([x, y, h, w, t]) => (
          <StandingLeaf key={x} x={x} y={y} h={h} w={w} tilt={t} />
        ))}
      </g>
      {BED_FLOWERS.map(({ x, h, s, lean, bud, d }) =>
        bud ? (
          <Bud key={x} x={x} y={664} h={h - 20} lean={lean} />
        ) : (
          <g key={x}>
            <path d={`M${x} 664Q${x + lean * 2} ${664 - h * 0.55} ${x + lean} ${664 - h}`} fill="none" stroke="#2A7F76" strokeWidth="3" strokeLinecap="round" />
            <Lotus x={x + lean} y={664 - h} s={s} delay={d} />
          </g>
        ),
      )}
      {BED_FRONT.map(([x, y, h, w, t]) => (
        <StandingLeaf key={x} x={x} y={y} h={h} w={w} tilt={t} />
      ))}
      {[-660, -540, -420, -300, -200].map((x, i) => (
        <Leaf key={x} x={x} y={676 + (i % 2) * 6} rx={56} ry={12} rot={i % 2 ? 3 : -3} />
      ))}
      {/* the bed's foot melting into the clouds */}
      <ellipse cx="-440" cy="684" rx="320" ry="22" fill="url(#mq-baseMist)" />
    </g>
  );
}

/** A red pillar with a stone drum at its foot and a gilt band at its head. */
function Pillar({ x, w = 40 }: { x: number; w?: number }) {
  return (
    <g>
      {/* standing proud of the wall: soft shadow either side, deeper on the right (light from the upper left) */}
      <rect x={x + w / 2} y="358" width="26" height="264" fill="url(#mq-castR)" />
      <rect x={x - w / 2 - 14} y="358" width="14" height="264" fill="url(#mq-castL)" />
      <rect x={x - w / 2} y="346" width={w} height="276" fill="url(#mq-pillar)" />
      <rect x={x - w / 2 - 4} y="346" width={w + 8} height="12" rx="2" fill="url(#mq-gold)" />
      <rect x={x - w / 2 - 2} y="360" width={w + 4} height="3" fill="#5A170E" opacity=".5" />
      <path d={`M${x - w / 2 - 10} 640h${w + 20}l-5-22h${-(w + 10)}z`} fill="url(#mq-stone)" />
      <rect x={x - w / 2 - 12} y="638" width={w + 24} height="8" rx="2" fill="#B5A884" />
    </g>
  );
}

/**
 * A cream-and-gold paper lantern on a cord, swinging a little (shrine.css). `s` scales it about the top of its
 * cord and `drop` lengthens the cord, so a row of them can hang at different heights.
 */
function Lantern({ x, delay, s = 1, drop = 0 }: { x: number; delay: number; s?: number; drop?: number }) {
  return (
    <g className="mq-lantern" style={{ animationDelay: `${delay}s` }}>
      {drop > 0 && <line x1={x} y1="352" x2={x} y2={352 + drop} stroke="#C99440" strokeWidth="2" />}
      <g transform={`translate(${x} ${352 + drop}) scale(${s}) translate(${-x} -352)`}>
        <line x1={x} y1="352" x2={x} y2="384" stroke="#C99440" strokeWidth="2" />
        <circle cx={x} cy="360" r="3" fill="url(#mq-gold)" />
        <circle cx={x} cy="420" r="46" fill="url(#mq-lanternGlow)" />
        <rect x={x - 13} y="382" width="26" height="8" rx="2" fill="url(#mq-gold)" />
        <ellipse cx={x} cy="414" rx="26" ry="25" fill="url(#mq-lanternBody)" />
        {[-15, -6, 6, 15].map((dx) => (
          <path key={dx} d={`M${x + dx * 0.4} 390Q${x + dx * 1.35} 414 ${x + dx * 0.4} 438`} fill="none" stroke="#B97A22" strokeWidth="1.2" opacity=".7" />
        ))}
        <rect x={x - 11} y="437" width="22" height="7" rx="2" fill="url(#mq-gold)" />
        <path d={`M${x - 5} 444h10l-2 22h-6z`} fill="#D4A03A" />
        <path d={`M${x - 6} 446v26M${x - 2} 446v30M${x + 2} 446v30M${x + 6} 446v26`} stroke="#2E8C87" strokeWidth="1.4" />
      </g>
    </g>
  );
}

/** A slimmer pillar for the side halls, from `top` down to the plinth. */
function SidePillar({ x, top, w = 22 }: { x: number; top: number; w?: number }) {
  return (
    <g>
      <rect x={x + w / 2} y={top + 4} width="16" height={638 - top} fill="url(#mq-castR)" />
      <rect x={x - w / 2} y={top} width={w} height={642 - top} fill="url(#mq-pillar)" />
      <rect x={x - w / 2 - 3} y={top} width={w + 6} height="9" rx="2" fill="url(#mq-gold)" />
      <path d={`M${x - w / 2 - 7} 650h${w + 14}l-4-12h${-(w + 6)}z`} fill="url(#mq-stone)" />
    </g>
  );
}

/**
 * A side hall: lower and narrower than the main hall, one sweeping jade roof with upturned eaves and a gilt
 * gourd on the ridge, a lattice door bay, round windows and its own small plaque. Drawn behind the main hall.
 */
function SideHall({ cx, name, side }: { cx: number; name: string; side: 'left' | 'right' }) {
  const roof = `M${cx - 112} 374H${cx + 112}L${cx + 176} 430C${cx + 192} 442 ${cx + 210} 440 ${cx + 226} 418C${cx + 230} 436 ${cx + 218} 452 ${cx + 194} 456H${cx - 194}C${cx - 218} 452 ${cx - 230} 436 ${cx - 226} 418C${cx - 210} 440 ${cx - 192} 442 ${cx - 176} 430Z`;
  return (
    <g className={`mq-side mq-side-${side}`}>
      {/* plinth */}
      <path d={`M${cx - 200} 648H${cx + 200}L${cx + 216} 678H${cx - 216}Z`} fill="url(#mq-stone)" />
      <path d={`M${cx - 216} 678H${cx + 216}V686H${cx - 216}Z`} fill="#B9AD8C" />
      <path d={`M${cx - 200} 648H${cx + 200}`} stroke="#FFF8E6" strokeOpacity=".8" />
      {/* walls, round windows and the door bay */}
      <rect x={cx - 172} y="456" width="344" height="192" fill="url(#mq-wall)" />
      <rect x={cx - 172} y="600" width="344" height="48" fill="#CDB98F" opacity=".45" />
      {[-1, 1].map((d) => (
        <RoundWindow key={d} cx={cx + d * 120} cy={536} />
      ))}
      <rect x={cx - 64} y="470" width="128" height="178" fill="url(#mq-wood)" />
      {[0, 1, 2].map((k) => (
        <g key={k}>
          <rect x={cx - 64 + k * 42.7 + 4} y="482" width="34.7" height="96" fill="url(#mq-lattice)" stroke="#0E2229" strokeWidth="2" />
          <rect x={cx - 64 + k * 42.7 + 4} y="588" width="34.7" height="52" fill="#1D4450" stroke="#C99440" strokeOpacity=".5" />
        </g>
      ))}
      {/* pillars and beam */}
      {[-178, -76, 76, 178].map((dx) => (
        <SidePillar key={dx} x={cx + dx} top={452} />
      ))}
      <rect x={cx - 190} y="440" width="380" height="18" fill="url(#mq-beam)" />
      <rect x={cx - 190} y="440" width="380" height="3.5" fill="url(#mq-gold)" />
      <rect x={cx - 190} y="454.5" width="380" height="3.5" fill="url(#mq-gold)" />
      <rect x={cx - 190} y="456" width="380" height="40" fill="url(#mq-eaveShade)" />
      {/* roof */}
      <Soffit a={cx - 194} b={cx + 194} y={455} h={8} />
      <path d={roof} fill="url(#mq-tiles)" />
      <RoofDepth
        d={roof}
        hips={[
          `M${cx - 112} 374L${cx - 176} 430C${cx - 192} 442 ${cx - 210} 440 ${cx - 226} 418`,
          `M${cx + 112} 374L${cx + 176} 430C${cx + 192} 442 ${cx + 210} 440 ${cx + 226} 418`,
        ]}
        box={[cx - 230, 374, cx + 230, 456]}
      />
      <path d={`M${cx - 194} 456H${cx + 194}`} stroke="url(#mq-eave)" strokeWidth="5" />
      <path d={`M${cx - 226} 418C${cx - 230} 436 ${cx - 218} 452 ${cx - 194} 456M${cx + 226} 418C${cx + 230} 436 ${cx + 218} 452 ${cx + 194} 456`} fill="none" stroke="url(#mq-eave)" strokeWidth="5" strokeLinecap="round" />
      {[-1, 1].map((d) => (
        <path
          key={d}
          d={`M${cx + d * 226} 418q${d * 12} -7 ${d * 10} -26q${-d * 4} -12 ${-d * 15} -8q${d * 9} 4 ${d * 5} 12q${-d * 3} 7 0 22z`}
          fill="url(#mq-eave)"
        />
      ))}
      <rect x={cx - 124} y="362" width="248" height="14" rx="5" fill="#0A3238" />
      <rect x={cx - 124} y="362" width="248" height="3.5" rx="2" fill="url(#mq-gold)" />
      {[-1, 1].map((d) => (
        <path key={d} d={`M${cx + d * 124} 376q${d * 22} -6 ${d * 26} -28q${-d * 2} -16 ${-d * 18} -13q${d * 12} 5 ${d * 7} 15q${-d * 5} 8 ${-d * 14} 3z`} fill="url(#mq-eave)" />
      ))}
      {/* gilt gourd finial */}
      <g className="mq-finial">
        <rect x={cx - 3} y="348" width="6" height="16" fill="url(#mq-gold)" />
        <circle cx={cx} cy="344" r="9" fill="url(#mq-pearl)" />
        <circle cx={cx} cy="330" r="6" fill="url(#mq-pearl)" />
        <path d={`M${cx} 314q4 6 0 10q-4-4 0-10z`} fill="#F6CF6A" />
      </g>
      {/* plaque under the eave */}
      <rect x={cx - 86} y="462" width="172" height="34" rx="3" fill="url(#mq-lacquer)" />
      <rect x={cx - 82} y="466" width="164" height="26" rx="2" fill="none" stroke="url(#mq-gold)" strokeWidth="1.6" />
      <text x={cx} y="479.5" textAnchor="middle" dominantBaseline="central" className="mq-plaque-text mq-plaque-sm" fill="url(#mq-goldText)" textLength="138" lengthAdjust="spacingAndGlyphs">
        {name}
      </text>
      {/* set back behind the main hall: its shadow falls on the near end, and a little haze lies over the far one,
          both kept to the hall's own outline */}
      <clipPath id={`mq-sideClip-${side}`}>
        <path d={roof} />
        <rect x={cx - 128} y="360" width="256" height="18" />
        <rect x={cx - 200} y="438" width="400" height="212" />
        <path d={`M${cx - 216} 648H${cx + 216}V686H${cx - 216}Z`} />
      </clipPath>
      <g clipPath={`url(#mq-sideClip-${side})`}>
        <rect x={side === 'left' ? cx + 60 : cx - 236} y="330" width="176" height="360" fill={`url(#mq-hallShadow-${side})`} />
        <rect x={cx - 236} y="330" width="472" height="360" fill={`url(#mq-haze-${side})`} />
      </g>
    </g>
  );
}

const PETAL = 'M0 0C-13 -16 -12 -42 0 -58C12 -42 13 -16 0 0Z';

/** A lotus in bloom: a back row of long ivory-gold petals, a front row, and a gold seed head. */
export function Lotus({ x, y, s = 1, delay = 0 }: { x: number; y: number; s?: number; delay?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g className="mq-pond-flower" style={{ animationDelay: `${delay}s` }}>
        <ellipse cx="0" cy="-6" rx="44" ry="20" fill="url(#mq-lotusGlow)" />
        {[-74, -50, -26, 0, 26, 50, 74].map((a) => (
          <path key={a} d={PETAL} fill="url(#mq-lotusBack)" transform={`rotate(${a}) scale(${a === 0 ? 1.05 : 1})`} stroke="#E2B05E" strokeOpacity=".35" strokeWidth=".8" />
        ))}
        {[-48, -16, 16, 48].map((a) => (
          <path key={a} d={PETAL} fill="url(#mq-lotusFront)" transform={`rotate(${a}) scale(.78 .74)`} stroke="#E8BD6E" strokeOpacity=".4" strokeWidth=".8" />
        ))}
        <ellipse cx="0" cy="-10" rx="11" ry="5" fill="url(#mq-gold)" />
        {[-6, -2, 2, 6].map((dx) => (
          <circle key={dx} cx={dx} cy="-11" r="1.1" fill="#7A5A16" opacity=".7" />
        ))}
      </g>
    </g>
  );
}

/** A lotus leaf, seen a little from above: jade, with radiating veins and the notch at the stem. */
export function Leaf({ x, y, rx, ry, rot = 0 }: { x: number; y: number; rx: number; ry: number; rot?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <ellipse rx={rx} ry={ry} fill="url(#mq-leaf)" />
      <ellipse rx={rx} ry={ry} fill="none" stroke="#CDEBD9" strokeOpacity=".55" strokeWidth="1.2" />
      {Array.from({ length: 9 }, (_, i) => {
        const a = (i / 9) * Math.PI * 2 + 0.3;
        return <path key={i} d={`M0 0L${Math.cos(a) * rx * 0.92} ${Math.sin(a) * ry * 0.92}`} stroke="#1E6E66" strokeOpacity=".45" strokeWidth="1" />;
      })}
      <path d={`M0 0L${rx * 0.98} ${-ry * 0.1}`} stroke="#FFF5D8" strokeOpacity=".7" strokeWidth="1.6" />
    </g>
  );
}

/** A closed lotus bud on its stem. */
export function Bud({ x, y, h, lean = 0 }: { x: number; y: number; h: number; lean?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${lean})`}>
      <path d={`M0 0V${-h}`} stroke="#2A7F76" strokeWidth="3.4" strokeLinecap="round" />
      <path d={`M0 ${-h}C-12 ${-h - 10} -9 ${-h - 30} 0 ${-h - 42}C9 ${-h - 30} 12 ${-h - 10} 0 ${-h}Z`} fill="url(#mq-lotusBack)" stroke="#E2B05E" strokeOpacity=".4" />
    </g>
  );
}

/** A cluster of lotus for a front corner of the terrace: leaves, two blooms on stems and a bud. */
function LotusCluster({ x, y, flip = false }: { x: number; y: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})${flip ? ' scale(-1 1)' : ''}`} className="mq-pond">
      <Leaf x={-60} y={-8} rx={74} ry={22} rot={-4} />
      <Leaf x={78} y={4} rx={62} ry={18} rot={6} />
      <path d="M-4 -6C-8 -40 -2 -80 6 -112" fill="none" stroke="#2A7F76" strokeWidth="4" strokeLinecap="round" />
      <path d="M40 -2C46 -30 56 -52 70 -70" fill="none" stroke="#2A7F76" strokeWidth="3.4" strokeLinecap="round" />
      <Bud x={-46} y={-14} h={64} lean={-14} />
      <Leaf x={-6} y={18} rx={56} ry={16} rot={2} />
      <Lotus x={6} y={-112} s={1.05} />
      <Lotus x={70} y={-70} s={0.72} delay={-2.4} />
    </g>
  );
}

/*
 * The ridge dragons (lưỡng long chầu châu), in gilt relief: a serpentine body rising and dipping along the ridge
 * with crescent scales, a pale ribbed belly and a crest of flame fins; three legs with elbow flames and talons
 * gripping the tiles; a horned, maned head with open jaws, brow, whiskers and beard, facing the flaming pearl.
 * Drawn for the left side; the right one is its mirror.
 */
const DRAGON_BODY: Pt[] = [[394, 95], [404, 84], [420, 71], [442, 64], [462, 71], [478, 86], [496, 92], [513, 83], [525, 69], [536, 62], [544, 65]];
const DRAGON_W = [1.2, 4.2, 7.4, 9.6, 10.6, 10.6, 10.2, 10, 9.6, 9.2, 9];
const DRAGON_PATH = band(DRAGON_BODY, DRAGON_W, 10);
const DRAGON_SPINE = spine(DRAGON_BODY, DRAGON_W, 10);
const DRAGON_BELLY = band(
  DRAGON_SPINE.filter((_, i) => i % 3 === 0).map(({ p, n, w }): Pt => [p[0] + n[0] * w * 0.27, p[1] + n[1] * w * 0.27]),
  DRAGON_SPINE.filter((_, i) => i % 3 === 0).map(({ w }) => w * 0.34),
  4,
);
const ptStr = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
/** Flame fins along the back, leaning towards the tail. */
const DRAGON_FINS = DRAGON_SPINE.filter((_, i) => i > 6 && i < DRAGON_SPINE.length - 4 && i % 3 === 0).map(({ p, t, n, w }) => {
  const h = 2.6 + w * 0.42;
  const bx = p[0] - n[0] * w * 0.46;
  const by = p[1] - n[1] * w * 0.46;
  const tip = [bx - n[0] * h - t[0] * h * 0.75, by - n[1] * h - t[1] * h * 0.75];
  return `M${ptStr(bx - t[0] * 3, by - t[1] * 3)}Q${ptStr(bx - n[0] * h * 0.4, by - n[1] * h * 0.4)} ${ptStr(tip[0]!, tip[1]!)}Q${ptStr(bx + t[0] * 0.8 - n[0] * h * 0.3, by + t[1] * 0.8 - n[1] * h * 0.3)} ${ptStr(bx + t[0] * 3, by + t[1] * 3)}Z`;
});
/** Crescent scales in two rows down the back, and the belly's cross ribs. */
const DRAGON_SCALES = DRAGON_SPINE.filter((_, i) => i > 4 && i < DRAGON_SPINE.length - 3 && i % 2 === 0).flatMap(({ p, t, n, w }) =>
  [-0.2, 0.04].map((o) => {
    const cx = p[0] + n[0] * w * o;
    const cy = p[1] + n[1] * w * o;
    const r = Math.min(3, w * 0.26);
    return `M${ptStr(cx - n[0] * r - t[0] * 0.5, cy - n[1] * r - t[1] * 0.5)}Q${ptStr(cx + t[0] * r * 1.3, cy + t[1] * r * 1.3)} ${ptStr(cx + n[0] * r - t[0] * 0.5, cy + n[1] * r - t[1] * 0.5)}`;
  }),
);
const DRAGON_RIBS = DRAGON_SPINE.filter((_, i) => i > 6 && i < DRAGON_SPINE.length - 3 && i % 2 === 1).map(
  ({ p, n, w }) => `M${ptStr(p[0] + n[0] * w * 0.12, p[1] + n[1] * w * 0.12)}L${ptStr(p[0] + n[0] * w * 0.44, p[1] + n[1] * w * 0.44)}`,
);
/** A leg: shoulder, elbow, wrist; the talons spread from the wrist onto the ridge. */
const DRAGON_LEGS: Array<[Pt, Pt, Pt]> = [
  [[521, 76], [531, 86], [541, 96]],
  [[472, 84], [462, 92], [468, 98]],
  [[428, 72], [417, 84], [421, 97]],
];
const DRAGON_HORN = band([[14, -11], [6, -20], [-4, -27], [-15, -29]], [3.4, 2.6, 1.7, 0.6], 8);
const DRAGON_HORN_TINE = band([[5, -20], [6, -27], [10, -32]], [1.7, 1.1, 0.4], 6);

function Dragon({ flip = false }: { flip?: boolean }) {
  return (
    <g className="mq-dragon mq-gilt" transform={flip ? 'translate(1200 0) scale(-1 1)' : undefined}>
      {/* tail fin: flame petals fanning back from the tip */}
      {[-34, -12, 12].map((a) => (
        <path key={a} d="M0 0C-4 -6 -12 -8 -18 -5C-12 -3 -8 1 0 0Z" fill="url(#mq-gold)" stroke="#7A4A0E" strokeWidth=".6" transform={`translate(396 94) rotate(${a})`} />
      ))}
      {/* legs behind the body */}
      {DRAGON_LEGS.map(([a, b, c], i) => (
        <g key={i}>
          <path d={band([a, b, c], [6.4, 4.6, 3.4], 6)} fill="url(#mq-gold)" stroke="#7A4A0E" strokeWidth=".8" />
          {/* elbow flame */}
          <path d={`M${b[0]} ${b[1]}c-3 -1 -7 1 -9 -2c3 0 4 -2 3 -4c3 2 6 3 6 6z`} fill="#E9A43C" stroke="#7A4A0E" strokeWidth=".5" />
          {/* talons on the ridge */}
          {[-3, 0, 3].map((dx) => (
            <path key={dx} d={`M${c[0] + dx} ${c[1] - 1}q1.6 1.4 1 4.2`} fill="none" stroke="#5C3208" strokeWidth="1.5" strokeLinecap="round" />
          ))}
        </g>
      ))}
      {/* crest of flame fins */}
      {DRAGON_FINS.map((d, i) => (
        <path key={i} d={d} fill="#E9A43C" stroke="#7A4A0E" strokeWidth=".55" strokeLinejoin="round" />
      ))}
      <path d={DRAGON_PATH} fill="url(#mq-gold)" stroke="#7A4A0E" strokeWidth="1" strokeLinejoin="round" />
      <path d={DRAGON_BELLY} fill="#FFF1C4" opacity=".6" />
      {DRAGON_RIBS.map((d, i) => (
        <path key={i} d={d} stroke="#B07A22" strokeWidth=".55" opacity=".8" />
      ))}
      {DRAGON_SCALES.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="#8A5A12" strokeWidth=".65" opacity=".7" />
      ))}
      {/* the head, facing the pearl */}
      <g transform="translate(537 64) rotate(-6) scale(.92)">
        {/* mane: flame tufts streaming back from the head */}
        {[
          [0, -8, -30],
          [-2, -1, -10],
          [0, 6, 12],
          [6, 9, 30],
        ].map(([x, y, a], i) => (
          <path key={i} d="M0 0C-6 -5 -14 -4 -22 -9C-16 -2 -10 3 -1 3Z" fill="#E9A43C" stroke="#7A4A0E" strokeWidth=".55" transform={`translate(${x} ${y}) rotate(${a})`} />
        ))}
        <path d={DRAGON_HORN} fill="url(#mq-gold)" stroke="#7A4A0E" strokeWidth=".7" />
        <path d={DRAGON_HORN_TINE} fill="url(#mq-gold)" stroke="#7A4A0E" strokeWidth=".5" />
        {/* lower jaw, open, with its fangs */}
        <path d="M27 4L44 6.5C47.5 7.2 47.5 10.6 44 11.2L28 11C22 10.6 18 8.5 16 6Z" fill="url(#mq-gold)" stroke="#7A4A0E" strokeWidth=".8" />
        <path d="M30 6.4l1.6 -3.2l1.4 3.4M38 7.2l1.4 -3l1.4 3.2" fill="#FFF8E0" stroke="#7A4A0E" strokeWidth=".35" />
        {/* skull and upper jaw */}
        <path
          d="M0 0C5 -10 17 -14 27 -11.5C31 -13.5 35.5 -12.8 37.6 -9.6L46 -7.4C50.5 -6.4 52.4 -3 50.2 -0.8C48.4 1 44.6 1.4 42.2 0.4L30.5 2.6C24 6.4 14 8.4 6 10C1.5 10.6 -2.4 7 0 0Z"
          fill="url(#mq-gold)"
          stroke="#7A4A0E"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        <path d="M32.5 2.2l1.4 3.4l1.6 -3.6M40 1.2l1.2 3l1.4 -3.2" fill="#FFF8E0" stroke="#7A4A0E" strokeWidth=".35" />
        {/* brow ridge, eye, nostril, cheek line */}
        <path d="M18.5 -10.5q7 -6.5 14 -1.6" fill="none" stroke="#7A4A0E" strokeWidth="1.3" strokeLinecap="round" />
        <ellipse cx="26" cy="-6" rx="3.4" ry="2.5" fill="#FFF6D4" stroke="#7A4A0E" strokeWidth=".7" />
        <circle cx="26.8" cy="-6" r="1.5" fill="#3A1E08" />
        <circle cx="27.3" cy="-6.6" r=".45" fill="#FFF" />
        <path d="M45 -4.6q2.4 -1.6 3 .8" fill="none" stroke="#7A4A0E" strokeWidth=".8" strokeLinecap="round" />
        <path d="M10 2q6 3 14 -1M12 -4q5 2 9 0" fill="none" stroke="#8A5A12" strokeWidth=".6" opacity=".8" />
        {/* whiskers flowing up and down, and the beard */}
        <path d="M44 -6C46 -15 38 -20 29 -19C21 -18 15 -23 14 -31" fill="none" stroke="url(#mq-gold)" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M45 1.5C53 6 51 13.5 42 14C33 14.5 28 19 22 25" fill="none" stroke="url(#mq-gold)" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M22 10C18 15 21 19 14 23M26 10.5C24 16 27 19 22 24" fill="none" stroke="#E9A43C" strokeWidth="1.3" strokeLinecap="round" />
      </g>
    </g>
  );
}

/**
 * A white-marble balustrade (lan can) along the front of the plinth: a rounded handrail carried on vase balusters,
 * an openwork panel below each bay, and tall posts crowned with lotus buds.
 */
function Balustrade({ a, b, base = 686, h = 50 }: { a: number; b: number; base?: number; h?: number }) {
  const n = Math.max(2, Math.round((b - a) / 46));
  const step = (b - a) / n;
  const top = base - h;
  return (
    <g className="mq-rail">
      {/* sill and handrail */}
      <rect x={a} y={base - 8} width={b - a} height="8" fill="url(#mq-stone)" stroke="#B9AD8C" strokeWidth=".6" />
      <rect x={a} y={top + 8} width={b - a} height="6" rx="3" fill="#FBF6E8" stroke="#B9AD8C" strokeWidth=".6" />
      <path d={`M${a} ${top + 9.5}H${b}`} stroke="#FFFFFF" strokeOpacity=".9" />
      {Array.from({ length: n }, (_, i) => {
        const x0 = a + i * step;
        const cx = x0 + step / 2;
        return (
          <g key={i}>
            {/* openwork panel with a carved medallion */}
            <rect x={x0 + 6} y={base - 22} width={step - 12} height="14" fill="#F3ECD8" stroke="#C9BC96" strokeWidth=".6" />
            <ellipse cx={cx} cy={base - 15} rx={step * 0.26} ry="4" fill="#9C8B62" opacity=".38" />
            <path d={`M${cx - step * 0.18} ${base - 15}q${step * 0.09} -4 ${step * 0.18} 0q${step * 0.09} 4 ${step * 0.18} 0`} fill="none" stroke="#FBF6E8" strokeWidth="1" />
            {/* vase baluster under the handrail */}
            <path
              d={`M${cx - 3} ${top + 14}h6l-1 3q6 5 4 11q-1.5 3.5 -3.5 4.5h-4q-2 -1 -3.5 -4.5q-2 -6 4 -11z`}
              fill="#FBF6E8"
              stroke="#B9AD8C"
              strokeWidth=".6"
            />
            <rect x={cx - 4} y={base - 24} width="8" height="2.5" fill="#E9DFC4" />
          </g>
        );
      })}
      {Array.from({ length: n + 1 }, (_, i) => {
        const x = a + i * step;
        return (
          <g key={`p${i}`}>
            <rect x={x - 5} y={top + 2} width="10" height={h - 2} fill="url(#mq-stone)" stroke="#B9AD8C" strokeWidth=".6" />
            <path d={`M${x - 3} ${top + 8}h6v${h - 18}h-6z`} fill="none" stroke="#D8CCA8" strokeWidth=".6" />
            {/* lotus-bud cap */}
            <path d={`M${x - 7} ${top + 2}h14l-2 -3h-10z`} fill="#EFE6CD" stroke="#B9AD8C" strokeWidth=".6" />
            <path d={`M${x - 5} ${top - 1}q-1 -5 2 -8q-2 4 3 -2q5 6 3 2q3 3 2 8z`} fill="#FBF6E8" stroke="#B9AD8C" strokeWidth=".6" />
            <path d={`M${x} ${top - 13}q-4 3 -3 7h6q1 -4 -3 -7z`} fill="#FBF6E8" stroke="#B9AD8C" strokeWidth=".6" />
          </g>
        );
      })}
    </g>
  );
}

/** A stone lantern: stepped base, post, a fire box with a warm window, a curved cap and a finial. */
function StoneLantern({ x, base }: { x: number; base: number }) {
  return (
    <g className="mq-stonelantern">
      <ellipse cx={x} cy={base + 2} rx="34" ry="6" fill="url(#mq-ao)" />
      <path d={`M${x - 26} ${base}h52l-4 -9h-44z`} fill="url(#mq-stone)" stroke="#B9AD8C" strokeWidth=".7" />
      <path d={`M${x - 18} ${base - 9}h36l-3 -8h-30z`} fill="#E9DFC4" stroke="#B9AD8C" strokeWidth=".7" />
      <rect x={x - 6} y={base - 58} width="12" height="41" fill="url(#mq-stone)" stroke="#B9AD8C" strokeWidth=".7" />
      <path d={`M${x - 20} ${base - 58}h40l-4 -8h-32z`} fill="#E9DFC4" stroke="#B9AD8C" strokeWidth=".7" />
      <rect x={x - 15} y={base - 90} width="30" height="24" fill="#EFE6CD" stroke="#B9AD8C" strokeWidth=".7" />
      <rect x={x - 9} y={base - 86} width="18" height="16" rx="2" fill="url(#mq-flame)" className="mq-lantern-fire" />
      <path d={`M${x - 9} ${base - 78}h18M${x} ${base - 86}v16`} stroke="#B9AD8C" strokeWidth=".8" />
      <path d={`M${x - 28} ${base - 90}q8 -4 14 -14h28q6 10 14 14z`} fill="url(#mq-stone)" stroke="#B9AD8C" strokeWidth=".7" />
      <path d={`M${x - 28} ${base - 90}q-3 -4 0 -8M${x + 28} ${base - 90}q3 -4 0 -8`} fill="none" stroke="#B9AD8C" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx={x} cy={base - 108} r="5" fill="#EFE6CD" stroke="#B9AD8C" strokeWidth=".7" />
      <path d={`M${x} ${base - 113}q2.5 -5 0 -8q-2.5 3 0 8z`} fill="#E9DFC4" />
    </g>
  );
}

/** A glazed indigo pot with a gold band, holding a dome of golden chrysanthemums. */
function FlowerPot({ x, base }: { x: number; base: number }) {
  const blooms: Array<[number, number, number]> = [
    [-16, -42, 5.6], [-6, -48, 6], [6, -48, 6], [16, -42, 5.6], [-20, -32, 5], [-9, -36, 6.2], [3, -38, 6.4], [14, -35, 6], [22, -30, 4.6], [-12, -27, 5], [8, -28, 5.4],
  ];
  return (
    <g className="mq-pot">
      <ellipse cx={x} cy={base + 2} rx="30" ry="5" fill="url(#mq-ao)" />
      <path d={`M${x - 22} ${base - 26}h44q-2 20 -10 26h-24q-8 -6 -10 -26z`} fill="url(#mq-beam)" stroke="#0B1638" strokeWidth=".8" />
      <path d={`M${x - 21} ${base - 21}h42`} stroke="url(#mq-gold)" strokeWidth="2.2" />
      <path d={`M${x - 8} ${base - 12}q8 -6 16 0q-8 5 -16 0z`} fill="#F2C862" opacity=".8" />
      <ellipse cx={x} cy={base - 26} rx="23" ry="4" fill="#24356A" />
      {blooms.map(([dx, dy, r], i) => (
        <g key={i}>
          <circle cx={x + dx} cy={base + dy} r={r} fill={i % 3 ? 'url(#mq-mum)' : 'url(#mq-mum2)'} />
          <circle cx={x + dx} cy={base + dy} r={r * 0.36} fill="#B7701A" opacity=".55" />
        </g>
      ))}
      {[-24, 24].map((dx) => (
        <path key={dx} d={`M${x + dx * 0.6} ${base - 24}q${dx * 0.3} -6 ${dx * 0.5} -2`} fill="none" stroke="#2E8C87" strokeWidth="3" strokeLinecap="round" />
      ))}
    </g>
  );
}

/** A small gold cloud scroll for the friezes. */
const cloudGlyph = (x: number, y: number) => `M${x} ${y}q-5 -1 -4 -6q2 -4 6 -2q1 -5 6 -4q5 1 4 6q4 0 4 4`;

interface TempleProps {
  /** What part of the drawing to show: narrower on phones, so the couplets stay legible. */
  viewBox: string;
}

/**
 * Miếu Qua Môn in the heavenly realm: three halls on one marble terrace floating on five-colour clouds.
 * The main hall in the centre is the largest: a two-tier jade roof with upturned eaves and a flaming pearl,
 * the plaque between the tiers, four cinnabar pillars with the couplets on the inner two, lattice doors, an
 * open centre bay with the altar's warm light, lanterns, steps, and the bronze burner in front. The two side
 * halls stand lower behind it. Lotus grow from the clouds at the front corners. The burner's sticks are always
 * drawn, hidden until lit, so the flight knows where to land.
 */
const TempleView = forwardRef(function Temple({ viewBox }: TempleProps, ref: Ref<SVGSVGElement>) {
  const still = typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  return (
    <svg ref={ref} className="mq-temple" viewBox={viewBox} preserveAspectRatio="xMidYMax meet" role="img" aria-label="Văn Xương Đế Quân miếu giữa cõi trời: chính điện mái hai tầng ở giữa, hai gian bên, hoành phi, câu liễn, lư hương trước sân và hoa sen trên mây">
      <defs>
        <MistDefs id="mqm" />
        <linearGradient id="mq-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF8D6" />
          <stop offset=".22" stopColor="#FFE08A" />
          <stop offset=".5" stopColor="#E9AE3C" />
          <stop offset=".78" stopColor="#B87A1C" />
          <stop offset="1" stopColor="#7E4E0E" />
        </linearGradient>
        <linearGradient id="mq-goldText" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF4CF" />
          <stop offset=".6" stopColor="#F2C862" />
          <stop offset="1" stopColor="#D9A23F" />
        </linearGradient>
        <linearGradient id="mq-lacquer" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#101A3A" />
          <stop offset=".5" stopColor="#22356C" />
          <stop offset="1" stopColor="#101A3A" />
        </linearGradient>
        <linearGradient id="mq-beam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#24386E" />
          <stop offset="1" stopColor="#152553" />
        </linearGradient>
        <linearGradient id="mq-pillar" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#6A1C12" />
          <stop offset=".3" stopColor="#B4412B" />
          <stop offset=".5" stopColor="#D45E3E" />
          <stop offset=".75" stopColor="#9C2F1E" />
          <stop offset="1" stopColor="#57150C" />
        </linearGradient>
        <linearGradient id="mq-stone" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FBF5E6" />
          <stop offset="1" stopColor="#D7CBAA" />
        </linearGradient>
        <linearGradient id="mq-roof" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0C3B42" />
          <stop offset=".5" stopColor="#15605E" />
          <stop offset="1" stopColor="#082A30" />
        </linearGradient>
        <pattern id="mq-tiles" width="14" height="40" patternUnits="userSpaceOnUse">
          <rect width="14" height="40" fill="url(#mq-roof)" />
          <rect x="0" width="5" height="40" fill="#03181C" opacity=".38" />
          <rect x="7" width="1.6" height="40" fill="#8EDCC6" opacity=".2" />
          <path d="M0 39.5h14" stroke="#03181C" strokeOpacity=".45" />
        </pattern>
        <linearGradient id="mq-eave" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF0B0" />
          <stop offset=".4" stopColor="#EDBA4E" />
          <stop offset="1" stopColor="#8E5A12" />
        </linearGradient>
        <linearGradient id="mq-wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF8E6" />
          <stop offset="1" stopColor="#E6D3A8" />
        </linearGradient>
        <linearGradient id="mq-wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1F4B57" />
          <stop offset="1" stopColor="#12313A" />
        </linearGradient>
        <pattern id="mq-lattice" width="16" height="16" patternUnits="userSpaceOnUse">
          <rect width="16" height="16" fill="#173540" />
          <path d="M8 0v16M0 8h16M0 0l16 16M16 0L0 16" stroke="#D9AC4E" strokeWidth="1.3" opacity=".85" />
          <circle cx="8" cy="8" r="2.2" fill="#F2C862" />
        </pattern>
        <radialGradient id="mq-altar" cx=".5" cy=".62" r=".7">
          <stop offset="0" stopColor="#FFE3A0" />
          <stop offset=".35" stopColor="#E99C46" />
          <stop offset=".75" stopColor="#6A2F18" />
          <stop offset="1" stopColor="#22110A" />
        </radialGradient>
        <radialGradient id="mq-lanternBody" cx=".42" cy=".38" r=".7">
          <stop offset="0" stopColor="#FFFBEA" />
          <stop offset=".5" stopColor="#F6D68A" />
          <stop offset="1" stopColor="#C98E2E" />
        </radialGradient>
        <radialGradient id="mq-lanternGlow">
          <stop offset="0" stopColor="#FFE6A6" stopOpacity=".6" />
          <stop offset="1" stopColor="#FFE6A6" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="mq-pearl" cx=".4" cy=".35" r=".7">
          <stop offset="0" stopColor="#FFF9E0" />
          <stop offset=".5" stopColor="#F4C55A" />
          <stop offset="1" stopColor="#B57418" />
        </radialGradient>
        <radialGradient id="mq-flame">
          <stop offset="0" stopColor="#FFF6CF" />
          <stop offset=".4" stopColor="#FFD25E" />
          <stop offset="1" stopColor="#FF9A2E" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="mq-bronze" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F0CB76" />
          <stop offset=".35" stopColor="#A9772C" />
          <stop offset=".7" stopColor="#6E4716" />
          <stop offset="1" stopColor="#3A250A" />
        </linearGradient>
        <linearGradient id="mq-bronzeSide" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity=".45" />
          <stop offset=".35" stopColor="#000" stopOpacity="0" />
          <stop offset=".6" stopColor="#FFF0C0" stopOpacity=".28" />
          <stop offset="1" stopColor="#000" stopOpacity=".5" />
        </linearGradient>
        <linearGradient id="mq-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F5EEDB" />
          <stop offset="1" stopColor="#D6CBAC" />
        </linearGradient>
        <linearGradient id="mq-floorFade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset=".1" stopColor="#fff" />
          <stop offset=".9" stopColor="#fff" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id="mq-floorMask">
          <rect x={VB.x} width={VB.w} height={VB.h + 60} fill="url(#mq-floorFade)" />
        </mask>
        <linearGradient id="mq-lotusBack" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#FFFBEF" />
          <stop offset=".55" stopColor="#F9E7BC" />
          <stop offset="1" stopColor="#E9B566" />
        </linearGradient>
        <linearGradient id="mq-lotusFront" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset=".6" stopColor="#FCF1D8" />
          <stop offset="1" stopColor="#F2CB86" />
        </linearGradient>
        <radialGradient id="mq-lotusGlow">
          <stop offset="0" stopColor="#FFF3C8" stopOpacity=".7" />
          <stop offset="1" stopColor="#FFF3C8" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="mq-leaf" cx=".45" cy=".35" r=".75">
          <stop offset="0" stopColor="#7CCCB4" />
          <stop offset=".6" stopColor="#3A9E8D" />
          <stop offset="1" stopColor="#1F6E68" />
        </radialGradient>
        <radialGradient id="mq-ember">
          <stop offset="0" stopColor="#FFF2B8" />
          <stop offset=".35" stopColor="#FF8A2A" />
          <stop offset="1" stopColor="#FF4A00" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="mq-burnerGlow">
          <stop offset="0" stopColor="#FFC970" stopOpacity=".55" />
          <stop offset="1" stopColor="#FFC970" stopOpacity="0" />
        </radialGradient>
        <pattern id="mq-fret" width="16" height="9" patternUnits="userSpaceOnUse">
          <path d="M1 8V1H13V6H5V4H9" fill="none" stroke="#F2C862" strokeWidth="1.1" />
        </pattern>
        <linearGradient id="mq-eaveShade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#050C10" stopOpacity=".55" />
          <stop offset="1" stopColor="#050C10" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mq-spill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFD98A" stopOpacity=".75" />
          <stop offset=".5" stopColor="#FFE2A0" stopOpacity=".3" />
          <stop offset="1" stopColor="#FFE9B8" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="mq-doorGlow">
          <stop offset="0" stopColor="#FFE3A0" stopOpacity=".55" />
          <stop offset="1" stopColor="#FFE3A0" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="mq-ao">
          <stop offset="0" stopColor="#3A2A10" stopOpacity=".35" />
          <stop offset="1" stopColor="#3A2A10" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="mq-hallRay" cx="600" cy="420" r="980" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FFE3A0" stopOpacity=".55" />
          <stop offset=".35" stopColor="#FFD27A" stopOpacity=".22" />
          <stop offset="1" stopColor="#FFD27A" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="mq-reflect">
          <stop offset="0" stopColor="#FFDE94" stopOpacity=".6" />
          <stop offset="1" stopColor="#FFDE94" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="mq-reflectStreak" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFE2A0" stopOpacity=".55" />
          <stop offset="1" stopColor="#FFE2A0" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="mq-mum" cx=".45" cy=".4" r=".6">
          <stop offset="0" stopColor="#FFF3B0" />
          <stop offset=".6" stopColor="#F6C531" />
          <stop offset="1" stopColor="#D99A12" />
        </radialGradient>
        <radialGradient id="mq-mum2" cx=".45" cy=".4" r=".6">
          <stop offset="0" stopColor="#FFE8A0" />
          <stop offset=".6" stopColor="#EFB12A" />
          <stop offset="1" stopColor="#C9800E" />
        </radialGradient>
        <linearGradient id="mq-podium" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E9DEC0" />
          <stop offset="1" stopColor="#C4B48C" />
        </linearGradient>
        <linearGradient id="mq-riser" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#CDBE96" />
          <stop offset="1" stopColor="#B4A37A" />
        </linearGradient>
        <linearGradient id="mq-cinnabar" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#4A0E08" />
          <stop offset=".5" stopColor="#7E1C10" />
          <stop offset="1" stopColor="#4A0E08" />
        </linearGradient>
        <radialGradient id="mq-tabletHalo">
          <stop offset="0" stopColor="#FFE6A6" stopOpacity=".75" />
          <stop offset=".6" stopColor="#FFD27A" stopOpacity=".22" />
          <stop offset="1" stopColor="#FFD27A" stopOpacity="0" />
        </radialGradient>
        <filter id="mq-textGlow" x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="1.6" result="a" />
          <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="a" />
          </feMerge>
        </filter>
        <linearGradient id="mq-bronzeDeep" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#B8873A" />
          <stop offset=".4" stopColor="#7A5220" />
          <stop offset="1" stopColor="#3A250A" />
        </linearGradient>
        <linearGradient id="mq-roofShade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#CFFFF1" stopOpacity=".16" />
          <stop offset=".35" stopColor="#CFFFF1" stopOpacity="0" />
          <stop offset=".75" stopColor="#021316" stopOpacity=".12" />
          <stop offset="1" stopColor="#021316" stopOpacity=".42" />
        </linearGradient>
        <linearGradient id="mq-roofSides" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#021316" stopOpacity=".5" />
          <stop offset=".2" stopColor="#021316" stopOpacity=".1" />
          <stop offset=".42" stopColor="#E6FFF6" stopOpacity=".06" />
          <stop offset=".58" stopColor="#E6FFF6" stopOpacity=".06" />
          <stop offset=".8" stopColor="#021316" stopOpacity=".12" />
          <stop offset="1" stopColor="#021316" stopOpacity=".55" />
        </linearGradient>
        <linearGradient id="mq-soffit" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#04171B" />
          <stop offset="1" stopColor="#123E44" />
        </linearGradient>
        <linearGradient id="mq-castR" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#1A0E04" stopOpacity=".32" />
          <stop offset="1" stopColor="#1A0E04" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mq-castL" x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="#1A0E04" stopOpacity=".16" />
          <stop offset="1" stopColor="#1A0E04" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mq-hallShadow-left" x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="#06121A" stopOpacity=".42" />
          <stop offset="1" stopColor="#06121A" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mq-hallShadow-right" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#06121A" stopOpacity=".42" />
          <stop offset="1" stopColor="#06121A" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mq-haze-left" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#E9F1F4" stopOpacity=".2" />
          <stop offset=".55" stopColor="#E9F1F4" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mq-haze-right" x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="#E9F1F4" stopOpacity=".2" />
          <stop offset=".55" stopColor="#E9F1F4" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mq-bayWallL" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#2A1206" stopOpacity=".7" />
          <stop offset="1" stopColor="#5A2A10" stopOpacity=".35" />
        </linearGradient>
        <linearGradient id="mq-bayWallR" x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="#2A1206" stopOpacity=".7" />
          <stop offset="1" stopColor="#5A2A10" stopOpacity=".35" />
        </linearGradient>
        <linearGradient id="mq-bayCeil" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0E0804" stopOpacity=".8" />
          <stop offset="1" stopColor="#3A1A08" stopOpacity=".45" />
        </linearGradient>
        <linearGradient id="mq-bayFloor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6A3A16" stopOpacity=".55" />
          <stop offset="1" stopColor="#C98A3E" stopOpacity=".35" />
        </linearGradient>
        <radialGradient id="mq-pondWater" cx=".5" cy=".45" r=".6">
          <stop offset="0" stopColor="#8FD9C8" stopOpacity=".5" />
          <stop offset=".7" stopColor="#B9E6DA" stopOpacity=".22" />
          <stop offset="1" stopColor="#B9E6DA" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="mq-baseMist" cx=".5" cy=".6" r=".6">
          <stop offset="0" stopColor="#F7F3E8" stopOpacity=".55" />
          <stop offset="1" stopColor="#F7F3E8" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="mq-terraceGlow" cx=".5" cy=".4" r=".6">
          <stop offset="0" stopColor="#FFF6D6" stopOpacity=".9" />
          <stop offset="1" stopColor="#FFF6D6" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* golden rays fanning out from behind the main hall */}
      <g className="mq-hallrays" aria-hidden>
        {Array.from({ length: 13 }, (_, i) => {
          const a = (-168 + i * 13) * (Math.PI / 180);
          const w = i % 2 ? 0.035 : 0.06;
          const r = 980;
          const p = (k: number) => `${(600 + Math.cos(a + k) * r).toFixed(0)} ${(420 + Math.sin(a + k) * r).toFixed(0)}`;
          return <path key={i} d={`M600 420L${p(-w)}L${p(w)}Z`} fill="url(#mq-hallRay)" />;
        })}
      </g>

      {/* the marble terrace, fading into the clouds at both ends */}
      <g mask="url(#mq-floorMask)">
        <rect x={VB.x} y="668" width={VB.w} height="160" fill="url(#mq-floor)" />
        <ellipse cx="600" cy="700" rx="560" ry="70" fill="url(#mq-terraceGlow)" />
        {Array.from({ length: 13 }, (_, i) => (
          <path key={i} d={`M${600 + (i - 6) * 80} 668L${600 + (i - 6) * 210} 840`} stroke="#9C8B62" strokeOpacity=".18" />
        ))}
        {[700, 740, 786].map((y) => (
          <path key={y} d={`M${VB.x} ${y}H${VB.x + VB.w}`} stroke="#9C8B62" strokeOpacity=".16" />
        ))}
        {/* a lotus medallion laid into the courtyard round the burner */}
        <g className="mq-medallion" fill="none" stroke="#B09254">
          <ellipse cx="600" cy="752" rx="250" ry="40" strokeOpacity=".45" strokeWidth="1.4" />
          <ellipse cx="600" cy="752" rx="226" ry="34" strokeOpacity=".3" />
          <ellipse cx="600" cy="752" rx="150" ry="22" strokeOpacity=".35" />
          {Array.from({ length: 28 }, (_, i) => {
            const a = (i / 28) * Math.PI * 2;
            const x1 = 600 + Math.cos(a) * 150;
            const y1 = 752 + Math.sin(a) * 22;
            const x2 = 600 + Math.cos(a) * 226;
            const y2 = 752 + Math.sin(a) * 34;
            const mx = 600 + Math.cos(a + 0.11) * 196;
            const my = 752 + Math.sin(a + 0.11) * 30;
            return <path key={i} d={`M${x1.toFixed(1)} ${y1.toFixed(1)}Q${mx.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`} strokeOpacity=".28" />;
          })}
        </g>
        {/* warm light mirrored on the polished floor: the open bay, the hanging and stone lanterns */}
        <g className="mq-reflect" aria-hidden>
          <rect x="548" y="684" width="104" height="120" fill="url(#mq-reflectStreak)" />
          {[
            [236, 700, 44, 10],
            [390, 700, 60, 12],
            [810, 700, 60, 12],
            [964, 700, 44, 10],
            [356, 760, 42, 9],
            [844, 760, 42, 9],
            [10, 700, 90, 14],
            [1190, 700, 90, 14],
          ].map(([x, y, rx, ry]) => (
            <ellipse key={x} cx={x} cy={y} rx={rx} ry={ry} fill="url(#mq-reflect)" />
          ))}
        </g>
      </g>

      <BackLotus />
      <BackLotus flip />
      <SideHall cx={10} name="TÀNG THƯ CÁC" side="left" />
      <SideHall cx={1190} name="VĂN BÚT CÁC" side="right" />

      {/* the main hall's podium: it stands RAISE above the terrace and the side halls */}
      <g className="mq-podium">
        <path d={`M150 ${684 - RAISE}H1050L1062 704H138Z`} fill="url(#mq-podium)" />
        <path d={`M150 ${684 - RAISE}H1050`} stroke="#FFFBEE" strokeOpacity=".8" />
        {/* recessed panels with carved clouds between pilasters */}
        {Array.from({ length: 10 }, (_, i) => {
          const x = 158 + i * 90;
          return (
            <g key={i}>
              <rect x={x} y={662} width="74" height="28" fill="#000" opacity=".06" stroke="#B9AD8C" strokeOpacity=".7" strokeWidth=".7" />
              <path d={cloudGlyph(x + 30, 680)} fill="none" stroke="#B5A47A" strokeWidth="1.2" strokeLinecap="round" opacity=".8" />
            </g>
          );
        })}
        <rect x="138" y="696" width="924" height="8" fill="#C4B691" />
        <path d="M138 696H1062" stroke="#FFFBEE" strokeOpacity=".6" />
      </g>

      {/* the main hall itself, raised on its podium */}
      <g transform={`translate(0 ${-RAISE})`}>
      {/* main hall: plinth */}
      <path d="M176 640H1024L1050 672H150Z" fill="url(#mq-stone)" />
      <path d="M150 672H1050V684H150Z" fill="#BDB08E" />
      <path d="M176 640H1024" stroke="#FFFBEE" strokeOpacity=".9" />

      {/* walls of the outer bays, with round windows */}
      {[[196, 276], [924, 1004]].map(([a, b]) => (
        <g key={a}>
          <rect x={a} y="358" width={b! - a!} height="282" fill="url(#mq-wall)" />
          <RoundWindow cx={(a! + b!) / 2} cy={470} />
          <rect x={a} y="586" width={b! - a!} height="54" fill="#CDB98F" opacity=".5" />
        </g>
      ))}

      {/* lattice doors of the side bays */}
      {[[318, 470], [730, 882]].map(([a, b]) => (
        <g key={a}>
          <rect x={a} y="358" width={b! - a!} height="282" fill="url(#mq-wood)" />
          {[0, 1, 2, 3].map((k) => {
            const w = (b! - a!) / 4;
            return (
              <g key={k}>
                <rect x={a! + k * w + 4} y="372" width={w - 8} height="160" fill="url(#mq-lattice)" stroke="#0E2229" strokeWidth="2" />
                <rect x={a! + k * w + 4} y="544" width={w - 8} height="84" fill="#1D4450" stroke="#D9AC4E" strokeOpacity=".5" />
                <rect x={a! + k * w + 12} y="556" width={w - 24} height="60" fill="none" stroke="#D9AC4E" strokeOpacity=".35" />
              </g>
            );
          })}
        </g>
      ))}

      {/* the open centre bay and its altar */}
      <g className="mq-bay">
        <rect x="510" y="358" width="180" height="282" fill="url(#mq-altar)" />
        {/* the shrine room behind the opening, in depth: dim side walls and ceiling running in to a lit back wall */}
        <path d="M510 358L540 392V598L510 640Z" fill="url(#mq-bayWallL)" />
        <path d="M690 358L660 392V598L690 640Z" fill="url(#mq-bayWallR)" />
        <path d="M510 358H690L660 392H540Z" fill="url(#mq-bayCeil)" />
        <path d="M540 598H660L690 640H510Z" fill="url(#mq-bayFloor)" />
        <path d="M540 392V598H660V392" fill="none" stroke="#2A1206" strokeOpacity=".35" />
        {[0.33, 0.66].map((t) => (
          <path key={t} d={`M${540 - 30 * t} ${598 + 42 * t}H${660 + 30 * t}`} stroke="#3A1A08" strokeOpacity=".22" />
        ))}
        <rect x="510" y="358" width="180" height="282" fill="#FFD27A" className="mq-bay-flash" />
        {/* gold-fringed curtain in deep indigo */}
        <path d="M510 358H690V382Q645 404 600 388Q555 404 510 382Z" fill="#1C2C5E" />
        <path d="M510 382Q555 404 600 388Q645 404 690 382" fill="none" stroke="url(#mq-gold)" strokeWidth="3" />
        {/* altar table, gold lotus and candles */}
        <path d="M540 560H660L668 574H532Z" fill="#6B2E18" />
        <rect x="532" y="574" width="136" height="66" fill="#4A1F10" />
        <rect x="540" y="582" width="120" height="50" fill="none" stroke="#E7B44A" strokeOpacity=".6" />
        <path d="M584 596q16-18 32 0q-16 14-32 0z" fill="#E7B44A" opacity=".75" />
        {/* the god's tablet (bài vị): a gilt cloud crown, 文昌帝君 down a cinnabar panel, a lotus pedestal.
            The letters glow once the incense is lit. */}
        <g className="mq-tablet" transform="translate(600 560) scale(.8) translate(-600 -560)">
          <ellipse cx="600" cy="478" rx="58" ry="96" fill="url(#mq-tabletHalo)" className="mq-tablet-halo" />
          <path d="M562 420Q562 398 584 398Q590 386 600 384Q610 386 616 398Q638 398 638 420Z" fill="url(#mq-gold)" stroke="#7A4A0E" strokeWidth=".8" />
          <path d="M574 414q4 -9 13 -6q3 -9 13 -9q10 0 13 9q9 -3 13 6" fill="none" stroke="#8A5A12" strokeWidth="1" opacity=".7" />
          <circle cx="600" cy="394" r="4" fill="url(#mq-pearl)" />
          <rect x="570" y="418" width="60" height="124" rx="2" fill="url(#mq-gold)" stroke="#7A4A0E" strokeWidth=".8" />
          <rect x="575" y="423" width="50" height="114" fill="url(#mq-cinnabar)" />
          <rect x="578" y="426" width="44" height="108" fill="none" stroke="#F2C862" strokeOpacity=".7" strokeWidth=".8" />
          {['文', '昌', '帝', '君'].map((c, i) => (
            <text key={c} x="600" y={449 + i * 22} textAnchor="middle" dominantBaseline="central" className="mq-tablet-text mq-tablet-glow" fill="#FFCF6A" filter="url(#mq-textGlow)" aria-hidden>
              {c}
            </text>
          ))}
          {['文', '昌', '帝', '君'].map((c, i) => (
            <text key={c} x="600" y={449 + i * 22} textAnchor="middle" dominantBaseline="central" className="mq-tablet-text" fill="url(#mq-goldText)" stroke="#4A0E08" strokeWidth=".7" paintOrder="stroke">
              {c}
            </text>
          ))}
          {/* lotus pedestal on the altar table */}
          <path d="M566 542H634L628 552H572Z" fill="url(#mq-gold)" stroke="#7A4A0E" strokeWidth=".6" />
          {[-28, -14, 0, 14, 28].map((dx) => (
            <path key={dx} d={`M${600 + dx - 7} 560q7 -14 14 0z`} fill="url(#mq-gold)" stroke="#7A4A0E" strokeWidth=".5" />
          ))}
        </g>
        {[548, 652].map((x) => (
          <g key={x}>
            <rect x={x - 4} y="522" width="8" height="38" rx="1.5" fill="#FBF1D8" />
            <rect x={x - 7} y="558" width="14" height="4" fill="#E7B44A" />
            <ellipse cx={x} cy="512" rx="5" ry="10" fill="url(#mq-flame)" className="mq-candle" />
          </g>
        ))}
      </g>

      {/* pillars, the inner two dressed with the couplets */}
      <Pillar x={296} />
      <Pillar x={490} w={44} />
      <Pillar x={710} w={44} />
      <Pillar x={904} />
      <Couplet x={490} words={UPPER} side="left" />
      <Couplet x={710} words={LOWER} side="right" />

      {[296, 490, 710, 904].map((x) => (
        <ellipse key={x} cx={x} cy="642" rx="40" ry="7" fill="url(#mq-ao)" />
      ))}

      {/* beam with a frieze */}
      <rect x="186" y="330" width="828" height="28" fill="url(#mq-beam)" />
      <rect x="186" y="330" width="828" height="5" fill="url(#mq-gold)" />
      <rect x="186" y="353" width="828" height="5" fill="url(#mq-gold)" />
      {Array.from({ length: 26 }, (_, i) => (
        <path key={i} d={cloudGlyph(210 + i * 31, 349)} fill="none" stroke="#F2C862" strokeWidth="1.4" strokeLinecap="round" opacity=".9" />
      ))}
      {/* the eave's shadow over the beam, the doors and the couplets */}
      <rect x="186" y="350" width="828" height="56" fill="url(#mq-eaveShade)" />

      {/* three smaller lanterns on each side, spread along the eave: one over the outer bay (above its round
          window) and two across the lattice bay, clear of the pillars and the couplets, at staggered heights */}
      {(
        [
          [236, 4, -0.4],
          [342, 16, -1.6],
          [436, 2, -2.7],
          [764, 2, -0.9],
          [858, 16, -2.2],
          [964, 4, -3.3],
        ] as const
      ).map(([x, drop, delay]) => (
        <Lantern key={x} x={x} drop={drop} delay={delay} s={0.66} />
      ))}

      {/* lower roof */}
      <g>
        <path
          d="M330 262H870L956 318C990 334 1030 330 1078 286C1084 312 1066 342 1018 350H182C134 342 116 312 122 286C170 330 210 334 244 318Z"
          fill="url(#mq-tiles)"
        />
        <path d="M244 318C210 334 170 330 122 286C116 312 134 342 182 350H1018C1066 342 1084 312 1078 286C1030 330 990 334 956 318Z" fill="#0B2F35" opacity=".3" />
        <RoofDepth
          d="M330 262H870L956 318C990 334 1030 330 1078 286C1084 312 1066 342 1018 350H182C134 342 116 312 122 286C170 330 210 334 244 318Z"
          hips={['M330 262L244 318C210 334 170 330 122 286', 'M870 262L956 318C990 334 1030 330 1078 286']}
          box={[118, 262, 1082, 350]}
        />
        <Soffit a={186} b={1014} y={351} h={10} />
        <path d="M182 350H1018" stroke="url(#mq-eave)" strokeWidth="6" />
        <path d="M122 286C116 312 134 342 182 350M1078 286C1084 312 1066 342 1018 350" fill="none" stroke="url(#mq-eave)" strokeWidth="6" strokeLinecap="round" />
        {/* upturned eave tips, curled like clouds */}
        {[
          [122, 286, 1],
          [1078, 286, -1],
        ].map(([x, y, d]) => (
          <path
            key={x}
            d={`M${x} ${y}q${-14 * d!} -8 ${-12 * d!} -30q${4 * d!} -14 ${18 * d!} -10q${-10 * d!} 4 ${-6 * d!} 14q${4 * d!} 8 ${0} 26z`}
            fill="url(#mq-eave)"
          />
        ))}
        <path d="M330 262H870" stroke="#E7B44A" strokeWidth="4" />
      </g>

      {/* the wall between the tiers and the plaque */}
      <rect x="384" y="196" width="432" height="70" fill="url(#mq-wood)" />
      <rect x="384" y="196" width="432" height="9" fill="url(#mq-fret)" opacity=".75" />
      <rect x="384" y="257" width="432" height="9" fill="url(#mq-fret)" opacity=".75" />
      <rect x="384" y="204" width="432" height="26" fill="url(#mq-eaveShade)" opacity=".7" />
      <g className="mq-plaque mq-gilt">
        <rect x="404" y="200" width="392" height="62" rx="4" fill="url(#mq-lacquer)" />
        <rect x="409" y="205" width="382" height="52" rx="2" fill="none" stroke="url(#mq-gold)" strokeWidth="2.5" />
        <text x="600" y="233" textAnchor="middle" dominantBaseline="central" className="mq-plaque-text" fill="url(#mq-goldText)" textLength="340" lengthAdjust="spacingAndGlyphs">
          VĂN XƯƠNG ĐẾ QUÂN MIẾU
        </text>
        {[414, 786].map((x) => (
          <circle key={x} cx={x} cy="231" r="3" fill="#F2C862" />
        ))}
      </g>

      {/* upper roof */}
      <g>
        <path
          d="M384 112H816L866 176C892 194 920 190 948 150C954 176 940 200 902 204H298C260 200 246 176 252 150C280 190 308 194 334 176Z"
          fill="url(#mq-tiles)"
        />
        <RoofDepth
          d="M384 112H816L866 176C892 194 920 190 948 150C954 176 940 200 902 204H298C260 200 246 176 252 150C280 190 308 194 334 176Z"
          hips={['M384 112L334 176C308 194 280 190 252 150', 'M816 112L866 176C892 194 920 190 948 150']}
          box={[248, 112, 952, 204]}
        />
        {/* only either side of the plaque, which hangs right under the eave */}
        <Soffit a={302} b={402} y={205} h={9} />
        <Soffit a={798} b={898} y={205} h={9} />
        <path d="M298 204H902" stroke="url(#mq-eave)" strokeWidth="6" />
        <path d="M252 150C246 176 260 200 298 204M948 150C954 176 940 200 902 204" fill="none" stroke="url(#mq-eave)" strokeWidth="6" strokeLinecap="round" />
        {[
          [252, 150, 1],
          [948, 150, -1],
        ].map(([x, y, d]) => (
          <path
            key={x}
            d={`M${x} ${y}q${-12 * d!} -6 ${-10 * d!} -26q${4 * d!} -12 ${16 * d!} -8q${-9 * d!} 4 ${-5 * d!} 12q${3 * d!} 7 0 22z`}
            fill="url(#mq-eave)"
          />
        ))}
        {/* ridge */}
        <rect x="372" y="98" width="456" height="16" rx="5" fill="#0A3238" />
        <rect x="372" y="98" width="456" height="4" rx="2" fill="url(#mq-gold)" />
        {Array.from({ length: 13 }, (_, i) => (
          <circle key={i} cx={396 + i * 34} cy="106" r="3.2" fill="#F2C862" opacity=".8" />
        ))}
        {/* ridge ends curl up */}
        {[
          [372, 1],
          [828, -1],
        ].map(([x, d]) => (
          <path key={x} d={`M${x} 114q${-26 * d!} -6 ${-30 * d!} -34q${2 * d!} -20 ${22 * d!} -16q${-14 * d!} 6 ${-8 * d!} 18q${6 * d!} 10 ${16 * d!} 4z`} fill="url(#mq-eave)" />
        ))}
        {/* two gilt dragons climbing the ridge to the pearl */}
        <Dragon />
        <Dragon flip />
        {/* the flaming pearl, flanked by cloud scrolls */}
        <g className="mq-pearl mq-gilt">
          <circle cx="600" cy="72" r="34" fill="url(#mq-flame)" opacity=".6" />
          {[-1, 1].map((d) => (
            <path
              key={d}
              d={`M${600 + d * 20} 92q${d * 26} -2 ${d * 34} -22q${d * 4} -16 ${-d * 10} -18q${-d * 12} 0 ${-d * 8} 12`}
              fill="none"
              stroke="url(#mq-gold)"
              strokeWidth="5"
              strokeLinecap="round"
            />
          ))}
          <path d="M600 34q10 14 6 24q10-6 12 6q-8 16-18 18q-10-2-18-18q2-12 12-6q-4-10 6-24z" fill="#FFB547" opacity=".9" />
          <circle cx="600" cy="74" r="14" fill="url(#mq-pearl)" />
          <rect x="590" y="88" width="20" height="10" fill="url(#mq-gold)" />
        </g>
      </g>

      {/* balustrades along the front edge of the plinth, either side of the stair */}
      <Balustrade a={152} b={440} />
      <Balustrade a={760} b={1048} />
      </g>

      {/* golden light pouring out of the open bay over the steps and the terrace */}
      <g className="mq-spill" aria-hidden>
        <ellipse cx="600" cy={520 - RAISE} rx="170" ry="150" fill="url(#mq-doorGlow)" />
        <path d={`M512 ${640 - RAISE}H688L860 840H340Z`} fill="url(#mq-spill)" />
      </g>
      {/* the three-step stair (tam cấp) from the open bay down to the terrace, between sloping cheek walls */}
      <g className="mq-stair">
        {[0, 1, 2].map((k) => {
          const y = 640 + k * 21;
          const half = 148 + k * 12;
          return (
            <g key={k}>
              <path d={`M${600 - half} ${y}H${600 + half}L${600 + half + 3} ${y + 6}H${600 - half - 3}Z`} fill="#FBF6E8" />
              <path d={`M${600 - half - 3} ${y + 6}H${600 + half + 3}V${y + 21}H${600 - half - 3}Z`} fill="url(#mq-riser)" />
              <path d={`M${600 - half - 3} ${y + 6}H${600 + half + 3}V${y + 9}H${600 - half - 3}Z`} fill="#8C7B52" opacity=".28" />
              <path d={`M${600 - half} ${y}H${600 + half}`} stroke="#FFFFFF" strokeOpacity=".95" />
              <path d={`M${600 - half - 3} ${y + 21}H${600 + half + 3}`} stroke="#A8996F" strokeOpacity=".45" />
            </g>
          );
        })}
        {[-1, 1].map((d) => (
          <g key={d}>
            {/* cheek wall */}
            <path d={`M${600 + d * 150} ${640 - 2}L${600 + d * 168} ${640 - 2}L${600 + d * 190} 704L${600 + d * 174} 704Z`} fill="url(#mq-stone)" stroke="#B9AD8C" strokeWidth=".6" />
            <path d={`M${600 + d * 150} ${638}L${600 + d * 174} 704`} stroke="#FFFFFF" strokeOpacity=".8" />
            {/* sloping handrail on two balusters, from the rail's end post to a newel post */}
            <path d={`M${600 + d * 160} ${640 - RAISE - 14}L${600 + d * 182} 668`} stroke="#B9AD8C" strokeWidth="7.5" strokeLinecap="round" />
            <path d={`M${600 + d * 160} ${640 - RAISE - 14}L${600 + d * 182} 668`} stroke="#FBF6E8" strokeWidth="5.5" strokeLinecap="round" />
            {[0.38, 0.72].map((t) => {
              const x = 600 + d * (160 + 22 * t);
              const y0 = 640 - RAISE - 14 + (668 - (640 - RAISE - 14)) * t;
              return <rect key={t} x={x - 2.5} y={y0} width="5" height={662 - y0 + 640 - 640 + (t * 30)} fill="#F3ECD8" stroke="#B9AD8C" strokeWidth=".5" />;
            })}
            <rect x={600 + d * 184 - 6} y="658" width="12" height="46" fill="url(#mq-stone)" stroke="#B9AD8C" strokeWidth=".6" />
            <path d={`M${600 + d * 184 - 8} 658h16l-2 -3h-12z`} fill="#EFE6CD" stroke="#B9AD8C" strokeWidth=".6" />
            <circle cx={600 + d * 184} cy="648" r="7" fill="#FBF6E8" stroke="#B9AD8C" strokeWidth=".6" />
            <path d={`M${600 + d * 184} 641q-2.5 -4 0 -7q2.5 3 0 7z`} fill="#FBF6E8" stroke="#B9AD8C" strokeWidth=".5" />
          </g>
        ))}
      </g>

      <StoneLantern x={356} base={746} />
      <StoneLantern x={844} base={746} />
      <FlowerPot x={268} base={716} />
      <FlowerPot x={932} base={716} />


      {/* the burner's pedestal: a stepped stone sumeru base with a fret band, carved waist and a lotus course */}
      <g className="mq-altarStone" transform="translate(0 10)">
        <ellipse cx="600" cy="796" rx="150" ry="10" fill="url(#mq-ao)" />
        <path d="M480 772H720L728 794H472Z" fill="url(#mq-podium)" stroke="#B9AD8C" strokeWidth=".7" />
        {Array.from({ length: 15 }, (_, i) => (
          <path key={i} d={`M${492 + i * 15.4} 772q7.7 -10 15.4 0z`} fill="#F6EFDC" stroke="#B9AD8C" strokeWidth=".6" />
        ))}
        <rect x="500" y="742" width="200" height="24" fill="#E3D8BA" stroke="#B9AD8C" strokeWidth=".7" />
        {[0, 1, 2].map((k) => (
          <g key={k}>
            <rect x={510 + k * 62} y="746" width="56" height="16" fill="#000" opacity=".05" stroke="#B9AD8C" strokeOpacity=".8" strokeWidth=".6" />
            <path d={cloudGlyph(530 + k * 62, 758)} fill="none" stroke="#A8996F" strokeWidth="1.1" strokeLinecap="round" />
          </g>
        ))}
        <path d="M490 724H710L716 732H484Z" fill="#FBF6E8" stroke="#B9AD8C" strokeWidth=".7" />
        <rect x="484" y="732" width="232" height="10" fill="#EDE3C8" stroke="#B9AD8C" strokeWidth=".7" />
        <rect x="488" y="734" width="224" height="6" fill="url(#mq-fret)" opacity=".45" />
      </g>
      <ellipse cx="600" cy="688" rx="130" ry="48" fill="url(#mq-burnerGlow)" className="mq-burner-glow" />
      {/* the burner: a bronze tripod đỉnh with standing ears, a taotie band round the belly and beast-footed legs */}
      <g className="mq-burner" transform="translate(600 674) scale(1.16) translate(-600 -674)">
        <ellipse cx="600" cy="728" rx="88" ry="6" fill="#000" opacity=".28" />
        {[
          [548, -1],
          [652, 1],
          [600, 0],
        ].map(([x, d]) => (
          <g key={x}>
            <path d={band([[x!, 702], [x! + d! * 5, 713], [x! + d! * 2, 726]], [12, 7.5, 9], 6)} fill="url(#mq-bronzeDeep)" stroke="#2E1C06" strokeWidth=".8" />
            {/* beast mask at the knee, paw on the slab */}
            <circle cx={x!} cy={705} r="6.5" fill="url(#mq-gold)" stroke="#5C3A0C" strokeWidth=".7" />
            <path d={`M${x! - 3} 704.5h1.6M${x! + 1.4} 704.5h1.6M${x! - 2} 708q2 1.5 4 0`} stroke="#3A1E08" strokeWidth=".9" strokeLinecap="round" />
            <ellipse cx={x! + d! * 2} cy="727" rx="8" ry="3" fill="#5C3B12" />
          </g>
        ))}
        {/* belly */}
        <path d="M518 674C516 700 546 716 600 716C654 716 684 700 682 674Z" fill="url(#mq-bronze)" />
        <path d="M518 674C516 700 546 716 600 716C654 716 684 700 682 674Z" fill="url(#mq-bronzeSide)" />
        {/* relief band: fret ground, gilt borders, flanges and the taotie mask */}
        <clipPath id="mq-bellyClip">
          <path d="M518 674C516 700 546 716 600 716C654 716 684 700 682 674Z" />
        </clipPath>
        <g clipPath="url(#mq-bellyClip)">
          <path d="M510 682Q600 694 690 682V700Q600 712 510 700Z" fill="url(#mq-fret)" opacity=".55" />
        </g>
        <path d="M522 682Q600 694 678 682" fill="none" stroke="#F6D88A" strokeWidth="1.4" opacity=".85" />
        <path d="M528 700Q600 712 672 700" fill="none" stroke="#F6D88A" strokeWidth="1.4" opacity=".85" />
        {[556, 644].map((x) => (
          <path key={x} d={`M${x - 2} 686h4v3h-2v3h2v3h-2v3h2v3h-4z`} fill="#E9B44A" stroke="#5C3A0C" strokeWidth=".5" />
        ))}
        <g className="mq-taotie">
          <path d="M600 686v14" stroke="#F6D88A" strokeWidth="2" strokeLinecap="round" />
          {[-1, 1].map((d) => (
            <g key={d}>
              <ellipse cx={600 + d * 11} cy="693" rx="5" ry="3.4" fill="#F6D88A" stroke="#5C3A0C" strokeWidth=".6" />
              <circle cx={600 + d * 11} cy="693" r="1.6" fill="#3A1E08" />
              <path d={`M${600 + d * 4} 688q${d * 10} -5 ${d * 20} 0q${d * 6} 4 ${d * 2} 8`} fill="none" stroke="#F6D88A" strokeWidth="1.3" strokeLinecap="round" />
              <path d={`M${600 + d * 6} 701q${d * 8} 3 ${d * 16} -1`} fill="none" stroke="#F6D88A" strokeWidth="1.1" strokeLinecap="round" />
            </g>
          ))}
        </g>
        {/* standing ears on the rim, splayed a little */}
        {[-1, 1].map((d) => (
          <g key={d} transform={`rotate(${d * 7} ${600 + d * 66} 672)`} className="mq-gilt">
            <path
              d={`M${600 + d * 66 - 11} 672V640Q${600 + d * 66 - 11} 630 ${600 + d * 66 - 1} 630H${600 + d * 66 + 1}Q${600 + d * 66 + 11} 630 ${600 + d * 66 + 11} 640V672ZM${600 + d * 66 - 5} 668V642Q${600 + d * 66 - 5} 636 ${600 + d * 66} 636Q${600 + d * 66 + 5} 636 ${600 + d * 66 + 5} 642V668Z`}
              fill="url(#mq-gold)"
              fillRule="evenodd"
              stroke="#5C3A0C"
              strokeWidth=".8"
            />
            <path d={`M${600 + d * 66 + d * 11} 640q${d * 6} -2 ${d * 5} -8q${-d * 3} -2 ${-d * 5} 1`} fill="none" stroke="url(#mq-gold)" strokeWidth="2" strokeLinecap="round" />
          </g>
        ))}
        {/* rim, the dark mouth and the ash */}
        <ellipse cx="600" cy="673" rx="84" ry="11" fill="url(#mq-gold)" stroke="#5C3A0C" strokeWidth=".8" />
        <ellipse cx="600" cy="672.5" rx="76" ry="8" fill="#2E2216" />
        <ellipse cx="600" cy="674" rx="70" ry="5.6" fill="#8C8276" />
        <path d="M530 676q70 7 140 0" fill="none" stroke="#B8AE9E" strokeWidth=".8" opacity=".6" />
      </g>

      {/* the three sticks, waiting for the flight */}
      <g className="mq-sticks" aria-hidden>
        {SLOTS.map((x, i) => {
          const tilt = (i - 1) * 4;
          return (
            <g key={x} transform={`rotate(${tilt} ${x} ${STICK_BASE})`}>
              <rect className="mq-stick" data-slot={i} x={x - 2.2} y={STICK_TIP} width="4.4" height={STICK_BASE - STICK_TIP} rx="1.4" fill="#A8321E" />
              <rect x={x - 1.4} y={STICK_BASE - 26} width="2.8" height="26" fill="#E0B270" />
              <rect x={x - 2.2} y={STICK_TIP} width="4.4" height="5" rx="1.4" fill="#3A2420" />
              <circle className="mq-tip" data-tip={i} cx={x} cy={STICK_TIP} r="12" fill="url(#mq-ember)" />
              <circle cx={x} cy={STICK_TIP + 1} r="2.6" fill="#FFE7A8" className="mq-tip-core" />
            </g>
          );
        })}
      </g>

      {/* veils of mist sweeping round the terrace, then lotus rising from them at the front corners */}
      <MistVeils id="mqm" veils={FRONT_VEILS} still={still} className="mq-front-mist" />
      {/* smaller sprays along the front of the terrace, and single blooms floating on the mist */}
      {(
        [
          [150, 812, 0.62, false],
          [1050, 812, 0.62, true],
          [330, 826, 0.46, true],
          [870, 826, 0.46, false],
        ] as const
      ).map(([x, y, k, flip]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${k}) translate(${-x} ${-y})`}>
          <LotusCluster x={x} y={y} flip={flip} />
        </g>
      ))}
      {(
        [
          [40, 760, 0.5, -1.2],
          [1160, 760, 0.5, -3.1],
          [250, 790, 0.38, -0.6],
          [950, 790, 0.38, -2.2],
        ] as const
      ).map(([x, y, k, d]) => (
        <g key={x}>
          <Leaf x={x + 8} y={y + 6} rx={40 * k * 1.6} ry={12 * k * 1.6} rot={-3} />
          <Lotus x={x} y={y} s={k} delay={d} />
        </g>
      ))}
      <LotusCluster x={-110} y={800} />
      <LotusCluster x={1310} y={800} flip />
    </svg>
  );
});

/**
 * Memoised, and its lit state is not a prop: the page puts .is-igniting and .is-lit on the svg itself, in stages
 * (see ShrinePage), so lighting the incense never re-renders this large drawing.
 */
export const Temple = memo(TempleView);
