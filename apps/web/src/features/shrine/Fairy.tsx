import { memo } from 'react';
/**
 * The fairy who brings the fortune, drawn in the palette of the heavenly scene (ivory, jade, gold, azure):
 * a serene celestial maiden with a high double-loop bun, a gold crown and dangling hairpins, a crossed-collar
 * robe with wide sleeves and a jade sash, and long silk scarves (pibo) that arc behind her shoulders and
 * stream from her arms. The scarves are true tapered bands of silk, computed from smooth centre lines, and
 * wave by morphing between three shapes. Her hands hold the rolled fortune; once it is given, they join in a
 * greeting. ShrinePage moves the whole figure.
 */

import { wave, type Pt } from './silk';

const STAR = 'M0 -7L1.6 -1.6L7 0L1.6 1.6L0 7L-1.6 1.6L-7 0L-1.6 -1.6Z';

const shrink = (ws: number[], k: number) => ws.map((w) => w * k);

/* The scarves: centre lines and widths. */
const ARC_P: Pt[] = [[110, 168], [84, 132], [80, 80], [112, 36], [168, 26], [214, 52], [226, 104], [196, 160]];
const ARC_W = [2, 9, 13, 10, 13, 11, 9, 2];
const LEFT_P: Pt[] = [[114, 166], [106, 188], [100, 214], [74, 244], [42, 262], [14, 296], [-14, 334], [-36, 372]];
const LEFT_W = [3, 11, 15, 8, 14, 10, 6, 1];
const RIGHT_P: Pt[] = [[186, 164], [196, 186], [204, 220], [234, 240], [268, 236], [298, 262], [320, 306], [336, 352]];
const RIGHT_W = [3, 11, 14, 9, 15, 9, 5, 1];

const ARC = wave(ARC_P, ARC_W, 6, 0.2);
const ARC_SHEEN = wave(ARC_P, shrink(ARC_W, 0.32), 6, 0.2);
const LEFT = wave(LEFT_P, LEFT_W, 22);
const LEFT_SHEEN = wave(LEFT_P, shrink(LEFT_W, 0.3), 22);
const RIGHT = wave(RIGHT_P, RIGHT_W, 22);
const RIGHT_SHEEN = wave(RIGHT_P, shrink(RIGHT_W, 0.3), 22);
/* two long ribbons from the sash knot, drifting behind the skirt like trails of mist */
const TRAIL_L_P: Pt[] = [[146, 182], [138, 214], [120, 252], [96, 290], [84, 332], [62, 372], [30, 404], [-8, 424]];
const TRAIL_R_P: Pt[] = [[154, 182], [164, 218], [184, 254], [210, 286], [220, 330], [244, 368], [276, 398], [316, 414]];
const TRAIL_W = [2, 6, 8, 7, 8, 6, 4, 0.8];
const TRAIL_L = wave(TRAIL_L_P, TRAIL_W, 26, 0.3);
const TRAIL_L_SHEEN = wave(TRAIL_L_P, shrink(TRAIL_W, 0.3), 26, 0.3);
const TRAIL_R = wave(TRAIL_R_P, TRAIL_W, 26, 0.3);
const TRAIL_R_SHEEN = wave(TRAIL_R_P, shrink(TRAIL_W, 0.3), 26, 0.3);

const SPLINE = '.45 0 .55 1;.45 0 .55 1;.45 0 .55 1';

/** One scarf: the silk band, a sheen down its middle and a fine gold edge, all waving together. */
function Scarf({ d, sheen, fill, dur, begin, still }: { d: [string, string, string]; sheen: [string, string, string]; fill: string; dur: string; begin: string; still: boolean }) {
  const anim = (v: [string, string, string]) =>
    still ? null : <animate attributeName="d" values={`${v[0]};${v[1]};${v[2]};${v[0]}`} dur={dur} begin={begin} repeatCount="indefinite" calcMode="spline" keySplines={SPLINE} />;
  return (
    <g>
      <path d={d[0]} fill={fill} stroke="url(#mqf-gold)" strokeWidth=".7" strokeOpacity=".55">
        {anim(d)}
      </path>
      <path d={sheen[0]} fill="#FFFFFF" opacity=".38">
        {anim(sheen)}
      </path>
    </g>
  );
}

const SPARKLES: Array<[number, number, number, string]> = [
  [52, 70, 0.9, '0s'], [252, 60, 0.7, '.6s'], [30, 190, 0.6, '1.1s'], [276, 176, 0.85, '.3s'],
  [92, 6, 0.5, '1.4s'], [214, 0, 0.6, '.9s'], [60, 290, 0.55, '.5s'], [246, 312, 0.7, '1.7s'],
];
const DUST: Array<[number, number, string]> = [
  [96, 340, '0s'], [128, 360, '.7s'], [168, 362, '1.3s'], [214, 346, '.4s'], [150, 370, '1.9s'], [80, 316, '1.1s'], [232, 320, '1.6s'],
];
const SKIRT_OUT = [
  'M126 176C114 224 98 274 74 336C68 352 60 366 54 378C88 364 110 378 132 366C152 380 178 364 200 374C224 380 244 366 256 356C232 324 204 274 184 224C178 204 176 190 174 176Z',
  'M126 176C112 226 94 278 66 340C58 356 50 368 42 380C78 368 104 382 128 370C150 384 176 368 198 378C222 386 244 372 258 364C234 328 206 276 186 224C180 204 176 190 174 176Z',
];
const SKIRT_IN = [
  'M132 178C126 230 116 282 100 352C124 342 140 358 156 348C170 360 188 346 206 354C192 292 180 234 170 178Z',
  'M132 178C124 230 110 284 92 354C118 346 136 362 152 352C168 364 186 350 202 360C190 296 180 236 170 178Z',
];

/**
 * A hand gripping the scroll, drawn along the scroll's own axis: fingers wrapped round its face with the
 * knuckles below, the thumb lying along its top. `dir` points the thumb towards the scroll's middle.
 */
function Fist({ x, dir }: { x: number; dir: 1 | -1 }) {
  return (
    <g transform={`translate(${x} 0) scale(${dir} 1)`}>
      <path
        d="M-6 -8.5Q0 -10.6 6 -8.5L6.5 6.5Q6.5 10.5 3.3 10.6Q1.6 11.6 0 10.6Q-1.6 11.6 -3.3 10.6Q-6.5 10.5 -6.5 6.5Z"
        fill="url(#mqf-skin)"
        stroke="#C08E78"
        strokeWidth=".8"
      />
      <path d="M-3.2 -5.8V10.2M0 -6.4V10.6M3.2 -5.8V10.2" stroke="#C08E78" strokeWidth=".6" strokeOpacity=".75" />
      <path d="M-6 -8.5C-3 -12.6 4 -12.8 8.2 -9.8C9.3 -8.8 8.4 -7.2 7 -7.5C4 -8.5 0 -8.8 -4.2 -7Z" fill="url(#mqf-skin)" stroke="#C08E78" strokeWidth=".8" />
      <ellipse cx="7.4" cy="-8.7" rx="1.1" ry=".75" fill="#FFF0EA" />
      {[-4.8, -1.6, 1.6, 4.8].map((k) => (
        <ellipse key={k} cx={k} cy="9.3" rx=".9" ry=".5" fill="#FFF0EA" opacity=".8" />
      ))}
    </g>
  );
}

/** The rolled fortune held on a slant across her chest, a hand at each end. */
function HeldScroll() {
  return (
    <g>
      {/* the right wrist rising from its cuff to the upper end */}
      <path d="M157.5 156L163.5 149L170.5 150L165 162Z" fill="url(#mqf-skin)" />
      <g transform="translate(151 153) rotate(-25.7)" filter="url(#mqf-glow)">
        <rect x="-34" y="-6.6" width="68" height="13.2" rx="6.6" fill="url(#mqf-scroll)" stroke="#B9852E" strokeWidth=".6" />
        <path d="M-31 -2.4H31" stroke="#FFF8E4" strokeOpacity=".7" />
        <path d="M-3.6 -6.6V6.6M3.6 -6.6V6.6" stroke="#B8452E" strokeWidth="2.4" />
        <circle cx="0" cy="8.6" r="1.6" fill="#B8452E" />
        {[-1, 1].map((d) => (
          <g key={d}>
            <rect x={d === -1 ? -41 : 34} y="-9.2" width="7" height="18.4" rx="3" fill="#6B3416" />
            <path d={`M${d === -1 ? -41 : 34} -6.4h7M${d === -1 ? -41 : 34} 6.4h7`} stroke="#F2C862" strokeWidth="1.1" />
          </g>
        ))}
      </g>
      <g transform="translate(151 153) rotate(-25.7)">
        <Fist x={-20} dir={1} />
        <Fist x={20} dir={-1} />
      </g>
    </g>
  );
}

/** Hands joined in greeting, fingers up, after the fortune has been given. */
function JoinedHands() {
  // Drawn at life size, then brought down to match the face: palms together below the chin.
  return (
    <g transform="translate(150 168) scale(.68) translate(-150 -168)">
      <path d="M138 153L145.5 157.5L145 166L138.5 165Z" fill="url(#mqf-skin)" />
      <path d="M162 153L154.5 157.5L155 166L161.5 165Z" fill="url(#mqf-skin)" />
      <path
        d="M150 129C147 130 145.4 134.5 145 140C144 148 142.6 156 142.2 162C141.8 167.4 144.4 170.5 150 170.5C155.6 170.5 158.2 167.4 157.8 162C157.4 156 156 148 155 140C154.6 134.5 153 130 150 129Z"
        fill="url(#mqf-skin)"
        stroke="#C08E78"
        strokeWidth=".9"
      />
      <path d="M150 130.5V168.5" stroke="#C08E78" strokeWidth=".8" />
      <path d="M147.6 134V146M152.4 134V146" stroke="#C08E78" strokeWidth=".5" strokeOpacity=".7" />
      <path d="M146 150Q147.6 157 150 159.4M154 150Q152.4 157 150 159.4" fill="none" stroke="#C08E78" strokeWidth=".9" strokeLinecap="round" />
      <ellipse cx="150" cy="131.4" rx="1.1" ry=".8" fill="#FFF0EA" />
    </g>
  );
}

/** A wide sleeve on the left arm: shoulder to elbow, the forearm towards the centre, the cuff hanging low. */
const SLEEVE = 'M131 123C118 126 108 138 104 154C100 172 100 196 106 214C112 230 128 230 134 214C137 200 138 184 139 168L139 150C134 146 128 144 123 146C125 138 128 130 131 123Z';
const SLEEVE_HEM = 'M106 214C112 230 128 230 134 214C137 200 138 184 139 168';

/** The almond eyes: [clip id, iris x, upper lid, wing, lower lid, white, lid crease]. */
const EYES: Array<[string, number, string, string, string, string, string]> = [
  ['mqf-eyeL', 141.2, 'M135.8 89.8Q140.8 86.4 146.4 88.8', 'M135.8 89.8l-1.7 -1.2', 'M136.6 90.4Q141 92.6 145.8 89.6', 'M135.8 89.8Q140.8 86.4 146.4 88.8Q141 92.8 135.8 89.8Z', 'M136.6 87.4Q141 84.4 145.8 86.6'],
  ['mqf-eyeR', 158.8, 'M164.2 89.8Q159.2 86.4 153.6 88.8', 'M164.2 89.8l1.7 -1.2', 'M163.4 90.4Q159 92.6 154.2 89.6', 'M164.2 89.8Q159.2 86.4 153.6 88.8Q159 92.8 164.2 89.8Z', 'M163.4 87.4Q159 84.4 154.2 86.6'],
];

function FairyView({ holding = true }: { holding?: boolean }) {
  const still = typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  return (
    <svg className="mq-fairy-svg" viewBox="-50 -40 400 470" aria-hidden>
      <defs>
        <radialGradient id="mqf-aura" cx=".5" cy=".42" r=".55">
          <stop offset="0" stopColor="#FFF8E2" stopOpacity=".95" />
          <stop offset=".3" stopColor="#FFE6A8" stopOpacity=".5" />
          <stop offset=".65" stopColor="#A9DCC3" stopOpacity=".18" />
          <stop offset="1" stopColor="#6F97CF" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="mqf-haloFill">
          <stop offset="0" stopColor="#FFF6D6" stopOpacity=".8" />
          <stop offset=".7" stopColor="#FFE6A8" stopOpacity=".2" />
          <stop offset="1" stopColor="#FFE6A8" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="mqf-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF3C4" />
          <stop offset=".5" stopColor="#F2C862" />
          <stop offset="1" stopColor="#B57A1E" />
        </linearGradient>
        <linearGradient id="mqf-silkA" gradientUnits="userSpaceOnUse" x1="80" y1="160" x2="226" y2="40">
          <stop offset="0" stopColor="#7DCDB8" stopOpacity=".9" />
          <stop offset=".45" stopColor="#FFF4D2" stopOpacity=".95" />
          <stop offset="1" stopColor="#8FB3DE" stopOpacity=".9" />
        </linearGradient>
        <linearGradient id="mqf-silkL" gradientUnits="userSpaceOnUse" x1="132" y1="150" x2="-36" y2="372">
          <stop offset="0" stopColor="#FFF8E6" />
          <stop offset=".3" stopColor="#F6D88A" />
          <stop offset=".65" stopColor="#6CC7B0" stopOpacity=".9" />
          <stop offset="1" stopColor="#8FB3DE" stopOpacity=".15" />
        </linearGradient>
        <linearGradient id="mqf-silkR" gradientUnits="userSpaceOnUse" x1="168" y1="150" x2="336" y2="352">
          <stop offset="0" stopColor="#FFF8E6" />
          <stop offset=".3" stopColor="#A9DCC3" />
          <stop offset=".65" stopColor="#F2C862" stopOpacity=".9" />
          <stop offset="1" stopColor="#FFF0C2" stopOpacity=".12" />
        </linearGradient>
        <linearGradient id="mqf-skirt" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity=".98" />
          <stop offset=".4" stopColor="#FBF2DC" stopOpacity=".94" />
          <stop offset=".8" stopColor="#F2DFAE" stopOpacity=".45" />
          <stop offset="1" stopColor="#A9DCC3" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mqf-skirt2" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#BFE6D4" stopOpacity=".92" />
          <stop offset=".6" stopColor="#6CC7B0" stopOpacity=".45" />
          <stop offset="1" stopColor="#8FB3DE" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="mqf-sleeve" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset=".7" stopColor="#FBF0D6" stopOpacity=".97" />
          <stop offset="1" stopColor="#E9D6A6" stopOpacity=".7" />
        </linearGradient>
        <linearGradient id="mqf-bodice" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#F6EBCF" />
        </linearGradient>
        <radialGradient id="mqf-skin" cx=".45" cy=".38" r=".8">
          <stop offset="0" stopColor="#FFF6EE" />
          <stop offset=".7" stopColor="#FBE3D3" />
          <stop offset="1" stopColor="#F0CDB8" />
        </radialGradient>
        <linearGradient id="mqf-hair" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2E2238" />
          <stop offset=".5" stopColor="#15101C" />
          <stop offset="1" stopColor="#272033" />
        </linearGradient>
        <linearGradient id="mqf-hairSheen" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#6E7FB8" stopOpacity="0" />
          <stop offset=".5" stopColor="#8FA0D6" stopOpacity=".55" />
          <stop offset="1" stopColor="#6E7FB8" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="mqf-blush">
          <stop offset="0" stopColor="#F59AA8" stopOpacity=".5" />
          <stop offset="1" stopColor="#F59AA8" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="mqf-iris" cx=".4" cy=".35" r=".7">
          <stop offset="0" stopColor="#6A4A3A" />
          <stop offset=".6" stopColor="#2A1820" />
          <stop offset="1" stopColor="#120A10" />
        </radialGradient>
        <linearGradient id="mqf-lip" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#D9576C" />
          <stop offset="1" stopColor="#E98591" />
        </linearGradient>
        <linearGradient id="mqf-scroll" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF1C8" />
          <stop offset=".5" stopColor="#F4D488" />
          <stop offset="1" stopColor="#D9A54A" />
        </linearGradient>
        <clipPath id="mqf-eyeL">
          <path d={EYES[0]![5]} />
        </clipPath>
        <clipPath id="mqf-eyeR">
          <path d={EYES[1]![5]} />
        </clipPath>
        <filter id="mqf-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.2" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* aura and slowly turning rays */}
      <ellipse cx="150" cy="176" rx="160" ry="196" fill="url(#mqf-aura)" className="mq-fairy-halo" />
      <g opacity=".4">
        {Array.from({ length: 16 }, (_, i) => (
          <line
            key={i}
            x1="150"
            y1="88"
            x2={150 + Math.cos((i * Math.PI) / 8) * 118}
            y2={88 + Math.sin((i * Math.PI) / 8) * 118}
            stroke="#FFE9B0"
            strokeWidth={i % 2 ? 0.8 : 1.5}
            strokeOpacity=".5"
            strokeLinecap="round"
          />
        ))}
        {!still && <animateTransform attributeName="transform" type="rotate" from="0 150 88" to="360 150 88" dur="48s" repeatCount="indefinite" />}
      </g>

      {/* halo behind the head */}
      <circle cx="150" cy="82" r="46" fill="url(#mqf-haloFill)" />
      <circle cx="150" cy="82" r="41" fill="none" stroke="url(#mqf-gold)" strokeWidth="1.5" opacity=".8" filter="url(#mqf-glow)" />
      <circle cx="150" cy="82" r="48" fill="none" stroke="#FFE9B0" strokeWidth="1.1" strokeDasharray="1.5 7" strokeLinecap="round" opacity=".75">
        {!still && <animateTransform attributeName="transform" type="rotate" from="0 150 82" to="-360 150 82" dur="16s" repeatCount="indefinite" />}
      </circle>

      {/* the scarf arcing behind her shoulders */}
      <Scarf d={ARC} sheen={ARC_SHEEN} fill="url(#mqf-silkA)" dur="7s" begin="-1s" still={still} />

      {/* long hair falling behind the shoulders */}
      <path d="M130 78C121 110 118 160 113 206C111 220 120 224 125 211C129 180 133 150 139 118Z" fill="url(#mqf-hair)" />
      <path d="M170 78C179 110 182 160 187 206C189 220 180 224 175 211C171 180 167 150 161 118Z" fill="url(#mqf-hair)" />
      <ellipse cx="150" cy="84" rx="23" ry="25" fill="url(#mqf-hair)" />

      {/* ribbons from the sash, trailing behind the skirt */}
      <g opacity=".9">
        <Scarf d={TRAIL_L} sheen={TRAIL_L_SHEEN} fill="url(#mqf-silkL)" dur="7.4s" begin="-3s" still={still} />
        <Scarf d={TRAIL_R} sheen={TRAIL_R_SHEEN} fill="url(#mqf-silkR)" dur="8.2s" begin="-1s" still={still} />
      </g>

      {/* skirts: an inner jade layer and the long ivory one, trailing into mist */}
      <path d={SKIRT_IN[0]} fill="url(#mqf-skirt2)">
        {!still && <animate attributeName="d" dur="5.2s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.5;1" keySplines=".45 0 .55 1;.45 0 .55 1" values={`${SKIRT_IN[0]};${SKIRT_IN[1]};${SKIRT_IN[0]}`} />}
      </path>
      <path d={SKIRT_OUT[0]} fill="url(#mqf-skirt)">
        {!still && <animate attributeName="d" dur="6s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.5;1" keySplines=".45 0 .55 1;.45 0 .55 1" values={`${SKIRT_OUT[0]};${SKIRT_OUT[1]};${SKIRT_OUT[0]}`} />}
      </path>
      <g fill="none" stroke="#D9B46A" strokeOpacity=".4" strokeWidth="1.1" strokeLinecap="round">
        <path d="M140 192C134 242 122 292 104 342" />
        <path d="M152 194C150 252 146 302 140 352" />
        <path d="M162 192C170 242 186 292 210 342" />
      </g>

      {/* bodice with a crossed jade collar over a white inner collar */}
      <path d="M127 124C134 118 166 118 173 124L176 178H124Z" fill="url(#mqf-bodice)" />
      <path d="M141 120L150 140L159 120" fill="none" stroke="#FFFFFF" strokeWidth="3" />
      <path d="M139 120.5L152 150M161 120.5L148 145" stroke="#2E8C87" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M138 119.5L151 149M162 119.5L149 144" stroke="url(#mqf-gold)" strokeWidth="1" strokeLinecap="round" />

      {/* sash with a bow and a jade pendant */}
      <path d="M124 166Q150 174 176 166L177 180Q150 188 123 180Z" fill="#2E8C87" />
      <path d="M124 170Q150 178 176 170" fill="none" stroke="url(#mqf-gold)" strokeWidth="1.3" />
      <g>
        <path d="M148 182C144 196 140 208 136 220M152 182C156 196 160 208 164 220" fill="none" stroke="#3FA592" strokeWidth="3" strokeLinecap="round" opacity=".85" />
        <line x1="150" y1="182" x2="150" y2="200" stroke="url(#mqf-gold)" strokeWidth="1" />
        <circle cx="150" cy="204" r="5" fill="#E9F7EF" stroke="url(#mqf-gold)" strokeWidth="1.2" />
        <path d="M147 209l-2 22M150 209v24M153 209l2 22" stroke="#2E8C87" strokeWidth="1" />
        {!still && <animateTransform attributeName="transform" type="rotate" values="-4 150 182;4 150 182;-4 150 182" dur="2.8s" repeatCount="indefinite" />}
      </g>

      {/* wide sleeves, gold-hemmed, the cuffs open towards the hands */}
      <path d={SLEEVE} fill="url(#mqf-sleeve)" />
      <path d={SLEEVE_HEM} fill="none" stroke="url(#mqf-gold)" strokeWidth="1.4" opacity=".85" />
      <g transform="translate(300 0) scale(-1 1)">
        <path d={SLEEVE} fill="url(#mqf-sleeve)" />
        <path d={SLEEVE_HEM} fill="none" stroke="url(#mqf-gold)" strokeWidth="1.4" opacity=".85" />
      </g>
      <ellipse cx="139" cy="158" rx="3.2" ry="8.6" fill="#E9DDBE" />
      <ellipse cx="161" cy="158" rx="3.2" ry="8.6" fill="#E9DDBE" />

      {/* neck and face */}
      <path d="M145 106h10v18q-5 4-10 0z" fill="url(#mqf-skin)" />
      <path d="M150 62C161 62 168.6 70.6 168.6 84.2C168.6 95.4 163.6 104.6 155.4 110.6C152 113 148 113 144.6 110.6C136.4 104.6 131.4 95.4 131.4 84.2C131.4 70.6 139 62 150 62Z" fill="url(#mqf-skin)" />
      <ellipse cx="139.2" cy="97.4" rx="5.6" ry="3" fill="url(#mqf-blush)" opacity=".85" />
      <ellipse cx="160.8" cy="97.4" rx="5.6" ry="3" fill="url(#mqf-blush)" opacity=".85" />
      {/* willow brows */}
      <path d="M135 81.6Q140 77.4 146.2 79.4Q140.4 78.8 135 81.6Z" fill="#7A5A5C" opacity=".9" />
      <path d="M165 81.6Q160 77.4 153.8 79.4Q159.6 78.8 165 81.6Z" fill="#7A5A5C" opacity=".9" />
      {/* eyes: almond, gently lowered, with a lit iris */}
      {EYES.map(([clip, cx, lid, wing, low, white, crease]) => (
        <g key={clip} transform={`translate(${cx} 89.2) scale(1.24) translate(${-cx} -89.6)`}>
          <path d={white} fill="#FFFBF6" />
          <g clipPath={`url(#${clip})`}>
            <circle cx={cx} cy="89.9" r="2.55" fill="url(#mqf-iris)" />
            <circle cx={cx + 0.7} cy="88.9" r=".75" fill="#FFFFFF" />
            <circle cx={cx - 0.7} cy="90.5" r=".35" fill="#FFFFFF" opacity=".7" />
            <path d={lid} fill="none" stroke="#5A3A3A" strokeWidth="1.8" opacity=".18" />
          </g>
          <path d={lid} fill="none" stroke="#2E1E26" strokeWidth="1.25" strokeLinecap="round" />
          <path d={wing} fill="none" stroke="#2E1E26" strokeWidth=".8" strokeLinecap="round" />
          {/* a few fine lashes towards the outer corner */}
          <path
            d={cx < 150 ? 'M137.4 88.6l-1 -1.3M138.9 87.8l-.7 -1.4M140.5 87.4l-.4 -1.4' : 'M162.6 88.6l1 -1.3M161.1 87.8l.7 -1.4M159.5 87.4l.4 -1.4'}
            fill="none"
            stroke="#2E1E26"
            strokeWidth=".45"
            strokeLinecap="round"
            opacity=".8"
          />
          <path d={crease} fill="none" stroke="#C9967F" strokeWidth=".5" opacity=".7" />
          <path d={low} fill="none" stroke="#D8AA98" strokeWidth=".5" opacity=".7" />
        </g>
      ))}
      {/* nose and lips */}
      <path d="M150.6 90.5v4.6" stroke="#FFF3EA" strokeWidth=".9" strokeLinecap="round" opacity=".55" />
      <path d="M151.3 94.4q.6 2.3 -.6 3.2" fill="none" stroke="#DDAE9A" strokeWidth=".55" strokeLinecap="round" opacity=".7" />
      <ellipse cx="148.9" cy="98.4" rx=".7" ry=".4" fill="#D9A592" opacity=".6" />
      <ellipse cx="151.1" cy="98.4" rx=".7" ry=".4" fill="#D9A592" opacity=".6" />
      <path d="M147 103.8Q148.6 102.6 150 103.4Q151.4 102.6 153 103.8Q150 104.9 147 103.8Z" fill="url(#mqf-lip)" />
      <path d="M147.3 104Q150 106.8 152.7 104Q150 105 147.3 104Z" fill="#EC8E98" />
      <path d="M146.6 103.6q.4 .5 .9 .5M153.4 103.6q-.4 .5 -.9 .5" fill="none" stroke="#C98478" strokeWidth=".4" strokeLinecap="round" opacity=".7" />
      <path d="M148.8 105.3q1.2 .4 2.4 0" fill="none" stroke="#FFFFFF" strokeOpacity=".5" strokeWidth=".5" strokeLinecap="round" />
      {/* hoa điền: a small gold petal mark on the brow */}
      <path d="M150 72.4q-1.6 2.4 0 4.6q1.6-2.2 0-4.6z" fill="#E7B44A" />
      <circle cx="150" cy="78.4" r=".7" fill="#D9576C" />

      {/* hair: a centre parting sweeping to the sides, smooth locks framing the face */}
      <path d="M150 60.5C139 60 131 67 129.5 80C128.6 90 130.4 101 133.4 109C132 97 132.8 85 138.4 76C142 70.4 146.4 65.6 150 63Z" fill="url(#mqf-hair)" />
      <path d="M150 60.5C161 60 169 67 170.5 80C171.4 90 169.6 101 166.6 109C168 97 167.2 85 161.6 76C158 70.4 153.6 65.6 150 63Z" fill="url(#mqf-hair)" />
      <path d="M137 70Q143 64 150 63.4" fill="none" stroke="url(#mqf-hairSheen)" strokeWidth="1.6" />
      <path d="M163 70Q157 64 150 63.4" fill="none" stroke="url(#mqf-hairSheen)" strokeWidth="1.6" />
      {/* a high double-loop bun */}
      <path d="M148 58C138 46 132 28 141 21C149 15 154 32 151 56Z" fill="url(#mqf-hair)" />
      <path d="M152 58C162 46 168 28 159 21C151 15 146 32 149 56Z" fill="url(#mqf-hair)" />
      <path d="M143 26Q147 32 148.6 50M157 26Q153 32 151.4 50" fill="none" stroke="url(#mqf-hairSheen)" strokeWidth="1.4" />
      <ellipse cx="150" cy="58" rx="15" ry="6.5" fill="url(#mqf-hair)" />
      {/* gold crown with a jade bead, and hairpins with swaying bead strings */}
      <path d="M135 62.4Q150 52 165 62.4" fill="none" stroke="url(#mqf-gold)" strokeWidth="2.2" strokeLinecap="round" />
      <g filter="url(#mqf-glow)">
        <path d="M150 44.5q-5 5-4 10.5h8q1-5.5-4-10.5z" fill="url(#mqf-gold)" />
        <path d="M144 52q-4-1-5 3q4 1 6-1zM156 52q4-1 5 3q-4 1-6-1z" fill="url(#mqf-gold)" />
        <circle cx="150" cy="51.6" r="2.3" fill="#7DD3BC" stroke="#FFF3C4" strokeWidth=".6" />
      </g>
      {[
        [-1, 130, 56],
        [1, 170, 56],
      ].map(([d, x, y]) => {
        const px = x! + d! * 4;
        const py = y! - 6;
        return (
          <g key={d}>
            <path d={`M${x! - d! * 10} ${y! + 4}L${px} ${py}`} stroke="url(#mqf-gold)" strokeWidth="1.8" strokeLinecap="round" />
            <circle cx={px} cy={py} r="2.4" fill="#FFE7A0" />
            <g>
              <path d={`M${px} ${py + 2}v16`} stroke="url(#mqf-gold)" strokeWidth=".7" />
              <circle cx={px} cy={py + 9} r="1.2" fill="#FFF3C4" />
              <circle cx={px} cy={py + 19} r="1.8" fill={d === -1 ? '#7DD3BC' : '#8FB3DE'} />
              {!still && <animateTransform attributeName="transform" type="rotate" values={`-8 ${px} ${py};8 ${px} ${py};-8 ${px} ${py}`} dur={d === -1 ? '2.4s' : '2.1s'} repeatCount="indefinite" />}
            </g>
          </g>
        );
      })}

      {/* hands: holding the rolled fortune, or joined after giving it */}
      {holding ? (
        <g>
          <HeldScroll />
        </g>
      ) : (
        <g>
          <circle cx="150" cy="150" r="20" fill="url(#mqf-haloFill)" />
          <JoinedHands />
        </g>
      )}

      {/* scarves streaming from her arms, in front */}
      <Scarf d={LEFT} sheen={LEFT_SHEEN} fill="url(#mqf-silkL)" dur="6.2s" begin="0s" still={still} />
      <Scarf d={RIGHT} sheen={RIGHT_SHEEN} fill="url(#mqf-silkR)" dur="6.8s" begin="-2s" still={still} />

      {/* sparkles that twinkle and drift round her */}
      <g filter="url(#mqf-glow)">
        {SPARKLES.map(([x, y, s, b], i) => (
          <path key={i} d={STAR} fill={['#FFFFFF', '#FFE08A', '#BFE6D4'][i % 3]} transform={`translate(${x} ${y}) scale(${s})`} opacity={still ? 0.8 : 0}>
            {!still && <animate attributeName="opacity" values="0;1;0" dur="1.8s" begin={b} repeatCount="indefinite" />}
          </path>
        ))}
        {!still && <animateTransform attributeName="transform" type="rotate" from="0 150 176" to="360 150 176" dur="34s" repeatCount="indefinite" />}
      </g>
      {/* light dust falling from her hem */}
      {DUST.map(([x, y, b], i) => (
        <circle key={i} cx={x} cy={y} r={i % 2 ? 1.6 : 2.2} fill={i % 2 ? '#FFE08A' : '#FFFFFF'} opacity={still ? 0.6 : 0}>
          {!still && <animate attributeName="cy" values={`${y};${y + 44}`} dur="2.4s" begin={b} repeatCount="indefinite" />}
          {!still && <animate attributeName="opacity" values="0;1;0" dur="2.4s" begin={b} repeatCount="indefinite" />}
        </circle>
      ))}
    </svg>
  );
}

/** Memoised: the ceremony's phase changes re-render the page, not this drawing. */
export const Fairy = memo(FairyView);
