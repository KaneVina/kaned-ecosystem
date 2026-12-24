import { GRADE_SCALE, gradeBandFor } from '@kaned/shared';
import { partMeaning } from './assessmentText';

export interface Part {
  name: string;
  weight: number;
  final?: boolean;
  /** What this part must reach by itself, e.g. "≥ 4". */
  rule?: string | null;
}

/** How the score is made up: one block per part, as wide as its weight. The biggest things to study for are the widest. */
export function PartsStrip({ parts }: { parts: Part[] }) {
  const most = Math.max(1, ...parts.map((p) => p.weight));
  return (
    <ul className="ps">
      {parts.map((p, i) => (
        <li key={p.name + i} style={{ flexGrow: p.weight, ['--shade' as string]: p.final ? 1 : 0.36 + ((i % 3) * 0.17) }} title={`${p.name}: ${p.weight}% điểm tổng`}>
          <span className="ps-w" style={{ ['--w' as string]: `${(p.weight / most) * 100}%` }}>
            {p.weight}%
          </span>
          <span className="ps-n">
            <b>{p.name}</b>
            {partMeaning(p.name) && <span>{partMeaning(p.name)}</span>}
            <span>tối đa {String(Math.round(p.weight) / 10).replace('.', ',')} điểm</span>
            {p.rule && <small>phải đạt {p.rule}</small>}
          </span>
        </li>
      ))}
    </ul>
  );
}

const BANDS = [...GRADE_SCALE].reverse();

/** 0 to 10 with every letter grade in its place, and where this score falls. */
export function GradeRuler({ score, passMark }: { score: number | null; passMark: number }) {
  const here = score === null ? null : gradeBandFor(score);
  const next = score === null ? null : BANDS.find((b) => b.min > score);
  return (
    <div className="gr">
      <div className="gr-line" aria-hidden>
        {BANDS.map((b, i) => {
          const to = BANDS[i + 1]?.min ?? 10;
          return (
            <span key={b.letter} style={{ flexGrow: to - b.min }} className={[b.letter === here?.letter ? 'is-here' : '', b.min < passMark ? 'is-under' : ''].join(' ')}>
              {b.letter}
            </span>
          );
        })}
        {score !== null && <i style={{ left: `${Math.min(10, Math.max(0, score)) * 10}%` }} />}
      </div>
      <p className="gr-note">
        {score === null ? (
          <>Từ {passMark.toFixed(1)} là đạt điểm tổng.</>
        ) : score < passMark ? (
          <>
            Còn thiếu <b>{(passMark - score).toFixed(1)}</b> điểm để đạt {passMark.toFixed(1)}.
          </>
        ) : next ? (
          <>
            Thêm <b>{(next.min - score).toFixed(1)}</b> điểm nữa là lên {next.letter}.
          </>
        ) : (
          <>Mức cao nhất.</>
        )}
      </p>
    </div>
  );
}
