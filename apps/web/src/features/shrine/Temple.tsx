import { forwardRef, type Ref } from 'react';

/** The temple's drawing space. Everything in the scene is placed in these units. */
export const VB = { w: 1200, h: 800 };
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
      <rect x={x - w / 2 - 2} y="360" width={w + 4} height="3" fill="#6E1A12" opacity=".6" />
      <path d={`M${x - w / 2 - 10} 640h${w + 20}l-5-22h${-(w + 10)}z`} fill="url(#mq-stone)" />
      <rect x={x - w / 2 - 12} y="638" width={w + 24} height="8" rx="2" fill="#5B5368" />
    </g>
  );
}

/** A red lantern on a cord, swinging a little (shrine.css). */
function Lantern({ x, delay }: { x: number; delay: number }) {
  return (
    <g className="mq-lantern" style={{ animationDelay: `${delay}s` }}>
      <line x1={x} y1="352" x2={x} y2="384" stroke="#C99440" strokeWidth="2" />
      <circle cx={x} cy="360" r="3" fill="url(#mq-gold)" />
      <circle cx={x} cy="420" r="46" fill="url(#mq-lanternGlow)" />
      <rect x={x - 13} y="382" width="26" height="8" rx="2" fill="url(#mq-gold)" />
      <ellipse cx={x} cy="414" rx="26" ry="25" fill="url(#mq-lanternBody)" />
      {[-15, -6, 6, 15].map((dx) => (
        <path key={dx} d={`M${x + dx * 0.4} 390Q${x + dx * 1.35} 414 ${x + dx * 0.4} 438`} fill="none" stroke="#8E1B10" strokeWidth="1.2" opacity=".75" />
      ))}
      <rect x={x - 11} y="437" width="22" height="7" rx="2" fill="url(#mq-gold)" />
      <path d={`M${x - 5} 444h10l-2 22h-6z`} fill="#D4A03A" />
      <path d={`M${x - 6} 446v26M${x - 2} 446v30M${x + 2} 446v30M${x + 6} 446v26`} stroke="#B3261E" strokeWidth="1.4" />
    </g>
  );
}

/** A peach branch for the corners: dark wood, pink five-petal blossoms. */
function PeachBranch({ flip = false }: { flip?: boolean }) {
  const flowers: Array<[number, number, number]> = [
    [70, 70, 1], [128, 52, 0.85], [160, 108, 1.1], [214, 84, 0.8], [104, 128, 0.75], [248, 140, 0.95],
    [36, 120, 0.8], [190, 40, 0.7], [292, 118, 0.7], [226, 186, 0.8],
    [-60, 20, 0.85], [-150, 2, 0.75], [-250, -14, 0.9], [-360, -30, 0.7], [-470, -44, 0.8], [-600, -58, 0.7],
    [-200, -30, 0.6], [-410, -62, 0.65],
    [-720, -70, 0.85], [-840, -84, 0.7], [-980, -96, 0.9], [-1120, -104, 0.75], [-1270, -114, 0.85], [-1420, -122, 0.7],
    [-1580, -130, 0.8], [-1760, -136, 0.75], [-1940, -142, 0.85], [-2120, -146, 0.7], [-900, -112, 0.6], [-1340, -90, 0.65],
  ];
  return (
    <g transform={flip ? `translate(${VB.w} 0) scale(-1 1)` : undefined} className="mq-branch">
      <path d="M-2400 -150C-1600 -130-1100 -100-760 -70C-460 -50-180 -4 20 44C70 58 100 76 150 96S250 140 312 126" fill="none" stroke="#3A2320" strokeWidth="9" strokeLinecap="round" />
      <path d="M-900 -88C-910 -104-896 -112-902 -122M-1340 -116C-1336 -100-1346 -92-1340 -84M-1700 -134C-1720 -150-1700 -160-1712 -170M-200 -8C-220 -30-196 -40-210 -50M-420 -38C-400 -60-420 -70-400 -76M60 66C90 40 120 34 196 36M150 96C176 130 200 160 236 190M220 116C246 110 270 128 300 104M20 46C26 80 30 100 40 128" fill="none" stroke="#3A2320" strokeWidth="4.5" strokeLinecap="round" />
      {flowers.map(([x, y, s], i) => (
        <g key={i} transform={`translate(${x} ${y}) scale(${s}) rotate(${i * 37})`}>
          {[0, 72, 144, 216, 288].map((a) => (
            <ellipse key={a} cx="0" cy="-8" rx="6.4" ry="8.6" transform={`rotate(${a})`} fill="url(#mq-petal)" />
          ))}
          <circle r="3.2" fill="#C2185B" />
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <circle key={a} cx={Math.cos((a * Math.PI) / 180) * 5} cy={Math.sin((a * Math.PI) / 180) * 5} r="1" fill="#FFD27A" />
          ))}
        </g>
      ))}
      {[[96, 98], [270, 96], [180, 66], [60, 104]].map(([x, y], i) => (
        <ellipse key={`b${i}`} cx={x} cy={y} rx="4.5" ry="6" fill="#E76A93" transform={`rotate(${i * 50} ${x} ${y})`} />
      ))}
    </g>
  );
}

interface TempleProps {
  /** The three sticks burn in the burner. */
  lit: boolean;
  /** What part of the drawing to show: narrower on phones, so the couplets stay legible. */
  viewBox: string;
}

/**
 * Miếu Qua Môn. A two-tier roof with upturned eaves and a flaming pearl on the ridge, the
 * plaque between the tiers, four red pillars with the couplets on the inner two, lattice doors,
 * an open centre bay with the altar's warm light, lanterns, and the bronze burner in front.
 * The burner's sticks are always drawn, hidden until lit, so the flight knows where to land.
 */
export const Temple = forwardRef(function Temple({ lit, viewBox }: TempleProps, ref: Ref<SVGSVGElement>) {
  return (
    <svg ref={ref} className={`mq-temple${lit ? ' is-lit' : ''}`} viewBox={viewBox} preserveAspectRatio="xMidYMax meet" role="img" aria-labelledby="mq-temple-title">
      <title id="mq-temple-title">Văn Xương Đế Quân miếu: mái cong hai tầng, hoành phi, hai câu liễn và lư hương trước sân</title>
      <defs>
        <linearGradient id="mq-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFE7A3" />
          <stop offset=".45" stopColor="#E0A93B" />
          <stop offset="1" stopColor="#9A6418" />
        </linearGradient>
        <linearGradient id="mq-goldText" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF1C2" />
          <stop offset=".6" stopColor="#F2C25A" />
          <stop offset="1" stopColor="#D49A2C" />
        </linearGradient>
        <linearGradient id="mq-lacquer" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#1A0B09" />
          <stop offset=".5" stopColor="#3A1410" />
          <stop offset="1" stopColor="#1A0B09" />
        </linearGradient>
        <linearGradient id="mq-pillar" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#5E0F0B" />
          <stop offset=".3" stopColor="#B3261E" />
          <stop offset=".5" stopColor="#D2402F" />
          <stop offset=".75" stopColor="#97190F" />
          <stop offset="1" stopColor="#4B0A07" />
        </linearGradient>
        <linearGradient id="mq-stone" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9B93A8" />
          <stop offset="1" stopColor="#5A526A" />
        </linearGradient>
        <linearGradient id="mq-roof" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5A231A" />
          <stop offset=".55" stopColor="#7E3122" />
          <stop offset="1" stopColor="#3B1510" />
        </linearGradient>
        <pattern id="mq-tiles" width="14" height="40" patternUnits="userSpaceOnUse">
          <rect width="14" height="40" fill="url(#mq-roof)" />
          <rect x="0" width="5" height="40" fill="#000" opacity=".22" />
          <rect x="7" width="2" height="40" fill="#E9865E" opacity=".16" />
          <path d="M0 39.5h14" stroke="#2A0E0A" strokeOpacity=".35" />
        </pattern>
        <linearGradient id="mq-eave" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E2B35A" />
          <stop offset="1" stopColor="#8B5A16" />
        </linearGradient>
        <linearGradient id="mq-wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E8D6B4" />
          <stop offset="1" stopColor="#B9A27E" />
        </linearGradient>
        <linearGradient id="mq-wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5B2A17" />
          <stop offset="1" stopColor="#3A190E" />
        </linearGradient>
        <pattern id="mq-lattice" width="16" height="16" patternUnits="userSpaceOnUse">
          <rect width="16" height="16" fill="#2B130B" />
          <path d="M8 0v16M0 8h16M0 0l16 16M16 0L0 16" stroke="#C99440" strokeWidth="1.3" opacity=".85" />
          <circle cx="8" cy="8" r="2.2" fill="#E3B557" />
        </pattern>
        <radialGradient id="mq-altar" cx=".5" cy=".62" r=".7">
          <stop offset="0" stopColor="#FFCB6B" />
          <stop offset=".35" stopColor="#D9682A" />
          <stop offset=".75" stopColor="#5A1A0E" />
          <stop offset="1" stopColor="#1E0906" />
        </radialGradient>
        <radialGradient id="mq-lanternBody" cx=".42" cy=".38" r=".7">
          <stop offset="0" stopColor="#FFB36B" />
          <stop offset=".45" stopColor="#E5392A" />
          <stop offset="1" stopColor="#8E1B10" />
        </radialGradient>
        <radialGradient id="mq-lanternGlow">
          <stop offset="0" stopColor="#FF9A4A" stopOpacity=".55" />
          <stop offset="1" stopColor="#FF9A4A" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="mq-pearl" cx=".4" cy=".35" r=".7">
          <stop offset="0" stopColor="#FFF6D2" />
          <stop offset=".5" stopColor="#F4C152" />
          <stop offset="1" stopColor="#B36D12" />
        </radialGradient>
        <radialGradient id="mq-flame">
          <stop offset="0" stopColor="#FFF4C4" />
          <stop offset=".4" stopColor="#FFC24A" />
          <stop offset="1" stopColor="#FF7A1A" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="mq-bronze" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#D9AE5B" />
          <stop offset=".35" stopColor="#8D6224" />
          <stop offset=".7" stopColor="#5C3B12" />
          <stop offset="1" stopColor="#2F1D08" />
        </linearGradient>
        <linearGradient id="mq-bronzeSide" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity=".55" />
          <stop offset=".35" stopColor="#000" stopOpacity="0" />
          <stop offset=".6" stopColor="#FFE3A0" stopOpacity=".22" />
          <stop offset="1" stopColor="#000" stopOpacity=".6" />
        </linearGradient>
        <linearGradient id="mq-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3B3550" />
          <stop offset="1" stopColor="#1C1829" />
        </linearGradient>
        <linearGradient id="mq-floorFade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset=".18" stopColor="#fff" />
          <stop offset=".82" stopColor="#fff" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id="mq-floorMask">
          <rect width={VB.w} height={VB.h} fill="url(#mq-floorFade)" />
        </mask>
        <radialGradient id="mq-petal" cx=".5" cy=".75" r=".8">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset=".45" stopColor="#FFC3D5" />
          <stop offset="1" stopColor="#F07AA0" />
        </radialGradient>
        <radialGradient id="mq-ember">
          <stop offset="0" stopColor="#FFF2B8" />
          <stop offset=".35" stopColor="#FF8A2A" />
          <stop offset="1" stopColor="#FF4A00" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="mq-burnerGlow">
          <stop offset="0" stopColor="#FFB253" stopOpacity=".55" />
          <stop offset="1" stopColor="#FFB253" stopOpacity="0" />
        </radialGradient>
        <filter id="mq-soft" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>

      {/* courtyard */}
      <g mask="url(#mq-floorMask)">
        <rect x="0" y="668" width={VB.w} height="132" fill="url(#mq-floor)" />
        {Array.from({ length: 9 }, (_, i) => (
          <path key={i} d={`M${600 + (i - 4) * 70} 668L${600 + (i - 4) * 190} 800`} stroke="#000" strokeOpacity=".22" />
        ))}
        {[700, 740, 784].map((y) => (
          <path key={y} d={`M0 ${y}H${VB.w}`} stroke="#000" strokeOpacity=".2" />
        ))}
      </g>

      {/* plinth */}
      <path d="M176 640H1024L1050 672H150Z" fill="url(#mq-stone)" />
      <path d="M150 672H1050V682H150Z" fill="#3E3850" />
      <path d="M176 640H1024" stroke="#C9C1D6" strokeOpacity=".5" />

      {/* walls of the outer bays, with round windows */}
      {[[196, 276], [924, 1004]].map(([a, b]) => (
        <g key={a}>
          <rect x={a} y="358" width={b! - a!} height="282" fill="url(#mq-wall)" />
          <circle cx={(a! + b!) / 2} cy="470" r="27" fill="#2B130B" stroke="url(#mq-gold)" strokeWidth="3" />
          <circle cx={(a! + b!) / 2} cy="470" r="22" fill="url(#mq-lattice)" />
          <rect x={a} y="586" width={b! - a!} height="54" fill="#8F7A5C" opacity=".5" />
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
                <rect x={a! + k * w + 4} y="372" width={w - 8} height="160" fill="url(#mq-lattice)" stroke="#1A0B06" strokeWidth="2" />
                <rect x={a! + k * w + 4} y="544" width={w - 8} height="84" fill="#4A2213" stroke="#C99440" strokeOpacity=".5" />
                <rect x={a! + k * w + 12} y="556" width={w - 24} height="60" fill="none" stroke="#C99440" strokeOpacity=".35" />
              </g>
            );
          })}
        </g>
      ))}

      {/* the open centre bay and its altar */}
      <g className="mq-bay">
        <rect x="510" y="358" width="180" height="282" fill="url(#mq-altar)" />
        <rect x="510" y="358" width="180" height="282" fill="#FFB65C" className="mq-bay-flash" />
        {/* red curtain with a gold fringe */}
        <path d="M510 358H690V382Q645 404 600 388Q555 404 510 382Z" fill="#9E1B12" />
        <path d="M510 382Q555 404 600 388Q645 404 690 382" fill="none" stroke="url(#mq-gold)" strokeWidth="3" />
        {/* altar table, gold lotus and candles */}
        <path d="M540 560H660L668 574H532Z" fill="#5A1E10" />
        <rect x="532" y="574" width="136" height="66" fill="#3E140B" />
        <rect x="540" y="582" width="120" height="50" fill="none" stroke="#D4A03A" strokeOpacity=".55" />
        <path d="M584 596q16-18 32 0q-16 14-32 0z" fill="#D4A03A" opacity=".75" />
        <g className="mq-lotus">
          <ellipse cx="600" cy="552" rx="30" ry="7" fill="#8A5A18" />
          {[-24, -12, 0, 12, 24].map((dx, i) => (
            <path key={dx} d={`M${600 + dx} 552q${-10 + i} -26 0 -40q${10 - i} 14 0 40z`} fill="url(#mq-gold)" transform={`rotate(${dx * 0.9} ${600 + dx} 552)`} />
          ))}
          <circle cx="600" cy="500" r="20" fill="url(#mq-flame)" opacity=".8" />
        </g>
        {[548, 652].map((x) => (
          <g key={x}>
            <rect x={x - 4} y="522" width="8" height="38" rx="1.5" fill="#F4E4C1" />
            <rect x={x - 7} y="558" width="14" height="4" fill="#D4A03A" />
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

      {/* beam with a frieze */}
      <rect x="186" y="330" width="828" height="28" fill="#5A140E" />
      <rect x="186" y="330" width="828" height="5" fill="url(#mq-gold)" />
      <rect x="186" y="353" width="828" height="5" fill="url(#mq-gold)" />
      {Array.from({ length: 26 }, (_, i) => (
        <path key={i} d={`M${206 + i * 31} 344q7-7 14 0q-7 7-14 0z`} fill="#D9A545" opacity=".8" />
      ))}

      <Lantern x={396} delay={0} />
      <Lantern x={804} delay={-1.7} />

      {/* lower roof */}
      <g>
        <path
          d="M330 262H870L956 318C990 334 1030 330 1078 286C1084 312 1066 342 1018 350H182C134 342 116 312 122 286C170 330 210 334 244 318Z"
          fill="url(#mq-tiles)"
        />
        <path d="M244 318C210 334 170 330 122 286C116 312 134 342 182 350H1018C1066 342 1084 312 1078 286C1030 330 990 334 956 318Z" fill="#2A0E0A" opacity=".35" />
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
        <path d="M330 262H870" stroke="#B6763A" strokeWidth="4" />
      </g>

      {/* the wall between the tiers and the plaque */}
      <rect x="384" y="196" width="432" height="70" fill="url(#mq-wood)" />
      <g className="mq-plaque">
        <rect x="404" y="200" width="392" height="62" rx="4" fill="url(#mq-lacquer)" />
        <rect x="409" y="205" width="382" height="52" rx="2" fill="none" stroke="url(#mq-gold)" strokeWidth="2.5" />
        <text x="600" y="233" textAnchor="middle" dominantBaseline="central" className="mq-plaque-text" fill="url(#mq-goldText)" textLength="340" lengthAdjust="spacingAndGlyphs">
          VĂN XƯƠNG ĐẾ QUÂN MIẾU
        </text>
        {[414, 786].map((x) => (
          <circle key={x} cx={x} cy="231" r="3" fill="#E7C06A" />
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
        <rect x="372" y="98" width="456" height="16" rx="5" fill="#6B2A1A" />
        <rect x="372" y="98" width="456" height="4" rx="2" fill="url(#mq-gold)" />
        {Array.from({ length: 13 }, (_, i) => (
          <circle key={i} cx={396 + i * 34} cy="106" r="3.2" fill="#E3B557" opacity=".75" />
        ))}
        {/* ridge ends curl up */}
        {[
          [372, 1],
          [828, -1],
        ].map(([x, d]) => (
          <path key={x} d={`M${x} 114q${-26 * d!} -6 ${-30 * d!} -34q${2 * d!} -20 ${22 * d!} -16q${-14 * d!} 6 ${-8 * d!} 18q${6 * d!} 10 ${16 * d!} 4z`} fill="url(#mq-eave)" />
        ))}
        {/* the flaming pearl, flanked by cloud scrolls */}
        <g className="mq-pearl">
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
          <path d="M600 34q10 14 6 24q10-6 12 6q-8 16-18 18q-10-2-18-18q2-12 12-6q-4-10 6-24z" fill="#FF9F2E" opacity=".9" />
          <circle cx="600" cy="74" r="14" fill="url(#mq-pearl)" />
          <rect x="590" y="88" width="20" height="10" fill="url(#mq-gold)" />
        </g>
      </g>

      {/* incense table and the bronze burner */}
      <g className="mq-altarStone">
        <path d="M512 712H688L698 724H502Z" fill="#8B8399" />
        <rect x="502" y="724" width="196" height="14" fill="#5E5670" />
        <path d="M520 738h28v54h-28zM652 738h28v54h-28z" fill="#4A435C" />
        <rect x="540" y="738" width="120" height="40" fill="#3A344A" />
        <path d="M556 750h88M556 766h88" stroke="#000" strokeOpacity=".2" />
      </g>
      <ellipse cx="600" cy="688" rx="120" ry="44" fill="url(#mq-burnerGlow)" className="mq-burner-glow" />
      <g className="mq-burner">
        {/* feet */}
        {[556, 600, 644].map((x, i) => (
          <path key={x} d={`M${x - 8} 690q${i === 1 ? 0 : (i - 1) * -4} 14 ${-2 + (i - 1) * -6} 22h20q${(i - 1) * -4} -8 ${-2} -22z`} fill="#4A300E" />
        ))}
        {/* belly */}
        <path d="M534 668H666Q672 704 634 712H566Q528 704 534 668Z" fill="url(#mq-bronze)" />
        <path d="M534 668H666Q672 704 634 712H566Q528 704 534 668Z" fill="url(#mq-bronzeSide)" />
        <path d="M546 688q54 12 108 0" fill="none" stroke="#E8C178" strokeOpacity=".5" strokeWidth="1.5" />
        <path d="M588 694q12 -9 24 0q-12 8 -24 0z" fill="#E8C178" opacity=".55" />
        {/* handles */}
        {[-1, 1].map((d) => (
          <path key={d} d={`M${600 + d * 56} 668q${d * 8} -20 ${d * 24} -18q${d * 6} 2 ${d * 2} 10q${-d * 8} 2 ${-d * 12} 8`} fill="none" stroke="url(#mq-bronze)" strokeWidth="5" strokeLinecap="round" />
        ))}
        {/* rim, with the mouth of ash */}
        <ellipse cx="600" cy="668" rx="68" ry="9" fill="#C99A4B" />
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

      <PeachBranch />
      <PeachBranch flip />
    </svg>
  );
});
