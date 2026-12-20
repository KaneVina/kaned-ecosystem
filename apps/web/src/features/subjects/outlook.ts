import { useDeferredValue, useMemo } from 'react';
import {
  bestPathway,
  nextNvqsCall,
  onCampusTermFor,
  parseStudentId,
  termAt,
  termCode,
  termIndex,
  type CurriculumSubjectDto,
  type Pace,
  type PathPins,
  type PlannerGrade,
} from '@kaned/shared';
import type { DraftEntry } from '@/features/grades/queries';

/*
 * What the subjects page says about the student's time at school: their
 * cohort (from the student ID), FPT's last on-campus term for that cohort
 * (the deadline) and when the graduation plan would finish. The plan is the
 * same one "Tư vấn lộ trình tốt nghiệp" draws, with the settings saved there.
 */

const SEASON_NAMES = { SP: 'Spring', SU: 'Summer', FA: 'Fall' } as const;

/** "SU29" → "Summer 2029". */
export function termLabel(code: string) {
  const m = /^(SP|SU|FA)(\d{2})$/.exec(code);
  return m ? `${SEASON_NAMES[m[1] as keyof typeof SEASON_NAMES]} 20${m[2]}` : code;
}

/** Terms from the current one to `code` (0 = this term, negative when past). */
export const termsFromNow = (code: string, now = termAt()) => termIndex(code)! - termIndex(now)!;

interface Saved {
  goals?: { deadline?: boolean; nvqs?: boolean };
  goal?: 'deadline' | 'nvqs';
  cohort?: number;
  start?: string;
  pace?: Pace;
  pins?: PathPins;
}
const loadSaved = (userId: string, majorId: string): Saved => {
  try {
    return JSON.parse(localStorage.getItem(`kaned:pathway:${userId}:${majorId}`) ?? '{}') as Saved;
  } catch {
    return {};
  }
};

export interface Outlook {
  /** "K18" (FPT) or "Khoá 2021" (entry year); null when the student ID says nothing. */
  cohortLabel: string | null;
  studentCode: string | null;
  /** FPT: the cohort's last on-campus term ("SU29"). */
  deadline: string | null;
  /** When the graduation plan finishes; null when it cannot be worked out. */
  expected: string | null;
  /** The plan meets the deadline. */
  onTime: boolean | null;
}

export function useOutlook({
  userId,
  majorId,
  studentCode,
  universityCode,
  subjects,
  plannerGrades,
  draft,
  passMark,
}: {
  userId: string | undefined;
  majorId: string;
  studentCode: string | null | undefined;
  universityCode: string | null | undefined;
  subjects: CurriculumSubjectDto[];
  plannerGrades: PlannerGrade[];
  draft: Record<string, DraftEntry | undefined>;
  passMark: number;
}): Outlook {
  // Typing a score re-plans a beat later, not on every key.
  const grades = useDeferredValue(plannerGrades);
  const id = parseStudentId(studentCode, universityCode);
  const fpt = universityCode === 'FPTU';
  const saved = useMemo(() => (userId && majorId ? loadSaved(userId, majorId) : {}), [userId, majorId]);
  const cohort = fpt ? (saved.cohort ?? id?.cohort ?? null) : null;
  const deadline = cohort ? onCampusTermFor(cohort) : null;

  const plan = useMemo(() => {
    if (!fpt || !cohort || !deadline || !subjects.length) return null;
    const now = termAt();
    const anyInProgress = grades.some((g) => g.inProgress);
    const start = saved.start ?? (anyInProgress ? now : termCode(termIndex(now)! + 1));
    const nvqs = (saved.goals?.nvqs ?? saved.goal === 'nvqs') ? nextNvqsCall(cohort, start) : null;
    const goal = nvqs && termIndex(nvqs)! < termIndex(deadline)! ? nvqs : deadline;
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
            outside: s.outside,
            choiceGroup: s.choiceGroup,
            requirements: s.requirements,
            difficulty: s.difficulty,
            coursera: s.coursera,
            block3Rare: s.block3Rare,
            alternatives: s.alternatives,
          })),
          grades: grades.map((g) => ({ ...g, takenAs: draft[g.subjectId]?.takenAs, termNo: draft[g.subjectId]?.termNo ?? null })),
          startTerm: start,
          currentTerm: now,
          deadlineTerm: goal,
          hardDeadlineTerm: deadline,
          passMark,
          pins: saved.pins ?? {},
        },
        saved.pace ?? 'balanced',
      );
    } catch {
      return null;
    }
    // draft only adds takenAs/termNo to grades that changed with it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fpt, cohort, deadline, subjects, grades, passMark, saved]);

  const expected = plan?.finishTerm ?? null;
  return {
    cohortLabel: cohort ? `K${cohort}` : id?.entryYear ? `Khoá ${id.entryYear}` : null,
    studentCode: id?.code ?? studentCode ?? null,
    deadline,
    expected,
    onTime: expected && deadline ? termIndex(expected)! <= termIndex(deadline)! : null,
  };
}
