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

/**
 * NVQS (nghĩa vụ quân sự): K18 is called from FA26, K19 from FA27, K20 from FA28, one year later
 * per cohort. Null before K18.
 */
export const nvqsTermFor = (cohort: number) => (cohort >= 18 ? `FA${String(26 + (cohort - 18)).padStart(2, '0')}` : null);

/**
 * NVQS calls come in FA terms, every year from the cohort's first one until the year the student
 * turns 27 (entering at 18: K18 is born in 2004, so FA31). Selected in an FA term, the student
 * leaves in the next SP (selected FA27 → SP28), so that FA term can still be studied.
 */
export function nvqsCallsFor(cohort: number): { first: string; last: string } | null {
  const first = nvqsTermFor(cohort);
  if (!first) return null;
  const born = 2004 + (cohort - 18);
  return { first, last: `FA${String((born + 27) % 100).padStart(2, '0')}` };
}

/** The first NVQS call at or after `from`, or null when the calls are over. */
export function nextNvqsCall(cohort: number, from: string): string | null {
  const calls = nvqsCallsFor(cohort);
  const f = termIndex(from);
  if (!calls || f === null) return null;
  const first = termIndex(calls.first)!;
  const last = termIndex(calls.last)!;
  for (let i = Math.max(first, f); i <= last; i++) if (i % 3 === 2) return termCode(i);
  return null;
}

/** The term a student selected in an FA call leaves in: the next SP. */
export const nvqsLeaveTerm = (call: string) => termCode(termIndex(call)! + 1);

export interface PathwaySubject extends PlannerSubject {
  difficulty?: number | null;
  coursera?: 'required' | 'bonus' | null;
  block3Rare?: boolean;
  alternatives?: string[];
}

export interface PathwayGrade extends PlannerGrade {
  /** Passed (or being taken) as this alternative code. */
  takenAs?: string | null;
  /** The student's own term (kỳ) when they took it. */
  termNo?: number | null;
}

/** "late" (chậm kỳ): never taken though its curriculum term has passed; "retake" (học lại): failed. */
export type PathItemKind = 'new' | 'retake' | 'late' | 'coursera_exam' | 'in_progress' | 'ojt';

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
  /** The alternatives are options of which exactly one is taken (graduation project…). */
  chooseOne?: boolean;
  /** Graduation project or thesis. */
  project?: boolean;
  /** Học vượt: a later curriculum term's subject taken early so the plan meets its goal. */
  ahead?: boolean;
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
  /** Block 3 seat kept free to retake these hard Block 10 subjects if they are failed. */
  reserved3?: string[];
  /** Subjects this Block 3 could also take (open, with Block 3 classes) though planned later. */
  options3?: PathItem[];
  /**
   * Main-term plans: the curriculum term (kỳ chính) this term studies whole; null for a term that
   * only clears debt (học bù). Undefined in the other plans.
   */
  mainKy?: number | null;
  /** The main term is being studied now (its subjects are in progress). */
  mainNow?: boolean;
}

export interface PathwayInput {
  subjects: PathwaySubject[];
  grades: PathwayGrade[];
  startTerm: string;
  /** Last term allowed (inclusive): the goal the plan is measured against. */
  deadlineTerm: string;
  /**
   * The cohort's real last on-campus term, when the goal is earlier (finish before NVQS): only a
   * subject after this one is a broken rule; after the goal it is just late against the goal.
   */
  hardDeadlineTerm?: string;
  /** Term being studied now: in-progress subjects sit in it. */
  currentTerm?: string;
  pace?: Pace;
  passMark?: number;
  block10Max?: number;
  block3Max?: number;
  /** Balanced pace: subjects per term to aim for (searched by bestPathway). */
  load?: number;
  /**
   * How many curriculum terms ahead a plan term may reach: 0 keeps every subject in its own
   * curriculum term's turn (MLN111, kỳ 8, waits for the term-8 turn). bestPathway raises it
   * only when the deadline needs it.
   */
  ahead?: number;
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
  /**
   * "main": the student owes subjects, so every curriculum term is kept whole and the debt is added
   * around it. "free": the subjects are spread to the deadline.
   */
  mode?: 'main' | 'free';
  /** Main-term plans: what is owed from before, by kind. */
  debt?: { retake: string[]; late: string[]; firstKy: number; lastKy: number };
  /** Subjects taken ahead of their curriculum term (học vượt) to meet the goal. */
  ahead?: string[];
  /** When even học vượt cannot finish earlier: the last term and what holds it there. */
  limit?: { term: string; codes: string[] };
}

/**
 * Học vượt: a later term's subject may be taken early only when it has Block 3 classes (not marked
 * ít/không có lớp Block 3), is not OJT or graduation work, and its prerequisites are passed (or
 * planned before it). Coursera courses qualify too, in Block 10.
 */
const canGoAhead = (s: PathwaySubject) => !s.block3Rare && !/^OJT/i.test(s.code) && !(s.requirements ?? []).some((r) => r.kind === 'maxDebt') && !isProject(s);

const ASSUMED_SCORE = 7;

/**
 * A Coursera course (FPT codes ending in a digit and "c": SSL101c, WED201c…): studied online
 * in Block 10 and examined at its end. A subject that only needs a Coursera certificate
 * (the coursera flag on a normal class) is taught as usual.
 */
export const isCourseraCourse = (s: Pick<PathwaySubject, 'code'>) => /\dc$/i.test(s.code);

/** A graduation project or thesis: never in Block 3. */
export const isProject = (s: Pick<PathwaySubject, 'code' | 'name' | 'nameVi' | 'choiceGroup' | 'alternatives'>) =>
  /^SE_GRA|GRA_ELE|49\d$/i.test(s.code) ||
  /^EXE40\d$/i.test(s.code) ||
  /đồ án|khoá luận|khóa luận|capstone|graduation/i.test(`${s.nameVi ?? ''} ${s.name}`) ||
  (s.alternatives ?? []).some((a) => /49\d$/.test(a));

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
  // Graduation work (đồ án, khoá luận) runs a whole Block 10 and is never offered in Block 3.
  const groupsDone = new Set(subjects.filter((s) => s.choiceGroup && (passedNow(s) || gradeOf(s)?.inProgress)).map((s) => s.choiceGroup!));
  const groupPick = new Map<string, PathwaySubject>();
  for (const s of subjects) {
    if (!s.choiceGroup || groupsDone.has(s.choiceGroup)) continue;
    const cur = groupPick.get(s.choiceGroup);
    const better = !cur || (failedNow(s) && !failedNow(cur)) || (!failedNow(cur) && (s.alternatives?.length ?? 0) > (cur.alternatives?.length ?? 0));
    if (better) groupPick.set(s.choiceGroup, s);
  }
  // A choice group's item lists every way to complete it.
  const groupOptions = new Map<string, string[]>();
  for (const [g, pick] of groupPick) {
    const all = subjects.filter((x) => x.choiceGroup === g).flatMap((x) => [x.code, ...(x.alternatives ?? [])]);
    groupOptions.set(pick.code, [...new Set(all)].filter((c) => c !== pick.code));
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

  // Subjects of the same curriculum term and the same code letters (MLN111 + MLN122) are taken
  // together, in the same term and block, while neither has been attempted.
  const letters = (c: string) => /^[A-Z]+/i.exec(c)?.[0]?.toUpperCase() ?? c;
  const partnerOf = (s: PathwaySubject): PathwaySubject | undefined => {
    if (s.termNo == null || failedNow(s) || !todo.has(s.code)) return undefined;
    return subjects.find((o) => o.code !== s.code && todo.has(o.code) && o.termNo === s.termNo && letters(o.code) === letters(s.code) && !failedNow(o) && !o.choiceGroup && counts(o));
  };
  const isOjt = (s: PathwaySubject) => /^OJT/i.test(s.code) || (s.requirements ?? []).some((r) => r.kind === 'maxDebt');
  const hard = (s: PathwaySubject) => (s.difficulty ?? 0) >= 4;
  const block3Ok = (s: PathwaySubject) => !s.block3Rare && !isCourseraCourse(s) && !isOjt(s) && !isProject(s);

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
      out.add(r.code);
    }
    return out;
  };
  const passedSim = (s: PathwaySubject) => {
    const g = grades.get(s.id);
    return Boolean(g && !g.inProgress && g.score10 != null && g.score10 >= passMark && g.criteriaMet !== false);
  };

  const priority = (s: PathwaySubject) =>
    // Retakes first, then the curriculum's own term order; within a term, what opens the most.
    (failedNow(s) ? 100000 : 0) - (s.termNo ?? 9) * 1000 + depth(s.code) * 20 + (s.block3Rare || isCourseraCourse(s) ? 5 : 0) + (s.difficulty ?? 3);

  const itemOf = (s: PathwaySubject, kind: PathItemKind, why: string[]): PathItem => ({
    code: s.code,
    name: s.nameVi || s.name,
    credits: s.credits,
    kind,
    difficulty: s.difficulty ?? null,
    coursera: isCourseraCourse(s),
    block3Rare: Boolean(s.block3Rare),
    termNo: s.termNo ?? null,
    alternatives: groupOptions.get(s.code) ?? s.alternatives ?? [],
    chooseOne: groupOptions.has(s.code) || isProject(s) ? true : undefined,
    project: isProject(s) || undefined,
    why,
    issues: [],
  });

  const pins: PathPins = {};
  for (const [c, p] of Object.entries(input.pins ?? {})) if (todo.has(c) && termIndex(p.term) !== null && termIndex(p.term)! >= start) pins[c] = p;
  const pinnedLater = (c: string, _t: number) => Boolean(pins[c]);
  const lastPin = Math.max(-1, ...Object.values(pins).map((p) => termIndex(p.term)!));

  const terms: PathTerm[] = [];
  const warnings: string[] = [];
  const optionsAt = new Map<string, string[]>();
  const ojtInfo = new Map<string, { owed: string[]; max: number }>();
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

    // The curriculum term this plan term is working on: the earliest term still owed (not counting
    // retakes or OJT). Block 10 keeps to it (unless the deadline needs more); Block 3 may take a
    // later term's subject early once its prerequisites are passed.
    const openNow = eligible();
    const nowTermNo = Math.min(99, ...[...todo].map((c) => byCode.get(c)!).filter((x) => !failedNow(x) && !isOjt(x)).map((x) => x.termNo ?? 99));
    const ahead = pace === 'fast' ? 9 : (input.ahead ?? 9);
    // Subjects of a later curriculum term are only offered as Block 3 options (the student
    // decides), unless the deadline makes the planner reach ahead.
    const inTurn = (x: PathwaySubject, _block: BlockName) =>
      failedNow(x) || isOjt(x) || x.termNo == null || x.termNo <= nowTermNo || (x.termNo <= nowTermNo + ahead && canGoAhead(x));
    // How much to take this term.
    const longest = Math.max(0, ...[...todo].map((c) => depth(c)));
    const behind = longest > left;
    // Balanced: spread what is left evenly over the terms up to one before the deadline,
    // never above the load being tried. A project counts as two subjects (a whole term's work).
    const units = [...todo].reduce((a, c) => a + (isProject(byCode.get(c)!) ? 2 : 1), 0);
    const even = Math.max(2, Math.ceil(units / Math.max(1, left - (left >= 3 ? 1 : 0))));
    const target = pace === 'fast' || behind ? B10 + B3 : Math.min(B10 + B3, input.load ?? even);
    if (behind) warnings.push(`${termCode(t)}: chuỗi môn tiên quyết cần ${longest} kỳ nhưng chỉ còn ${left} kỳ, đã xếp tối đa.`);

    // Block 10: hand placements first, then the rest by priority.
    for (const s of pinnedHere('b10')) {
      term.block10.push({ ...itemOf(s, isOjt(s) ? 'ojt' : failedNow(s) ? (isCourseraCourse(s) ? 'coursera_exam' : 'retake') : 'new', ['Bạn tự xếp']), pinned: true });
      if (!isOjt(s)) take(s);
      else todo.delete(s.code);
    }
    const pinnedOjt = term.block10.find((x) => x.kind === 'ojt' && x.pinned);
    const el10 = [...openNow].map((c) => byCode.get(c)!).filter((s) => !pinnedLater(s.code, t) && inTurn(s, 'b10')).sort((a, b) => priority(b) - priority(a));
    const ojt = pinnedOjt ? byCode.get(pinnedOjt.code) : term.block10.some((x) => x.pinned) ? undefined : el10.find(isOjt);

    // Hand placements in Block 3.
    for (const s of pinnedHere('b3')) {
      term.block3.push({ ...itemOf(s, failedNow(s) ? 'retake' : 'new', ['Bạn tự xếp']), pinned: true });
      take(s);
    }

    // Caps. Block 10 is filled first up to a comfortable size (5 at a balanced pace); subjects that
    // have Block 3 classes overflow into Block 3 (up to 3); Block 10 then takes up to 7.
    // The term's own subjects go to Block 10 (up to 7); Block 3 takes retakes, subjects taken
    // early and what Block 10 has no room for.
    const soft10 = B10;
    // One Coursera re-exam may be an 8th Block 10 item; every other item counts toward the seven.
    let extraExam: string | null = null;
    const n10 = () => term.block10.filter((x) => x.kind !== 'in_progress' && x.code !== extraExam).length;
    const total = () => n10() + term.block3.length + term.block10.filter((x) => x.project).length;
    const courseraNewMax = behind ? 3 : 2;
    let courseraNew = term.block10.filter((x) => x.coursera && x.kind === 'new').length;
    let hardCount = term.block10.filter((x) => (x.difficulty ?? 0) >= 4).length;
    let reserved = false;
    // A hard Block 10 subject that has Block 3 classes keeps one Block 3 seat for its retake.
    const reserve3 = () => (reserved ? 1 : 0);
    const whyOf = (s: PathwaySubject, block: BlockName) => {
      const why: string[] = [];
      if (failedNow(s)) why.push('Học lại môn chưa qua');
      if (block === 'b10') {
        if (isCourseraCourse(s)) why.push('Coursera học lần đầu phải ở Block 10');
        if (s.block3Rare) why.push('Ít/không có lớp Block 3');
        if (isProject(s)) why.push('Đồ án chỉ học ở Block 10');
        else if ((s.difficulty ?? 0) >= 5) why.push('Khó nhất: học Block 10 để còn Block 3 học lại');
      } else {
        if (s.termNo && s.termNo > nowTermNo) why.push(`Học sớm môn kỳ ${s.termNo}: đã đủ tiên quyết`);
        else if (!failedNow(s)) why.push('Block 10 đã đủ môn, môn này có lớp Block 3');
      }
      // "PRO192 ≥ 4": a failed PRO192 with 4.5 still opens PRJ301.
      const floors = (r: Requirement): Array<{ code: string; min: number }> =>
        r.kind === 'subject' && typeof r.min === 'number' ? r.codes.map((c) => ({ code: c, min: r.min as number })) : r.kind === 'all' || r.kind === 'atLeast' ? r.of.flatMap(floors) : [];
      for (const f of (s.requirements ?? []).flatMap(floors)) {
        const pre = byCode.get(f.code);
        const g = pre ? input.grades.find((x) => x.subjectId === pre.id) : undefined;
        if (pre && failedNow(pre) && g?.score10 != null && g.score10 >= f.min) why.push(`${f.code} chưa qua (${g.score10}) nhưng ≥ ${f.min} nên vẫn học được`);
      }
      const p = subjects.find((o) => o.code !== s.code && o.termNo === s.termNo && letters(o.code) === letters(s.code) && !o.choiceGroup);
      if (p && !failedNow(s)) why.push(`Học cùng kỳ với ${p.code}`);
      if (depth(s.code) >= 3) why.push(`Mở đường cho ${depth(s.code) - 1} kỳ sau`);
      if (!why.length && s.termNo) why.push(`Kỳ ${s.termNo} theo chương trình`);
      return why;
    };

    if (pinnedOjt) {
      // Placed by hand above.
    } else if (ojt) {
      term.block10.push(itemOf(ojt, 'ojt', ['Đủ điều kiện OJT: kỳ thực tập chiếm trọn Block 10']));
      // Still under way in Block 3: nothing that needs it opens before the term ends.
      todo.delete(ojt.code);
    } else {
      // Will a hard subject with Block 3 classes be in Block 10? Then keep its retake seat from the start.
      reserved = pace === 'balanced' && el10.slice(0, target + 2).some((x) => hard(x) && !x.block3Rare && !isCourseraCourse(x) && !isProject(x) && (!failedNow(x) || true));
      const place = (s: PathwaySubject, block: BlockName, kind: PathItemKind = failedNow(s) ? 'retake' : 'new') => {
        (block === 'b10' ? term.block10 : term.block3).push(itemOf(s, kind, kind === 'coursera_exam' ? ['Coursera đã học: chỉ thi lại cuối Block 10'] : whyOf(s, block)));
        if (block === 'b10' && hard(s)) hardCount++;
        if (block === 'b10' && isCourseraCourse(s) && kind === 'new') courseraNew++;
        take(s);
      };
      for (const s of el10) {
        if (!todo.has(s.code)) continue;
        const room = total() < target;
        if (failedNow(s) && isCourseraCourse(s)) {
          // Only the exam again, at the end of Block 10.
          if (room && n10() < B10) place(s, 'b10', 'coursera_exam');
          else if (!extraExam) {
            extraExam = s.code;
            place(s, 'b10', 'coursera_exam');
          }
          continue;
        }
        if (!room) continue;
        if (isCourseraCourse(s) && courseraNew >= courseraNewMax) continue;
        // At most two hard subjects at once unless they are urgent.
        if (hard(s) && hardCount >= 2 && (pace === 'balanced' || depth(s.code) < left - 1)) continue;
        const ok3 = block3Ok(s) && (!hard(s) || behind) && term.block3.length < B3 - reserve3();
        let block: BlockName | null = null;
        if (!block3Ok(s) || (hard(s) && !behind)) block = n10() < B10 ? 'b10' : null;
        // A retake that has Block 3 classes goes there, leaving Block 10 for the term's own subjects.
        else if (failedNow(s) && ok3) block = 'b3';
        else if (n10() < soft10) block = 'b10';
        else if (ok3) block = 'b3';
        else if (n10() < B10) block = 'b10';
        if (!block) continue;
        const p = partnerOf(s);
        if (p) {
          // Both or neither: the partner must be open now and fit in the same block.
          const fits = block === 'b10' ? n10() + 1 < B10 : term.block3.length + 1 < B3 - reserve3();
          if (!el10.some((x) => x.code === p.code) || !fits || total() + 1 >= target + 1) continue;
          place(s, block);
          place(p, block);
          continue;
        }
        place(s, block);
      }
    }

    // Block 3, after Block 10 results: subjects those passes just opened (even from later terms).
    const open3 = [...eligible()].map((c) => byCode.get(c)!).filter((s) => block3Ok(s) && !pinnedLater(s.code, t) && (!hard(s) || behind));
    const el3 = open3
      .filter((s) => inTurn(s, 'b3'))
      .sort((a, b) => (failedNow(b) ? 1 : 0) - (failedNow(a) ? 1 : 0) || (a.termNo ?? 9) - (b.termNo ?? 9) || depth(b.code) - depth(a.code) || (a.difficulty ?? 3) - (b.difficulty ?? 3));
    if (total() < target || ojt) {
      for (const s of el3) {
        if (!todo.has(s.code)) continue;
        if (term.block3.length >= B3 - reserve3() || (!ojt && total() >= target)) break;
        const p = partnerOf(s);
        if (p) {
          if (!el3.some((x) => x.code === p.code) || term.block3.length + 2 > B3 - reserve3()) continue;
          term.block3.push(itemOf(s, 'new', whyOf(s, 'b3')), itemOf(p, 'new', whyOf(p, 'b3')));
          take(s);
          take(p);
          continue;
        }
        term.block3.push(itemOf(s, failedNow(s) ? 'retake' : 'new', whyOf(s, 'b3')));
        take(s);
      }
    }
    // What else this Block 3 could hold: open now, has Block 3 classes, planned for a later term.
    // Only subjects with Block 3 classes: one marked "ít/không có lớp Block 3" is never offered there.
    optionsAt.set(term.term, open3.filter((x) => todo.has(x.code) && !hard(x)).sort((a, b) => (a.termNo ?? 9) - (b.termNo ?? 9)).map((x) => x.code));
    // OJT: which subjects of the OJT terms are still owed when it starts (allowed up to the rule's limit).
    if (ojt) {
      const rule = (ojt.requirements ?? []).find((r) => r.kind === 'maxDebt');
      if (rule && rule.kind === 'maxDebt') {
        const owed = subjects.filter((x) => x.termNo != null && rule.terms.includes(x.termNo) && !x.choiceGroup && counts(x) && todo.has(x.code));
        ojtInfo.set(term.term, { owed: owed.map((x) => x.code), max: rule.maxSubjects });
      }
    }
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

  if (pace === 'balanced' && finish !== null && todo.size === 0) {
    // Spread the load up to one term before the deadline (keeping that term spare).
    const limit = Math.max(finish, deadline - 1);
    for (let t = finish + 1; t <= limit; t++) terms.push({ term: termCode(t), n: t - start + 1, block10: [], block3: [], credits: 0, notes: [], issues: [] });
    level(terms, subjects, { finish: limit, B10, B3, isOjt, isProject, block3Ok: (c) => block3Ok(byCode.get(c)!) });
    while (terms.length && !terms[terms.length - 1]!.block10.length && !terms[terms.length - 1]!.block3.length) terms.pop();
    finish = terms.length ? termIndex(terms[terms.length - 1]!.term)! : finish;
  }
  annotate(terms, pace, B3);
  // Optional extras the student may not know about.
  const plannedAt = new Map<string, string>();
  for (const t of terms) for (const x of [...t.block10, ...t.block3]) plannedAt.set(x.code, t.term);
  for (const t of terms) {
    const opts = (optionsAt.get(t.term) ?? []).filter((c) => plannedAt.get(c) && termIndex(plannedAt.get(c)!)! > termIndex(t.term)!);
    if (opts.length && t.block3.length < B3 - (t.reserved3?.length ? 1 : 0)) {
      t.options3 = opts.slice(0, 6).map((c) => {
        const x = byCode.get(c)!;
        return itemOf(x, 'new', [`Đang xếp ở ${plannedAt.get(c)}`]);
      });
    }
    const ojTerm = [...ojtInfo.keys()][0];
    const ojtSubject = subjects.find((x) => isOjt(x));
    if (ojTerm && ojtSubject && termIndex(t.term)! < termIndex(ojTerm)!) {
      const rule = (ojtSubject.requirements ?? []).find((r) => r.kind === 'maxDebt');
      const named = new Set((ojtSubject.requirements ?? []).flatMap((r) => (r.kind === 'subject' ? r.codes : [])));
      if (rule && rule.kind === 'maxDebt') {
        const risky = [...t.block10, ...t.block3].filter((x) => x.termNo != null && rule.terms.includes(x.termNo) && (x.difficulty ?? 0) >= 4 && !named.has(x.code));
        if (risky.length)
          t.notes.push(`Lỡ trượt ${risky.map((x) => x.code).join(', ')} vẫn đi OJT ${ojTerm} được nếu các môn kỳ ${Math.min(...rule.terms)}–${Math.max(...rule.terms)} nợ không quá ${rule.maxSubjects} môn. Học lại sau OJT.`);
      }
    }
    const oj = ojtInfo.get(t.term);
    if (oj) {
      t.notes.unshift(
        oj.owed.length
          ? `Đi OJT khi các môn kỳ 1–5 còn nợ tối đa ${oj.max} môn. Các môn ${oj.owed.join(', ')} học bù sau OJT.`
          : `Được đi OJT khi các môn kỳ 1–5 nợ tối đa ${oj.max} môn (trượt hoặc chưa học), học bù sau OJT.`,
      );
    }
  }
  validate(terms, subjects, input.grades, { passMark, deadline: termIndex(input.hardDeadlineTerm ?? '') ?? deadline, B10, B3, current: firstHoldsCurrent ? start : null });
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

/* ───────────── kỳ chính: a student in debt keeps every curriculum term whole ───────────── */

/**
 * Plan for a student who owes subjects from before (failed: học lại; never taken though their term
 * has passed: chậm kỳ). Each later curriculum term is studied whole, in its own plan term, the way
 * the programme lays it out; the debt is added around it: Block 3 first, then free Block 10 seats,
 * then terms of its own after the last curriculum term. Nothing of a later term is taken early.
 *
 * - The student's term is the last one with at least two subjects taken (or every subject of a
 *   smaller term), so one subject taken early does not move it.
 * - A curriculum subject that is not open in its turn (a prerequisite still owed) becomes chậm kỳ.
 * - OJT needs kỳ 1–5 owing at most two subjects: until then the OJT term waits and the plan
 *   clears debt instead; every later term waits with it, since they all need OJT.
 * - Debt is cleared as early as it can be: in the first term it is open, into Block 3 (up to three)
 *   or the free seats of Block 10 (up to seven), whatever the pace. The pace does not apply here.
 *
 * Returns null when nothing is owed from before: the free plan applies then.
 */
export function planMainTerms(input: PathwayInput, pace: Pace, opts: { aheadMax?: number; level?: boolean } = {}): PathwayResult | null {
  const aheadMax = opts.aheadMax ?? 0;
  const aheadTaken: string[] = [];
  const passMark = input.passMark ?? 5;
  const B10 = input.block10Max ?? 7;
  const B3 = input.block3Max ?? 3;
  const start = termIndex(input.startTerm);
  const deadline = termIndex(input.deadlineTerm);
  const current = input.currentTerm ? termIndex(input.currentTerm) : null;
  if (start === null || deadline === null) throw new Error('Kỳ không hợp lệ');

  const subjects = input.subjects;
  const byCode = new Map(subjects.map((s) => [s.code, s]));
  const grade0 = new Map(input.grades.map((g) => [g.subjectId, g]));
  const grades = new Map(input.grades.map((g) => [g.subjectId, { ...g }]));
  const g0 = (s: PathwaySubject) => grade0.get(s.id);
  const passed0 = (s: PathwaySubject) => {
    const g = g0(s);
    return Boolean(g && !g.inProgress && g.score10 != null && g.score10 >= passMark && g.criteriaMet !== false);
  };
  const failed0 = (s: PathwaySubject) => {
    const g = g0(s);
    return Boolean(g && !g.inProgress && g.score10 != null && !passed0(s));
  };
  const attempted = (s: PathwaySubject) => Boolean(g0(s) && (g0(s)!.inProgress || g0(s)!.score10 != null));

  // A choice group (graduation project…) counts once.
  const groupsDone = new Set(subjects.filter((s) => s.choiceGroup && (passed0(s) || g0(s)?.inProgress)).map((s) => s.choiceGroup!));
  const groupPick = new Map<string, PathwaySubject>();
  for (const s of subjects) {
    if (!s.choiceGroup || groupsDone.has(s.choiceGroup)) continue;
    const cur = groupPick.get(s.choiceGroup);
    if (!cur || (failed0(s) && !failed0(cur)) || (!failed0(cur) && (s.alternatives?.length ?? 0) > (cur.alternatives?.length ?? 0))) groupPick.set(s.choiceGroup, s);
  }
  const groupOptions = new Map<string, string[]>();
  for (const [g, pick] of groupPick) {
    const all = subjects.filter((x) => x.choiceGroup === g).flatMap((x) => [x.code, ...(x.alternatives ?? [])]);
    groupOptions.set(pick.code, [...new Set(all)].filter((c) => c !== pick.code));
  }
  const counts = (s: PathwaySubject) => (s.choiceGroup ? groupPick.get(s.choiceGroup)?.id === s.id : s.isRequired !== false);

  // Where the student is: the last term with at least two subjects taken (or all of a smaller one).
  const inProgress = subjects.filter((s) => g0(s)?.inProgress);
  const kyOf = (s: PathwaySubject) => g0(s)?.termNo ?? s.termNo ?? 0;
  const perKy = new Map<number, number>();
  for (const s of subjects) if (attempted(s) && kyOf(s) > 0) perKy.set(kyOf(s), (perKy.get(kyOf(s)) ?? 0) + 1);
  const sizeOf = (k: number) => subjects.filter((s) => s.termNo === k && counts(s)).length;
  const lastKy = Math.max(0, ...[...perKy].filter(([k, n]) => n >= Math.min(2, Math.max(1, sizeOf(k)))).map(([k]) => k));
  const holdsCurrent = current !== null && current === start && inProgress.length > 0;
  const firstKy = lastKy + 1;
  const maxKy = Math.max(0, ...subjects.filter(counts).map((s) => s.termNo ?? 0));

  const owed = subjects.filter((s) => counts(s) && !passed0(s));
  const retake = new Set(owed.filter((s) => failed0(s)).map((s) => s.code));
  const late = new Set(owed.filter((s) => !attempted(s) && s.termNo != null && s.termNo < firstKy).map((s) => s.code));
  // Outside the programme's terms (no kỳ): placed with the debt, without a label.
  const loose = new Set(owed.filter((s) => !attempted(s) && s.termNo == null).map((s) => s.code));
  if (!retake.size && !late.size) return null;
  const debt0 = { retake: [...retake], late: [...late] };

  const todo = new Set(owed.filter((s) => !g0(s)?.inProgress).map((s) => s.code));
  const markPassed = (s: PathwaySubject) => grades.set(s.id, { subjectId: s.id, score10: ASSUMED_SCORE, criteriaMet: true });
  const assumptions: string[] = [`Mỗi môn trong lộ trình được tính là qua (giả định ${ASSUMED_SCORE} điểm) để xét môn tiên quyết.`];
  if (!holdsCurrent) {
    for (const s of inProgress) markPassed(s);
    if (inProgress.length) assumptions.push(`${inProgress.length} môn đang học được tính là qua trước ${input.startTerm}.`);
  }
  assumptions.push(`Bạn đang ở kỳ ${lastKy} theo chương trình (kỳ gần nhất đã học từ 2 môn).`);

  const isOjt = (s: PathwaySubject) => /^OJT/i.test(s.code) || (s.requirements ?? []).some((r) => r.kind === 'maxDebt');
  const hard = (s: PathwaySubject) => (s.difficulty ?? 0) >= 4;
  const block3Ok = (s: PathwaySubject) => !s.block3Rare && !isCourseraCourse(s) && !isOjt(s) && !isProject(s);
  const isDebt = (c: string) => retake.has(c) || late.has(c) || loose.has(c);
  // One Block 3 seat kept free while Block 10 holds a hard subject that has Block 3 classes.
  const reserveFor = (t: PathTerm) =>
    t.block10.some((x) => x.kind !== 'in_progress' && x.kind !== 'ojt' && x.kind !== 'coursera_exam' && (x.difficulty ?? 0) >= 4 && !x.block3Rare && !x.coursera && !x.project) ? 1 : 0;

  // The longest chain of owed subjects waiting on each one: bottlenecks first.
  const dependents = new Map<string, string[]>();
  const codesOf = (r: Requirement): string[] =>
    r.kind === 'subject' ? r.codes : r.kind === 'avgScore' ? r.groups.flat() : r.kind === 'maxDebt' ? [] : r.of.flatMap(codesOf);
  for (const s of subjects) for (const r of s.requirements ?? []) for (const c of new Set(codesOf(r))) dependents.set(c, [...(dependents.get(c) ?? []), s.code]);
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
  // Real prerequisite chains (a subject naming another), not OJT's "owe at most two" rule, which
  // every early subject feeds and so tells them apart from nothing.
  const needsMe = new Map<string, string[]>();
  const named = (r: Requirement): string[] => (r.kind === 'subject' ? r.codes : r.kind === 'avgScore' ? r.groups.flat() : r.kind === 'maxDebt' ? [] : r.of.flatMap(named));
  for (const sub of subjects) for (const r of sub.requirements ?? []) for (const c of new Set(named(r))) needsMe.set(c, [...(needsMe.get(c) ?? []), sub.code]);
  const chainMemo = new Map<string, { depth: number; reach: Set<string> }>();
  const chain = (code: string, seen = new Set<string>()): { depth: number; reach: Set<string> } => {
    if (chainMemo.has(code)) return chainMemo.get(code)!;
    if (seen.has(code)) return { depth: 0, reach: new Set() };
    seen.add(code);
    let d = 0;
    const reach = new Set<string>();
    for (const n of needsMe.get(code) ?? []) {
      if (!todo.has(n)) continue;
      const c = chain(n, seen);
      d = Math.max(d, c.depth);
      reach.add(n);
      for (const x of c.reach) reach.add(x);
    }
    const out = { depth: d + 1, reach };
    chainMemo.set(code, out);
    return out;
  };
  // The prerequisite of the longest chain first (SWE201c before WED201c: SWP391, then OJT and every
  // later term wait on it), then the one more subjects wait on, then retakes, then the oldest term.
  const priority = (s: PathwaySubject) => chain(s.code).depth * 100000 + chain(s.code).reach.size * 100 + (retake.has(s.code) ? 50 : 0) - (s.termNo ?? 9);

  const eligible = (): Set<string> => {
    const out = new Set<string>();
    for (const r of evaluatePlan(subjects, [...grades.values()], { passMark }).results) if (todo.has(r.code) && (r.status === 'available' || r.status === 'failed')) out.add(r.code);
    return out;
  };
  const missing = (code: string) =>
    evaluatePlan(subjects, [...grades.values()], { passMark })
      .results.find((r) => r.code === code)
      ?.checks.filter((k) => !k.ok)
      .map((k) => k.text)
      .join('; ');

  const kindOf = (s: PathwaySubject): PathItemKind =>
    isOjt(s) ? 'ojt' : retake.has(s.code) ? (isCourseraCourse(s) ? 'coursera_exam' : 'retake') : late.has(s.code) ? 'late' : 'new';
  const itemOf = (s: PathwaySubject, kind: PathItemKind, why: string[]): PathItem => ({
    code: s.code,
    name: s.nameVi || s.name,
    credits: s.credits,
    kind,
    difficulty: s.difficulty ?? null,
    coursera: isCourseraCourse(s),
    block3Rare: Boolean(s.block3Rare),
    termNo: s.termNo ?? null,
    alternatives: groupOptions.get(s.code) ?? s.alternatives ?? [],
    chooseOne: groupOptions.has(s.code) || isProject(s) ? true : undefined,
    project: isProject(s) || undefined,
    why,
    issues: [],
  });
  const debtWhy = (s: PathwaySubject, block: BlockName, extra: string[] = []) => {
    const why = [...extra];
    if (retake.has(s.code)) why.unshift(isCourseraCourse(s) ? 'Coursera đã học: chỉ thi lại cuối Block 10' : 'Học lại môn chưa qua');
    else if (late.has(s.code)) why.unshift(s.termNo ? `Chậm kỳ: môn kỳ ${s.termNo} chưa học` : 'Chậm kỳ');
    else why.unshift('Môn ngoài các kỳ của chương trình');
    if (block === 'b10' && !block3Ok(s)) why.push(isCourseraCourse(s) ? 'Coursera chỉ học / thi ở Block 10' : s.block3Rare ? 'Ít/không có lớp Block 3' : 'Chỉ học Block 10');
    if (depth(s.code) >= 3) why.push(`Mở đường cho ${depth(s.code) - 1} kỳ sau`);
    return why;
  };
  // Owed subjects of the same term and code letters (MLN111 + MLN122), neither failed, go together.
  const letters = (c: string) => /^[A-Z]+/i.exec(c)?.[0]?.toUpperCase() ?? c;
  const partnerOf = (s: PathwaySubject) =>
    late.has(s.code) && s.termNo != null
      ? subjects.find((o) => o.code !== s.code && late.has(o.code) && todo.has(o.code) && o.termNo === s.termNo && letters(o.code) === letters(s.code) && !o.choiceGroup)
      : undefined;

  const pins: PathPins = {};
  for (const [c, p] of Object.entries(input.pins ?? {})) if (todo.has(c) && termIndex(p.term) !== null && termIndex(p.term)! >= start) pins[c] = p;
  const lastPin = Math.max(-1, ...Object.values(pins).map((p) => termIndex(p.term)!));

  const terms: PathTerm[] = [];
  const warnings: string[] = [];
  const optionsAt = new Map<string, string[]>();
  let ky = firstKy;
  let finish: number | null = null;
  // Notes made while placing; annotate() rewrites term.notes, so they are added back after it.
  const placeNotes = new Map<string, string[]>();
  const horizon = Math.max(deadline, start, lastPin) + 12;
  const mainsOf = (k: number) => subjects.filter((s) => todo.has(s.code) && !isDebt(s.code) && s.termNo === k && counts(s) && !pins[s.code]);

  for (let t = start; t <= horizon; t++) {
    const first = t === start;
    if (!todo.size && !(first && holdsCurrent)) break;
    const term: PathTerm = { term: termCode(t), n: t - start + 1, block10: [], block3: [], credits: 0, notes: [], issues: [], mainKy: null };
    const take = (s: PathwaySubject) => {
      todo.delete(s.code);
      markPassed(s);
    };
    const n10 = () => term.block10.filter((x) => x.kind !== 'in_progress' && x.kind !== 'coursera_exam').length;
    let ojtHere: PathwaySubject | undefined;
    const runningNow = first && holdsCurrent;

    if (runningNow) {
      // This term is under way: its Block 10 is what is being studied; only Block 3 can still change.
      for (const s of inProgress) term.block10.push(itemOf(s, 'in_progress', ['Đang học']));
      term.mainKy = lastKy;
      term.mainNow = true;
    }
    const open = eligible();

    // Hand placements first.
    for (const s of [...todo].filter((c) => pins[c] && termIndex(pins[c]!.term) === t).map((c) => byCode.get(c)!)) {
      const b = pins[s.code]!.block;
      (b === 'b10' ? term.block10 : term.block3).push({ ...itemOf(s, kindOf(s), ['Bạn tự xếp']), pinned: true });
      if (isOjt(s) && b === 'b10') {
        ojtHere = s;
        todo.delete(s.code);
      } else take(s);
    }

    // The next curriculum term, whole.
    while (!runningNow && ky <= maxKy && !mainsOf(ky).length) ky++;
    const mains = !runningNow && ky <= maxKy ? mainsOf(ky) : [];
    const ojtMain = mains.find(isOjt);
    const notes: string[] = [];
    const lateNow: string[] = [];
    let changed = false;
    if (ojtMain && !open.has(ojtMain.code) && !ojtHere) {
      // Not allowed on OJT yet: this term clears debt; the OJT term and everything after it waits.
      const why = missing(ojtMain.code);
      notes.push(`Chưa đủ điều kiện ${ojtMain.code}${why ? `: ${why}` : ''}. Kỳ này học bù nợ, kỳ ${ky} dời sang kỳ sau.`);
    } else if (mains.length) {
      term.mainKy = ky;
      for (const s of mains) {
        if (!open.has(s.code)) {
          // Its prerequisite is still owed: it becomes chậm kỳ and joins the debt.
          late.add(s.code);
          changed = true;
          lateNow.push(s.code);
          continue;
        }
        if (isOjt(s)) {
          term.block10.push(itemOf(s, 'ojt', ['Đủ điều kiện OJT: kỳ thực tập chiếm trọn Block 10']));
          ojtHere = s;
          todo.delete(s.code);
          continue;
        }
        const why = [`Kỳ ${ky} theo chương trình`];
        if (ojtMain && !isCourseraCourse(s) && block3Ok(s)) term.block3.push(itemOf(s, 'new', [...why, 'Kỳ OJT: học ở Block 3']));
        else if (!ojtMain && n10() >= B10 && block3Ok(s)) term.block3.push(itemOf(s, 'new', [...why, 'Block 10 đã đủ 7 môn']));
        else term.block10.push(itemOf(s, 'new', isCourseraCourse(s) && ojtMain ? [...why, 'Coursera học online cùng kỳ OJT'] : why));
        todo.delete(s.code);
      }
      if (lateNow.length) notes.push(`Chưa đủ điều kiện học ở kỳ ${ky}, chuyển thành chậm kỳ: ${lateNow.join(', ')}.`);
      ky++;
      changed = true;
    }

    // Debt goes in as soon as it is open: a free Block 10 seat first (up to seven), then Block 3.
    // Block 3 is short and intense: never a hard subject there, and while Block 10 holds a hard
    // subject that has Block 3 classes, one Block 3 seat stays free to retake it.
    // The term under way keeps its Block 10; the OJT term's Block 10 is the internship.
    const ok3 = (s: PathwaySubject) => block3Ok(s) && !hard(s);
    const room3 = () => B3 - term.block3.length - reserveFor(term);
    const cap10 = runningNow || ojtHere ? 0 : B10;
    // At most two Coursera courses (new or re-exam) a term: their exams all fall at the end of
    // Block 10. A curriculum term with more keeps its own and takes no other.
    const courseraMax = Math.max(2, term.block10.filter((x) => x.coursera && x.kind === 'new').length);
    const courseraLeft = () => courseraMax - term.block10.filter((x) => x.coursera).length;
    const forB3: PathwaySubject[] = [];
    const queued = new Set<string>();
    // A Coursera re-exam takes a Block 10 seat like a class; one more may be an 8th item.
    const seats10 = () => term.block10.filter((x) => x.kind !== 'in_progress' && x.kind !== 'ojt').length;
    let extraExam = false;
    const cands = [...open]
      .map((c) => byCode.get(c)!)
      .filter((s) => todo.has(s.code) && isDebt(s.code) && !pins[s.code])
      .sort((a, b) => priority(b) - priority(a));
    for (const s of cands) {
      if (!todo.has(s.code) || queued.has(s.code)) continue;
      // Failed Coursera: only the exam again, at the end of Block 10.
      if (retake.has(s.code) && isCourseraCourse(s)) {
        if (cap10 === 0 || courseraLeft() <= 0) continue;
        if (seats10() >= cap10) {
          if (extraExam) continue;
          extraExam = true;
        }
        term.block10.push(itemOf(s, 'coursera_exam', debtWhy(s, 'b10')));
        take(s);
        continue;
      }
      const p = partnerOf(s);
      if (p && !open.has(p.code)) continue;
      const group = p ? [s, p] : [s];
      const nC = group.filter(isCourseraCourse).length;
      if (seats10() + group.length <= cap10 && nC <= courseraLeft()) {
        for (const x of group) {
          term.block10.push(itemOf(x, kindOf(x), debtWhy(x, 'b10', p ? [`Học cùng kỳ với ${x === s ? p.code : s.code}`] : [])));
          take(x);
        }
        continue;
      }
      if (group.every(ok3) && forB3.length + group.length <= room3()) {
        for (const x of group) {
          forB3.push(x);
          queued.add(x.code);
        }
      }
    }

    // Học vượt (only when the goal needs it): a later term's subject in what room is left,
    // a free Block 10 seat first, else Block 3. Debt always comes first.
    let aheadHere = 0;
    const doneKy = term.mainKy ?? ky - 1;
    const aheadable = (s: PathwaySubject) => todo.has(s.code) && !isDebt(s.code) && counts(s) && !pins[s.code] && s.termNo != null && s.termNo > doneKy && canGoAhead(s);
    const aheadOrder = (a: PathwaySubject, b: PathwaySubject) => a.termNo! - b.termNo! || depth(b.code) - depth(a.code) || (a.difficulty ?? 3) - (b.difficulty ?? 3);
    const aheadPartner = (s: PathwaySubject) => subjects.find((o) => o.code !== s.code && aheadable(o) && o.termNo === s.termNo && letters(o.code) === letters(s.code) && !o.choiceGroup);
    const ahead3: PathwaySubject[] = [];
    if (aheadMax > 0 && !ojtHere) {
      for (const s of [...open].map((c) => byCode.get(c)!).filter(aheadable).sort(aheadOrder)) {
        if (aheadHere >= aheadMax) break;
        if (!todo.has(s.code) || ahead3.includes(s)) continue;
        const p = aheadPartner(s);
        const group = p ? [s, p] : [s];
        if (p && !open.has(p.code)) continue;
        if (aheadHere + group.length > aheadMax) continue;
        // A free Block 10 seat first: Block 3 is kept for what only opens after Block 10.
        const fits10 = !runningNow && seats10() + group.length <= cap10 && group.filter(isCourseraCourse).length <= courseraLeft();
        if (!fits10) {
          if (group.every(ok3) && forB3.length + ahead3.length + group.length <= room3()) {
            ahead3.push(...group);
            aheadHere += group.length;
          }
          continue;
        }
        for (const x of group) {
          term.block10.push({ ...itemOf(x, 'new', [`Học vượt: môn kỳ ${x.termNo}`, ...(p ? [`Học cùng kỳ với ${x === s ? p.code : s.code}`] : [])]), ahead: true });
          aheadTaken.push(x.code);
          take(x);
        }
        aheadHere += group.length;
      }
    }

    // Block 3, after Block 10: what was set aside, then debt that Block 10 just opened.
    for (const x of term.block10) if (x.kind !== 'ojt' && x.kind !== 'in_progress') markPassed(byCode.get(x.code)!);
    const open3 = eligible();
    // What was set aside and what Block 10 just opened compete in one order.
    const later3 = [...open3]
      .map((c) => byCode.get(c)!)
      .filter((s) => isDebt(s.code) && ok3(s) && !pins[s.code] && !queued.has(s.code));
    for (const s of [...forB3, ...later3].sort((a, b) => priority(b) - priority(a))) {
      if (!todo.has(s.code) || !open3.has(s.code)) continue;
      if (room3() <= 0) break;
      const p = partnerOf(s);
      if (p && (!open3.has(p.code) || room3() < 2)) continue;
      for (const x of p ? [s, p] : [s]) {
        term.block3.push(itemOf(x, kindOf(x), debtWhy(x, 'b3', p ? [`Học cùng kỳ với ${x === s ? p.code : s.code}`] : [])));
        take(x);
      }
    }
    // Then học vượt in the Block 3 seats left: what was set aside, then what Block 10 just opened.
    if (aheadMax > 0 && !runningNow) {
      const more = [...open3].map((c) => byCode.get(c)!).filter((s) => aheadable(s) && ok3(s) && !ahead3.includes(s)).sort(aheadOrder);
      for (const s of [...ahead3, ...more]) {
        if (room3() <= 0) break;
        if (!todo.has(s.code) || !open3.has(s.code)) continue;
        if (!ahead3.includes(s) && aheadHere >= aheadMax) continue;
        const p = aheadPartner(s);
        if (p && (!open3.has(p.code) || room3() < 2 || (!ahead3.includes(s) && aheadHere + 2 > aheadMax))) continue;
        for (const x of p ? [s, p] : [s]) {
          term.block3.push({ ...itemOf(x, 'new', [`Học vượt: môn kỳ ${x.termNo}`, ...(p ? [`Học cùng kỳ với ${x === s ? p.code : s.code}`] : [])]), ahead: true });
          aheadTaken.push(x.code);
          take(x);
          if (!ahead3.includes(x)) aheadHere++;
        }
      }
    }
    // Other debt this Block 3 could take, though planned later (open before this Block 3 starts).
    optionsAt.set(
      term.term,
      [...open3].map((c) => byCode.get(c)!).filter((s) => todo.has(s.code) && isDebt(s.code) && block3Ok(s) && !hard(s) && !pins[s.code]).map((s) => s.code),
    );
    // The term is over: everything in it counts as passed for the next one.
    for (const x of [...term.block10, ...term.block3]) markPassed(byCode.get(x.code)!);
    term.credits = [...term.block10, ...term.block3].filter((x) => x.kind !== 'coursera_exam').reduce((a, x) => a + x.credits, 0);
    const placed = term.block10.length + term.block3.length;
    if (!placed && !changed) {
      // Nothing can move any more (or only a later hand placement waits).
      if (t >= lastPin) break;
      continue;
    }
    if (!placed) continue;
    placeNotes.set(term.term, notes);
    terms.push(term);
    if (!todo.size) finish = t;
  }

  if (opts.level !== false) level();
  annotate(terms, 'balanced', B3);
  for (const t of terms) {
    const catchUp = t.mainKy == null && !t.mainNow;
    const own = placeNotes.get(t.term) ?? [];
    t.notes = [...own, ...(catchUp && !own.length ? ['Kỳ học bù: chỉ học môn nợ, chưa sang kỳ chính tiếp theo.'] : []), ...t.notes];
  }
  const plannedAt = new Map<string, string>();
  for (const t of terms) for (const x of [...t.block10, ...t.block3]) plannedAt.set(x.code, t.term);
  for (const t of terms) {
    const opts = (optionsAt.get(t.term) ?? []).filter((c) => plannedAt.get(c) && termIndex(plannedAt.get(c)!)! > termIndex(t.term)!);
    if (opts.length && t.block3.length < B3 - (t.reserved3?.length ? 1 : 0)) {
      t.options3 = opts.slice(0, 6).map((c) => {
        const x = byCode.get(c)!;
        return itemOf(x, kindOf(x), [`Đang xếp ở ${plannedAt.get(c)}`]);
      });
    }
  }
  validate(terms, subjects, input.grades, { passMark, deadline: termIndex(input.hardDeadlineTerm ?? '') ?? deadline, B10, B3, current: current === start ? start : null });
  const stuck = [...todo].map((c) => {
    const s = byCode.get(c)!;
    const miss = missing(c);
    return { code: c, name: s.nameVi || s.name, reason: miss ? `Chưa đạt: ${miss}` : 'Không xếp được trong thời gian cho phép' };
  });
  if (finish === null && !todo.size) finish = terms.length ? termIndex(terms[terms.length - 1]!.term)! : start - 1;
  if (finish !== null && finish > deadline) warnings.unshift(`Lộ trình xong ở ${termCode(finish)}, trễ ${finish - deadline} kỳ so với hạn ${input.deadlineTerm}.`);
  return {
    pace,
    load: 0,
    terms,
    finishTerm: finish !== null ? termCode(finish) : null,
    deadlineTerm: input.deadlineTerm,
    onTime: finish !== null && finish <= deadline && stuck.length === 0,
    slack: finish !== null ? deadline - finish : null,
    owed: owed.length,
    owedCredits: owed.reduce((a, s) => a + s.credits, 0),
    stuck,
    warnings: [...new Set(warnings)],
    assumptions,
    mode: 'main',
    // Late also counts curriculum subjects that became late while planning.
    debt: { retake: debt0.retake, late: [...late], firstKy, lastKy },
    ahead: aheadTaken.length ? aheadTaken : undefined,
  };

  /**
   * Evens out the load without finishing later: a debt moves from a heavy term to a lighter one
   * (earlier or later, Block 3 or a free Block 10 seat) when every subject is still open where it
   * sits, OJT still opens, and no limit breaks. Easy subjects move first; hard ones stay early,
   * where a retake still fits. Curriculum subjects never move.
   */
  function level() {
    const weight = (x: PathItem) => (x.kind === 'coursera_exam' ? 0.5 : x.project ? 2 : x.kind === 'ojt' ? 0 : 1);
    const loadOf = (t: PathTerm) => [...t.block10, ...t.block3].reduce((a, x) => a + weight(x), 0);
    // Học vượt stays where it was put: moved later it would no longer be ahead of its term.
    const movable = (x: PathItem) => !x.pinned && !x.ahead && (x.kind === 'retake' || x.kind === 'late' || x.kind === 'coursera_exam' || (x.kind === 'new' && loose.has(x.code)));
    // How many rules the plan breaks (stopping once past `limit`); a move may not add any.
    const breaks = (limit = Infinity): number => {
      const sim = new Map(input.grades.map((g) => [g.subjectId, { ...g }]));
      const pass = (code: string) => {
        const s = byCode.get(code);
        if (s) sim.set(s.id, { subjectId: s.id, score10: ASSUMED_SCORE, criteriaMet: true });
      };
      if (!holdsCurrent) for (const s of inProgress) pass(s.code);
      const status = () => new Map(evaluatePlan(subjects, [...sim.values()], { passMark }).results.map((r) => [r.code, r.status]));
      const open = (st: Map<string, string>, c: string) => st.get(c) === 'available' || st.get(c) === 'failed';
      let bad = 0;
      for (const t of terms) {
        const items10 = t.block10.filter((x) => x.kind !== 'in_progress' && x.kind !== 'ojt');
        const exams = items10.filter((x) => x.kind === 'coursera_exam').length;
        if (items10.length > B10 + (exams ? 1 : 0)) bad += items10.length - B10;
        if (t.block3.length > B3 - reserveFor(t)) bad += t.block3.length - (B3 - reserveFor(t));
        // Coursera: two a term (more only when the curriculum term has them itself).
        const nC = items10.filter((x) => x.coursera).length;
        const ownC = items10.filter((x) => x.coursera && x.kind === 'new' && !x.ahead).length;
        if (nC > Math.max(2, ownC)) bad += nC - Math.max(2, ownC);
        // Block 3 never holds a hard subject (unless placed by hand).
        bad += t.block3.filter((x) => !x.pinned && (x.difficulty ?? 0) >= 4).length;
        let st = status();
        for (const x of t.block10) if (x.kind !== 'in_progress' && !open(st, x.code)) bad++;
        for (const x of t.block10) if (x.kind !== 'ojt' && x.kind !== 'in_progress') pass(x.code);
        st = status();
        for (const x of t.block3) if (!open(st, x.code) || !block3Ok(byCode.get(x.code)!)) bad++;
        for (const x of [...t.block10, ...t.block3]) pass(x.code);
        if (bad > limit) return bad;
      }
      return bad;
    };
    // Direct prerequisites (not the OJT debt rule): a subject another planned one needs stays as early
    // as it was put, so a failed attempt still has time to be retaken.
    const needed = new Set<string>();
    const planned = new Set(terms.flatMap((t) => [...t.block10, ...t.block3].map((x) => x.code)));
    const direct = (r: Requirement): string[] => (r.kind === 'subject' ? r.codes : r.kind === 'avgScore' ? r.groups.flat() : r.kind === 'maxDebt' ? [] : r.of.flatMap(direct));
    for (const sub of subjects) if (planned.has(sub.code)) for (const r of sub.requirements ?? []) for (const c of direct(r)) needed.add(c);
    const indexOf = (t: PathTerm) => terms.indexOf(t);
    let base = breaks();
    for (let round = 0; round < 60; round++) {
      let moved = false;
      const heavy = [...terms].sort((a, b) => loadOf(b) - loadOf(a));
      search: for (const from of heavy) {
        const items = [...from.block10.map((x) => ({ x, b: 'b10' as BlockName })), ...from.block3.map((x) => ({ x, b: 'b3' as BlockName }))]
          .filter(({ x }) => movable(x))
          // What nothing waits on moves first, easy before hard.
          .sort((a, b) => (needed.has(a.x.code) ? 1 : 0) - (needed.has(b.x.code) ? 1 : 0) || (a.x.difficulty ?? 3) - (b.x.difficulty ?? 3));
        for (const { x, b } of items) {
          const w = weight(x);
          const s = byCode.get(x.code)!;
          const targets = terms
            .filter((t) => t !== from && loadOf(t) + w < loadOf(from) && !(needed.has(x.code) && indexOf(t) > indexOf(from)))
            .sort((a, b2) => loadOf(a) - loadOf(b2));
          for (const to of targets) {
            const ojtTerm = to.block10.some((y) => y.kind === 'ojt');
            const can3 = x.kind !== 'coursera_exam' && block3Ok(s) && !hard(s) && to.block3.length < B3 - reserveFor(to);
            const can10 = !ojtTerm && !to.mainNow;
            // A free Block 10 seat first, as when placing.
            const blocks = [can10 ? 'b10' : null, can3 ? 'b3' : null].filter(Boolean) as BlockName[];
            for (const nb of blocks) {
              const src = b === 'b10' ? from.block10 : from.block3;
              const at = src.indexOf(x);
              src.splice(at, 1);
              const dst = nb === 'b10' ? to.block10 : to.block3;
              const moved1: PathItem = { ...x, why: [...debtWhy(s, nb).filter((w2) => !w2.startsWith('Mở đường')), 'Dời sang kỳ nhẹ hơn để cân tải'] };
              if (x.kind === 'coursera_exam') moved1.why = ['Coursera đã học: chỉ thi lại cuối Block 10', 'Dời sang kỳ nhẹ hơn để cân tải'];
              dst.push(moved1);
              const now = breaks(base);
              if (now <= base) {
                base = now;
                moved = true;
                break search;
              }
              dst.pop();
              src.splice(at, 0, x);
            }
          }
        }
      }
      if (!moved) break;
    }
    for (const t of terms) t.credits = [...t.block10, ...t.block3].filter((x) => x.kind !== 'coursera_exam').reduce((a, x) => a + x.credits, 0);
  }
}

/**
 * The lightest plan that still leaves a term spare before the deadline:
 * tries 3, 4, … subjects per term and keeps the first that finishes with a
 * spare term (or, failing that, on time); otherwise the fastest plan.
 */
export function bestPathway(input: Omit<PathwayInput, 'pace' | 'load' | 'ahead'>, pace: Pace = 'balanced'): PathwayResult {
  // Owing subjects from before: every curriculum term stays whole, the debt goes around it.
  // Debt is cleared as early as it can be. Balanced keeps each subject in its curriculum term;
  // fastest also takes later subjects early (học vượt) as far as that finishes sooner.
  const main = planMainTerms(input, pace);
  if (main) {
    const fin0 = (r: PathwayResult | null) => (r?.finishTerm ? termIndex(r.finishTerm)! : Infinity);
    if (pace === 'fast') {
      const most = planMainTerms(input, pace, { aheadMax: 10, level: false });
      if (most && most.stuck.length <= main.stuck.length && fin0(most) < fin0(main)) {
        if (most.ahead?.length) most.warnings.unshift(`Học vượt ${most.ahead.length} môn (${most.ahead.join(', ')}) để xong sớm nhất (${most.finishTerm}).`);
        return most;
      }
      if (main.onTime) return main;
    }
    if (main.onTime) return main;
    // Not enough terms for the goal: học vượt, as little as meets it (1, 2, 3 per term, then as
    // much as fits); failing that, whatever finishes earliest.
    const fin = (r: PathwayResult | null) => (r?.finishTerm ? termIndex(r.finishTerm)! : Infinity);
    // The most it can do first: if even that is no earlier, học vượt does not help.
    const most = planMainTerms(input, pace, { aheadMax: 10, level: false });
    if (!most || most.stuck.length > main.stuck.length || fin(most) >= fin(main)) {
      // Say why: what holds the last term cannot be taken any earlier.
      // What holds the last term: its own curriculum subjects (debt there was only put there to even the load).
      const last = main.terms[main.terms.length - 1];
      const items = last ? [...last.block10, ...last.block3].filter((x) => x.kind !== 'in_progress') : [];
      const own = items.filter((x) => x.kind === 'new' || x.kind === 'ojt');
      if (main.finishTerm && items.length) main.limit = { term: main.finishTerm, codes: (own.length ? own : items).map((x) => x.code) };
      return main;
    }
    let best: { max: number; fin: number } | null = { max: 10, fin: fin(most) };
    for (const max of [1, 2, 3]) {
      const r = planMainTerms(input, pace, { aheadMax: max, level: false });
      if (!r || r.stuck.length > main.stuck.length) continue;
      // The lightest that meets the goal, or that already finishes as early as the most can.
      if (r.onTime || fin(r) <= best.fin) {
        best = { max, fin: fin(r) };
        break;
      }
    }
    if (!best) return main;
    const r = planMainTerms(input, pace, { aheadMax: best.max })!;
    if (r.ahead?.length) r.warnings.unshift(`Học vượt ${r.ahead.length} môn (${r.ahead.join(', ')}) để ${r.onTime ? `kịp mốc ${input.deadlineTerm}` : 'xong sớm nhất có thể'}.`);
    return r;
  }
  const fast = planPathway({ ...input, pace: 'fast' });
  if (pace === 'fast') return { ...fast, mode: 'free' };
  // Prefer keeping subjects in their own curriculum term's turn (ahead 0), then the lightest load
  // that still leaves a spare term; reach ahead only when the deadline needs it.
  let onTime: PathwayResult | null = null;
  for (const ahead of [0, 1, 2, 9]) {
    for (let load = 3; load <= (input.block10Max ?? 7) + (input.block3Max ?? 3); load++) {
      const r = planPathway({ ...input, pace: 'balanced', load, ahead });
      if (r.stuck.length) continue;
      if (r.slack !== null && r.slack >= 1) return { ...r, mode: 'free' };
      if (r.onTime && !onTime) onTime = r;
    }
  }
  const free = onTime ?? fast;
  return { ...free, mode: 'free' };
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
          if (x.project) x.issues.push('Đồ án không học ở Block 3');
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
    // Coursera courses are online, so the OJT term's own one (ENW493c, kỳ 6) runs beside the internship.
    if (ojt && t.block10.some((x) => x.kind !== 'ojt' && x.kind !== 'in_progress' && !x.coursera)) t.issues.push('Kỳ OJT: Block 10 chỉ có OJT (và môn Coursera học online)');
  }
}

/**
 * Evens out the load after the greedy pass: a subject moves to a later, lighter
 * term (never past the finishing term) when nothing planned before that term
 * needs it, it is not held back by an OJT term, and the new term has room.
 * In the new term it goes to Block 10 while Block 10 has under five subjects.
 */
function level(
  terms: PathTerm[],
  subjects: PathwaySubject[],
  o: { finish: number; B10: number; B3: number; isOjt: (s: PathwaySubject) => boolean; isProject: (s: PathwaySubject) => boolean; block3Ok: (code: string) => boolean },
) {
  const byCode = new Map(subjects.map((s) => [s.code, s]));
  const codesOf = (r: Requirement): string[] =>
    r.kind === 'subject' ? r.codes : r.kind === 'avgScore' ? r.groups.flat() : r.kind === 'maxDebt' ? [] : r.of.flatMap(codesOf);
  const needs = new Map<string, Set<string>>();
  for (const s of subjects) for (const r of s.requirements ?? []) for (const c of codesOf(r)) needs.set(c, new Set([...(needs.get(c) ?? []), s.code]));
  const load = (t: PathTerm) => t.block10.filter((x) => x.kind !== 'coursera_exam' && x.kind !== 'in_progress').length + t.block3.length + t.block10.filter((x) => x.project).length;
  const termOfCode = () => {
    const m = new Map<string, { i: number; b: BlockName }>();
    terms.forEach((t, i) => {
      for (const x of t.block10) m.set(x.code, { i, b: 'b10' });
      for (const x of t.block3) m.set(x.code, { i, b: 'b3' });
    });
    return m;
  };
  const ojtAt = terms.findIndex((t) => t.block10.some((x) => x.kind === 'ojt'));
  const last = terms.findIndex((t) => termIndex(t.term) === o.finish);
  if (last < 0) return;
  for (let round = 0; round < 3; round++) {
    let moved = false;
    for (let i = last - 1; i >= 0; i--) {
      const from = terms[i]!;
      const candidates = [...from.block3, ...from.block10]
.filter((x) => !x.pinned && (x.kind === 'new' || x.kind === 'retake') && !x.why.some((w) => w.startsWith('Học cùng kỳ')))
        .sort((a, b) => (a.kind === 'retake' ? 1 : 0) - (b.kind === 'retake' ? 1 : 0));
      for (const x of candidates) {
        const where = termOfCode();
        const s = byCode.get(x.code)!;
        // Latest term it can go to: before anything that needs it, before OJT if it is OJT's
        // prerequisite, and not past the finishing term.
        let latest = last;
        for (const d of needs.get(x.code) ?? []) {
          const w = where.get(d);
          if (w) latest = Math.min(latest, w.b === 'b3' && x.code !== d ? w.i : w.i - 1);
        }
        if (ojtAt > i && s.termNo != null && s.termNo <= 5) latest = Math.min(latest, ojtAt - 1);
        // Keep the curriculum's order: never move past a subject of a later term.
        const k = s.termNo ?? 0;
        for (let j = i; j <= latest; j++) {
          const later = [...terms[j]!.block10, ...terms[j]!.block3].some((y) => y.code !== x.code && y.kind !== 'retake' && (byCode.get(y.code)?.termNo ?? 0) > k);
          if (later) {
            latest = Math.min(latest, j);
            break;
          }
        }
        let best = -1;
        for (let j = latest; j > i; j--) {
          const to = terms[j]!;
          if (to.block10.some((y) => y.kind === 'ojt') && !o.block3Ok(x.code)) continue;
          const w = x.project ? 2 : 1;
          if (load(to) + w < load(from) && (best < 0 || load(to) < load(terms[best]!))) best = j;
        }
        if (best < 0) continue;
        const to = terms[best]!;
        const n10 = to.block10.filter((y) => y.kind !== 'coursera_exam' && y.kind !== 'in_progress').length;
        const isOjtTerm = to.block10.some((y) => y.kind === 'ojt');
        const coursera = to.block10.filter((y) => y.coursera && y.kind === 'new').length;
        let block: BlockName | null = null;
        if (!isOjtTerm && n10 < o.B10 && !(x.coursera && coursera >= 2)) block = 'b10';
        else if (x.coursera || x.kind === 'retake') block = null;
        else if (x.project) block = null;
        else if (o.block3Ok(x.code) && (x.difficulty ?? 0) < 4 && to.block3.length < o.B3 - (to.reserved3?.length ? 1 : 0)) block = 'b3';
        if (!block) continue;
        // Move it.
        from.block10 = from.block10.filter((y) => y.code !== x.code);
        from.block3 = from.block3.filter((y) => y.code !== x.code);
        const why = x.why.filter((w) => !/Block 10 đã đủ môn|Học sớm/.test(w));
        (block === 'b10' ? to.block10 : to.block3).push({ ...x, why: why.length ? why : ['Dời sang kỳ nhẹ hơn để cân tải'] });
        moved = true;
      }
    }
    if (!moved) break;
  }
  for (const t of terms) t.credits = [...t.block10, ...t.block3].filter((x) => x.kind !== 'coursera_exam').reduce((a, x) => a + x.credits, 0);
}

/** Notes under each term, from what ended up in it. */
function annotate(terms: PathTerm[], pace: Pace, B3: number) {
  for (const term of terms) {
    term.notes = [];
    term.reserved3 = undefined;
    const nC = term.block10.filter((x) => x.coursera).length;
    if (nC >= 2) term.notes.push(`${nC} môn Coursera cùng thi cuối Block 10. Nên hoàn thành khoá Coursera sớm.`);
    const retakeable = term.block10.filter((x) => x.kind !== 'in_progress' && (x.difficulty ?? 0) >= 4 && !x.block3Rare && !x.coursera && !x.project);
    if (retakeable.length) {
      if (pace === 'balanced' && term.block3.length < B3) term.reserved3 = retakeable.map((x) => x.code);
      term.notes.push(`Nếu trượt ${retakeable.map((x) => x.code).join(', ')}: học lại ngay Block 3 kỳ này${term.reserved3 ? ' (đã chừa chỗ)' : ''}.`);
    }
    const projects = term.block10.filter((x) => x.project);
    if (projects.length) term.notes.push(`${projects.map((x) => x.code).join(', ')} là đồ án: chỉ học Block 10, trượt phải làm lại ở kỳ sau.`);
    const rareHard = term.block10.filter((x) => (x.difficulty ?? 0) >= 4 && x.block3Rare && !x.project);
    if (rareHard.length) term.notes.push(`${rareHard.map((x) => x.code).join(', ')} khó và ít/không có lớp Block 3: trượt sẽ phải đợi kỳ sau — dồn sức cho môn này.`);
    const ojt = term.block10.find((x) => x.kind === 'ojt');
    if (ojt) term.notes.push('Kỳ OJT: Block 10 chỉ đi thực tập; Block 3 vẫn học được môn không cần OJT.');
  }
}
