import { memo } from 'react';
import { Bud, Leaf, Lotus } from './Temple';

/**
 * Lotus round the fortune scroll, so the unrolled paper sits in a garden of the heavenly pond rather than on
 * an empty backdrop: a full cluster at each lower corner, in front of the paper's edge, and a smaller spray at
 * each upper corner behind it. Purely decoration (it is not part of the saved fortune image). Uses the lotus
 * gradients of the temple drawing, which is always on the page.
 */
function Cluster() {
  return (
    <g>
      <Leaf x={-44} y={-10} rx={66} ry={19} rot={-8} />
      <Leaf x={46} y={-2} rx={52} ry={15} rot={10} />
      <path d="M-2 -8C-6 -40 -2 -70 4 -96" fill="none" stroke="#2A7F76" strokeWidth="3.6" strokeLinecap="round" />
      <path d="M-24 -10C-34 -28 -44 -44 -56 -58" fill="none" stroke="#2A7F76" strokeWidth="3" strokeLinecap="round" />
      <Bud x={44} y={-12} h={58} lean={16} />
      <Leaf x={-4} y={14} rx={50} ry={14} rot={3} />
      <Lotus x={4} y={-96} s={1.05} />
      <Lotus x={-56} y={-58} s={0.66} delay={-2.6} />
    </g>
  );
}

function Spray() {
  return (
    <g>
      <Leaf x={-6} y={-4} rx={40} ry={12} rot={-14} />
      <path d="M0 -6C2 -22 8 -34 16 -44" fill="none" stroke="#2A7F76" strokeWidth="2.6" strokeLinecap="round" />
      <Lotus x={16} y={-44} s={0.58} delay={-1.2} />
      <Bud x={-26} y={-8} h={30} lean={-22} />
    </g>
  );
}

function LotusFrameView() {
  return (
    <>
      <svg className="mq-lf mq-lf-tl" viewBox="-70 -90 140 110" aria-hidden>
        <Spray />
      </svg>
      <svg className="mq-lf mq-lf-tr" viewBox="-70 -90 140 110" aria-hidden>
        <g transform="scale(-1 1)">
          <Spray />
        </g>
      </svg>
      <svg className="mq-lf mq-lf-bl" viewBox="-120 -170 240 200" aria-hidden>
        <Cluster />
      </svg>
      <svg className="mq-lf mq-lf-br" viewBox="-120 -170 240 200" aria-hidden>
        <g transform="scale(-1 1)">
          <Cluster />
        </g>
      </svg>
    </>
  );
}

/** Memoised: the ceremony's phase changes re-render the page, not this drawing. */
export const LotusFrame = memo(LotusFrameView);
