import { forwardRef, type Ref } from 'react';
import { FRONT_VEILS, MistDefs, MistVeils } from './Mist';
import { band, type Pt } from './silk';

/**
 * The temple's drawing space. The main hall is drawn in 0–1200; the side halls reach out to −200 and
 * 1400, so the whole compound spans 1600 units.
 */
export const VB = { x: -200, w: 1600, h: 800 };
/** The burner's three slots, left to right, in drawing units: where each stick stands. */
export const SLOTS = [574, 600, 626];
const STICK_BASE = 676;
const STICK_TIP = 588;

const UPPER = ['Xuân', 'phong', 'cập', 'đệ', 'thư', 'sơn', 'lãm', 'thắng', 'tầm', 'nhã', 'thú'];
const LOWER = ['Thụy', 'khí', 'doanh', 'môn', 'học', 'hải', 'dương', 'phàm', 'phú', 'tân', 'thi'];

/** One couplet board, hung in front of a pillar: black lacquer, gold rim, gold brush letters. */
function Couplet({ x, words, side }: { x: number; words: string[]; side: 'left' | 'right' }) {
  const top = 362;
  const h = 288;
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
          fontSize="23"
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

/** A red pillar with a stone drum at its foot and a gilt band at its head. */
function Pillar({ x, w = 40 }: { x: number; w?: number }) {
  return (
    <g>
      <rect x={x - w / 2} y="346" width={w} height="276" fill="url(#mq-pillar)" />
      <rect x={x - w / 2 - 4} y="346" width={w + 8} height="12" rx="2" fill="url(#mq-gold)" />
      <rect x={x - w / 2 - 2} y="360" width={w + 4} height="3" fill="#5A170E" opacity=".5" />
      <path d={`M${x - w / 2 - 10} 640h${w + 20}l-5-22h${-(w + 10)}z`} fill="url(#mq-stone)" />
      <rect x={x - w / 2 - 12} y="638" width={w + 24} height="8" rx="2" fill="#B5A884" />
    </g>
  );
}

/** A cream-and-gold paper lantern on a cord, swinging a little (shrine.css). */
function Lantern({ x, delay }: { x: number; delay: number }) {
  return (
    <g className="mq-lantern" style={{ animationDelay: `${delay}s` }}>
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
  );
}


/** A slimmer pillar for the side halls, from `top` down to the plinth. */
function SidePillar({ x, top, w = 22 }: { x: number; top: number; w?: number }) {
  return (
    <g>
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
        <g key={d}>
          <circle cx={cx + d * 120} cy="536" r="27" fill="#173540" stroke="url(#mq-gold)" strokeWidth="3" />
          <circle cx={cx + d * 120} cy="536" r="22" fill="url(#mq-lattice)" />
        </g>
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
      <path d={roof} fill="url(#mq-tiles)" />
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

/** A dragon in gilt relief climbing the ridge towards the pearl: a scaled, undulating body, a maned head, claws. */
const DRAGON_BODY: Pt[] = [[392, 104], [420, 90], [448, 100], [476, 86], [504, 96], [530, 84], [548, 82]];
const DRAGON_W = [1.5, 6, 9, 10, 9.5, 9, 8];
const DRAGON_PATH = band(DRAGON_BODY, DRAGON_W, 12);
const DRAGON_SPINE = band(DRAGON_BODY.map(([x, y]): Pt => [x, y - 2.6]), DRAGON_W.map((w) => w * 0.18), 12);

function Dragon({ flip = false }: { flip?: boolean }) {
  return (
    <g className="mq-dragon mq-gilt" transform={flip ? 'translate(1200 0) scale(-1 1)' : undefined}>
      {/* claws gripping the ridge */}
      {[
        [438, 97],
        [494, 93],
      ].map(([x, y]) => (
        <path key={x} d={`M${x} ${y}l-4 8M${x! + 3} ${y}l0 9M${x! + 6} ${y}l4 8`} stroke="#9A6216" strokeWidth="2.2" strokeLinecap="round" />
      ))}
      <path d={DRAGON_PATH} fill="url(#mq-gold)" stroke="#7A4A0E" strokeWidth="1" />
      <path d={DRAGON_SPINE} fill="#FFF3C4" opacity=".75" />
      {/* scales */}
      {DRAGON_BODY.slice(1, 6).map(([x, y], i) => (
        <path key={i} d={`M${x! - 6} ${y! + 1}q3 3 6 0q3 3 6 0`} fill="none" stroke="#8A5A12" strokeWidth=".9" opacity=".75" />
      ))}
      {/* mane along the neck */}
      {[514, 522, 530, 538].map((x, i) => (
        <path key={x} d={`M${x} ${86 - (i % 2)}l-3 -9l7 6z`} fill="url(#mq-gold)" stroke="#7A4A0E" strokeWidth=".6" />
      ))}
      {/* head, facing the pearl */}
      <path d="M544 78C550 70 562 69 570 73L579 75C578 79 575 80 571 80L575 84C569 88 559 88 552 86C546 85 542 82 544 78Z" fill="url(#mq-gold)" stroke="#7A4A0E" strokeWidth="1" />
      <path d="M552 73q-5-9-13-10M557 71q-2-9-8-13" fill="none" stroke="url(#mq-gold)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="562" cy="75.5" r="1.6" fill="#3A1E08" />
      <circle cx="562.5" cy="75" r=".5" fill="#FFF6D0" />
      <path d="M577 78q9 1 12 -5M574 83q8 4 13 1" fill="none" stroke="#E7B44A" strokeWidth="1.1" strokeLinecap="round" />
      {/* tail flame */}
      <path d="M392 104q-12 -2 -16 -12q8 4 14 0q-6 -4 -4 -12q6 6 8 14z" fill="url(#mq-gold)" stroke="#7A4A0E" strokeWidth=".6" />
    </g>
  );
}

/** A low stone balustrade along the front of the plinth, posts capped with lotus buds. */
function Balustrade({ a, b }: { a: number; b: number }) {
  const n = Math.max(2, Math.round((b - a) / 42));
  const step = (b - a) / n;
  return (
    <g className="mq-rail">
      <rect x={a} y="664" width={b - a} height="6" rx="2" fill="url(#mq-stone)" stroke="#B9AD8C" strokeWidth=".6" />
      <rect x={a} y="680" width={b - a} height="6" fill="#D8CCA8" />
      {Array.from({ length: n }, (_, i) => (
        <g key={i}>
          <rect x={a + i * step + 8} y="670" width={step - 16} height="10" fill="#EFE6CD" stroke="#C9BC96" strokeWidth=".6" />
          <path d={`M${a + i * step + step / 2 - 6} 675h12`} stroke="#B8A57A" strokeWidth=".8" />
        </g>
      ))}
      {Array.from({ length: n + 1 }, (_, i) => {
        const x = a + i * step;
        return (
          <g key={`p${i}`}>
            <rect x={x - 4} y="656" width="8" height="30" fill="url(#mq-stone)" stroke="#B9AD8C" strokeWidth=".6" />
            <path d={`M${x - 4.5} 656q4.5 -9 9 0z`} fill="#FBF5E6" stroke="#B9AD8C" strokeWidth=".6" />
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
  /** The three sticks burn in the burner. */
  lit: boolean;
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
export const Temple = forwardRef(function Temple({ lit, viewBox }: TempleProps, ref: Ref<SVGSVGElement>) {
  const still = typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  return (
    <svg ref={ref} className={`mq-temple${lit ? ' is-lit' : ''}`} viewBox={viewBox} preserveAspectRatio="xMidYMax meet" role="img" aria-labelledby="mq-temple-title">
      <title id="mq-temple-title">Văn Xương Đế Quân miếu giữa cõi trời: chính điện mái hai tầng ở giữa, hai gian bên, hoành phi, câu liễn, lư hương trước sân và hoa sen trên mây</title>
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
            [396, 700, 60, 12],
            [804, 700, 60, 12],
            [356, 760, 42, 9],
            [844, 760, 42, 9],
            [10, 700, 90, 14],
            [1190, 700, 90, 14],
          ].map(([x, y, rx, ry]) => (
            <ellipse key={x} cx={x} cy={y} rx={rx} ry={ry} fill="url(#mq-reflect)" />
          ))}
        </g>
      </g>

      <SideHall cx={10} name="TÀNG THƯ CÁC" side="left" />
      <SideHall cx={1190} name="VĂN BÚT CÁC" side="right" />

      {/* main hall: plinth */}
      <path d="M176 640H1024L1050 672H150Z" fill="url(#mq-stone)" />
      <path d="M150 672H1050V684H150Z" fill="#BDB08E" />
      <path d="M176 640H1024" stroke="#FFFBEE" strokeOpacity=".9" />
      <Balustrade a={152} b={516} />
      <Balustrade a={684} b={1048} />
      {/* front steps to the open bay */}
      {[0, 1, 2].map((k) => (
        <g key={k}>
          <path d={`M${548 - k * 10} ${640 + k * 12}H${652 + k * 10}L${662 + k * 10} ${652 + k * 12}H${538 - k * 10}Z`} fill="url(#mq-stone)" />
          <path d={`M${548 - k * 10} ${640 + k * 12}H${652 + k * 10}`} stroke="#FFFFFF" strokeOpacity=".9" />
        </g>
      ))}

      {/* walls of the outer bays, with round windows */}
      {[[196, 276], [924, 1004]].map(([a, b]) => (
        <g key={a}>
          <rect x={a} y="358" width={b! - a!} height="282" fill="url(#mq-wall)" />
          <circle cx={(a! + b!) / 2} cy="470" r="27" fill="#173540" stroke="url(#mq-gold)" strokeWidth="3" />
          <circle cx={(a! + b!) / 2} cy="470" r="22" fill="url(#mq-lattice)" />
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
        <rect x="510" y="358" width="180" height="282" fill="#FFD27A" className="mq-bay-flash" />
        {/* gold-fringed curtain in deep indigo */}
        <path d="M510 358H690V382Q645 404 600 388Q555 404 510 382Z" fill="#1C2C5E" />
        <path d="M510 382Q555 404 600 388Q645 404 690 382" fill="none" stroke="url(#mq-gold)" strokeWidth="3" />
        {/* altar table, gold lotus and candles */}
        <path d="M540 560H660L668 574H532Z" fill="#6B2E18" />
        <rect x="532" y="574" width="136" height="66" fill="#4A1F10" />
        <rect x="540" y="582" width="120" height="50" fill="none" stroke="#E7B44A" strokeOpacity=".6" />
        <path d="M584 596q16-18 32 0q-16 14-32 0z" fill="#E7B44A" opacity=".75" />
        <g className="mq-lotus">
          <ellipse cx="600" cy="552" rx="30" ry="7" fill="#8A5A18" />
          {[-24, -12, 0, 12, 24].map((dx, i) => (
            <path key={dx} d={`M${600 + dx} 552q${-10 + i} -26 0 -40q${10 - i} 14 0 40z`} fill="url(#mq-gold)" transform={`rotate(${dx * 0.9} ${600 + dx} 552)`} />
          ))}
          <circle cx="600" cy="500" r="20" fill="url(#mq-flame)" opacity=".8" />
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

      <Lantern x={396} delay={0} />
      <Lantern x={804} delay={-1.7} />

      {/* lower roof */}
      <g>
        <path
          d="M330 262H870L956 318C990 334 1030 330 1078 286C1084 312 1066 342 1018 350H182C134 342 116 312 122 286C170 330 210 334 244 318Z"
          fill="url(#mq-tiles)"
        />
        <path d="M244 318C210 334 170 330 122 286C116 312 134 342 182 350H1018C1066 342 1084 312 1078 286C1030 330 990 334 956 318Z" fill="#0B2F35" opacity=".3" />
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

      {/* golden light pouring out of the open bay over the steps and the terrace */}
      <StoneLantern x={356} base={746} />
      <StoneLantern x={844} base={746} />
      <FlowerPot x={474} base={712} />
      <FlowerPot x={726} base={712} />
      <g className="mq-spill" aria-hidden>
        <ellipse cx="600" cy="520" rx="170" ry="150" fill="url(#mq-doorGlow)" />
        <path d="M512 640H688L860 840H340Z" fill="url(#mq-spill)" />
      </g>

      {/* incense table and the bronze burner */}
      <g className="mq-altarStone">
        <path d="M512 712H688L698 724H502Z" fill="#F6EFDC" />
        <rect x="502" y="724" width="196" height="14" fill="#D6CAA6" />
        <path d="M520 738h28v54h-28zM652 738h28v54h-28z" fill="#C9BC96" />
        <rect x="540" y="738" width="120" height="40" fill="#BFB18A" />
        <path d="M556 750h88M556 766h88" stroke="#8C7B52" strokeOpacity=".3" />
      </g>
      <ellipse cx="600" cy="688" rx="120" ry="44" fill="url(#mq-burnerGlow)" className="mq-burner-glow" />
      <g className="mq-burner">
        {[556, 600, 644].map((x, i) => (
          <path key={x} d={`M${x - 8} 690q${i === 1 ? 0 : (i - 1) * -4} 14 ${-2 + (i - 1) * -6} 22h20q${(i - 1) * -4} -8 ${-2} -22z`} fill="#5C3B12" />
        ))}
        <path d="M534 668H666Q672 704 634 712H566Q528 704 534 668Z" fill="url(#mq-bronze)" />
        <path d="M534 668H666Q672 704 634 712H566Q528 704 534 668Z" fill="url(#mq-bronzeSide)" />
        <path d="M546 688q54 12 108 0" fill="none" stroke="#F6D88A" strokeOpacity=".55" strokeWidth="1.5" />
        <path d="M588 694q12 -9 24 0q-12 8 -24 0z" fill="#F6D88A" opacity=".6" />
        {/* handles cast as small dragons rising from the rim */}
        {[-1, 1].map((d) => (
          <g key={d} className="mq-gilt">
            <path d={`M${600 + d * 54} 672q${d * 6} -18 ${d * 20} -22q${d * 12} -2 ${d * 14} 8q${d * 1} 8 ${-d * 6} 10`} fill="none" stroke="url(#mq-gold)" strokeWidth="5" strokeLinecap="round" />
            <path d={`M${600 + d * 74} 650q${d * 6} -8 ${d * 2} -14q${d * 4} 2 ${d * 6} 8`} fill="none" stroke="url(#mq-gold)" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx={600 + d * 75} cy="652" r="1.3" fill="#3A1E08" />
          </g>
        ))}
        <ellipse cx="600" cy="668" rx="68" ry="9" fill="#D9AD58" />
        <ellipse cx="600" cy="668" rx="60" ry="6.5" fill="#3A2B1E" />
        <ellipse cx="600" cy="669.5" rx="54" ry="4.5" fill="#8C8276" />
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
