/**
 * The fairy who brings the fortune: a slender celestial maiden in layered, translucent silk,
 * hair in a double bun with gold pins and a dangling ornament, long silk ribbons streaming
 * round her, a glowing halo, and magic sparkles and dust about her. The ribbons, hem and
 * sparkles move by SMIL so each keeps its own rhythm; ShrinePage moves the whole figure.
 */

const STAR = 'M0 -7L1.6 -1.6L7 0L1.6 1.6L0 7L-1.6 1.6L-7 0L-1.6 -1.6Z';
type Shapes = [string, string, string];

/** A ribbon that flutters between three shapes of the same path. */
function Ribbon({ d, w, stroke, dur, begin = '0s', opacity = 1 }: { d: Shapes; w: number; stroke: string; dur: string; begin?: string; opacity?: number }) {
  return (
    <path d={d[0]} fill="none" stroke={stroke} strokeWidth={w} strokeLinecap="round" opacity={opacity}>
      <animate attributeName="d" values={`${d[0]};${d[1]};${d[2]};${d[0]}`} dur={dur} begin={begin} repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1;.45 0 .55 1" />
    </path>
  );
}

const RIBBON_A: Shapes = [
  'M126 142C70 124 58 44 118 28C188 12 254 50 238 122C228 172 262 212 296 252',
  'M126 142C64 114 64 34 122 22C196 12 248 58 242 128C234 182 272 208 300 236',
  'M126 142C76 130 54 52 114 34C184 20 258 44 232 116C218 166 252 218 290 266',
];
const RIBBON_B: Shapes = [
  'M176 152C236 172 232 242 182 272C142 296 100 302 58 332C38 346 20 352 2 350',
  'M176 152C242 178 228 248 176 278C134 302 96 298 54 324C34 338 16 346 -2 338',
  'M176 152C232 166 236 238 188 268C148 292 104 308 62 340C42 354 24 362 6 364',
];
const SPARKLES: Array<[number, number, number, string]> = [
  [62, 70, 0.9, '0s'], [244, 64, 0.7, '.6s'], [40, 190, 0.6, '1.1s'], [262, 176, 0.85, '.3s'],
  [92, 20, 0.5, '1.4s'], [214, 14, 0.6, '.9s'], [70, 280, 0.55, '.5s'], [236, 300, 0.7, '1.7s'],
];
const DUST: Array<[number, number, string]> = [
  [96, 330, '0s'], [128, 350, '.7s'], [168, 352, '1.3s'], [214, 336, '.4s'], [150, 360, '1.9s'], [80, 300, '1.1s'], [232, 310, '1.6s'],
];
const SKIRT_OUT = [
  'M128 174C116 222 100 272 76 334C70 350 62 364 56 376C88 362 110 376 132 364C152 378 178 362 200 372C224 378 242 364 254 354C230 322 202 272 182 222C176 202 174 188 172 174Z',
  'M128 174C114 224 96 276 68 338C60 354 52 366 44 378C80 366 104 380 128 368C150 382 176 366 198 376C222 384 242 370 256 362C232 326 204 274 184 222C178 202 174 188 172 174Z',
];
const SKIRT_IN = [
  'M132 176C126 228 116 280 100 350C124 340 140 356 156 346C170 358 188 344 206 352C192 290 180 232 170 176Z',
  'M132 176C124 228 110 282 92 352C118 344 136 360 152 350C168 362 186 348 202 358C190 294 180 234 170 176Z',
];
const shift = (d: Shapes, from: string, to: string) => d.map((p) => p.replace(from, to)) as Shapes;

export function Fairy({ holding = true }: { holding?: boolean }) {
  return (
    <svg className="mq-fairy-svg" viewBox="0 0 300 380" aria-hidden>
      <defs>
        <radialGradient id="mqf-aura" cx=".5" cy=".42" r=".55">
          <stop offset="0" stopColor="#FFF6DA" stopOpacity=".95" />
          <stop offset=".3" stopColor="#FFD9A0" stopOpacity=".5" />
          <stop offset=".65" stopColor="#F6A6D0" stopOpacity=".16" />
          <stop offset="1" stopColor="#B98CFF" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="mqf-haloFill">
          <stop offset="0" stopColor="#FFF4CC" stopOpacity=".7" />
          <stop offset=".7" stopColor="#FFE3A0" stopOpacity=".18" />
          <stop offset="1" stopColor="#FFE3A0" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="mqf-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF0B8" />
          <stop offset=".5" stopColor="#F2C35A" />
          <stop offset="1" stopColor="#B57A1E" />
        </linearGradient>
        <linearGradient id="mqf-ribbon" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFE7A8" />
          <stop offset=".35" stopColor="#FF9EC4" />
          <stop offset=".7" stopColor="#E7A2FF" />
          <stop offset="1" stopColor="#9FD4FF" stopOpacity=".2" />
        </linearGradient>
        <linearGradient id="mqf-ribbon2" x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFD6E6" />
          <stop offset=".5" stopColor="#FFB3CF" />
          <stop offset="1" stopColor="#FFF0F6" stopOpacity=".1" />
        </linearGradient>
        <linearGradient id="mqf-skirt" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity=".98" />
          <stop offset=".4" stopColor="#FFE2EC" stopOpacity=".92" />
          <stop offset=".8" stopColor="#F7B8D2" stopOpacity=".45" />
          <stop offset="1" stopColor="#E7A2FF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mqf-skirt2" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F9C9DA" stopOpacity=".9" />
          <stop offset=".6" stopColor="#D9B0F5" stopOpacity=".45" />
          <stop offset="1" stopColor="#B9D7FF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mqf-sleeve" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset=".7" stopColor="#FFE0EA" stopOpacity=".96" />
          <stop offset="1" stopColor="#F4B4D0" stopOpacity=".6" />
        </linearGradient>
        <linearGradient id="mqf-bodice" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#FFE6EF" />
        </linearGradient>
        <radialGradient id="mqf-skin" cx=".45" cy=".38" r=".75">
          <stop offset="0" stopColor="#FFF4EA" />
          <stop offset=".7" stopColor="#FBE0CF" />
          <stop offset="1" stopColor="#EEC6AE" />
        </radialGradient>
        <linearGradient id="mqf-hair" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2B1A2E" />
          <stop offset=".5" stopColor="#140B17" />
          <stop offset="1" stopColor="#24162A" />
        </linearGradient>
        <radialGradient id="mqf-blush">
          <stop offset="0" stopColor="#FF8FA8" stopOpacity=".55" />
          <stop offset="1" stopColor="#FF8FA8" stopOpacity="0" />
        </radialGradient>
        <filter id="mqf-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.2" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* aura and slowly turning rays */}
      <ellipse cx="150" cy="170" rx="150" ry="180" fill="url(#mqf-aura)" className="mq-fairy-halo" />
      <g opacity=".5">
        {Array.from({ length: 16 }, (_, i) => (
          <line
            key={i}
            x1="150"
            y1="92"
            x2={150 + Math.cos((i * Math.PI) / 8) * 120}
            y2={92 + Math.sin((i * Math.PI) / 8) * 120}
            stroke="#FFE9B0"
            strokeWidth={i % 2 ? 0.8 : 1.6}
            strokeOpacity=".5"
            strokeLinecap="round"
          />
        ))}
        <animateTransform attributeName="transform" type="rotate" from="0 150 92" to="360 150 92" dur="40s" repeatCount="indefinite" />
      </g>

      {/* long hair behind */}
      <path d="M134 78C120 110 118 160 108 214C104 232 112 240 120 228C128 206 132 178 138 150Z" fill="url(#mqf-hair)" />
      <path d="M166 78C180 110 182 160 192 214C196 232 188 240 180 228C172 206 168 178 162 150Z" fill="url(#mqf-hair)" />

      {/* ribbon behind the body */}
      <Ribbon d={RIBBON_A} w={7} stroke="url(#mqf-ribbon)" dur="3.2s" />
      <Ribbon d={shift(RIBBON_A, 'M126 142', 'M128 146')} w={2.2} stroke="#FFF6E0" dur="3.2s" begin="-.2s" opacity={0.7} />

      {/* skirts: an inner lilac layer and the long outer one, trailing into mist */}
      <path d={SKIRT_IN[0]} fill="url(#mqf-skirt2)">
        <animate attributeName="d" dur="3.6s" repeatCount="indefinite" values={`${SKIRT_IN[0]};${SKIRT_IN[1]};${SKIRT_IN[0]}`} />
      </path>
      <path d={SKIRT_OUT[0]} fill="url(#mqf-skirt)">
        <animate attributeName="d" dur="4.2s" repeatCount="indefinite" values={`${SKIRT_OUT[0]};${SKIRT_OUT[1]};${SKIRT_OUT[0]}`} />
      </path>
      <g fill="none" stroke="#F3A9C6" strokeOpacity=".45" strokeWidth="1.2" strokeLinecap="round">
        <path d="M140 190C134 240 122 290 104 340" />
        <path d="M152 192C150 250 146 300 140 350" />
        <path d="M162 190C170 240 186 290 210 340" />
      </g>

      {/* sleeves, wide and sheer, gold-hemmed */}
      <path d="M136 126C116 132 102 152 98 178C94 198 88 214 80 232C98 228 112 236 126 226C130 204 134 182 140 160Z" fill="url(#mqf-sleeve)" />
      <path d="M164 126C184 132 198 152 202 178C206 198 212 214 220 232C202 228 188 236 174 226C170 204 166 182 160 160Z" fill="url(#mqf-sleeve)" />
      <path d="M98 178C94 198 88 214 80 232C98 228 112 236 126 226" fill="none" stroke="url(#mqf-gold)" strokeWidth="1.4" opacity=".8" />
      <path d="M202 178C206 198 212 214 220 232C202 228 188 236 174 226" fill="none" stroke="url(#mqf-gold)" strokeWidth="1.4" opacity=".8" />

      {/* bodice with a crossed collar */}
      <path d="M134 124C140 118 160 118 166 124L174 176H126Z" fill="url(#mqf-bodice)" />
      <path d="M140 121L152 152M160 121L148 147" stroke="#E8577F" strokeWidth="3" strokeLinecap="round" />
      <path d="M139 120L151 150M161 120L149 145" stroke="url(#mqf-gold)" strokeWidth="1.2" strokeLinecap="round" />
      {/* sash belt with a jade pendant and tassels */}
      <path d="M125 168Q150 176 175 168L176 180Q150 188 124 180Z" fill="#E8577F" />
      <path d="M125 172Q150 180 175 172" fill="none" stroke="url(#mqf-gold)" strokeWidth="1.4" />
      <g>
        <line x1="150" y1="182" x2="150" y2="196" stroke="#E8577F" strokeWidth="1.2" />
        <circle cx="150" cy="200" r="5" fill="#9FE3C6" stroke="url(#mqf-gold)" strokeWidth="1.2" />
        <path d="M147 205l-2 22M150 205v24M153 205l2 22" stroke="#E8577F" strokeWidth="1.1" />
        <animateTransform attributeName="transform" type="rotate" values="-4 150 182;4 150 182;-4 150 182" dur="2.8s" repeatCount="indefinite" />
      </g>

      {/* inner cuffs, hands, and the rolled fortune */}
      <path d="M128 148q-4 10 4 14l8-2q-2-10-4-14z" fill="#F9C2D6" />
      <path d="M172 148q4 10-4 14l-8-2q2-10 4-14z" fill="#F9C2D6" />
      {holding && (
        <g filter="url(#mqf-glow)">
          <rect x="124" y="146" width="52" height="14" rx="7" fill="#F6E7C6" />
          <path d="M126 150h48" stroke="#C99A4B" strokeOpacity=".5" />
          <rect x="119" y="144" width="7" height="18" rx="3" fill="#6A3416" />
          <rect x="174" y="144" width="7" height="18" rx="3" fill="#6A3416" />
          <path d="M146 146v14M154 146v14" stroke="#C0322A" strokeWidth="2.4" />
        </g>
      )}
      <ellipse cx="136" cy="156" rx="5.5" ry="4.6" fill="url(#mqf-skin)" />
      <ellipse cx="164" cy="156" rx="5.5" ry="4.6" fill="url(#mqf-skin)" />

      {/* neck and face */}
      <path d="M145 108h10v16q-5 4-10 0z" fill="url(#mqf-skin)" />
      <path d="M131 86C131 68 141 62 150 62C160 62 169 68 169 86C169 102 161 114 150 116C139 114 131 102 131 86Z" fill="url(#mqf-skin)" />
      <ellipse cx="139.5" cy="98" rx="6" ry="3.5" fill="url(#mqf-blush)" />
      <ellipse cx="160.5" cy="98" rx="6" ry="3.5" fill="url(#mqf-blush)" />
      <path d="M135 82q5-3.4 10-1M155 81q5-2.4 10 1" fill="none" stroke="#3A2430" strokeWidth="1.1" strokeLinecap="round" />
      <path d="M135.5 90.5q5 3.6 10 0M154.5 90.5q5 3.6 10 0" fill="none" stroke="#2A1620" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M136 91l-1.6 1.4M138.4 92.4l-1 1.8M161.6 92.4l1 1.8M164 91l1.6 1.4" stroke="#2A1620" strokeWidth=".9" strokeLinecap="round" />
      <path d="M150 95q-1 5 1.2 6.4" fill="none" stroke="#E0B49A" strokeWidth="1" strokeLinecap="round" />
      <path d="M145.8 106.2q4.2-2.2 8.4 0q-4.2 3.6-8.4 0z" fill="#E05476" />
      <path d="M146.6 106.4q3.4 1 6.8 0" stroke="#B83A5C" strokeWidth=".6" fill="none" />
      <path d="M150 73.5q-2 3 0 5.4q2-2.4 0-5.4z" fill="#E8456A" />

      {/* hair: side-swept fringe, face-framing locks, double bun with pin and ornament */}
      <path d="M130 90C126 68 140 56 152 57C166 58 174 70 170 90C166 76 158 68 148 69C142 74 136 80 130 90Z" fill="url(#mqf-hair)" />
      <path d="M132 84C128 98 129 112 134 124M168 84C172 98 171 112 166 124" fill="none" stroke="#1A0F1D" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="139" cy="49" rx="11" ry="9" transform="rotate(-24 139 49)" fill="url(#mqf-hair)" />
      <ellipse cx="161" cy="47" rx="11" ry="9" transform="rotate(20 161 47)" fill="url(#mqf-hair)" />
      <path d="M134 60q16-12 32 0" fill="url(#mqf-hair)" />
      <path d="M128 50L172 42" stroke="url(#mqf-gold)" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="172" cy="42" r="3.4" fill="#FFE08A" filter="url(#mqf-glow)" />
      <g>
        <path d="M172 45v14M172 59l-4 8M172 59l4 8" stroke="url(#mqf-gold)" strokeWidth=".9" />
        <circle cx="172" cy="52" r="1.6" fill="#FFE08A" />
        <circle cx="168" cy="68" r="2" fill="#FF9EC4" />
        <circle cx="176" cy="68" r="2" fill="#9FD4FF" />
        <animateTransform attributeName="transform" type="rotate" values="-8 172 44;8 172 44;-8 172 44" dur="2.2s" repeatCount="indefinite" />
      </g>
      {[
        [130, 56, 1],
        [150, 40, 0.75],
      ].map(([x, y, s]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
          {[0, 72, 144, 216, 288].map((a) => (
            <ellipse key={a} cy="-4.4" rx="3.2" ry="4.6" transform={`rotate(${a})`} fill="#FFC2D6" />
          ))}
          <circle r="1.9" fill="#E0465E" />
        </g>
      ))}

      {/* halo: a ring of light and a turning dotted ring */}
      <circle cx="150" cy="84" r="44" fill="url(#mqf-haloFill)" />
      <circle cx="150" cy="84" r="40" fill="none" stroke="url(#mqf-gold)" strokeWidth="1.6" opacity=".85" filter="url(#mqf-glow)" />
      <circle cx="150" cy="84" r="47" fill="none" stroke="#FFE9B0" strokeWidth="1.2" strokeDasharray="1.5 7" strokeLinecap="round" opacity=".8">
        <animateTransform attributeName="transform" type="rotate" from="0 150 84" to="-360 150 84" dur="14s" repeatCount="indefinite" />
      </circle>

      {/* ribbon in front */}
      <Ribbon d={RIBBON_B} w={6} stroke="url(#mqf-ribbon2)" dur="3.8s" begin="-1s" />
      <Ribbon d={shift(RIBBON_B, 'M176 152', 'M178 156')} w={1.8} stroke="#FFFFFF" dur="3.8s" begin="-1.2s" opacity={0.65} />

      {/* sparkles that twinkle and drift round her */}
      <g filter="url(#mqf-glow)">
        {SPARKLES.map(([x, y, s, b], i) => (
          <path key={i} d={STAR} fill={['#FFFFFF', '#FFE08A', '#FFC2E0'][i % 3]} transform={`translate(${x} ${y}) scale(${s})`} opacity="0">
            <animate attributeName="opacity" values="0;1;0" dur="1.8s" begin={b} repeatCount="indefinite" />
          </path>
        ))}
        <animateTransform attributeName="transform" type="rotate" from="0 150 170" to="360 150 170" dur="30s" repeatCount="indefinite" />
      </g>
      {/* magic dust falling from her hem */}
      {DUST.map(([x, y, b], i) => (
        <circle key={i} cx={x} cy={y} r={i % 2 ? 1.6 : 2.2} fill={i % 2 ? '#FFE08A' : '#FFFFFF'} opacity="0">
          <animate attributeName="cy" values={`${y};${y + 50}`} dur="2.4s" begin={b} repeatCount="indefinite" />
          <animate attributeName="opacity" values="0;1;0" dur="2.4s" begin={b} repeatCount="indefinite" />
        </circle>
      ))}
    </svg>
  );
}
