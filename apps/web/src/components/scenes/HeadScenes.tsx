import { useEffect, useRef } from 'react';
import { SkyBackdrop } from '@/features/dashboard/Sky';
import './scenes.css';

/* ── Library: a shelf where a book now and then slides out, glows and goes back ── */

const SPINES = [
  { w: 11, h: 40, c: '#2448D8' },
  { w: 14, h: 46, c: '#F79009' },
  { w: 10, h: 36, c: '#12B76A' },
  { w: 13, h: 44, c: '#7A5AF8', pull: 0 },
  { w: 9, h: 38, c: '#F04438' },
  { w: 15, h: 48, c: '#0E9384' },
  { w: 11, h: 41, c: '#EE46BC', pull: 1 },
  { w: 12, h: 35, c: '#475467' },
  { w: 14, h: 45, c: '#2E90FA' },
  { w: 10, h: 39, c: '#DC6803', pull: 2 },
  { w: 13, h: 43, c: '#6172F3' },
  { w: 11, h: 37, c: '#16B364' },
];
const GLYPHS = ['A', '∑', 'π', '✦', '{ }', 'λ'];

export function LibraryScene() {
  let x = 34;
  return (
    <SkyBackdrop className="sc-lib">
      <svg viewBox="0 0 360 140" className="sc-svg">
        <defs>
          <linearGradient id="sc-wood" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#D9B68C" />
            <stop offset="1" stopColor="#B08559" />
          </linearGradient>
          <radialGradient id="sc-glow">
            <stop offset="0" stopColor="#FDE68A" stopOpacity=".9" />
            <stop offset="1" stopColor="#FDE68A" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="sc-cone" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FDE68A" stopOpacity=".55" />
            <stop offset="1" stopColor="#FDE68A" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* lamp: lit at dusk and night, always swaying a little */}
        <g className="sc-lamp">
          <path className="sc-cone" d="M300 30 L268 118 L332 118 Z" fill="url(#sc-cone)" />
          <line x1="300" y1="0" x2="300" y2="18" stroke="#98A2B3" strokeWidth="1.5" />
          <path d="M288 30 Q300 14 312 30 Z" fill="#344054" />
          <circle className="sc-bulb" cx="300" cy="31" r="3.2" fill="#FDE68A" />
        </g>

        {/* shelf books */}
        {SPINES.map((s, i) => {
          const at = x;
          x += s.w + 1.5;
          const y = 78 - s.h;
          const book = (
            <g>
              <rect x={at} y={y} width={s.w} height={s.h} rx="1.6" fill={s.c} />
              <rect x={at} y={y + 5} width={s.w} height="2" fill="#fff" opacity=".35" />
              <rect x={at} y={y + s.h - 8} width={s.w} height="2" fill="#fff" opacity=".35" />
              <rect x={at + s.w - 2} y={y} width="2" height={s.h} fill="#000" opacity=".12" />
            </g>
          );
          if (s.pull === undefined) return <g key={i}>{book}</g>;
          return (
            <g key={i} className={`sc-pull p${s.pull}`} style={{ transformOrigin: `${at + s.w / 2}px 78px` }}>
              <circle className="sc-halo" cx={at + s.w / 2} cy={y + s.h / 2} r="22" fill="url(#sc-glow)" />
              {book}
              {GLYPHS.slice(s.pull * 2, s.pull * 2 + 2).concat(GLYPHS[(s.pull + 4) % 6]).map((g, k) => (
                <text key={k} className={`sc-glyph g${k}`} x={at + s.w / 2 + (k - 1) * 9} y={y - 2} textAnchor="middle">
                  {g}
                </text>
              ))}
            </g>
          );
        })}
        {/* a book lying flat and a plant at the end of the shelf */}
        <rect x={x + 4} y="70" width="34" height="8" rx="1.5" fill="#F4C76B" />
        <rect x={x + 7} y="63" width="28" height="7" rx="1.5" fill="#86A3F4" />
        <g transform={`translate(${x + 50} 78)`}>
          <path d="M-7 0 L-5.5 -12 L5.5 -12 L7 0 Z" fill="#E3A07A" />
          <path className="sc-leaf" d="M0 -12 C-10 -18 -12 -28 -4 -32 C-2 -24 0 -18 0 -12Z" fill="#32A071" />
          <path className="sc-leaf l2" d="M0 -12 C9 -16 13 -26 6 -30 C3 -22 1 -18 0 -12Z" fill="#43B581" />
        </g>
        <rect x="24" y="78" width="300" height="7" rx="2" fill="url(#sc-wood)" />
        <rect x="24" y="85" width="300" height="2" fill="#000" opacity=".08" />
        <path d="M44 85 l6 0 l-6 10 Z M298 85 l6 0 l0 10 Z" fill="#A67C52" />
      </svg>
    </SkyBackdrop>
  );
}

/* ── Subjects: a signal runs along prerequisites, unlocking each subject up to graduation ── */

type Node = { id: string; code: string; x: number; y: number; state: 'done' | 'locked' | 'flow' };
const NODES: Node[] = [
  { id: 'a', code: 'PRF192', x: 20, y: 16, state: 'done' },
  { id: 'b', code: 'PRO192', x: 118, y: 16, state: 'flow' },
  { id: 'c', code: 'CSD201', x: 216, y: 16, state: 'locked' },
  { id: 'd', code: 'DBI202', x: 118, y: 92, state: 'done' },
  { id: 'e', code: 'SWP391', x: 216, y: 92, state: 'flow' },
];
const NW = 64;
const NH = 24;
const mid = (n: Node, side: 'l' | 'r') => `${n.x + (side === 'r' ? NW : 0)} ${n.y + NH / 2}`;
const [A, B, C, D, E] = NODES;
const CAP = { x: 336, y: 66 };
const EDGES = {
  ab: `M${mid(A, 'r')} L${mid(B, 'l')}`,
  bc: `M${mid(B, 'r')} L${mid(C, 'l')}`,
  be: `M${mid(B, 'r')} C${B.x + NW + 18} ${B.y + NH / 2} ${E.x - 18} ${E.y + NH / 2} ${mid(E, 'l')}`,
  de: `M${mid(D, 'r')} L${mid(E, 'l')}`,
  ccap: `M${mid(C, 'r')} C${C.x + NW + 22} ${C.y + NH / 2} ${CAP.x - 34} ${CAP.y} ${CAP.x - 20} ${CAP.y}`,
  ecap: `M${mid(E, 'r')} C${E.x + NW + 22} ${E.y + NH / 2} ${CAP.x - 34} ${CAP.y} ${CAP.x - 20} ${CAP.y}`,
};
// The signal's route, cut at the nodes. It is built from the very same edge geometry as the drawn
// lines (shared curve strings), so the marker cannot drift off them.
const cn_ = (n: Node) => `${n.x + NW / 2} ${n.y + NH / 2}`;
const CURVE_BE = `C${B.x + NW + 18} ${B.y + NH / 2} ${E.x - 18} ${E.y + NH / 2} ${mid(E, 'l')}`;
const CURVE_ECAP = `C${E.x + NW + 22} ${E.y + NH / 2} ${CAP.x - 34} ${CAP.y} ${CAP.x - 20} ${CAP.y}`;
const LEGS = [
  `M${cn_(A)} L${cn_(B)}`,
  `M${cn_(B)} L${mid(B, 'r')} ${CURVE_BE} L${cn_(E)}`,
  `M${cn_(E)} L${mid(E, 'r')} ${CURVE_ECAP}`,
];
/** Share of the 9 s loop in which the signal travels each leg (a short pause at every node). */
const WINDOWS: Array<[number, number]> = [
  [0.02, 0.195],
  [0.215, 0.445],
  [0.455, 0.667],
];
const LOOP_MS = 9000;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const TRAIL = 4;
const STATUS: Record<Node['state'], string> = { done: 'Đã hoàn thành', flow: 'Đang mở khoá', locked: 'Chưa mở khoá' };
const SPARKS = [
  { x: 6, y: 62, s: 1.6, d: 0.4 },
  { x: 74, y: 56, s: 1.2, d: 2.1 },
  { x: 168, y: 62, s: 1.8, d: 1.2 },
  { x: 190, y: 8, s: 1.3, d: 3.3 },
  { x: 300, y: 118, s: 1.5, d: 0.9 },
  { x: 356, y: 22, s: 1.2, d: 2.7 },
  { x: 60, y: 124, s: 1.4, d: 1.8 },
  { x: 262, y: 56, s: 1.1, d: 3.9 },
];

function SubjectNode({ n }: { n: Node }) {
  const ok = (
    <g>
      <rect x={n.x} y={n.y} width={NW} height={NH} rx={NH / 2} fill="#ECFDF3" stroke="#12B76A" strokeWidth="1.4" />
      <g className="sc-check" style={{ transformOrigin: `${n.x + 12}px ${n.y + NH / 2}px` }}>
        <circle cx={n.x + 12} cy={n.y + NH / 2} r="6" fill="#12B76A" />
        <path d={`M${n.x + 9} ${n.y + NH / 2}l2 2 4-4`} stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <text x={n.x + 40} y={n.y + NH / 2 + 3.6} textAnchor="middle" className="sc-code" fill="#067647">
        {n.code}
      </text>
    </g>
  );
  const lock = (
    <g>
      <rect x={n.x} y={n.y} width={NW} height={NH} rx={NH / 2} fill="#fff" stroke="#D0D5DD" strokeWidth="1.2" strokeDasharray={n.state === 'locked' ? '3 3' : undefined} />
      <g className="sc-lockic" style={{ transformOrigin: `${n.x + 12}px ${n.y + 12}px` }}>
        <rect x={n.x + 8} y={n.y + 11} width="8" height="6" rx="1.2" fill="#98A2B3" />
        <path d={`M${n.x + 9.5} ${n.y + 11}v-2a2.5 2.5 0 0 1 5 0v2`} stroke="#98A2B3" strokeWidth="1.3" fill="none" />
      </g>
      <text x={n.x + 40} y={n.y + NH / 2 + 3.6} textAnchor="middle" className="sc-code" fill="#667085">
        {n.code}
      </text>
    </g>
  );
  const body =
    n.state === 'done' ? (
      ok
    ) : n.state === 'locked' ? (
      lock
    ) : (
      <g>
        {lock}
        <g className={`sc-unlock u-${n.id}`}>{ok}</g>
      </g>
    );
  return (
    <g className={`sc-node is-${n.state}`}>
      <title>{`${n.code} · ${STATUS[n.state]}`}</title>
      {body}
    </g>
  );
}

export function SubjectsScene() {
  const svgRef = useRef<SVGSVGElement>(null);
  const legRefs = useRef<Array<SVGPathElement | null>>([]);
  const orbRef = useRef<SVGGElement>(null);
  const dotRefs = useRef<Array<SVGCircleElement | null>>([]);

  // The marker is positioned from the legs' own geometry (getPointAtLength), in this SVG's coordinates.
  useEffect(() => {
    const svg = svgRef.current;
    const orb = orbRef.current;
    const legs = legRefs.current.filter(Boolean) as SVGPathElement[];
    if (!svg || !orb || legs.length !== LEGS.length) return;
    const lens = legs.map((l) => l.getTotalLength());
    const place = (x: number, y: number, g: Element) => g.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
    const at = (p: number): { x: number; y: number; o: number } => {
      let leg = 0;
      let u = 0;
      if (p >= WINDOWS[2][1]) {
        leg = 2;
        u = 1;
      } else if (p >= WINDOWS[2][0]) {
        leg = 2;
        u = ease((p - WINDOWS[2][0]) / (WINDOWS[2][1] - WINDOWS[2][0]));
      } else if (p >= WINDOWS[1][1]) {
        leg = 1;
        u = 1;
      } else if (p >= WINDOWS[1][0]) {
        leg = 1;
        u = ease((p - WINDOWS[1][0]) / (WINDOWS[1][1] - WINDOWS[1][0]));
      } else if (p >= WINDOWS[0][1]) {
        leg = 0;
        u = 1;
      } else if (p >= WINDOWS[0][0]) {
        u = ease((p - WINDOWS[0][0]) / (WINDOWS[0][1] - WINDOWS[0][0]));
      }
      const pt = legs[leg].getPointAtLength(lens[leg] * u);
      const o = p < 0.02 ? 0 : p < 0.04 ? (p - 0.02) / 0.02 : p < 0.667 ? 1 : p < 0.69 ? 1 - (p - 0.667) / 0.023 : 0;
      return { x: pt.x, y: pt.y, o };
    };
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const frame = (p: number) => {
      const head = at(p);
      place(head.x, head.y, orb);
      orb.setAttribute('opacity', String(head.o));
      dotRefs.current.forEach((d, k) => {
        if (!d) return;
        const t = at(Math.max(0.02, p - (k + 1) * 0.011));
        d.setAttribute('cx', t.x.toFixed(2));
        d.setAttribute('cy', t.y.toFixed(2));
        d.setAttribute('opacity', String(head.o * (0.5 - k * 0.11)));
      });
    };
    // Reduced motion: still, on the current subject, no travel.
    if (reduce.matches) {
      const pt = legs[2].getPointAtLength(0);
      place(pt.x, pt.y, orb);
      orb.setAttribute('opacity', '1');
      dotRefs.current.forEach((d) => d?.setAttribute('opacity', '0'));
      return;
    }
    const sync = svg.querySelector('.sc-draw.d-be') as SVGElement | null;
    const t0 = performance.now();
    let raf = 0;
    let onScreen = true;
    const loop = () => {
      raf = 0;
      if (!onScreen || document.visibilityState !== 'visible') return;
      const a = sync?.getAnimations?.()[0];
      const ms = a && a.currentTime != null ? Number(a.currentTime) : performance.now() - t0;
      frame((((ms % LOOP_MS) + LOOP_MS) % LOOP_MS) / LOOP_MS);
      raf = requestAnimationFrame(loop);
    };
    const kick = () => {
      svg.classList.toggle('is-paused', !(onScreen && document.visibilityState === 'visible'));
      if (!raf && onScreen && document.visibilityState === 'visible') raf = requestAnimationFrame(loop);
    };
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      kick();
    });
    io.observe(svg);
    document.addEventListener('visibilitychange', kick);
    kick();
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', kick);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <SkyBackdrop className="sc-sub">
      <svg ref={svgRef} viewBox="0 0 380 132" className="sc-svg">
        <defs>
          <linearGradient id="sc-sub-ok" gradientUnits="userSpaceOnUse" x1="20" y1="0" x2="300" y2="0">
            <stop offset="0" stopColor="#12B76A" />
            <stop offset="1" stopColor="#0E9384" />
          </linearGradient>
          <radialGradient id="sc-sub-gold">
            <stop offset="0" stopColor="#F5B73B" stopOpacity=".55" />
            <stop offset="1" stopColor="#F5B73B" stopOpacity="0" />
          </radialGradient>
          <filter id="sc-sub-blur" x="-20%" y="-60%" width="140%" height="220%">
            <feGaussianBlur stdDeviation="2.2" />
          </filter>
          <filter id="sc-sub-orb" x="-200%" y="-200%" width="500%" height="500%">
            <feGaussianBlur stdDeviation="2.4" />
          </filter>
        </defs>

        {/* background sparkles: slow drift, twinkle at their own pace */}
        <g className="sc-sparks">
          {SPARKS.map((k, i) => (
            <path
              key={i}
              className="sc-spark"
              d={`M${k.x} ${k.y - 3 * k.s}L${k.x + 0.9 * k.s} ${k.y - 0.9 * k.s}L${k.x + 3 * k.s} ${k.y}L${k.x + 0.9 * k.s} ${k.y + 0.9 * k.s}L${k.x} ${k.y + 3 * k.s}L${k.x - 0.9 * k.s} ${k.y + 0.9 * k.s}L${k.x - 3 * k.s} ${k.y}L${k.x - 0.9 * k.s} ${k.y - 0.9 * k.s}Z`}
              style={{ animationDelay: `${k.d}s, ${-k.d * 3}s` }}
            />
          ))}
        </g>

        <g fill="none" strokeLinecap="round">
          {/* locked connections: dashed, quiet, a very slow flow */}
          <g className="sc-locked">
            {Object.entries(EDGES).map(([k, d]) => (
              <path key={k} d={d} stroke="#C7CDD9" strokeWidth="1.6" strokeDasharray="2 4" />
            ))}
          </g>
          {/* completed connections: green to teal with a soft glow and a light moving along them */}
          <g className="sc-done">
            <path d={EDGES.ab} stroke="url(#sc-sub-ok)" strokeWidth="5" opacity=".28" filter="url(#sc-sub-blur)" />
            <path d={EDGES.de} stroke="url(#sc-sub-ok)" strokeWidth="5" opacity=".28" filter="url(#sc-sub-blur)" />
            <path d={EDGES.ab} stroke="url(#sc-sub-ok)" strokeWidth="2" />
            <path d={EDGES.de} stroke="url(#sc-sub-ok)" strokeWidth="2" />
            <path className="sc-shimmer" d={EDGES.ab} stroke="#fff" strokeWidth="1.2" />
            <path className="sc-shimmer s2" d={EDGES.de} stroke="#fff" strokeWidth="1.2" />
          </g>
          <path className="sc-draw d-be" d={EDGES.be} stroke="url(#sc-sub-ok)" strokeWidth="2" pathLength={1} />
          <g className="sc-unlock u-b">
            <path className="sc-shimmer s3" d={EDGES.be} stroke="#fff" strokeWidth="1.2" />
          </g>
          <path className="sc-draw d-ecap" d={EDGES.ecap} stroke="#E0A422" strokeWidth="2" pathLength={1} />
        </g>

        {/* the legs the marker follows; they carry no paint */}
        <g visibility="hidden" fill="none" stroke="none">
          {LEGS.map((d, i) => (
            <path key={i} ref={(el) => (legRefs.current[i] = el)} d={d} />
          ))}
        </g>

        {/* the marker lives in this SVG, under the nodes, as if passing through them */}
        <g>
          {Array.from({ length: TRAIL }, (_, k) => (
            <circle key={k} ref={(el) => (dotRefs.current[k] = el)} r={3.2 - k * 0.6} fill="#2448D8" opacity="0" />
          ))}
          <g ref={orbRef} opacity="0">
            <circle r="10" fill="none" stroke="#2448D8" strokeWidth="1" className="sc-halo-a" />
            <circle r="10" fill="none" stroke="#2448D8" strokeWidth="1" className="sc-halo-b" />
            <circle r="6" fill="#2448D8" opacity=".5" filter="url(#sc-sub-orb)" />
            <circle r="3.6" fill="#2448D8" />
            <circle r="1.4" cx="-.9" cy="-.9" fill="#fff" opacity=".85" />
          </g>
        </g>

        {NODES.map((n) => (
          <SubjectNode key={n.id} n={n} />
        ))}

        {/* arrival rings where the marker reaches a subject */}
        <circle className="sc-pop p-b" cx={B.x + NW / 2} cy={B.y + NH / 2} r="13" fill="none" stroke="#12B76A" strokeWidth="1.6" />
        <circle className="sc-pop p-e" cx={E.x + NW / 2} cy={E.y + NH / 2} r="13" fill="none" stroke="#12B76A" strokeWidth="1.6" />

        <g className="sc-float">
          <circle cx={CAP.x} cy={CAP.y} r="30" fill="url(#sc-sub-gold)" className="sc-capglow" />
          <g className="sc-cap" style={{ transformOrigin: `${CAP.x}px ${CAP.y}px` }}>
            <circle cx={CAP.x} cy={CAP.y} r="20" className="sc-cap-ring" />
            <path d={`M${CAP.x - 13} ${CAP.y - 2}L${CAP.x} ${CAP.y - 8}L${CAP.x + 13} ${CAP.y - 2}L${CAP.x} ${CAP.y + 4}Z`} fill="#1D2939" />
            <path d={`M${CAP.x - 7} ${CAP.y + 1.5}v5c0 2.5 14 2.5 14 0v-5L${CAP.x} ${CAP.y + 4}Z`} fill="#344054" />
            <path d={`M${CAP.x + 9} ${CAP.y - 0.5}v8`} stroke="#E0A422" strokeWidth="1.4" />
            <circle cx={CAP.x + 9} cy={CAP.y + 8.5} r="1.6" fill="#E0A422" />
          </g>
          <g className="sc-burst" style={{ transformOrigin: `${CAP.x}px ${CAP.y}px` }}>
            {Array.from({ length: 8 }, (_, i) => {
              const a = (i / 8) * Math.PI * 2;
              return (
                <line
                  key={i}
                  x1={CAP.x + Math.cos(a) * 25}
                  y1={CAP.y + Math.sin(a) * 25}
                  x2={CAP.x + Math.cos(a) * 31}
                  y2={CAP.y + Math.sin(a) * 31}
                  stroke={i % 2 ? '#F79009' : '#2448D8'}
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              );
            })}
          </g>
        </g>
      </svg>
    </SkyBackdrop>
  );
}
