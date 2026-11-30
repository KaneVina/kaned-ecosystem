import { useState } from 'react';
import { ArrowDownToLine, Check, Flag, RotateCcw, Target, X } from 'lucide-react';
import {
  assessmentGroups,
  isAssessmentPart,
  ASSESSMENT_TYPE_LABELS,
  assessmentKey,
  describeCompletion,
  evaluateAssessment,
  type AssessmentItem,
  type PassCriteriaValues,
} from '@kaned/shared';
import { categoryColor, WeightBar } from '@/components/documents/WeightBar';
import { cn } from '@/lib/cn';
import { NumBox } from './PassCriteriaPanel';

const fmt = (v: number) => (Number.isInteger(v) ? String(v) : (Math.round(v * 100) / 100).toString());

/**
 * The subject's assessment table, made usable: a bar of weights, one card per
 * category with a box per part, the running total, and what is still needed
 * on the categories left (usually the final exam) to pass.
 */
export function AssessmentPanel({
  scheme,
  values,
  onChange,
  passMark,
  score,
  onUseTotal,
  bonus = 0,
}: {
  /** Points added to the total, e.g. +1 for a Coursera certificate. */
  bonus?: number;
  scheme: AssessmentItem[];
  values: PassCriteriaValues;
  onChange: (next: PassCriteriaValues) => void;
  passMark: number;
  /** The subject's own score box, to offer filling it with the computed total. */
  score: number | null;
  onUseTotal: (total: number) => void;
}) {
  const [target, setTarget] = useState<number>(score ?? passMark);
  const r = evaluateAssessment(scheme, values, passMark, { target, bonus });
  const total = r.total !== null ? Math.min(10, Math.round((r.total + bonus) * 100) / 100) : null;
  const set = (key: string, v: number | undefined) => {
    const next = { ...values };
    if (v === undefined) delete next[key];
    else next[key] = v;
    onChange(next);
  };
  const filled = new Set(r.lines.filter((l) => l.avg !== null).map((l) => l.item.id));
  const failed = r.lines.filter((l) => l.state === 'bad');
  const retake = r.lines.filter((l) => l.state === 'retake');
  const groups = assessmentGroups(scheme ?? []);
  const needValue = r.need ? Math.max(r.need.average, r.need.floor) : null;
  let ongoing = 0;

  return (
    <div className="asm">
      <div className="asm-bar">
        <WeightBar items={(scheme ?? []).filter((i) => !isAssessmentPart(i, groups))} filled={filled} />
        <span className="asm-entered">
          Đã nhập <b>{r.weightEntered}%</b> / {r.weightTotal}%
        </span>
      </div>

      <ol className="asm-list">
        {r.lines.map((l) => {
          const it = l.item;
          const color = categoryColor(it, it.type === 'final' ? 0 : ongoing++);
          const rule = describeCompletion(it);
          const kids = groups.get(it.id);
          const parent = isAssessmentPart(it, groups) ? scheme?.find((x) => x.id === it.group) : undefined;
          const showNeed = l.avg === null && needValue !== null && r.need?.names.includes(it.name);
          return (
            <li key={it.id} className={cn('asm-item', `is-${l.state}`, it.type === 'final' && 'is-final')} style={{ ['--c' as string]: color }}>
              <div className="asm-head">
                <span className="asm-swatch" aria-hidden />
                <span className="asm-name">
                  <b>{it.name}</b>
                  <span className="asm-meta">
                    {ASSESSMENT_TYPE_LABELS[it.type]}
                    {it.parts > 1 && ` · ${it.parts} phần`}
                    {rule && (
                      <span className={cn('asm-rule', l.state === 'bad' && 'bad', l.state === 'ok' && 'ok')} title="Điều kiện hoàn thành">
                        {l.state === 'ok' ? <Check className="ic ic-xs" /> : l.state === 'bad' ? <X className="ic ic-xs" /> : null}
                        Đạt {rule}
                      </span>
                    )}
                    {it.retake && (
                      <span className="pc-badge" title="Được thi lại lần 2 — điểm lần 2 thay cho lần 1">
<RotateCcw className="ic ic-xs" />
Được thi 2 lần
</span>
                    )}
                  </span>
                  {it.extras && it.extras.length > 0 && (
                    <span className="asm-extras" title="Làm cùng bài thi, không tính điểm riêng">
                      Kèm theo
                      {it.extras.map((x) => (
                        <b key={x}>{x}</b>
                      ))}
                    </span>
                  )}
                </span>
                <span className="asm-weight">{parent ? <small>trong {parent.name}</small> : `${fmt(it.weight)}%`}</span>
              </div>
              <div className="asm-scores">
                <span className="asm-boxes">
                  {kids && <span className="asm-wait">TB cộng của {kids.map((k) => k.name).join(' và ')}</span>}
                  {!kids && Array.from({ length: it.parts }, (_, p) => {
                    const key = assessmentKey(it.id, p);
                    return (
                      <span key={p} className="asm-part">
                        <NumBox value={l.firsts[p]} label={`${it.name}${it.parts > 1 ? ` phần ${p + 1}` : ''}`} caption={it.parts > 1 ? `${p + 1}` : l.openRetake[p] || l.seconds[p] !== null ? 'Lần 1' : undefined} width={50} onChange={(v) => set(key, v)} />
                        {(l.openRetake[p] || l.seconds[p] !== null) && (
                          <NumBox value={l.seconds[p]} label={`${it.name} lần 2`} caption="Lần 2" tone="retake" width={50} onChange={(v) => set(`${key}#2`, v)} />
                        )}
                      </span>
                    );
                  })}
                </span>
                <span className="asm-out">
                  {l.avg !== null ? (
                    <>
                      {(it.parts > 1 || kids || parent) && (
                        <span className="asm-avg">
                          TB <b>{fmt(l.avg)}</b>
                        </span>
                      )}
                      {!parent && <span className="asm-contrib">+{fmt(Math.round((l.contribution ?? 0) * 100) / 100)} điểm</span>}
                    </>
                  ) : showNeed ? (
                    <span className={cn('asm-need', !r.need!.possible && 'bad')}>
                      <Target className="ic ic-xs" />
                      {r.need!.possible ? `cần ≥ ${fmt(needValue!)}` : 'không đủ để qua'}
                    </span>
                  ) : (
                    <span className="asm-wait">chưa có điểm</span>
                  )}
                </span>
              </div>
              {l.state === 'bad' && <p className="pc-note is-bad">{it.name} được {fmt(l.avg!)} — chưa đạt điều kiện {rule}, trượt môn dù điểm tổng đủ.</p>}
              {l.state === 'retake' && <p className="pc-note is-retake">{it.name} lần 1 chưa đạt {rule} — nhập điểm thi lại lần 2 khi có kết quả.</p>}
            </li>
          );
        })}
      </ol>

      <div className="asm-target">
        <label htmlFor="asm-target">
          <Target className="ic ic-xs" />
          Muốn đạt điểm tổng
        </label>
        <NumBox value={target} label="Điểm tổng mục tiêu" width={58} onChange={(v) => setTarget(v ?? passMark)} />
        <span>Để trống cột nào, Kaned tính cột đó cần bao nhiêu để đạt mục tiêu.{bonus ? ` Đã tính +${bonus} điểm Coursera.` : ''}</span>
      </div>

      <div className={cn('asm-sum', total === null ? 'is-open' : retake.length && !failed.length ? 'is-wait' : total >= passMark && r.completionOk ? 'is-pass' : 'is-fail')}>
        <div className="asm-sum-score">
          <span>{total !== null ? 'Điểm tổng' : 'Tạm tính'}</span>
          <b>{fmt(total ?? r.partial)}</b>
          <small>/ 10{bonus && total !== null ? ` (gồm +${bonus})` : ''}</small>
        </div>
        <div className="asm-sum-text">
          {total !== null ? (
            failed.length ? (
              <p>
                <X className="ic ic-xs" /> <span>Chưa qua: {failed.map((f) => f.item.name).join(', ')} không đạt điều kiện hoàn thành.</span>
              </p>
            ) : retake.length ? (
              <p>
                <RotateCcw className="ic ic-xs" /> <span>Chờ thi lại lần 2: {retake.map((f) => f.item.name).join(', ')}.</span>
              </p>
            ) : total >= passMark ? (
              <p>
                <Check className="ic ic-xs" /> <span>Đủ điểm qua môn (≥ {fmt(passMark)}).</span>
              </p>
            ) : (
              <p>
                <X className="ic ic-xs" /> <span>Điểm tổng dưới {fmt(passMark)} — chưa qua môn.</span>
              </p>
            )
          ) : r.need ? (
            r.need.possible ? (
              <p>
                <Flag className="ic ic-xs" /> <span>Để đạt {fmt(target)}, {r.need.names.join(', ')} cần trung bình <b>≥ {fmt(needValue!)}</b>
                {r.need.floor > r.need.average ? ` (điều kiện hoàn thành ≥ ${fmt(r.need.floor)})` : ''}.</span>
              </p>
            ) : (
              <p>
                <X className="ic ic-xs" /> <span>Dù {r.need.names.join(', ')} được 10 cũng không đủ {fmt(target)}.</span>
              </p>
            )
          ) : (
            <p>Nhập điểm từng cột để Kaned tính điểm tổng.</p>
          )}
        </div>
        {total !== null && score !== total && !retake.length && (
          <button type="button" className="btn btn-primary btn-sm asm-use" onClick={() => onUseTotal(total)}>
            <ArrowDownToLine className="ic ic-sm" />
            Dùng {fmt(total)} làm điểm môn
          </button>
        )}
      </div>
    </div>
  );
}
