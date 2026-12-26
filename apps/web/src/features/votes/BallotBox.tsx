import { fmtInt } from '@/lib/format';

/*
 * The page head's scene: a Kaned ballot box with a slip going in, and the number of ballots on its label.
 * Drawn like the other head scenes (cobalt, white, one amber accent). When the vote is closed the slot is
 * taped shut and no slip moves.
 */
export function BallotBox({ count, closed }: { count: number; closed: boolean }) {
  return (
    <div className={`vt-box${closed ? ' is-closed' : ''}`} aria-hidden>
      <svg viewBox="0 0 320 240">
        <defs>
          <clipPath id="vt-box-above">
            <rect x="0" y="0" width="320" height="101" />
          </clipPath>
          <linearGradient id="vt-box-front" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2F55E6" />
            <stop offset="1" stopColor="#1F3FC4" />
          </linearGradient>
        </defs>
        <ellipse cx="170" cy="226" rx="118" ry="10" fill="rgba(22,47,150,.14)" />
        {!closed && (
          <g clipPath="url(#vt-box-above)">
            <g className="vt-slip">
              <g transform="rotate(-5 176 70)">
                <rect x="148" y="24" width="56" height="74" rx="5" fill="#fff" stroke="#C9D6FF" strokeWidth="1.5" />
                <rect x="157" y="36" width="26" height="4" rx="2" fill="#C9D6FF" />
                <rect x="157" y="46" width="38" height="4" rx="2" fill="#E2E9FF" />
                <rect x="157" y="62" width="14" height="14" rx="3" fill="none" stroke="#2448D8" strokeWidth="2" />
                <path d="M160 69l3.5 3.5 7-8" fill="none" stroke="#17A673" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                <rect x="176" y="66" width="20" height="4" rx="2" fill="#E2E9FF" />
              </g>
            </g>
          </g>
        )}
        <polygon points="250,110 284,90 284,198 250,220" fill="#1A37B0" />
        <rect x="68" y="110" width="182" height="110" rx="6" fill="url(#vt-box-front)" />
        <polygon points="68,110 102,90 284,90 250,110" fill="#5A7BF2" />
        <polygon points="136,104 149,96 214,96 201,104" fill="#0F2270" />
        {closed && <polygon points="128,107 143,92 224,92 209,107" fill="#F2B13B" opacity=".95" />}
        <rect x="98" y="134" width="122" height="60" rx="10" fill="#fff" />
        <text x="159" y="166" textAnchor="middle" className="vt-box-n">
          {closed ? 'Đã đóng' : fmtInt(count)}
        </text>
        <text x="159" y="184" textAnchor="middle" className="vt-box-l">
          {closed ? `${fmtInt(count)} phiếu` : 'phiếu đã bỏ'}
        </text>
        <rect x="68" y="204" width="182" height="4" fill="#F2B13B" opacity=".9" />
      </svg>
    </div>
  );
}
