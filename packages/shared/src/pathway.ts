import { evaluatePlan, type PlannerGrade, type PlannerSubject, type Requirement } from './planner.js';
import { TERM_SEASONS } from './studentId.js';

/*
 * Graduation pathway: schedules every subject still owed, term by term, so the
 * student finishes no later than their cohort's on-campus term (K18 → SU29,
 * inclusive). Rules it follows:
 *
 * - Terms run SP → SU → FA. Each term has Block 10 (1–7 subjects) then Block 3
 *   (1–3 subjects). A failed Coursera subject only needs its exam again at the
 *   end of Block 10, so it may be an 8th Block 10 item.
 * - Block 3 never gets a subject marked "ít hoặc không có lớp block 3", nor a
 *   Coursera subject (assessed in Block 10 only). It may take a subject from a
 *   later curriculum term early once its prerequisites are passed.
 * - Prerequisites are checked with the programme's own requirement rules
 *   (including "kỳ 1–5 nợ tối đa 2 môn" for OJT). For OJT, at most one of the
 *   owed subjects may be a failed one. OJT takes Block 10 alone; Block 3 may
 *   still hold subjects.
 * - Of a subject and its alternatives only one is taken; a choice group counts once.
 * - Priority: failed subjects, then the longest chain of subjects waiting on
 *   it, then curriculum order. Difficulty 5 (and 4) goes to Block 10, leaving
 *   Block 3 of the same term to retake it when it is offered there.
 * - Pace "balanced" spreads the load to finish one term before the deadline
 *   when possible; "fast" fills every block.
 */

export type Season = (typeof TERM_SEASONS)[number];
export type Pace = 'balanced' | 'fast';

/** "FA26" ↔ an ordinal that counts terms. */
export function termIndex(code: string): number | null {
  const m = /^(SP|SU|FA)(\d{2})$/.exec(code.trim().toUpperCase());
  return m ? Number(m[2]) * 3 + TERM_SEASONS.indexOf(m[1] as Season) : null;
}
export const termCode = (i: number) => `${TERM_SEASONS[((i % 3) + 3) % 3]}${String(Math.floor(i / 3)).padStart(2, '0')}`;

/** The term a date falls in: SP Jan–Apr, SU May–Aug, FA Sep–Dec. */
export function termAt(d = new Date()): string {
  const s: Season = d.getMonth() < 4 ? 'SP' : d.getMonth() < 8 ? 'SU' : 'FA';
  return `${s}${String(d.getFullYear() % 100).padStart(2, '0')}`;
}

/** FPT: K18 must be on campus in SU29, one year later per cohort. */
export const onCampusTermFor = (cohort: number) => `SU${String(29 + (cohort - 18)).padStart(2, '0')}`;

export interface PathwaySubject extends PlannerSubject {
  difficulty?: number | null;
  coursera?: 'required' | 'bonus' | null;
  block3Rare?: boolean;
  alternatives?: string[];
}

export interface PathwayGrade extends PlannerGrade {
  /** Passed (or being taken) as this alternative code. */
  takenAs?: string | null;
}

export type PathItemKind = 'new' | 'retake' | 'coursera_exam' | 'in_progress' | 'ojt';

export interface PathItem {
  code: string;
  name: string;
  credits: number;
  kind: PathItemKind;
  difficulty: number | null;
  coursera: boolean;
  block3Rare: boolean;
  /** Curriculum term, to show when a subject is taken early. */
  termNo: number | null;
  alternatives: string[];
  /** Why it is here, short. */
  why: string[];
  /** Placed by hand (dragged). */
  pinned?: boolean;
  /** Rules this placement breaks; empty when fine. */
  issues: string[];
}

export type BlockName = 'b10' | 'b3';
/** Placements the student made by hand: code → term + block. */
export type PathPins = Record<string, { term: string; block: BlockName }>;

export interface PathTerm {
  term: string;
  /** 1-based count from the start term. */
  n: number;
  block10: PathItem[];
  block3: PathItem[];
  credits: number;
  notes: string[];
  /** Rules this term breaks (too many subjects…). */
  issues: string[];
}

export interface PathwayInput {
  subjects: PathwaySubject[];
  grades: PathwayGrade[];
  startTerm: string;
  /** Last term allowed (inclusive). */
  deadlineTerm: string;
  /** Term being studied now: in-progress subjects sit in it. */
  currentTerm?: string;
  pace?: Pace;
  passMark?: number;
  block10Max?: number;
  block3Max?: number;
  /** Balanced pace: subjects per term to aim for (searched by bestPathway). */
  load?: number;
  /** Hand placements; the rest of the plan flows around them. */
  pins?: PathPins;
}

export interface PathwayResult {
  pace: Pace;
  /** Subjects per term aimed for. */
  load: number;
  terms: PathTerm[];
  finishTerm: string | null;
  deadlineTerm: string;
  onTime: boolean;
  /** Terms left between finishing and the deadline (negative when late). */
  slack: number | null;
  /** Subjects still owed at the start. */
  owed: number;
  owedCredits: number;
  /** Subjects the plan could not place, with the reason. */
  stuck: Array<{ code: string; name: string; reason: string }>;
  warnings: string[];
  /** What the plan assumed. */
  assumptions: string[];
}

const ASSUMED_SCORE = 7;

export function planPathway(input: PathwayInput): PathwayResult {
  const passMark = input.passMark ?? 5;
  const pace = input.pace ?? 'balanced';
  const B10 = input.block10Max ?? 7;
  const B3 = input.block3Max ?? 3;
  const start = termIndex(input.startTerm);
  const deadline = termIndex(input.deadlineTerm);
  const current = input.currentTerm ? termIndex(input.currentTerm) : null;
  if (start === null || deadline === null) throw new Error('Kỳ không hợp lệ');

  const subjects = input.subjects;
  const byCode = new Map(subjects.map((s) => [s.code, s]));
  const grades = new Map(input.grades.map((g) => [g.subjectId, { ...g }]));
  const gradeOf = (s: PathwaySubject) => grades.get(s.id);
  const passedNow = (s: PathwaySubject) => {
    const g = gradeOf(s);
    return Boolean(g && !g.inProgress && g.score10 != null && g.score10 >= passMark && g.criteriaMet !== false);
  };
  const failedNow = (s: PathwaySubject) => {
    const g = gradeOf(s);
    return Boolean(g && !g.inProgress && g.score10 != null && !passedNow(s));
  };

  // What still has to be taken: required subjects, a choice group once.
  const groupsDone = new Set(subjects.filter((s) => s.choiceGroup && (passedNow(s) || gradeOf(s)?.inProgress)).map((s) => s.choiceGroup!));
  const groupPick = new Map<string, PathwaySubject>();
  for (const s of subjects) {
    if (!s.choiceGroup || groupsDone.has(s.choiceGroup)) continue;
    const cur = groupPick.get(s.choiceGroup);
    if (!cur || (failedNow(s) && !failedNow(cur))) groupPick.set(s.choiceGroup, s);
  }
  const counts = (s: PathwaySubject) => (s.choiceGroup ? groupPick.get(s.choiceGroup)?.id === s.id : s.isRequired !== false);
  const inProgress = subjects.filter((s) => gradeOf(s)?.inProgress);
  const owedList = subjects.filter((s) => counts(s) && !passedNow(s));
  const todo = new Set(owedList.filter((s) => !gradeOf(s)?.inProgress).map((s) => s.code));

  // In-progress subjects: done at the end of the current term (the plan's first term when it is the current one).
  const assumptions: string[] = [`Mỗi môn trong lộ trình được tính là qua (giả định ${ASSUMED_SCORE} điểm) để xét môn tiên quyết.`];
  const markPassed = (s: PathwaySubject) => grades.set(s.id, { subjectId: s.id, score10: ASSUMED_SCORE, criteriaMet: true });
  const firstHoldsCurrent = current !== null && current === start;
  if (!firstHoldsCurrent) {
    for (const s of inProgress) markPassed(s);
    if (inProgress.length) assumptions.push(`${inProgress.length} môn đang học được tính là qua trước ${input.startTerm}.`);
  }

  // How many subjects wait on each one (longest chain), to schedule bottlenecks first.
  const dependents = new Map<string, string[]>();
  const codesOf = (r: Requirement): string[] =>
    r.kind === 'subject' ? r.codes : r.kind === 'avgScore' ? r.groups.flat() : r.kind === 'maxDebt' ? [] : r.of.flatMap(codesOf);
  for (const s of subjects) for (const r of s.requirements ?? []) for (const c of new Set(codesOf(r))) dependents.set(c, [...(dependents.get(c) ?? []), s.code]);
  // A maxDebt rule (OJT) waits on every owed subject of those terms.
  for (const s of subjects)
    for (const r of s.requirements ?? [])
      if (r.kind === 'maxDebt') for (const t of subjects.filter((x) => x.termNo != null && r.terms.includes(x.termNo))) dependents.set(t.code, [...(dependents.get(t.code) ?? []), s.code]);
  const depthMemo = new Map<string, number>();
  const depth = (code: string, seen = new Set<string>()): number => {
    if (depthMemo.has(code)) return depthMemo.get(code)!;
    if (seen.has(code)) return 0;
    seen.add(code);
    const d = 1 + Math.max(0, ...(dependents.get(code) ?? []).filter((c) => todo.has(c)).map((c) => depth(c, seen)));
    depthMemo.set(code, d);
    return d;
  };

  const isOjt = (s: PathwaySubject) => /^OJT/i.test(s.code) || (s.requirements ?? []).some((r) => r.kind === 'maxDebt');
  const hard = (s: PathwaySubject) => (s.difficulty ?? 0) >= 4;
  const block3Ok = (s: PathwaySubject) => !s.block3Rare && !s.coursera && !isOjt(s);

  // Eligible now, with the programme's rules on the simulated record.
  const eligible = (): Set<string> => {
    const sum = evaluatePlan(subjects, [...grades.values()], { passMark });
    const out = new Set<string>();
    for (const r of sum.results) {
      if (!todo.has(r.code)) continue;
      const s = byCode.get(r.code)!;
      if (r.status === 'failed') {
        out.add(r.code);
        continue;
      }
      if (r.status !== 'available') continue;
      if (isOjt(s)) {
        // At most one of the owed subjects of those terms may be a failed one.
        const terms = (s.requirements ?? []).flatMap((q) => (q.kind === 'maxDebt' ? q.terms : []));
        const owedFailed = subjects.filter((x) => x.termNo != null && terms.includes(x.termNo) && !x.choiceGroup && failedNow(x) && !passedSim(x)).length;
        if (owedFailed > 1) continue;
      }
      out.add(r.code);
    }
    return out;
  };
  const passedSim = (s: PathwaySubject) => {
    const g = grades.get(s.id);
    return Boolean(g && !g.inProgress && g.score10 != null && g.score10 >= passMark && g.criteriaMet !== false);
  };

  const priority = (s: PathwaySubject) =>
    (failedNow(s) ? 1000 : 0) + depth(s.code) * 60 + (isOjt(s) ? 200 : 0) + (s.block3Rare || s.coursera ? 25 : 0) - (s.termNo ?? 9) * 20 + (s.difficulty ?? 3) * 2;

  const itemOf = (s: PathwaySubject, kind: PathItemKind, why: string[]): PathItem => ({
    code: s.code,
    name: s.nameVi || s.name,
    credits: s.credits,
    kind,
    difficulty: s.difficulty ?? null,
    coursera: Boolean(s.coursera),
    block3Rare: Boolean(s.block3Rare),
    termNo: s.termNo ?? null,
    alternatives: s.alternatives ?? [],
    why,
    issues: [],
  });

  const pins: PathPins = {};
  for (const [c, p] of Object.entries(input.pins ?? {})) if (todo.has(c) && termIndex(p.term) !== null && termIndex(p.term)! >= start) pins[c] = p;
  const pinnedLater = (c: string, _t: number) => Boolean(pins[c]);
  const lastPin = Math.max(-1, ...Object.values(pins).map((p) => termIndex(p.term)!));

  const terms: PathTerm[] = [];
  const warnings: string[] = [];
  let finish: number | null = todo.size === 0 && (!firstHoldsCurrent || !inProgress.length) ? start - 1 : null;
  const horizon = Math.max(deadline, start, lastPin) + 9;

  for (let t = start; t <= horizon && (todo.size > 0 || (t === start && firstHoldsCurrent && inProgress.length)); t++) {
    const left = Math.max(1, deadline - t + 1);
    const term: PathTerm = { term: termCode(t), n: t - start + 1, block10: [], block3: [], credits: 0, notes: [], issues: [] };
    const pinnedHere = (b: BlockName) => [...todo].filter((c) => pins[c]?.block === b && termIndex(pins[c]!.term) === t).map((c) => byCode.get(c)!);
    const take = (s: PathwaySubject) => {
      todo.delete(s.code);
      markPassed(s);
    };

    // Subjects being studied right now sit in Block 10 of the current term.
    if (t === start && firstHoldsCurrent) for (const s of inProgress) term.block10.push(itemOf(s, 'in_progress', ['Đang học']));

    const nowTermNo = Math.min(99, ...[...todo].map((c) => byCode.get(c)!.termNo ?? 99));
    // How much to take this term.
    const longest = Math.max(0, ...[...todo].map((c) => depth(c)));
    const behind = longest > left;
    const target = pace === 'fast' || behind ? B10 + B3 : Math.min(B10 + B3, input.load ?? Math.max(2, Math.ceil(todo.size / Math.max(1, left - (left >= 3 ? 1 : 0)))));
    if (behind) warnings.push(`${termCode(t)}: chuỗi môn tiên quyết còn ${longest} kỳ nhưng chỉ còn ${left} kỳ tới hạn — xếp tối đa.`);

    // Block 10: hand placements first, then the rest by priority.
    for (const s of pinnedHere('b10')) {
      term.block10.push({ ...itemOf(s, isOjt(s) ? 'ojt' : failedNow(s) ? (s.coursera ? 'coursera_exam' : 'retake') : 'new', ['Bạn tự xếp']), pinned: true });
      if (!isOjt(s)) take(s);
      else todo.delete(s.code);
    }
    const pinnedOjt = term.block10.find((x) => x.kind === 'ojt' && x.pinned);
    const el10 = [...eligible()].map((c) => byCode.get(c)!).filter((s) => !pinnedLater(s.code, t)).sort((a, b) => priority(b) - priority(a));
    const ojt = pinnedOjt ? byCode.get(pinnedOjt.code) : term.block10.some((x) => x.pinned) ? undefined : el10.find(isOjt);
    let hardCount = 0;
    if (pinnedOjt) {
      // Placed by hand above.
    } else if (ojt) {
      term.block10.push(itemOf(ojt, 'ojt', ['Đủ điều kiện OJT: kỳ thực tập chiếm trọn Block 10']));
      // Still under way in Block 3: nothing that needs it opens before the term ends.
      todo.delete(ojt.code);
    } else {
      // Keep subjects that have Block 3 classes for Block 3 rather than piling them into Block 10:
      // roughly a third of the term's load, up to 3.
      const for3 = el10
        .filter((s) => block3Ok(s) && !hard(s))
        .sort((a, b) => (a.difficulty ?? 3) - (b.difficulty ?? 3) || priority(a) - priority(b));
      const share3 = Math.max(1, Math.round(target * 0.35));
      const expected3 = Math.min(B3, share3, for3.length);
      const saved = new Set(for3.slice(0, expected3).map((s) => s.code));
      const cap10 = Math.max(1, Math.min(B10, target - expected3));
      // Coursera is assessed together at the end of Block 10: at most two new ones a term,
      // and one re-exam may come on top of the seven subjects.
      const courseraNewMax = behind ? 3 : 2;
      let normal = term.block10.filter((x) => x.kind !== 'in_progress' && x.kind !== 'coursera_exam').length;
      let extraExam = false;
      let courseraNew = 0;
      for (const s of el10) {
        if (saved.has(s.code) && el10.length > saved.size) continue;
        if (failedNow(s) && s.coursera) {
          // Only the exam again, at the end of Block 10.
          if (normal < cap10) normal++;
          else if (!extraExam && normal < B10 + 1) extraExam = true;
          else continue;
          term.block10.push(itemOf(s, 'coursera_exam', ['Coursera đã học: chỉ thi lại cuối Block 10']));
          take(s);
          continue;
        }
        if (normal >= cap10) continue;
        if (s.coursera && courseraNew >= courseraNewMax) continue;
        // At most two hard subjects at once unless they are urgent.
        if (hard(s) && hardCount >= 2 && (pace === 'balanced' || depth(s.code) < left - 1)) continue;
        const why: string[] = [];
        if (failedNow(s)) why.push('Học lại môn chưa qua');
        if (s.coursera) why.push('Coursera học lần đầu phải ở Block 10');
        if (s.block3Rare) why.push('Ít/không có lớp Block 3');
        if ((s.difficulty ?? 0) >= 5) why.push('Khó nhất: học Block 10 để còn Block 3 học lại');
        if (depth(s.code) >= 3) why.push(`Mở đường cho ${depth(s.code) - 1} kỳ sau`);
        if (!why.length && s.termNo) why.push(`Kỳ ${s.termNo} theo chương trình`);
        term.block10.push(itemOf(s, failedNow(s) ? 'retake' : 'new', why));
        if (hard(s)) hardCount++;
        if (s.coursera) courseraNew++;
        normal++;
        take(s);
      }
      const nC = term.block10.filter((x) => x.coursera).length;
      if (nC >= 2) term.notes.push(`${nC} môn Coursera cùng thi cuối Block 10: làm khoá Coursera sớm, đừng dồn tới tuần thi.`);
    }

    // Block 3: after Block 10 results, so subjects just passed open others (even from later terms).
    for (const s of pinnedHere('b3')) {
      term.block3.push({ ...itemOf(s, failedNow(s) ? 'retake' : 'new', ['Bạn tự xếp']), pinned: true });
      take(s);
    }
    const el3 = [...eligible()]
      .map((c) => byCode.get(c)!)
      .filter((s) => block3Ok(s) && !pinnedLater(s.code, t) && ((s.difficulty ?? 0) < 5 || behind))
      .sort((a, b) => (failedNow(b) ? 1 : 0) - (failedNow(a) ? 1 : 0) || depth(b.code) - depth(a.code) || (a.difficulty ?? 3) - (b.difficulty ?? 3) || (a.termNo ?? 9) - (b.termNo ?? 9));
    // Leave room to retake a hard Block 10 subject that has Block 3 classes.
    const retakeable = term.block10.filter((x) => x.kind !== 'in_progress' && (x.difficulty ?? 0) >= 4 && !x.block3Rare && !x.coursera);
    const reserve = pace === 'balanced' ? Math.min(1, retakeable.length) : 0;
    const want3 = Math.max(1, Math.round(target * 0.35), target - term.block10.filter((x) => x.kind !== 'coursera_exam').length);
    const cap3 = Math.max(el3.length && !term.block3.length ? 1 : 0, Math.min(B3 - reserve, want3) - term.block3.length);
    for (const s of el3.slice(0, Math.max(0, cap3))) {
      const why: string[] = [];
      if (failedNow(s)) why.push('Học lại môn chưa qua');
      if (s.termNo && s.termNo > nowTermNo) why.push(`Học sớm môn kỳ ${s.termNo}: đã đủ tiên quyết`);
      if (!why.length) why.push('Có lớp Block 3');
      term.block3.push(itemOf(s, failedNow(s) ? 'retake' : 'new', why));
      take(s);
    }
    if (retakeable.length) term.notes.push(`Nếu trượt ${retakeable.map((x) => x.code).join(', ')}: học lại ngay Block 3 kỳ này${reserve ? ' (đã chừa chỗ)' : ''}.`);
    const rareHard = term.block10.filter((x) => (x.difficulty ?? 0) >= 4 && x.block3Rare);
    if (rareHard.length) term.notes.push(`${rareHard.map((x) => x.code).join(', ')} khó và ít/không có lớp Block 3: trượt sẽ phải đợi kỳ sau — dồn sức cho môn này.`);
    if (!term.block3.length && todo.size) term.notes.push('Block 3 chưa có môn nào đủ điều kiện và có lớp Block 3.');

    if (ojt) markPassed(ojt);
    term.credits = [...term.block10, ...term.block3].filter((x) => x.kind !== 'coursera_exam').reduce((a, x) => a + x.credits, 0);
    if (!term.block10.length && !term.block3.length && t < lastPin) {
      terms.push(term);
      continue;
    }
    if (!term.block10.length && !term.block3.length) {
      // Nothing can move now: stop unless a hand placement waits further on.
      if (t >= lastPin) break;
    }
    terms.push(term);
    if (todo.size === 0) finish = t;
  }

  validate(terms, subjects, input.grades, { passMark, deadline, B10, B3, current: firstHoldsCurrent ? start : null });
  const stuck = [...todo].map((c) => {
    const s = byCode.get(c)!;
    const r = evaluatePlan(subjects, [...grades.values()], { passMark }).results.find((x) => x.code === c);
    const miss = r?.checks.filter((k) => !k.ok).map((k) => k.text).join('; ');
    return { code: c, name: s.nameVi || s.name, reason: miss ? `Chưa đạt: ${miss}` : 'Không xếp được trong thời gian cho phép' };
  });
  const onTime = finish !== null && finish <= deadline && stuck.length === 0;
  if (finish !== null && finish > deadline) warnings.unshift(`Lộ trình xong ở ${termCode(finish)}, trễ ${finish - deadline} kỳ so với hạn ${input.deadlineTerm}.`);
  return {
    pace,
    load: input.load ?? 0,
    terms,
    finishTerm: finish !== null ? termCode(finish) : null,
    deadlineTerm: input.deadlineTerm,
    onTime,
    slack: finish !== null ? deadline - finish : null,
    owed: owedList.length,
    owedCredits: owedList.reduce((a, s) => a + s.credits, 0),
    stuck,
    warnings: [...new Set(warnings)],
    assumptions,
  };
}

/**
 * The lightest plan that still leaves a term spare before the deadline:
 * tries 3, 4, … subjects per term and keeps the first that finishes with a
 * spare term (or, failing that, on time); otherwise the fastest plan.
 */
export function bestPathway(input: Omit<PathwayInput, 'pace' | 'load'>, pace: Pace = 'balanced'): PathwayResult {
  const fast = planPathway({ ...input, pace: 'fast' });
  if (pace === 'fast') return fast;
  let onTime: PathwayResult | null = null;
  for (let load = 3; load <= (input.block10Max ?? 7) + (input.block3Max ?? 3); load++) {
    const r = planPathway({ ...input, pace: 'balanced', load });
    if (r.stuck.length) continue;
    if (r.slack !== null && r.slack >= 1) return r;
    if (r.onTime && !onTime) onTime = r;
  }
  return onTime ?? fast;
}

/**
 * Marks what breaks the rules in a plan (after hand edits): prerequisites not
 * passed before, Block 3 limits, Coursera in Block 3, counts, the deadline.
 */
function validate(
  terms: PathTerm[],
  subjects: PathwaySubject[],
  grades0: PathwayGrade[],
  o: { passMark: number; deadline: number; B10: number; B3: number; current: number | null },
) {
  const byCode = new Map(subjects.map((s) => [s.code, s]));
  const grades = new Map(grades0.map((g) => [g.subjectId, { ...g }]));
  const pass = (code: string) => {
    const s = byCode.get(code);
    if (s) grades.set(s.id, { subjectId: s.id, score10: ASSUMED_SCORE, criteriaMet: true });
  };
  for (const g of grades0) if (g.inProgress && o.current === null) {
    const s = subjects.find((x) => x.id === g.subjectId);
    if (s) pass(s.code);
  }
  const statusNow = () => new Map(evaluatePlan(subjects, [...grades.values()], { passMark: o.passMark }).results.map((r) => [r.code, r]));
  for (const t of terms) {
    const idx = termIndex(t.term)!;
    const check = (items: PathItem[], block: BlockName) => {
      const st = statusNow();
      for (const x of items) {
        if (x.kind === 'in_progress') continue;
        const r = st.get(x.code);
        if (r && r.status !== 'available' && r.status !== 'failed' && r.status !== 'passed') {
          const miss = r.checks.filter((k) => !k.ok).map((k) => k.text);
          x.issues.push(`Chưa đủ điều kiện: ${miss.join('; ') || 'môn tiên quyết'}`);
        }
        if (block === 'b3') {
          if (x.block3Rare) x.issues.push('Môn ít hoặc không có lớp Block 3');
          if (x.coursera) x.issues.push('Coursera chỉ học / thi ở Block 10');
          if (x.kind === 'ojt') x.issues.push('OJT học ở Block 10');
        }
        if (idx > o.deadline) x.issues.push('Sau hạn chót kỳ học tại trường');
      }
    };
    check(t.block10, 'b10');
    const ojt = t.block10.find((x) => x.kind === 'ojt');
    for (const x of t.block10) if (x.kind !== 'ojt') pass(x.code);
    check(t.block3, 'b3');
    for (const x of t.block3) pass(x.code);
    if (ojt) pass(ojt.code);
    const exams = t.block10.filter((x) => x.kind === 'coursera_exam').length;
    const all10 = t.block10.length;
    if (all10 > o.B10 + (exams ? 1 : 0)) t.issues.push(exams ? `Block 10 quá ${o.B10} môn (thêm tối đa 1 môn thi lại Coursera)` : `Block 10 quá ${o.B10} môn`);
    if (t.block3.length > o.B3) t.issues.push(`Block 3 quá ${o.B3} môn`);
    if (ojt && t.block10.some((x) => x.kind !== 'ojt' && x.kind !== 'in_progress')) t.issues.push('Kỳ OJT: Block 10 chỉ có OJT');
  }
}
