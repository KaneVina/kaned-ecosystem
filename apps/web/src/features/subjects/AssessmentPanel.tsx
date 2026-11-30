import { useState } from 'react';
import { ArrowDownToLine, Check, Flag, RotateCcw, Target, X } from 'lucide-react';
import {
  assessmentGroups,
  groupPartWeights,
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

  type Line = (typeof r.lines)[number];
  const needFor = (l: Line) =>
    l.avg === null && needValue !== null && r.need?.names.includes(l.item.name) ? (
      <span className={cn('asm-need', !r.need!.possible && 'bad')}>
        <Target className="ic ic-xs" />
        {r.need!.possible ? `cần ≥ ${fmt(needValue!)}` : 'không đủ để qua'}
      </span>
    ) : null;
  const lineHead = (l: Line, showRetake: boolean, part = false) => {
    const it = l.item;
    const rule = describeCompletion(it);
    const kids = groups.get(it.id);
    return (
      <div className="asm-head">
        <span className="asm-swatch" aria-hidden />
        <span className="asm-name">
          <b>{it.name}</b>
          {!kids && <span className="asm-meta">
            {!part && ASSESSMENT_TYPE_LABELS[it.type]}
            {it.parts > 1 && `${part ? '' : ' · '}${it.parts} phần`}
            {rule && (
              <span className={cn('asm-rule', l.state === 'bad' && 'bad', l.state === 'ok' && 'ok')} title="Điều kiện hoàn thành">
                {l.state === 'ok' ? <Check className="ic ic-xs" /> : l.state === 'bad' ? <X className="ic ic-xs" /> : null}
                {kids ? 'TB' : 'Đạt'} {rule}
              </span>
            )}
            {showRetake && it.retake && (
              <span className="pc-badge" title="Được thi lại lần 2 — điểm lần 2 thay cho lần 1">
                <RotateCcw className="ic ic-xs" />
                Được thi 2 lần
              </span>
            )}
          </span>}
          {it.extras && it.extras.length > 0 && (
            <span className="asm-extras" title="Làm cùng bài thi, không tính điểm riêng">
              Kèm theo
              {it.extras.map((x) => (
                <b key={x}>{x}</b>
              ))}
            </span>
          )}
        </span>
        {(!part || it.weight > 0) && <span className={cn('asm-weight', part && 'is-part')} title={part ? 'Tỉ trọng trong điểm tổng' : undefined}>{fmt(it.weight)}%</span>}
      </div>
    );
  };
  /** What a missing part of a group needs: its own rule, the group's rule, and the group's share of the target total. */
  const needForPart = (k: Line): number | null => {
    const parentLine = r.lines.find((x) => x.item.id === k.item.group);
    const kids = parentLine && groups.get(parentLine.item.id);
    if (!parentLine || !kids || k.avg !== null) return null;
    const ks = kids.map((c) => r.lines.find((x) => x.item.id === c.id)!);
    const w = groupPartWeights(kids);
    const W = w.reduce((a, b) => a + b, 0);
    const known = ks.reduce((s2, x, i) => s2 + (x.avg !== null ? x.avg * w[i] : 0), 0);
    const missW = ks.reduce((s2, x, i) => s2 + (x.avg === null ? w[i] : 0), 0);
    const p = parentLine.item;
    let groupTarget = p.completion === 'min' ? (p.min ?? 0) : 0;
    if (needValue !== null && r.need?.names.includes(p.name)) groupTarget = Math.max(groupTarget, needValue);
    const forGroup = missW > 0 ? (groupTarget * W - known) / missW : 0;
    const own = k.item.completion === 'min' ? (k.item.min ?? 0) : k.item.completion === 'positive' ? 0.01 : 0;
    return Math.max(0, Math.round(Math.max(forGroup, own) * 100) / 100);
  };
  const lineScores = (l: Line, part: boolean) => {
    const it = l.item;
    return (
      <div className="asm-scores">
        <span className="asm-boxes">
          {Array.from({ length: it.parts }, (_, p) => {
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
              {it.parts > 1 && (
                <span className="asm-avg">
                  TB <b>{fmt(l.avg)}</b>
                </span>
              )}
              {!part && <span className="asm-contrib">+{fmt(Math.round((l.contribution ?? 0) * 100) / 100)} điểm</span>}
            </>
          ) : (
            (part && needForPart(l) !== null ? (
              <span className={cn('asm-need', needForPart(l)! > 10 && 'bad')}>
                <Target className="ic ic-xs" />
                {needForPart(l)! > 10 ? 'không đủ để qua' : `cần ≥ ${fmt(needForPart(l)!)}`}
              </span>
            ) : null) ??
            needFor(l) ?? <span className="asm-wait">chưa có điểm</span>
          )}
        </span>
      </div>
    );
  };
  const lineNotes = (l: Line) => {
    const it = l.item;
    const rule = describeCompletion(it);
    const kids = groups.get(it.id);
    if (l.state === 'bad') return <p className="pc-note is-bad">{it.name} được {fmt(l.avg!)} — chưa đạt {rule}, trượt môn dù điểm tổng đủ.</p>;
    const firstOk = l.firsts.length > 0 && l.firsts.every((x) => x !== null) && (it.completion !== 'min' || l.firsts.reduce<number>((a, x) => a + (x ?? 0), 0) / it.parts >= (it.min ?? 0)) && (it.completion !== 'positive' || l.firsts.some((x) => (x ?? 0) > 0));
    const parentName = it.group ? scheme?.find((x) => x.id === it.group)?.name : undefined;
    if (l.state === 'retake' && firstOk && !kids)
      return <p className="pc-note is-retake">{it.name} lần 1 đã đạt {rule}, nhưng {parentName ? `TB ${parentName}` : 'điểm tổng'} chưa đủ — được thi lại lần 2 để kéo điểm lên.</p>;
    if (l.state === 'retake')
      return <p className="pc-note is-retake">{kids ? `${it.name} lần 1 chưa đạt ${rule} — được thi lại các bài trên, nhập điểm lần 2 khi có kết quả.` : `${it.name} lần 1 chưa đạt ${rule} — nhập điểm thi lại lần 2 khi có kết quả.`}</p>;
    return null;
  };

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
          if (isAssessmentPart(it, groups)) return null;
          const color = categoryColor(it, it.type === 'final' ? 0 : ongoing++);
          const kids = groups.get(it.id);
          const kidLines = kids ? kids.map((k) => r.lines.find((x) => x.item.id === k.id)!) : [];
          return (
            <li key={it.id} className={cn('asm-item', `is-${l.state}`, it.type === 'final' && 'is-final', kids && 'is-group')} style={{ ['--c' as string]: color }}>
              {lineHead(l, !kids)}
              {kids ? (
                <>
                  <ol className="asm-sub" aria-label={`Các phần của ${it.name}`}>
                    {kidLines.map((k) => (
                      <li key={k.item.id} className={cn('asm-subitem', `is-${k.state}`)}>
                        {lineHead(k, true, true)}
                        {lineScores(k, true)}
                        {lineNotes(k)}
                      </li>
                    ))}
                  </ol>
                  <div className="asm-formula">
                    <span className="asm-formula-x">
                      {it.name} ={' '}
                      {(() => {
                        const w = kids.every((k) => k.weight > 0);
                        const term = (k: Line) => {
                          const v = k.avg !== null ? fmt(k.avg) : k.item.name;
                          return w ? `${v} × ${fmt(k.item.weight)}` : v;
                        };
                        const body = `(${kidLines.map(term).join(' + ')})`;
                        return w ? `${body} / ${fmt(groupPartWeights(kids).reduce((a, b) => a + b, 0))}` : `${body} / ${kids.length}`;
                      })()}
                      {l.avg !== null && (
                        <>
                          {' = '}
                          <b
                            className={cn(
                              'asm-formula-v',
                              l.state === 'ok' && kidLines.every((k) => k.state === 'ok') ? 'is-ok' : l.state === 'retake' || kidLines.some((k) => k.state === 'retake') ? 'is-warn' : 'is-bad',
                            )}
                            title={kidLines.some((k) => k.state !== 'ok') ? 'Có bài thi chưa đạt điều kiện riêng' : undefined}
                          >
                            {fmt(l.avg)}
                          </b>
                        </>
                      )}
                      {describeCompletion(it) && <span className="asm-formula-rule">· điều kiện {it.name} {describeCompletion(it)}</span>}
                    </span>
                    <span className="asm-out">
                      {l.avg !== null ? (
                        <span className="asm-contrib">+{fmt(Math.round((l.contribution ?? 0) * 100) / 100)} điểm</span>
                      ) : (
                        <span className="asm-wait">chờ đủ {kidLines.length} điểm</span>
                      )}
                    </span>
                  </div>
                  {lineNotes(l)}
                </>
              ) : (
                <>
                  {lineScores(l, false)}
                  {lineNotes(l)}
                </>
              )}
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
