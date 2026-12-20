import { useMemo, memo } from 'react';
import { WAVE_SPLINE, wave, waveValues, type Pt } from './silk';

/**
 * Veils of heavenly mist: long silk-like bands of jade, gold, cream and ochre with fine gold edges and a light
 * streak inside, sweeping in waves (after the reference painting). Each band morphs slowly through three
 * shapes, so the mist flows rather than slides. Used in front of the terrace and as layered strata in the sky.
 */

type Tone = 'jade' | 'gold' | 'cream' | 'ochre' | 'teal';

const TONES: Record<Tone, [string, string, string]> = {
  jade: ['#B4E6D4', '#5DBBA6', '#2E8C87'],
  teal: ['#8FD3C4', '#3A9C93', '#1F6E70'],
  gold: ['#FFF2C6', '#F2C862', '#D79B32'],
  cream: ['#FFFDF3', '#FBF0D2', '#EBD7A6'],
  ochre: ['#F8CE7A', '#E8A043', '#C9772A'],
};

export interface Veil {
  tone: Tone;
  pts: Pt[];
  ws: number[];
  amp: number;
  dur: number;
  opacity?: number;
}

/** Front veils, in the temple's drawing units: rising at both sides, dipping low in the middle. */
export const FRONT_VEILS: Veil[] = [
  { tone: 'cream', pts: [[-280, 760], [-120, 724], [60, 760], [260, 830], [460, 872], [640, 880]], ws: [8, 46, 64, 52, 30, 4], amp: 12, dur: 16 },
  { tone: 'jade', pts: [[-290, 700], [-170, 676], [-20, 712], [150, 790], [330, 846], [520, 870]], ws: [6, 50, 70, 54, 26, 3], amp: 14, dur: 18 },
  { tone: 'gold', pts: [[-280, 800], [-100, 770], [90, 800], [280, 848], [480, 872]], ws: [4, 18, 26, 16, 2], amp: 10, dur: 13 },
  { tone: 'cream', pts: [[1480, 740], [1320, 712], [1140, 752], [940, 826], [740, 874], [560, 882]], ws: [8, 44, 62, 50, 28, 4], amp: 12, dur: 17 },
  { tone: 'teal', pts: [[1490, 690], [1370, 668], [1220, 706], [1050, 786], [870, 846], [680, 872]], ws: [6, 48, 68, 52, 24, 3], amp: 14, dur: 19 },
  { tone: 'ochre', pts: [[1480, 786], [1300, 766], [1110, 798], [920, 850], [720, 878]], ws: [4, 24, 34, 20, 2], amp: 12, dur: 14 },
  { tone: 'gold', pts: [[1470, 820], [1290, 806], [1090, 836], [880, 872]], ws: [3, 14, 18, 2], amp: 8, dur: 12 },
  { tone: 'gold', pts: [[260, 900], [440, 866], [600, 858], [760, 866], [940, 900]], ws: [2, 12, 16, 12, 2], amp: 8, dur: 15 },
];

/** Sky strata, in a 1440 × 600 box: mist lying across the feet of the mountains, fainter behind, fuller in front. */
export const SKY_VEILS: Veil[] = [
  { tone: 'teal', pts: [[-160, 470], [140, 400], [420, 452], [720, 392], [1020, 446], [1300, 396], [1600, 440]], ws: [6, 46, 64, 50, 60, 48, 6], amp: 18, dur: 26, opacity: 0.35 },
  { tone: 'cream', pts: [[-160, 520], [220, 470], [600, 516], [960, 466], [1320, 510], [1600, 480]], ws: [8, 64, 86, 72, 80, 8], amp: 18, dur: 22, opacity: 0.55 },
  { tone: 'gold', pts: [[-140, 560], [300, 538], [720, 566], [1120, 532], [1600, 560]], ws: [4, 26, 36, 30, 4], amp: 14, dur: 18, opacity: 0.5 },
];

/** Gradients for the tones (one set per SVG, by id prefix). */
function MistDefsView({ id }: { id: string }) {
  return (
    <>
      {(Object.keys(TONES) as Tone[]).map((t) => {
        const [a, b, c] = TONES[t];
        return (
          <linearGradient key={t} id={`${id}-${t}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={a} stopOpacity=".2" />
            <stop offset=".18" stopColor={a} />
            <stop offset=".55" stopColor={b} />
            <stop offset=".86" stopColor={c} />
            <stop offset="1" stopColor={c} stopOpacity=".15" />
          </linearGradient>
        );
      })}
      {/* soft edges: the veils are blurred a little so they read as mist, not ribbons */}
      <filter id={`${id}-soft`} x="-5%" y="-60%" width="110%" height="220%">
        <feGaussianBlur stdDeviation="5" />
      </filter>
      <linearGradient id={`${id}-edge`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#FFF0C2" stopOpacity="0" />
        <stop offset=".2" stopColor="#F2C862" />
        <stop offset=".8" stopColor="#E7B44A" />
        <stop offset="1" stopColor="#FFF0C2" stopOpacity="0" />
      </linearGradient>
    </>
  );
}

/** A set of veils. `still` keeps them in their first shape (reduced motion). */
function MistVeilsView({ id, veils, still, className }: { id: string; veils: Veil[]; still: boolean; className?: string }) {
  const shapes = useMemo(
    () =>
      veils.map((v) => ({
        body: wave(v.pts, v.ws, v.amp, 0.18),
        streak: wave(
          v.pts.map(([x, y]): Pt => [x, y - 2]),
          v.ws.map((w) => w * 0.16),
          v.amp,
          0.18,
        ),
      })),
    [veils],
  );
  return (
    <g className={className}>
      {veils.map((v, i) => {
        const s = shapes[i]!;
        const anim = (d: [string, string, string]) =>
          still ? null : <animate attributeName="d" values={waveValues(d)} dur={`${v.dur}s`} begin={`${-i * 2.3}s`} repeatCount="indefinite" calcMode="spline" keySplines={WAVE_SPLINE} />;
        return (
          // No SVG blur here: re-blurring every morphing veil on each frame was the heaviest cost of the page. The
          // gradient already fades the veil's ends.
          <g key={i} opacity={(v.opacity ?? 1) * 0.9}>
            <path d={s.body[0]} fill={`url(#${id}-${v.tone})`} stroke={`url(#${id}-edge)`} strokeWidth="1.2" strokeOpacity=".35">
              {anim(s.body)}
            </path>
            <path d={s.streak[0]} fill="#FFFFFF" opacity=".3">
              {anim(s.streak)}
            </path>
          </g>
        );
      })}
    </g>
  );
}

/** Memoised: the ceremony's phase changes re-render the page, not this drawing. */
export const MistDefs = memo(MistDefsView);

/** Memoised: the ceremony's phase changes re-render the page, not this drawing. */
export const MistVeils = memo(MistVeilsView);
