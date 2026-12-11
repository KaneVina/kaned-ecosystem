/**
 * The fairy who brings the fortune: a celestial maiden in pale silk, hair in a high bun with a
 * gold pin, a long sash looping around her, holding the rolled fortune before her. The sash and
 * the hem flutter (shrine.css); the whole figure is moved by ShrinePage.
 */
export function Fairy({ holding = true }: { holding?: boolean }) {
  return (
    <svg className="mq-fairy-svg" viewBox="0 0 260 340" aria-hidden>
      <defs>
        <radialGradient id="shf-halo">
          <stop offset="0" stopColor="#FFF3C9" stopOpacity=".95" />
          <stop offset=".35" stopColor="#FFD68A" stopOpacity=".45" />
          <stop offset="1" stopColor="#FFD68A" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="shf-robe" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFDF8" />
          <stop offset=".45" stopColor="#FFE1EA" />
          <stop offset="1" stopColor="#F7B9CD" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="shf-robe2" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F5C6D6" />
          <stop offset="1" stopColor="#E98FB0" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="shf-sash" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFD36E" />
          <stop offset=".5" stopColor="#FF8FB1" />
          <stop offset="1" stopColor="#B57BFF" stopOpacity=".7" />
        </linearGradient>
        <linearGradient id="shf-sleeve" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#F9D2DF" stopOpacity=".7" />
        </linearGradient>
        <linearGradient id="shf-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFE7A3" />
          <stop offset="1" stopColor="#B57A1E" />
        </linearGradient>
        <radialGradient id="shf-skin" cx=".45" cy=".4" r=".7">
          <stop offset="0" stopColor="#FFF0E4" />
          <stop offset="1" stopColor="#F1CBB2" />
        </radialGradient>
      </defs>

      <circle cx="130" cy="120" r="120" fill="url(#shf-halo)" className="mq-fairy-halo" />
      <circle cx="130" cy="62" r="30" fill="none" stroke="#FFE3A0" strokeOpacity=".55" strokeWidth="1.5" />

      {/* the sash: a long loop over her head and down both sides */}
      <g className="mq-fairy-sash">
        <path d="M100 116C40 92 36 30 92 22C150 14 214 30 214 86C214 130 184 160 204 214C216 248 246 266 252 300" fill="none" stroke="url(#shf-sash)" strokeWidth="7" strokeLinecap="round" />
        <path d="M160 116C210 140 212 196 172 236C140 268 96 270 70 300C58 314 40 322 18 324" fill="none" stroke="url(#shf-sash)" strokeWidth="6" strokeLinecap="round" opacity=".85" />
      </g>

      {/* long hair behind */}
      <path d="M114 58C102 90 104 132 96 160C110 150 118 120 122 92ZM146 58C158 90 156 132 164 160C150 150 142 120 138 92Z" fill="#1E1420" />

      {/* skirt, falling into wisps */}
      <g className="mq-fairy-hem">
        <path d="M108 150C96 200 74 250 52 318C90 300 112 330 132 312C152 330 178 300 212 320C188 250 166 200 152 150Z" fill="url(#shf-robe)" />
        <path d="M118 150C112 210 104 260 96 318C114 304 124 322 132 310C140 322 152 304 168 318C158 260 150 210 144 150Z" fill="url(#shf-robe2)" opacity=".7" />
      </g>

      {/* bodice with a gold collar and sash belt */}
      <path d="M110 104C114 96 146 96 150 104L156 152H104Z" fill="#FFFFFF" />
      <path d="M118 100L130 122L142 100" fill="none" stroke="url(#shf-gold)" strokeWidth="2.6" />
      <rect x="104" y="144" width="52" height="9" rx="3" fill="#E85D8A" />
      <rect x="104" y="146" width="52" height="2.5" fill="url(#shf-gold)" />

      {/* wide sleeves */}
      <path d="M112 106C92 116 80 136 84 162C92 174 112 170 120 150C122 136 120 120 112 106Z" fill="url(#shf-sleeve)" />
      <path d="M148 106C168 116 180 136 176 162C168 174 148 170 140 150C138 136 140 120 148 106Z" fill="url(#shf-sleeve)" />

      {/* the rolled fortune, held before her */}
      {holding && (
        <g className="mq-fairy-scroll">
          <rect x="98" y="132" width="64" height="16" rx="8" fill="#F4E3BE" />
          <rect x="98" y="132" width="64" height="16" rx="8" fill="none" stroke="#B3261E" strokeWidth="2" />
          <rect x="92" y="130" width="8" height="20" rx="3" fill="#5A2A12" />
          <rect x="160" y="130" width="8" height="20" rx="3" fill="#5A2A12" />
          <path d="M126 132v16M134 132v16" stroke="#B3261E" strokeWidth="3" />
        </g>
      )}
      {/* hands */}
      <ellipse cx="112" cy="146" rx="7" ry="6" fill="url(#shf-skin)" />
      <ellipse cx="148" cy="146" rx="7" ry="6" fill="url(#shf-skin)" />

      {/* neck and face */}
      <rect x="125" y="84" width="10" height="16" rx="4" fill="url(#shf-skin)" />
      <ellipse cx="130" cy="72" rx="17" ry="20" fill="url(#shf-skin)" />
      <path d="M121 72q4 3 8 0M131 72q4 3 8 0" fill="none" stroke="#5B3A3A" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="121" cy="80" r="3.6" fill="#F7A6B5" opacity=".5" />
      <circle cx="139" cy="80" r="3.6" fill="#F7A6B5" opacity=".5" />
      <path d="M127 85q3 2 6 0" fill="none" stroke="#D2455F" strokeWidth="2" strokeLinecap="round" />
      <circle cx="130" cy="62" r="1.6" fill="#E0465E" />

      {/* hair: fringe, bun, gold pin, a flower */}
      <path d="M112 70C110 50 122 42 130 42C140 42 152 50 148 70C144 58 136 54 130 54C124 54 116 58 112 70Z" fill="#1E1420" />
      <circle cx="130" cy="36" r="13" fill="#1E1420" />
      <path d="M110 34L152 30" stroke="url(#shf-gold)" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="152" cy="30" r="3.4" fill="#FFD36E" />
      <path d="M156 30l8 10M156 30l4 13" stroke="#FFD36E" strokeWidth="1.2" />
      <g transform="translate(116 40)">
        {[0, 72, 144, 216, 288].map((a) => (
          <ellipse key={a} cy="-4" rx="3" ry="4.4" transform={`rotate(${a})`} fill="#FFB8CC" />
        ))}
        <circle r="1.8" fill="#E0465E" />
      </g>
    </svg>
  );
}
