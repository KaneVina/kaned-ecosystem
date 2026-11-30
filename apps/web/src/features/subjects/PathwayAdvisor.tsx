import { useMemo, useState } from 'react';
import { AlertTriangle, BadgeCheck, Briefcase, CalendarClock, Clock3, Flame, Gauge, GraduationCap, Info, RotateCcw, Route, Sparkles } from 'lucide-react';
import { bestPathway, onCampusTermFor, parseStudentId, termAt, termCode, termIndex, type CurriculumSubjectDto, type Pace, type PathItem, type PlannerGrade } from '@kaned/shared';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/cn';
import { useAuth } from '@/providers/AuthProvider';

/*
 * "Tư vấn lộ trình tốt nghiệp": the subjects still owed, laid out term by
 * term (Block 10 and Block 3) to finish by the cohort's on-campus term.
 */

const DIFF = ['', 'Dễ', 'Vừa', 'Khá khó', 'Khó', 'Rất khó'];

export function PathwayAdvisor({
  open,
  onClose,
  subjects,
  grades,
  takenAs,
  passMark,
}: {
  open: boolean;
  onClose: () => void;
  subjects: CurriculumSubjectDto[];
  grades: PlannerGrade[];
  takenAs: (id: string) => string | null | undefined;
  passMark: number;
}) {
  const { user } = useAuth();
  const id = parseStudentId(user?.studentCode, user?.university?.code);
  const now = termAt();
  const nowIdx = termIndex(now)!;
  const anyInProgress = grades.some((g) => g.inProgress);
  const [cohort, setCohort] = useState<number>(id?.cohort ?? 19);
  const [start, setStart] = useState<string>(anyInProgress ? now : termCode(nowIdx + 1));
  const [pace, setPace] = useState<Pace>('balanced');
  const deadline = onCampusTermFor(cohort);

  const plan = useMemo(() => {
    if (!open || !subjects.length) return null;
    try {
      return bestPathway(
        {
          subjects: subjects.map((s) => ({
            id: s.id,
            code: s.code,
            name: s.name,
            nameVi: s.nameVi,
            credits: s.credits,
            termNo: s.termNo,
            isRequired: s.isRequired,
            choiceGroup: s.choiceGroup,
            requirements: s.requirements,
            difficulty: s.difficulty,
            coursera: s.coursera,
            block3Rare: s.block3Rare,
            alternatives: s.alternatives,
          })),
          grades: grades.map((g) => ({ ...g, takenAs: takenAs(g.subjectId) })),
          startTerm: start,
          currentTerm: now,
          deadlineTerm: deadline,
          passMark,
        },
        pace,
      );
    } catch {
      return null;
    }
  }, [open, subjects, grades, takenAs, start, now, deadline, passMark, pace]);

  const starts = Array.from({ length: 9 }, (_, i) => termCode(nowIdx - 2 + i));
  const cohorts = Array.from({ length: 10 }, (_, i) => 16 + i);

  return (
    <Modal open={open} onClose={onClose} size="xl" title="Tư vấn lộ trình tốt nghiệp" className="pw-modal">
      <div className="pw">
        <div className="pw-controls">
          <label>
            <span>Khoá</span>
            <select className="select select-sm" value={cohort} onChange={(e) => setCohort(Number(e.target.value))}>
              {cohorts.map((k) => (
                <option key={k} value={k}>
                  K{k} · học tại trường {onCampusTermFor(k)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Bắt đầu xếp từ kỳ</span>
            <select className="select select-sm" value={start} onChange={(e) => setStart(e.target.value)}>
              {starts.map((t) => (
                <option key={t} value={t}>
                  {t}
                  {t === now ? ' (kỳ này)' : ''}
                </option>
              ))}
            </select>
          </label>
          <div className="seg pw-pace" role="radiogroup" aria-label="Nhịp học">
            <button type="button" role="radio" aria-checked={pace === 'balanced'} onClick={() => setPace('balanced')}>
              <Gauge className="ic ic-sm" />
              Cân bằng
            </button>
            <button type="button" role="radio" aria-checked={pace === 'fast'} onClick={() => setPace('fast')}>
              <Flame className="ic ic-sm" />
              Nhanh nhất
            </button>
          </div>
        </div>
        {id?.cohort && id.cohort !== cohort && <p className="pw-hint">Mã số sinh viên {id.code} thuộc K{id.cohort}; bạn đang xem thử K{cohort}.</p>}

        {!plan ? (
          <p className="pw-hint">Chưa có chương trình đào tạo để xếp lộ trình.</p>
        ) : (
          <>
            <section className={cn('pw-sum', plan.onTime ? (plan.slack && plan.slack > 0 ? 'is-ok' : 'is-tight') : 'is-late')}>
              <div className="pw-sum-main">
                {plan.onTime ? <GraduationCap className="ic" /> : <AlertTriangle className="ic" />}
                <div>
                  <b>
                    {plan.owed === 0
                      ? 'Bạn đã hoàn thành chương trình'
                      : plan.finishTerm
                        ? `Hoàn thành dự kiến ${plan.finishTerm}`
                        : 'Chưa xếp hết được các môn'}
                  </b>
                  <span>
                    Hạn chót {plan.deadlineTerm} (kỳ học tại trường K{cohort}).{' '}
                    {plan.slack === null ? '' : plan.slack > 0 ? `Dư ${plan.slack} kỳ dự phòng.` : plan.slack === 0 ? 'Vừa kịp, không còn kỳ dự phòng.' : `Trễ ${-plan.slack} kỳ — có nguy cơ buộc thôi học.`}
                  </span>
                </div>
              </div>
              <dl>
                <div>
                  <dt>Còn nợ</dt>
                  <dd>
                    {plan.owed} môn · {plan.owedCredits} TC
                  </dd>
                </div>
                <div>
                  <dt>Số kỳ</dt>
                  <dd>{plan.terms.length}</dd>
                </div>
                <div>
                  <dt>Nhịp</dt>
                  <dd>{plan.pace === 'fast' ? 'Tối đa mỗi kỳ' : `~${plan.load} môn/kỳ`}</dd>
                </div>
              </dl>
            </section>

            {(plan.warnings.length > 0 || plan.stuck.length > 0) && (
              <ul className="pw-warn">
                {plan.warnings.map((w) => (
                  <li key={w}>
                    <AlertTriangle className="ic ic-xs" />
                    {w}
                  </li>
                ))}
                {plan.stuck.map((s) => (
                  <li key={s.code}>
                    <AlertTriangle className="ic ic-xs" />
                    <b>{s.code}</b> {s.name}: {s.reason}
                  </li>
                ))}
              </ul>
            )}

            <ol className="pw-terms">
              {plan.terms.map((t) => {
                const late = termIndex(t.term)! > termIndex(plan.deadlineTerm)!;
                return (
                  <li key={t.term} className={cn('pw-term', late && 'is-late', t.term === plan.deadlineTerm && 'is-deadline')}>
                    <header>
                      <b>{t.term}</b>
                      <span>Kỳ thứ {t.n} của lộ trình</span>
                      {t.term === plan.deadlineTerm && <span className="pw-flag">Hạn chót</span>}
                      <span className="pw-cr">{t.credits} TC</span>
                    </header>
                    <div className="pw-blocks">
                      <Block title="Block 10" hint="10 tuần" items={t.block10} />
                      <Block title="Block 3" hint="3 tuần" items={t.block3} empty="Không xếp môn" />
                    </div>
                    {t.notes.length > 0 && (
                      <ul className="pw-notes">
                        {t.notes.map((n) => (
                          <li key={n}>
                            <Info className="ic ic-xs" />
                            {n}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ol>

            <details className="pw-rules">
              <summary>Lộ trình được xếp thế nào?</summary>
              <ul>
                <li>Mỗi năm 3 kỳ SP → SU → FA; mỗi kỳ có Block 10 (1–7 môn) rồi Block 3 (1–3 môn).</li>
                <li>Không xếp vào Block 3 môn “ít hoặc không có lớp block 3” và môn Coursera; Block 3 có thể học sớm môn kỳ sau nếu đã qua môn tiên quyết.</li>
                <li>Coursera học lần đầu ở Block 10; trượt thì chỉ thi lại cuối Block 10 (được thêm môn thứ 8).</li>
                <li>Môn khó (mức 4–5) ưu tiên Block 10 để còn Block 3 học lại; nhịp cân bằng tối đa 2 môn khó/kỳ.</li>
                <li>OJT khi các môn kỳ 1–5 nợ tối đa 2 môn (trong đó tối đa 1 môn đã trượt); kỳ OJT chiếm Block 10, Block 3 vẫn học được.</li>
                <li>Môn có môn thay thế chỉ học một trong hai; ưu tiên môn chặn nhiều môn phía sau và môn đang nợ.</li>
                <li>Nhịp cân bằng chọn số môn/kỳ ít nhất mà vẫn còn 1 kỳ dự phòng trước hạn chót.</li>
                {plan.assumptions.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </details>
          </>
        )}
      </div>
    </Modal>
  );
}

function Block({ title, hint, items, empty = 'Không có môn' }: { title: string; hint: string; items: PathItem[]; empty?: string }) {
  return (
    <div className="pw-block">
      <h4>
        {title} <small>{hint}</small>
        <span>{items.length} môn</span>
      </h4>
      {items.length ? (
        <ul>
          {items.map((x) => (
            <li key={x.code} className={cn('pw-item', `is-${x.kind}`)}>
              <div className="pw-item-top">
                <b>{x.code}</b>
                <span className="pw-name">{x.name}</span>
                <span className="pw-tc">{x.credits} TC</span>
              </div>
              <div className="pw-badges">
                {x.kind === 'retake' && (
                  <span className="pw-b is-red">
                    <RotateCcw className="ic ic-xs" />
                    Học lại
                  </span>
                )}
                {x.kind === 'coursera_exam' && <span className="pw-b is-amber">Thi lại Coursera</span>}
                {x.kind === 'in_progress' && (
                  <span className="pw-b">
                    <Clock3 className="ic ic-xs" />
                    Đang học
                  </span>
                )}
                {x.kind === 'ojt' && (
                  <span className="pw-b is-blue">
                    <Briefcase className="ic ic-xs" />
                    OJT
                  </span>
                )}
                {(x.difficulty ?? 0) >= 4 && <span className="pw-b is-red">{DIFF[x.difficulty!]}</span>}
                {x.coursera && x.kind !== 'coursera_exam' && (
                  <span className="pw-b is-blue">
                    <BadgeCheck className="ic ic-xs" />
                    Coursera
                  </span>
                )}
                {x.block3Rare && (
                  <span className="pw-b">
                    <CalendarClock className="ic ic-xs" />
                    Ít/không có lớp B3
                  </span>
                )}
                {x.alternatives.length > 0 && <span className="pw-b">hoặc {x.alternatives.join(', ')}</span>}
              </div>
              {x.why.length > 0 && <p className="pw-why">{x.why.join(' · ')}</p>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="pw-empty">{empty}</p>
      )}
    </div>
  );
}

/** The button on the subjects page that opens the advisor. */
export function PathwayButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="btn btn-primary btn-sm pw-open" onClick={onClick}>
      <Sparkles className="ic ic-sm" />
      Tư vấn lộ trình tốt nghiệp
      <Route className="ic ic-sm" />
    </button>
  );
}
