/**
 * Student IDs: checked per university, and what they tell us (cohort, entry
 * year, FPT's on-campus term). Unknown universities only get a loose check.
 */
export interface StudentIdInfo {
  /** Normalised: upper case, no spaces. */
  code: string;
  /** FPT: the two letters before the digits (CE, SE, HE…). */
  prefix?: string;
  /** FPT cohort number: CE181515 → 18 (K18). */
  cohort?: number;
  /** Year the student started, when the ID says it. */
  entryYear?: number;
  /** FPT on-campus term: K18 → SU29, one year later per cohort. */
  onCampusTerm?: string;
}

interface Rule {
  re: RegExp;
  example: string;
  hint: string;
  read: (code: string) => Omit<StudentIdInfo, 'code'>;
}

const RULES: Record<string, Rule> = {
  FPTU: {
    re: /^[A-Z]{2}\d{6}$/,
    example: 'CE181515',
    hint: '2 chữ cái và 6 chữ số, ví dụ CE181515 (CE là mã ngành, 18 là khoá K18).',
    read: (c) => {
      const cohort = Number(c.slice(2, 4));
      return { prefix: c.slice(0, 2), cohort, entryYear: 2004 + cohort, onCampusTerm: `SU${cohort + 11}` };
    },
  },
  HCMUT: {
    re: /^\d{7}$/,
    example: '2012345',
    hint: '7 chữ số, 2 số đầu là năm nhập học, ví dụ 2012345.',
    read: (c) => ({ entryYear: 2000 + Number(c.slice(0, 2)) }),
  },
  UIT: {
    re: /^\d{8}$/,
    example: '21520001',
    hint: '8 chữ số, 2 số đầu là năm nhập học, ví dụ 21520001.',
    read: (c) => ({ entryYear: 2000 + Number(c.slice(0, 2)) }),
  },
  UEH: {
    re: /^\d{8,12}$/,
    example: '31211020001',
    hint: '8 đến 12 chữ số, ví dụ 31211020001.',
    read: () => ({}),
  },
};
const LOOSE: Rule = { re: /^[A-Z0-9]{4,20}$/, example: 'SV123456', hint: '4 đến 20 chữ cái hoặc chữ số.', read: () => ({}) };

export const normalizeStudentId = (s: string) => s.replace(/\s+/g, '').toUpperCase();
export const studentIdRule = (universityCode?: string | null) => (universityCode && RULES[universityCode.toUpperCase()]) || LOOSE;

/** Null when the ID does not fit the university's format. */
export function parseStudentId(raw: string | null | undefined, universityCode?: string | null): StudentIdInfo | null {
  if (!raw) return null;
  const code = normalizeStudentId(raw);
  const rule = studentIdRule(universityCode);
  if (!rule.re.test(code)) return null;
  return { code, ...rule.read(code) };
}

/** The error to show for an ID, or null when it is fine. */
export function studentIdError(raw: string | null | undefined, universityCode?: string | null): string | null {
  if (!raw?.trim()) return 'Nhập mã số sinh viên.';
  return parseStudentId(raw, universityCode) ? null : `Mã số sinh viên chưa đúng định dạng: ${studentIdRule(universityCode).hint}`;
}

/** Terms run SP → SU → FA each year: "SU29" → { season: 'SU', year: 2029 }. */
export const TERM_SEASONS = ['SP', 'SU', 'FA'] as const;
export function termOf(code: string) {
  const m = /^(SP|SU|FA)(\d{2})$/.exec(code.toUpperCase());
  return m ? { season: m[1] as (typeof TERM_SEASONS)[number], year: 2000 + Number(m[2]) } : null;
}
