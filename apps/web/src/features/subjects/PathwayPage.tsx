import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Award, Briefcase, CalendarX2, Clock3, Columns3, Flame, Gauge, GitBranch, GraduationCap, Hourglass, Info, Lock, PinOff, Plus, RotateCcw, Shuffle, Sparkles, Wand2, type LucideIcon } from 'lucide-react';
import {
  bestPathway,
  evaluatePlan,
  nextNvqsCall,
  nvqsCallsFor,
  nvqsLeaveTerm,
  onCampusTermFor,
  parseStudentId,
  termAt,
  termCode,
  termIndex,
  type BlockName,
  type Pace,
  type PathItem,
  type PathPins,
  type PathTerm,
  type PathwayResult,
  type PlannerGrade,
  type PlannerSubject,
  type Requirement,
  type RequirementCheck,
} from '@kaned/shared';
import { PageHead } from '@/components/ui/Panel';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/Feedback';
import { useCurriculum } from '@/features/catalog/queries';
import { useGradeDraft } from '@/features/grades/queries';
import { useAuth } from '@/providers/AuthProvider';
import { cn } from '@/lib/cn';
import { Picker } from '@/components/ui/Picker';
import { Difficulty } from './Traits';

/*
 * Lộ trình tốt nghiệp: the planner's term-by-term plan as a board the
 * student can rearrange (drag a subject to another term or block; the rest
 * re-flows around it and broken rules turn red), and as a map of terms with
 * prerequisite lines between subjects.
 */

type View = 'board' | 'map';
/** Goals the plan is checked against, like filters: the on-campus deadline, NVQS, or both. */
interface Goals {
  deadline: boolean;
  nvqs: boolean;
}
interface Saved {
  goal?: 'deadline' | 'nvqs';
  goals?: Goals;
  cohort?: number;
  start?: string;
  pace?: Pace;
  pins?: PathPins;
  view?: View;
}
const keyFor = (userId: string, majorId: string) => `kaned:pathway:${userId}:${majorId}`;
/** "SU27" as a season anyone reads: Hè 2027. */
const seasonOf = (term: string) => `${{ SP: 'Xuân', SU: 'Hè', FA: 'Thu' }[term.slice(0, 2)] ?? term.slice(0, 2)} 20${term.slice(2)}`;
const load = (k: string): Saved => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? '{}') as Saved;
  } catch {
    return {};
  }
};

/** What a subject still waits for: the prerequisites not met yet, as codes, and in words for the tooltip. */
interface Wait {
  codes: string[];
  /** Shown in full: each a subject (or "a/b", any of them), then conditions that are not a subject. */
  subjects: string[];
  other: string[];
  why: string;
}
const unmetCodes = (c: RequirementCheck): string[] => (c.ok ? [] : c.children ? c.children.flatMap(unmetCodes) : [c.codes.join('/')]);

/** Every subject locked by its prerequisites today, from the same checks as the Môn học page. */
function waitsOf(subjects: PlannerSubject[], grades: PlannerGrade[], passMark: number): Map<string, Wait> {
  const out = new Map<string, Wait>();
  const reqs = new Map(subjects.map((s) => [s.code, s.requirements ?? []]));
  for (const r of evaluatePlan(subjects, grades, { passMark }).results) {
    if (r.status !== 'blocked') continue;
    const codes: string[] = [];
    const other: string[] = [];
    r.checks.forEach((c, i) => {
      if (c.ok) return;
      const kind = reqs.get(r.code)?.[i]?.kind;
      if (kind === 'maxDebt') other.push('trả bớt môn nợ');
      else if (kind === 'avgScore') other.push('đủ điểm trung bình');
      else codes.push(...unmetCodes(c));
    });
    const all = [...new Set(codes)];
    if (!all.length && !other.length) continue;
    out.set(r.code, {
      codes: all.flatMap((c) => c.split('/')),
      subjects: all,
      other,
      why: r.checks.filter((c) => !c.ok).map((c) => `${c.text} (${c.detail})`).join('\n'),
    });
  }
  return out;
}

export function PathwayPage() {
  const { user } = useAuth();
  const majorId = user?.majorId ?? '';
  const { data: curriculum, isLoading, isError, refetch } = useCurriculum(majorId || undefined);
  const criteriaById = useMemo(() => new Map((curriculum?.subjects ?? []).map((s) => [s.id, s])), [curriculum]);
  const criteriaFor = useCallback((id: string) => criteriaById.get(id), [criteriaById]);
  const grades = useGradeDraft(criteriaFor);
  const subjects = curriculum?.subjects ?? [];
  const passMark = curriculum?.major.passMark ?? 5;

  const id = parseStudentId(user?.studentCode, user?.university?.code);
  const now = termAt();
  const nowIdx = termIndex(now)!;
  const storeKey = keyFor(user?.id ?? 'anon', majorId);
  const saved = useMemo(() => load(storeKey), [storeKey]);
  const anyInProgress = grades.plannerGrades.some((g) => g.inProgress);
  const [cohort, setCohort] = useState<number>(saved.cohort ?? id?.cohort ?? 19);
  const [start, setStart] = useState<string>(saved.start ?? (anyInProgress ? now : termCode(nowIdx + 1)));
  const [pace, setPace] = useState<Pace>(saved.pace ?? 'balanced');
  const [pins, setPins] = useState<PathPins>(saved.pins ?? {});
  const [view, setView] = useState<View>(saved.view ?? 'board');
  const [goals, setGoals] = useState<Goals>(saved.goals ?? { deadline: true, nvqs: saved.goal === 'nvqs' });
  // Like a filter, but one goal always stays on.
  const toggleGoal = (k: keyof Goals) => setGoals((g) => (g[k] && !g[k === 'deadline' ? 'nvqs' : 'deadline'] ? g : { ...g, [k]: !g[k] }));
  useEffect(() => {
    try {
      localStorage.setItem(storeKey, JSON.stringify({ cohort, start, pace, pins, view, goals }));
    } catch {
      /* not remembered */
    }
  }, [storeKey, cohort, start, pace, pins, view, goals]);
  const campus = onCampusTermFor(cohort);
  // NVQS calls come every FA until 27; the goal is the next call from the start (that FA term can
  // still be studied: selected, the student leaves the next SP).
  const calls = nvqsCallsFor(cohort);
  const nvqsNext = nextNvqsCall(cohort, start);
  const nvqs = calls ? { ...calls, next: nvqsNext } : null;
  const byNvqs = goals.nvqs && Boolean(nvqsNext);
  const showDeadline = goals.deadline || !byNvqs;
  const deadline = byNvqs && termIndex(nvqsNext!)! < termIndex(campus)! ? nvqsNext! : campus;

  const planInput = useMemo(
    () =>
      subjects.length
        ? {
            subjects: subjects.map((s) => ({
              id: s.id,
              code: s.code,
              name: s.name,
              nameVi: s.nameVi,
              credits: s.credits,
              termNo: s.termNo,
              isRequired: s.isRequired,
              outside: s.outside,
              choiceGroup: s.choiceGroup,
              requirements: s.requirements,
              difficulty: s.difficulty,
              coursera: s.coursera,
              block3Rare: s.block3Rare,
              alternatives: s.alternatives,
            })),
            grades: grades.plannerGrades.map((g) => ({ ...g, takenAs: grades.draft[g.subjectId]?.takenAs, termNo: grades.draft[g.subjectId]?.termNo ?? null })),
            startTerm: start,
            currentTerm: now,
            hardDeadlineTerm: campus,
            passMark,
            pins,
          }
        : null,
    [subjects, grades.plannerGrades, grades.draft, start, now, campus, passMark, pins],
  );
  const plan = useMemo<PathwayResult | null>(() => {
    if (!planInput) return null;
    try {
      return bestPathway({ ...planInput, deadlineTerm: deadline }, pace);
    } catch {
      return null;
    }
  }, [planInput, deadline, pace]);
  const waits = useMemo(() => (planInput ? waitsOf(planInput.subjects, planInput.grades, passMark) : new Map<string, Wait>()), [planInput, passMark]);
  // When the plan misses the deadline or the next NVQS call: the earliest any plan can finish
  // (fastest, học vượt as much as fits), to tell "late with this goal" from "late whatever you do".
  const earliest = useMemo<PathwayResult | null>(() => {
    if (!planInput || !plan?.finishTerm) return null;
    const f = termIndex(plan.finishTerm)!;
    if (f <= termIndex(campus)! && (!nvqsNext || f <= termIndex(nvqsNext)!)) return null;
    try {
      return bestPathway({ ...planInput, deadlineTerm: start }, 'fast');
    } catch {
      return null;
    }
  }, [planInput, plan, campus, nvqsNext, start]);

  const move = (code: string, term: string, block: BlockName) => setPins((p) => ({ ...p, [code]: { term, block } }));
  const unpin = (code: string) =>
    setPins((p) => {
      const n = { ...p };
      delete n[code];
      return n;
    });
  const pinCount = Object.keys(pins).length;
  const issueCount = plan ? plan.terms.reduce((a, t) => a + t.issues.length + [...t.block10, ...t.block3].filter((x) => x.issues.length).length, 0) : 0;

  // Columns: from the start to the later of the deadline and the last planned term.
  const columns = useMemo(() => {
    if (!plan) return [] as PathTerm[];
    const last = Math.max(termIndex(campus)!, ...plan.terms.map((t) => termIndex(t.term)!));
    const byTerm = new Map(plan.terms.map((t) => [t.term, t]));
    const s0 = termIndex(start)!;
    return Array.from({ length: Math.max(1, last - s0 + 1) }, (_, i) => byTerm.get(termCode(s0 + i)) ?? { term: termCode(s0 + i), n: i + 1, block10: [], block3: [], credits: 0, notes: [], issues: [] });
  }, [plan, campus, start]);

  return (
    <div className="pwp">
      <PageHead
        crumbs={[{ label: 'Tổng quan', to: '/app' }, { label: 'Môn học', to: '/app/subjects' }, { label: 'Lộ trình tốt nghiệp' }]}
        title="Lộ trình tốt nghiệp"
        description="Các môn còn lại được xếp theo từng kỳ để hoàn thành đúng hạn. Đang nợ môn thì mỗi kỳ chính giữ nguyên, môn học lại và chậm kỳ được xếp thêm vào. Kéo thả để đổi kỳ hoặc block."
      />
      <div className="container pwp-body">
        {!majorId ? (
          <EmptyState title="Chưa chọn ngành" description="Chọn trường và ngành trong hồ sơ để xếp lộ trình." action={<Link to="/app/profile" className="btn btn-primary">Mở hồ sơ</Link>} />
        ) : isError ? (
          <ErrorState title="Không tải được chương trình đào tạo" onRetry={() => void refetch()} />
        ) : isLoading || !plan ? (
          <Skeleton style={{ height: 420, borderRadius: 16 }} />
        ) : (
          <>
            <div className="pw-controls pwp-controls">
              <label>
                <span>Khoá</span>
                <Picker className="select select-sm" value={cohort} onChange={(e) => setCohort(Number(e.target.value))}>
                  {Array.from({ length: 10 }, (_, i) => 16 + i).map((k) => (
                    <option key={k} value={k}>
                      K{k}
                    </option>
                  ))}
                </Picker>
              </label>
              <label>
                <span>Bắt đầu xếp từ kỳ</span>
                <Picker className="select select-sm" value={start} onChange={(e) => setStart(e.target.value)}>
                  {Array.from({ length: 9 }, (_, i) => termCode(nowIdx - 2 + i)).map((t) => (
                    <option key={t} value={t}>
                      {t}
                      {t === now ? ' (kỳ này)' : ''}
                    </option>
                  ))}
                </Picker>
              </label>
              <div className="pw-field">
                <span id="pw-goal">Mục tiêu</span>
                <div className="pw-goals" role="group" aria-labelledby="pw-goal">
                  <button type="button" className="pw-goal" aria-pressed={showDeadline} onClick={() => toggleGoal('deadline')}>
                    <i aria-hidden />
                    Trước hạn chót <b>{campus}</b>
                  </button>
                  <button
                    type="button"
                    className="pw-goal"
                    aria-pressed={byNvqs}
                    disabled={!nvqsNext}
                    title={
                      nvqsNext
                        ? `Kỳ gọi NVQS gần nhất: ${nvqsNext}. Đậu thì đi từ ${nvqsLeaveTerm(nvqsNext)}.`
                        : calls
                          ? `K${cohort} đã qua các kỳ gọi NVQS (tới ${calls.last})`
                          : `K${cohort} chưa có mốc NVQS`
                    }
                    onClick={() => toggleGoal('nvqs')}
                  >
                    <i aria-hidden />
                    Trước NVQS{nvqsNext ? <b>{nvqsNext}</b> : null}
                  </button>
                </div>
              </div>
              <div className="seg" role="radiogroup" aria-label="Nhịp học" title={plan.mode === 'main' ? 'Đang nợ môn: Cân bằng giữ đúng kỳ của chương trình, Nhanh nhất học vượt tối đa để xong sớm nhất' : undefined}>
                <button type="button" role="radio" aria-checked={pace === 'balanced'} onClick={() => setPace('balanced')}>
                  <Gauge className="ic ic-sm" />
                  Cân bằng
                </button>
                <button type="button" role="radio" aria-checked={pace === 'fast'} onClick={() => setPace('fast')}>
                  <Flame className="ic ic-sm" />
                  Nhanh nhất
                </button>
              </div>
              <span className="spacer" />
              <div className="seg" role="radiogroup" aria-label="Kiểu xem">
                <button type="button" role="radio" aria-checked={view === 'board'} onClick={() => setView('board')}>
                  <Columns3 className="ic ic-sm" />
                  Kanban
                </button>
                <button type="button" role="radio" aria-checked={view === 'map'} onClick={() => setView('map')}>
                  <GitBranch className="ic ic-sm" />
                  Sơ đồ
                </button>
              </div>
              {pinCount > 0 && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPins({})} title="Bỏ mọi chỗ bạn tự xếp">
                  <Wand2 className="ic ic-sm" />
                  Xếp lại tự động ({pinCount})
                </button>
              )}
            </div>
            {id?.cohort && id.cohort !== cohort && <p className="pw-hint">Mã số sinh viên {id.code} thuộc K{id.cohort}; bạn đang xem thử K{cohort}.</p>}

            <PlanHeader plan={plan} blocked={plan.terms.reduce((n, t) => n + [...t.block10, ...t.block3].filter((x) => waits.has(x.code)).length, 0)} earliest={earliest} cohort={cohort} issueCount={issueCount} start={start} campus={campus} nvqs={nvqs} byNvqs={byNvqs} showDeadline={showDeadline} />

            {view === 'board' ? (
              <Board columns={columns} waits={waits} deadline={deadline} campus={campus} nvqs={nvqsNext} main={plan.mode === 'main'} onMove={move} onUnpin={unpin} />
            ) : (
              <MapView columns={columns} deadline={deadline} subjects={subjects} />
            )}
            <details className="pw-rules">
              <summary>Lộ trình được xếp theo quy tắc nào?</summary>
              <ul>
                <li>Mỗi năm 3 kỳ SP → SU → FA; hạn chót là kỳ học tại trường của khoá (K18 → SU29, mỗi khoá sau +1 năm), được học trong kỳ đó. Nhịp cân bằng chừa 1 kỳ dự phòng.</li>
                <li>
                  Đang nợ môn: mỗi kỳ chính học đủ và đúng các môn của kỳ đó trong chương trình, không tách sang kỳ khác, không học trước môn của kỳ sau. Chỉ thêm môn nợ: <b>học lại</b> là môn đã rớt, <b>chậm kỳ</b> là môn
                  chưa học dù kỳ của nó đã qua (so với kỳ bạn đang học, tới kỳ 9). Môn nợ vào ngay kỳ sớm nhất đủ điều kiện: Block 3 (tối đa 3) hoặc chỗ trống của Block 10 (tối đa 7); hết kỳ chính thì học bù ở các kỳ sau. Khi đang nợ môn, nhịp Cân bằng giữ đúng kỳ của chương trình, còn Nhanh nhất học vượt hết mức có thể để xong sớm nhất.
                </li>
                <li>Môn của kỳ chính chưa đủ điều kiện (môn tiên quyết còn nợ) thì thành chậm kỳ. Chưa đủ điều kiện OJT thì kỳ đó học bù nợ, kỳ OJT và các kỳ sau dời theo.</li>
                <li>NVQS gọi vào các kỳ FA: K18 từ FA26, K19 từ FA27, K20 từ FA28 (mỗi khoá sau +1 năm), tới năm 27 tuổi. Đậu ở kỳ FA nào thì đi từ kỳ SP liền sau (đậu FA27 thì SP28 đi), nên kỳ FA đó vẫn học được.</li>
                <li>Không kịp mục tiêu thì được học vượt: môn kỳ sau có lớp Block 3 (không thuộc nhóm ít/không có lớp Block 3), không phải OJT hay đồ án, và đã qua môn tiên quyết. Chỉ học vượt vừa đủ để kịp mốc.</li>
                <li>Môn học lại trước, rồi đúng thứ tự kỳ của chương trình; trong cùng kỳ, môn mở đường cho nhiều môn sau đi trước.</li>
                <li>Block 10 (1–7 môn) nhận các môn của kỳ; Block 3 (tối đa 3 môn) nhận môn học lại, môn học sớm của kỳ sau khi đã qua tiên quyết, và phần Block 10 không còn chỗ.</li>
                <li>Không xếp vào Block 3: môn ít/không có lớp Block 3, môn Coursera (mã kết thúc bằng “c”), đồ án, OJT. Môn khó (mức 4–5) học Block 10 và được chừa 1 chỗ Block 3 để học lại.</li>
                <li>Coursera: tối đa 2 môn mới mỗi kỳ vì cùng thi cuối Block 10; trượt chỉ thi lại cuối Block 10 (được thêm làm môn thứ 8).</li>
                <li>Môn tiên quyết theo điểm sàn: ví dụ PRJ301 cần PRO192 ≥ 4, nên PRO192 trượt nhưng được 4,5 vẫn học được PRJ301.</li>
                <li>Môn cùng kỳ, cùng nhóm mã (MLN111 + MLN122) học cùng kỳ, cùng block; nếu đã trượt một môn thì học lại môn đó riêng.</li>
                <li>OJT khi các môn kỳ 1–5 nợ không quá 2 môn (trượt hay chưa học đều được), học bù sau OJT. Kỳ OJT chiếm Block 10 (môn Coursera của kỳ đó học online song song); Block 3 vẫn học môn không cần OJT.</li>
                <li>Đồ án tốt nghiệp chọn 1 trong các đồ án của chương trình, chỉ học Block 10, tính như 2 môn khi cân tải.</li>
                {plan.assumptions.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </details>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * The plan at a glance: when it finishes against the chosen goal, what is left, and a ruler of
 * terms from the start to the last one that matters (finish, NVQS, the on-campus deadline).
 */
function PlanHeader({
  plan,
  blocked,
  earliest,
  cohort,
  issueCount,
  start,
  campus,
  nvqs,
  byNvqs,
  showDeadline,
}: {
  plan: PathwayResult;
  blocked: number;
  earliest: PathwayResult | null;
  cohort: number;
  issueCount: number;
  start: string;
  campus: string;
  nvqs: { first: string; last: string; next: string | null } | null;
  byNvqs: boolean;
  showDeadline: boolean;
}) {
  const target = plan.deadlineTerm;
  const done = plan.owed === 0;
  const tone = !plan.onTime ? 'is-late' : plan.slack && plan.slack > 0 ? 'is-ok' : 'is-tight';
  // One line per goal that is on: how the finish compares with it.
  const against = (goalTerm: string, label: string) => {
    const gap = plan.finishTerm ? termIndex(goalTerm)! - termIndex(plan.finishTerm)! : null;
    const t = gap === null ? 'is-late' : gap > 0 ? 'is-ok' : gap === 0 ? 'is-tight' : 'is-late';
    const text = gap === null ? `chưa xếp hết được các môn` : gap > 0 ? `sớm ${gap} kỳ` : gap === 0 ? `vừa đúng mốc` : `trễ ${-gap} kỳ`;
    return { key: label, tone: t, text: `${label} ${goalTerm}: ${text}` };
  };
  const lines = done
    ? [{ key: 'done', tone: 'is-ok', text: 'Đã học xong chương trình' }]
    : [...(showDeadline ? [against(campus, 'Hạn chót')] : []), ...(byNvqs ? [against(target, 'Trước NVQS')] : [])];

  const s0 = termIndex(start)!;
  const fin = plan.finishTerm ? termIndex(plan.finishTerm) : null;
  const tgt = termIndex(target)!;
  const nv = nvqs?.next ? termIndex(nvqs.next) : null;
  const callFirst = nvqs ? termIndex(nvqs.first)! : null;
  const callLast = nvqs ? termIndex(nvqs.last)! : null;
  const end = Math.max(termIndex(campus)!, fin ?? s0, nv ?? s0);
  const ruler = Array.from({ length: Math.max(1, end - s0 + 1) }, (_, i) => {
    const idx = s0 + i;
    const term = termCode(idx);
    const marks = [
      fin === idx && !done ? 'Xong' : null,
      nv === idx ? 'NVQS' : null,
      term === campus && showDeadline ? 'Hạn chót' : null,
      byNvqs && idx === tgt ? 'Mục tiêu' : null,
    ].filter(Boolean) as string[];
    const call = callFirst !== null && idx >= callFirst && idx <= callLast! && idx % 3 === 2;
    return { term, idx, marks, call, planned: fin !== null && idx <= fin, over: fin !== null && idx <= fin && idx > tgt };
  });
  const main = plan.mode === 'main' && plan.debt;
  // "Lộ trình xong ở …, trễ …" is already the status line above; học vượt is information, said in the notes.
  const warnings = plan.warnings.filter((w) => !w.startsWith('Lộ trình xong ở') && !w.startsWith('Học vượt'));
  const aheadNote = plan.warnings.find((w) => w.startsWith('Học vượt'));
  // Late whatever the student does (học vượt, the fullest terms): which goals, and what holds the last term.
  const soonest = earliest?.finishTerm ? termIndex(earliest.finishTerm)! : null;
  // Only the goals that are switched on can be missed.
  const missDeadline = showDeadline && !done && soonest !== null && soonest > termIndex(campus)!;
  const missNvqs = byNvqs && !done && soonest !== null && Boolean(nvqs?.next) && soonest > termIndex(nvqs!.next!)!;
  // NVQS is reachable but not asked for: a nudge.
  const nvqsReachable = Boolean(nvqs?.next && !byNvqs && fin !== null && fin > termIndex(nvqs.next)! && soonest !== null && soonest <= termIndex(nvqs.next)!);

  return (
    <>
      <section className={cn('pwh', tone)} aria-label="Tóm tắt lộ trình">
        <div className="pwh-top">
          <div className="pwh-lead">
            <div className="pwh-finish">
              <span className="pwh-eyebrow">{done ? 'Chương trình' : 'Dự kiến hoàn thành'}</span>
              <strong>{done ? 'Hoàn tất' : (plan.finishTerm ?? '—')}</strong>
            </div>
            <div className="pwh-lines">
              {lines.map((l) => (
                <span key={l.key} className={cn('pwh-status', l.tone)}>
                  {l.text}
                </span>
              ))}
            </div>
          </div>
          <dl className="pwh-stats">
            <div className="pwh-left">
              <dt>Còn lại</dt>
              <dd>
                {plan.owed}
                <small> môn, {plan.owedCredits} TC</small>
              </dd>
            </div>
            <div>
              <dt>Số kỳ</dt>
              <dd>{plan.terms.length}</dd>
            </div>
            {main ? (
              <>
                <div>
                  <dt>Học lại</dt>
                  <dd className={plan.debt!.retake.length ? 'is-red' : ''}>{plan.debt!.retake.length}</dd>
                </div>
                <div>
                  <dt>Chậm kỳ</dt>
                  <dd className={plan.debt!.late.length ? 'is-amber' : ''}>{plan.debt!.late.length}</dd>
                </div>
              </>
            ) : (
              <div>
                <dt>Nhịp</dt>
                <dd>{plan.pace === 'fast' ? 'Tối đa' : `~${plan.load}`}<small>{plan.pace === 'fast' ? '' : ' môn/kỳ'}</small></dd>
              </div>
            )}
            <div title="Môn chưa học được vì chưa qua môn tiên quyết">
              <dt>Bị chặn</dt>
              <dd className={blocked ? 'is-lock' : ''}>{blocked}</dd>
            </div>
            <div>
              <dt>Lỗi xếp</dt>
              <dd className={issueCount ? 'is-red' : ''}>{issueCount}</dd>
            </div>
          </dl>
        </div>

        <ol className="pwh-ruler" style={{ gridTemplateColumns: `repeat(${ruler.length}, minmax(0, 1fr))` }} aria-label="Các kỳ từ lúc bắt đầu xếp">
          {ruler.map((r, i) => (
            <li
              key={r.term}
              className={cn(r.planned && 'is-planned', r.over && 'is-over', r.marks.length > 0 && 'is-key', i === 0 && 'is-first', r.marks.includes('NVQS') && 'is-nvqs', r.call && 'is-call', r.idx === tgt && 'is-target')}
              title={r.call ? `Kỳ gọi NVQS: đậu thì đi từ ${nvqsLeaveTerm(r.term)}` : undefined}
            >
              <span className="pwh-mark">{r.marks.join(', ')}</span>
              <span className="pwh-bar" />
              <span className="pwh-term">{r.term}</span>
            </li>
          ))}
        </ol>

        <ul className="pwh-notes">
          <li>
            <b>{campus}</b> là hạn chót học tại trường của K{cohort}, vẫn được học trong kỳ này.
          </li>
          {nvqs && (
            <li className="is-nvqs">
              K{cohort} vào diện gọi nghĩa vụ quân sự từ <b>{nvqs.first}</b>, gọi vào các kỳ FA mỗi năm tới năm 27 tuổi (khoảng {nvqs.last} nếu nhập học năm 18 tuổi)
              {nvqs.next ? (
                <>
                  ; kỳ gọi gần nhất là <b>{nvqs.next}</b>, vẫn học được trong kỳ này, đậu thì đi từ {nvqsLeaveTerm(nvqs.next)}.
                </>
              ) : (
                '; các kỳ gọi đã qua.'
              )}
              {fin === null || done || nv === null
                ? ''
                : fin > nv
                  ? ` Lộ trình này còn học tới ${plan.finishTerm}, sau kỳ gọi đó.`
                  : ` Lộ trình này xong ở ${plan.finishTerm}, kịp trước kỳ gọi đó.`}
              {nvqsReachable ? ` Bật mục tiêu “Trước NVQS” để xếp kịp ${nvqs.next}.` : ''}
            </li>
          )}
          {aheadNote && <li className="is-ahead">{aheadNote.replace(/^Học vượt/, 'Đã học vượt')}</li>}
        </ul>
      </section>
      {(missDeadline || missNvqs) && (
        <section className="pw-alert" role="alert">
          <AlertTriangle className="ic" />
          <div>
            <p className="pw-alert-title">
              Không kịp{' '}
              {missDeadline && (
                <>
                  <b>hạn chót học tại trường</b> {campus}
                </>
              )}
              {missDeadline && missNvqs ? ' và ' : ''}
              {missNvqs && (
                <>
                  <b>mốc NVQS</b> (kỳ gọi {nvqs!.next})
                </>
              )}
            </p>
            <p>
              Kể cả học vượt và xếp tối đa mỗi kỳ, sớm nhất vẫn xong ở <b>{earliest!.finishTerm}</b>.
            </p>
            {earliest!.limit && (
              <p className="pw-alert-why">
                Kỳ cuối phải chờ{' '}
                {earliest!.limit.codes.map((c) => (
                  <span key={c} className="pw-chip">
                    {c}
                  </span>
                ))}
                : các môn này còn chờ môn tiên quyết học trước, hoặc không được học vượt (ít/không có lớp Block 3, đồ án, OJT).
              </p>
            )}
          </div>
        </section>
      )}
      {(warnings.length > 0 || plan.stuck.length > 0) && (
        <section className="pw-alert is-soft" role="note">
          <AlertTriangle className="ic" />
          <ul>
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
            {plan.stuck.map((s) => (
              <li key={s.code}>
                <b>{s.code}</b> {s.name}: {s.reason}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/* ───────────────────────────── board ───────────────────────────── */

function Board({
  columns,
  waits,
  deadline,
  campus,
  nvqs,
  main,
  onMove,
  onUnpin,
}: {
  columns: PathTerm[];
  waits: Map<string, Wait>;
  deadline: string;
  campus: string;
  nvqs: string | null;
  main: boolean;
  onMove: (code: string, term: string, block: BlockName) => void;
  onUnpin: (code: string) => void;
}) {
  const [over, setOver] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const dl = termIndex(deadline)!;
  // The pressed subject and what it waits for, lit up while the rest steps back.
  const [asked, setAsked] = useState<string | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const kindOf = useMemo(() => new Map(columns.flatMap((c) => [...c.block10, ...c.block3]).map((x) => [x.code, x.kind])), [columns]);
  const lit = asked ? new Set([asked, ...(waits.get(asked)?.codes ?? [])]) : null;
  const ask = (code: string) => {
    const next = asked === code ? null : code;
    setAsked(next);
    const first = next && waits.get(next)?.codes.map((c) => board.current?.querySelector(`[data-code="${c}"]`)).find(Boolean);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (first) first.scrollIntoView({ behavior: still ? 'instant' : 'smooth', block: 'nearest', inline: 'nearest' });
  };
  const targets = columns.flatMap((c) => [
    { term: c.term, block: 'b10' as const },
    { term: c.term, block: 'b3' as const },
  ]);
  const drop = (term: string, block: BlockName) => (e: DragEvent) => {
    e.preventDefault();
    const code = e.dataTransfer.getData('text/plain');
    setOver(null);
    setDragging(null);
    if (code) onMove(code, term, block);
  };
  const lane = (c: PathTerm, block: BlockName) => {
    const items = block === 'b10' ? c.block10 : c.block3;
    const k = `${c.term}:${block}`;
    return (
      <div
        className={cn('pwk-lane', over === k && 'is-over', dragging && 'is-target')}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (over !== k) setOver(k);
        }}
        onDragLeave={() => setOver((o) => (o === k ? null : o))}
        onDrop={drop(c.term, block)}
      >
        <h4>
          {block === 'b10' ? 'Block 10' : 'Block 3'}
          <span>
            {items.length + (block === 'b3' && c.reserved3?.length ? 1 : 0)}/{block === 'b10' ? 7 : 3}
          </span>
        </h4>
        {items.map((x) => (
          <Card key={x.code} x={x} wait={waits.get(x.code)} kindOf={kindOf} lit={lit ? lit.has(x.code) : null} asked={asked === x.code} onAsk={ask} targets={targets} onMove={onMove} onUnpin={onUnpin} onDrag={setDragging} />
        ))}
        {block === 'b3' && c.reserved3?.length ? (
          <div className="pwk-reserved" title="Chừa chỗ để học lại nếu trượt môn khó ở Block 10">
            <RotateCcw className="ic ic-xs" />
            <span>
              Chừa chỗ học lại <b>{c.reserved3.join(', ')}</b> nếu trượt
            </span>
          </div>
        ) : null}
        {!items.length && !(block === 'b3' && c.reserved3?.length) && !(block === 'b3' && c.options3?.length) && <p className="pwk-empty">{dragging ? 'Thả vào đây' : 'Trống'}</p>}
        {block === 'b3' && c.options3?.length ? (
          <div className="pwk-opts">
            <p>
              <Sparkles className="ic ic-xs" />
              Có thể học thêm ở Block 3 này (đã đủ điều kiện):
            </p>
            <ul>
              {c.options3.map((o) => (
                <li key={o.code} title={[o.name, ...o.why].join('\n')}>
                  <span>
                    <b>{o.code}</b> {o.name}
                    <small>
                      {o.why[0]}
                      {o.block3Rare ? ', ít lớp B3' : ''}
                    </small>
                  </span>
                  <button type="button" className="pwk-add" onClick={() => onMove(o.code, c.term, 'b3')} aria-label={`Học ${o.code} ở Block 3 ${c.term}`}>
                    <Plus className="ic ic-xs" />
                    Thêm
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    );
  };
  return (
    <>
    <ul className="pwk-key" aria-label="Chú thích">
      <li className="is-red">
        <RotateCcw className="ic" aria-hidden />
        Học lại
      </li>
      <li className="is-amber">
        <Hourglass className="ic" aria-hidden />
        Chậm kỳ
      </li>
      <li className="is-lock">
        <i className="pwk-key-lock">
          <Lock className="ic" aria-hidden />
        </i>
        <span>
          <b>Bị chặn do tiên quyết.</b> Bấm “Chờ…” để thấy môn cần qua trước
        </span>
      </li>
    </ul>
    <div className="pwk" role="list" aria-label="Các kỳ" ref={board}>
      {columns.map((c) => {
        const idx = termIndex(c.term)!;
        const count = c.block10.length + c.block3.length;
        const spare = !c.block10.length && !c.block3.length && !c.reserved3?.length;
        return (
          <section
            key={c.term}
            role="listitem"
            className={cn('pwk-col', spare && 'is-spare', idx > dl && (c.block10.length > 0 || c.block3.length > 0) && (idx > termIndex(campus)! ? 'is-late' : 'is-past-goal'), c.term === campus && 'is-campus', c.term === nvqs && 'is-nvqs')}
          >
            <header>
              <div className="pwk-h">
                <b>{c.term}</b>
                {c.term === campus && <span className="pwk-tag is-campus">Hạn chót</span>}
                {c.term === deadline && c.term !== campus && c.term !== nvqs && <span className="pwk-tag is-goal">Mục tiêu</span>}
                {c.term === nvqs && (
                  <span className="pwk-tag is-nvqs" title="Mốc gọi nghĩa vụ quân sự của khoá">
                    NVQS
                  </span>
                )}
                {!spare &&
                  (main ? (
                    c.mainKy != null ? (
                      <span className="pwk-tag is-ky" title={c.mainNow ? 'Kỳ chính đang học' : `Kỳ chính: đủ các môn kỳ ${c.mainKy} theo chương trình`}>
                        Kỳ {c.mainKy}
                      </span>
                    ) : c.mainKy === null ? (
                      <span className="pwk-tag is-catch" title="Chỉ học môn nợ">
                        Học bù
                      </span>
                    ) : null
                  ) : (
                    <span className="pwk-tag is-ky">Kỳ {c.n}</span>
                  ))}
              </div>
              <p className="pwk-sub">
                <span>
                  {seasonOf(c.term)}
                  {c.mainNow ? ', đang học' : ''}
                </span>
                {spare ? null : (
                  <span>
                    <b>{count}</b> môn, <b>{c.credits}</b> TC
                  </span>
                )}
              </p>
            </header>
            <div className="pwk-slot">
              {c.issues.map((i) => (
                <p key={i} className="pwk-issue">
                  <AlertTriangle className="ic ic-xs" />
                  {i}
                </p>
              ))}
            </div>
            {lane(c, 'b10')}
            {lane(c, 'b3')}
            <div className="pwk-slot">
              {c.notes.filter((n) => !(c.reserved3?.length && n.startsWith('Nếu trượt'))).map((n) => (
                <p key={n} className="pwk-note">
                  <Info className="ic ic-xs" />
                  <span>{n}</span>
                </p>
              ))}
            </div>
          </section>
        );
      })}
    </div>
    </>
  );
}

function Card({
  x,
  wait,
  kindOf,
  lit,
  asked,
  targets,
  onAsk,
  onMove,
  onUnpin,
  onDrag,
}: {
  x: PathItem;
  wait?: Wait;
  kindOf: Map<string, PathItem['kind']>;
  /** Null when no subject is pressed. */
  lit: boolean | null;
  asked: boolean;
  targets: Array<{ term: string; block: BlockName }>;
  onAsk: (code: string) => void;
  onMove: (code: string, term: string, block: BlockName) => void;
  onUnpin: (code: string) => void;
  onDrag: (code: string | null) => void;
}) {
  const fixed = x.kind === 'in_progress';
  return (
    <article
      data-code={x.code}
      className={cn('pwk-card', `is-${x.kind}`, x.issues.length && 'is-bad', x.pinned && 'is-pinned', wait && 'is-blocked', lit === true && 'is-lit', lit === false && 'is-dim')}
      draggable={!fixed}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', x.code);
        e.dataTransfer.effectAllowed = 'move';
        onDrag(x.code);
      }}
      onDragEnd={() => onDrag(null)}
      title={[x.name, ...x.why, ...x.issues].join('\n')}
    >
      <div className="pwk-card-top">
        <b className={`pwk-code is-${x.kind}`}>{x.code}</b>
        <Difficulty level={x.difficulty} compact />
        <span className="pw-tc">{x.credits} TC</span>
        {x.pinned && (
          <button type="button" className="pwk-pin" onClick={() => onUnpin(x.code)} aria-label={`Bỏ ghim ${x.code}`} title="Bạn tự xếp. Bấm để máy xếp lại">
            <PinOff className="ic ic-xs" />
          </button>
        )}
        {!fixed && (
          <Picker
            className="pwk-move"
            value=""
            title="Dời sang kỳ khác"
            aria-label={`Dời ${x.code} sang`}
            onChange={(e) => {
              const [term, block] = e.target.value.split(':');
              if (term) onMove(x.code, term, block as BlockName);
            }}
          >
            <option value="">Dời sang…</option>
            {targets.map((t) => (
              <option key={`${t.term}:${t.block}`} value={`${t.term}:${t.block}`}>
                {t.term}, {t.block === 'b10' ? 'Block 10' : 'Block 3'}
              </option>
            ))}
          </Picker>
        )}
      </div>
      <p className="pwk-name">{x.name}</p>
      <CardFacts x={x} wait={wait} kindOf={kindOf} asked={asked} onAsk={onAsk} />
      {x.issues.map((i) => (
        <p key={i} className="pwk-card-issue">
          {i}
        </p>
      ))}
    </article>
  );
}

/** What to know about a subject here, one per line and always in this order, so every card reads alike. */
function CardFacts({ x, wait, kindOf, asked, onAsk }: { x: PathItem; wait?: Wait; kindOf: Map<string, PathItem['kind']>; asked: boolean; onAsk: (code: string) => void }) {
  const lines: { key: string; tone?: string; icon: LucideIcon; text: string }[] = [];
  if (x.kind === 'retake') lines.push({ key: 'retake', tone: 'is-red', icon: RotateCcw, text: 'Học lại' });
  if (x.kind === 'late') lines.push({ key: 'late', tone: 'is-amber', icon: Hourglass, text: x.termNo ? `Chậm từ kỳ ${x.termNo}` : 'Chậm kỳ' });
  if (x.kind === 'coursera_exam') lines.push({ key: 'exam', tone: 'is-amber', icon: RotateCcw, text: 'Thi lại Coursera' });
  if (x.kind === 'in_progress') lines.push({ key: 'now', icon: Clock3, text: 'Đang học' });
  if (x.kind === 'ojt') lines.push({ key: 'ojt', tone: 'is-blue', icon: Briefcase, text: 'Thực tập (OJT)' });
  if (x.project) lines.push({ key: 'project', tone: 'is-blue', icon: GraduationCap, text: 'Đồ án, chỉ học Block 10' });
  if (x.alternatives.length) lines.push({ key: 'or', icon: Shuffle, text: `${x.chooseOne ? 'Chọn 1 với' : 'Hoặc'} ${x.alternatives.join(', ')}` });
  const traits = [x.coursera && x.kind !== 'coursera_exam' && { icon: Award, text: 'Coursera' }, x.block3Rare && { icon: CalendarX2, text: 'Ít/không B3' }].filter(Boolean) as { icon: LucideIcon; text: string }[];
  if (!lines.length && !wait && !traits.length) return null;
  return (
    <ul className="pwk-facts">
      {lines.map((l) => (
        <li key={l.key} className={l.tone}>
          <l.icon className="ic" aria-hidden />
          {l.text}
        </li>
      ))}
      {wait && (
        <li className="is-wait">
          <button type="button" aria-pressed={asked} title={`Chưa học được, cần:\n${wait.why}`} onClick={() => onAsk(x.code)}>
            <Lock className="ic" aria-hidden />
            <span>
              Chờ{' '}
              {wait.subjects.slice(0, 2).map((group, i) => (
                <Fragment key={group}>
                  {i > 0 && ', '}
                  {group.split('/').map((c, j) => (
                    <Fragment key={c}>
                      {j > 0 && '/'}
                      <b className={`pwk-code is-${kindOf.get(c) ?? 'new'}`}>{c}</b>
                    </Fragment>
                  ))}
                </Fragment>
              ))}
              {wait.subjects.length > 2 && ` +${wait.subjects.length - 2}`}
              {wait.other.length > 0 && `${wait.subjects.length ? ', ' : ''}${wait.other.join(', ')}`}
            </span>
          </button>
        </li>
      )}
      {traits.length > 0 && (
        <li className="pwk-traits">
          {traits.map((t) => (
            <span key={t.text}>
              <t.icon className="ic" aria-hidden />
              {t.text}
            </span>
          ))}
        </li>
      )}
    </ul>
  );
}

/* ───────────────────────────── map ───────────────────────────── */

const COL_W = 196;
const GAP_X = 64;
const NODE_H = 46;
const GAP_Y = 8;
const HEAD = 44;
const B3_GAP = 30;

const reqCodes = (r: Requirement): string[] =>
  r.kind === 'subject' ? r.codes : r.kind === 'avgScore' ? r.groups.flat() : r.kind === 'maxDebt' ? [] : r.of.flatMap(reqCodes);

function MapView({ columns, deadline, subjects }: { columns: PathTerm[]; deadline: string; subjects: Array<{ code: string; requirements: Requirement[] }> }) {
  const [hover, setHover] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const dl = termIndex(deadline)!;

  const layout = useMemo(() => {
    const req = new Map(subjects.map((s) => [s.code, [...new Set((s.requirements ?? []).flatMap(reqCodes))]]));
    const ojtCodes = new Set(columns.flatMap((c) => c.block10.filter((x) => x.kind === 'ojt').map((x) => x.code)));
    // Order each column by where its prerequisites sit (fewer crossings), two passes.
    const rowOf = new Map<string, number>();
    const ordered = columns.map((c) => ({ b10: [...c.block10], b3: [...c.block3] }));
    for (let pass = 0; pass < 2; pass++) {
      ordered.forEach((c, ci) => {
        const score = (x: PathItem) => {
          const ps = (req.get(x.code) ?? []).filter((p) => !ojtCodes.has(p)).map((p) => rowOf.get(p)).filter((v): v is number => v !== undefined);
          return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : 1e3 + (rowOf.get(x.code) ?? 0);
        };
        if (ci > 0 || pass > 0) {
          c.b10.sort((a, b) => score(a) - score(b));
          c.b3.sort((a, b) => score(a) - score(b));
        }
        c.b10.forEach((x, i) => rowOf.set(x.code, i));
        c.b3.forEach((x, i) => rowOf.set(x.code, 100 + i));
      });
    }
    const nodes = new Map<string, { x: number; y: number; col: number; item: PathItem; block: BlockName; afterOjt: boolean }>();
    let maxY = 0;
    const b10Rows = Math.max(1, ...columns.map((c) => c.block10.length));
    const b3Top = HEAD + b10Rows * (NODE_H + GAP_Y) + B3_GAP;
    ordered.forEach((c, ci) => {
      const x = ci * (COL_W + GAP_X);
      const after = (it: PathItem) => (req.get(it.code) ?? []).some((p) => ojtCodes.has(p));
      c.b10.forEach((it, i) => nodes.set(it.code, { x, y: HEAD + i * (NODE_H + GAP_Y), col: ci, item: it, block: 'b10', afterOjt: after(it) }));
      c.b3.forEach((it, i) => nodes.set(it.code, { x, y: b3Top + i * (NODE_H + GAP_Y), col: ci, item: it, block: 'b3', afterOjt: after(it) }));
      maxY = Math.max(maxY, b3Top + c.b3.length * (NODE_H + GAP_Y));
    });
    // Lines for direct prerequisites; OJT's many followers get a tag instead.
    const edges: Array<{ from: string; to: string; bad: boolean }> = [];
    for (const [code, n] of nodes)
      for (const p of req.get(code) ?? []) {
        const src = nodes.get(p);
        if (!src || ojtCodes.has(p)) continue;
        edges.push({ from: p, to: code, bad: src.col > n.col || (src.col === n.col && !(src.block === 'b10' && n.block === 'b3')) });
      }
    return { nodes, edges, width: columns.length * (COL_W + GAP_X) - GAP_X, height: Math.max(maxY, b3Top + NODE_H) + 10, b3Top };
  }, [columns, subjects]);

  // The chain through the hovered subject: what it needs and what needs it.
  const chain = useMemo(() => {
    if (!hover) return null;
    const set = new Set([hover]);
    const walk = (code: string, dir: 'up' | 'down') => {
      for (const e of layout.edges) {
        const next = dir === 'up' ? (e.to === code ? e.from : null) : e.from === code ? e.to : null;
        if (next && !set.has(next)) {
          set.add(next);
          walk(next, dir);
        }
      }
    };
    walk(hover, 'up');
    walk(hover, 'down');
    return set;
  }, [hover, layout.edges]);

  return (
    <div className="pwm" ref={wrap}>
      <div className="pwm-top">
        <p className="pwm-hint">
          Mũi tên đi từ <b>môn tiên quyết</b> tới <b>môn cần nó</b>. Chọn một môn (rê chuột, chạm, hoặc chọn bên phải) để chỉ hiện chuỗi của môn đó.
        </p>
        <Picker className="select select-sm" value={hover ?? ''} onChange={(e) => setHover(e.target.value || null)} aria-label="Xem chuỗi của môn">
          <option value="">Xem chuỗi của môn…</option>
          {[...layout.nodes.values()]
            .sort((a, b) => a.item.code.localeCompare(b.item.code))
            .map((n) => (
              <option key={n.item.code} value={n.item.code}>
                {n.item.code} — {n.item.name}
              </option>
            ))}
        </Picker>
      </div>
      <ul className="pwm-legend">
        <li><i className="l-line" /> Môn tiên quyết → môn cần nó</li>
        <li><i className="l-bad" /> Xếp sai thứ tự</li>
        <li><i className="l-retake" /> Học lại</li>
        <li><i className="l-late" /> Chậm kỳ</li>
        <li><i className="l-ojt" /> Sau OJT: cần qua OJT</li>
        <li><i className="l-hard" /> Môn khó</li>
      </ul>
      <div className="pwm-scroll">
        <div className="pwm-canvas" style={{ width: layout.width, height: layout.height }}>
          {columns.map((c, ci) => (
            <div key={c.term} className={cn('pwm-col', termIndex(c.term)! > dl && 'is-late', c.term === deadline && 'is-deadline')} style={{ left: ci * (COL_W + GAP_X), width: COL_W, height: layout.height }}>
              <b>{c.term}</b>
              <span>{c.credits} TC</span>
            </div>
          ))}
          <span className="pwm-b3" style={{ top: layout.b3Top - 22 }}>
            Block 3
          </span>
          <svg className="pwm-svg" width={layout.width} height={layout.height} aria-hidden>
            <defs>
              <marker id="pwm-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L8,4 L0,8 z" className="pwm-arrow" />
              </marker>
            </defs>
            {layout.edges.map((e) => {
              const a = layout.nodes.get(e.from)!;
              const b = layout.nodes.get(e.to)!;
              const x1 = a.x + COL_W;
              const y1 = a.y + NODE_H / 2;
              const x2 = b.x;
              const y2 = b.y + NODE_H / 2;
              const dx = Math.max(40, Math.abs(x2 - x1) / 2);
              const on = !chain || (chain.has(e.from) && chain.has(e.to));
              return (
                <path
                  key={`${e.from}>${e.to}`}
                  d={`M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`}
                  className={cn('pwm-edge', e.bad && 'is-bad', chain && on && 'is-on', !on && 'is-dim')}
                  markerEnd="url(#pwm-arrow)"
                />
              );
            })}
          </svg>
          {[...layout.nodes.values()].map((n) => (
            <button
              key={n.item.code}
              type="button"
              className={cn('pwm-node', `is-${n.item.kind}`, n.item.issues.length && 'is-bad', chain && !chain.has(n.item.code) && 'is-dim', hover === n.item.code && 'is-hover')}
              style={{ left: n.x, top: n.y, width: COL_W, height: NODE_H }}
              onClick={() => setHover((h) => (h === n.item.code ? null : n.item.code))}
              title={[n.item.name, ...n.item.why, ...n.item.issues].join('\n')}
            >
              <b>
                {n.item.code}
                {(n.item.difficulty ?? 0) >= 4 && <i className="pwm-hard" aria-label="Khó" />}
              </b>
              <span>{n.item.name}</span>
              {n.afterOjt && <em className="pwm-ojt">Sau OJT</em>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
