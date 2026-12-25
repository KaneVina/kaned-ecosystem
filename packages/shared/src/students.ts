import { z } from 'zod';
import { LECTURER_GENDERS, LECTURER_GENDER_LABELS, type LecturerGender } from './lecturers.js';

/**
 * Hồ sơ sinh viên: a roster admins keep (admins only, never shown to students). A record stands on its own; when a
 * Kaned account has the same email, or the same student code at the same school, it is shown alongside.
 */

export const STUDENT_GENDERS = LECTURER_GENDERS;
export type StudentGender = LecturerGender;
export const STUDENT_GENDER_LABELS = LECTURER_GENDER_LABELS;

/** Latest study status (trạng thái học tập gần nhất). */
export const STUDY_STATUSES = ['STUDYING', 'RESERVED', 'SUSPENDED', 'DROPPED', 'GRADUATED'] as const;
export type StudyStatus = (typeof STUDY_STATUSES)[number];
export const STUDY_STATUS_LABELS: Record<StudyStatus, string> = {
  STUDYING: 'Đang học',
  RESERVED: 'Bảo lưu',
  SUSPENDED: 'Đình chỉ',
  DROPPED: 'Thôi học',
  GRADUATED: 'Đã tốt nghiệp',
};

/** Highest term number (kỳ) a student can be in. */
export const STUDENT_MAX_TERM = 20;

/** Invisible characters that ride along when text is copied from an AI chat, a web page or Excel. */
const INVISIBLE = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g;
const clean = (v: unknown) => (typeof v === 'string' ? v.replace(INVISIBLE, '') : v);
const optText = (max: number) =>
  z.preprocess(
    clean,
    z
      .string()
      .trim()
      .max(max)
      .nullish()
      .transform((v) => (v ? v : null)),
  );

export const studentInputSchema = z.object({
  fullName: z.preprocess(clean, z.string().trim().min(2, 'Nhập họ và tên.').max(120, 'Họ tên tối đa 120 ký tự.')),
  /** Mã số sinh viên, kept upper case without spaces. */
  studentCode: optText(32)
    .transform((v) => (v ? v.replace(/\s+/g, '').toUpperCase() : null))
    .refine((v) => !v || /^[\p{L}\p{N}._-]+$/u.test(v), 'Mã số sinh viên chỉ gồm chữ, số, dấu chấm, gạch.'),
  universityId: z.string().uuid('Chọn trường.').nullish().transform((v) => v ?? null),
  email: optText(160).refine((v) => !v || z.string().email().safeParse(v).success, 'Email không hợp lệ.'),
  phone: optText(32).refine((v) => !v || /^[+\d][\d\s.()-]{5,30}$/.test(v), 'Số điện thoại không hợp lệ.'),
  gender: z.enum(STUDENT_GENDERS).nullish().transform((v) => v ?? null),
  /** Ngày sinh, YYYY-MM-DD. */
  birthDate: z
    .string()
    .trim()
    .nullish()
    .transform((v) => v || null)
    .refine((v) => !v || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && v <= new Date().toISOString().slice(0, 10) && v >= '1900-01-01'), 'Ngày sinh không hợp lệ.'),
  /** Quê quán. */
  hometown: optText(160),
  /** GitHub, LinkedIn, portfolio…: as many as needed (up to 10). */
  links: z
    .array(
      z.object({
        url: z.preprocess(clean, z.string().trim().max(500).url('Link không hợp lệ.').refine((u) => /^https?:\/\//i.test(u), 'Link phải bắt đầu bằng http:// hoặc https://.')),
        label: optText(60),
      }),
    )
    .max(10, 'Tối đa 10 link.')
    .nullish()
    .transform((v) => v ?? []),
  studyStatus: z.enum(STUDY_STATUSES).nullish().transform((v) => v ?? null),
  /** Latest term the student was in (kỳ 1, kỳ 2…). */
  term: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : v),
    z.coerce
      .number({ invalid_type_error: 'Kỳ là một số.' })
      .int('Kỳ là số nguyên.')
      .min(1, 'Kỳ từ 1 trở lên.')
      .max(STUDENT_MAX_TERM, `Kỳ tối đa ${STUDENT_MAX_TERM}.`)
      .nullable(),
  ),
  /** Thông tin thêm. */
  note: optText(2000),
});
export type StudentInput = z.input<typeof studentInputSchema>;

/** Put on or take off the blacklist; a reason is required to put on. */
export const studentBlacklistSchema = z
  .object({
    blacklisted: z.boolean(),
    reason: optText(500),
  })
  .refine((v) => !v.blacklisted || Boolean(v.reason && v.reason.length >= 3), { message: 'Nhập lý do (ít nhất 3 ký tự).', path: ['reason'] });
export type StudentBlacklistInput = z.input<typeof studentBlacklistSchema>;

export const studentQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  universityId: z.string().uuid().optional(),
  status: z.enum(STUDY_STATUSES).optional(),
  /** only: just the blacklist; clean: everyone not on it. */
  list: z.enum(['only', 'clean']).optional(),
  gender: z.enum(STUDENT_GENDERS).optional(),
  /** Records missing this: no school, no email or no phone. */
  missing: z.enum(['school', 'email', 'phone']).optional(),
  /**
   * Kaned accounts behind the records. has / none: with or without one; multi: one person with two or more accounts;
   * shared: one email on two or more records.
   */
  account: z.enum(['has', 'none', 'multi', 'shared']).optional(),
  /** Khoá: the two digits after the two-letter prefix of the code (CE18578 → 18). */
  cohort: z.string().regex(/^\d{2}$/).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type StudentQuery = z.input<typeof studentQuerySchema>;

/** What ties a Kaned account to a student record. */
export type StudentAccountVia = 'email' | 'secondary' | 'code';

export interface StudentDto {
  id: string;
  fullName: string;
  studentCode: string | null;
  university: { id: string; code: string; nameVi: string; color: string } | null;
  email: string | null;
  phone: string | null;
  gender: StudentGender | null;
  birthDate: string | null;
  hometown: string | null;
  links: Array<{ url: string; label: string | null }>;
  studyStatus: StudyStatus | null;
  term: number | null;
  note: string | null;
  blacklisted: boolean;
  blacklistReason: string | null;
  blacklistedAt: string | null;
  blacklistedBy: { id: string; name: string } | null;
  /** The Kaned account with the same email, or the same code at the same school. */
  account: { id: string; name: string; email: string; avatarUrl: string | null } | null;
  /** Every Kaned account tied to the record: by email, by a second email, or by student code at the same school. */
  accounts: Array<{ id: string; name: string; email: string; avatarUrl: string | null; via: StudentAccountVia }>;
  /** Other records holding the same email. */
  sameEmail: Array<{ id: string; fullName: string; studentCode: string | null }>;
  createdAt: string;
  updatedAt: string;
}

export interface StudentStatsDto {
  total: number;
  byStatus: Record<StudyStatus, number>;
  blacklisted: number;
  /** Records with a matching Kaned account. */
  withAccount: number;
  /** Records of one person with two or more Kaned accounts. */
  multiAccount: number;
  /** Records whose email is on another record too. */
  sharedEmail: number;
  /** Khoá found in the codes (two digits, newest first), with how many students each. */
  cohorts: Array<{ cohort: string; n: number }>;
}

/** Khoá of a student code: CE18578 → "18"; null when the code is not two letters then digits. */
export function cohortOf(code: string | null | undefined): string | null {
  const m = /^[A-Z]{2}(\d{2})\d/.exec((code ?? '').toUpperCase());
  return m ? m[1]! : null;
}

/** "Kỳ 5, Đang học", or what there is of it. */
export function studyLine(s: { studyStatus: StudyStatus | null; term: number | null }): string | null {
  const parts = [s.term ? `Kỳ ${s.term}` : null, s.studyStatus ? STUDY_STATUS_LABELS[s.studyStatus] : null].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

/* ───────────────────────────── paste import ───────────────────────────── */

/** Most rows one paste may bring in. */
export const STUDENT_IMPORT_MAX = 1000;

export const studentImportSchema = z.object({
  rows: z.array(studentInputSchema).min(1, 'Không có dòng nào để nhập.').max(STUDENT_IMPORT_MAX, `Tối đa ${STUDENT_IMPORT_MAX} sinh viên một lần.`),
});
export type StudentImportInput = z.input<typeof studentImportSchema>;

export interface StudentImportResult {
  created: number;
  /** Rows left out because their student code already has a record. */
  skipped: Array<{ studentCode: string; fullName: string; existing: string }>;
  /** Records that already had the code: their empty fields were filled from the paste (nothing overwritten). */
  filled: Array<{ studentCode: string; fullName: string; fields: string[] }>;
}

/** Records that already hold these codes (to warn while typing, and before an import). */
export const studentCodesSchema = z.object({ codes: z.array(z.string().trim().max(32)).max(STUDENT_IMPORT_MAX) });
export interface StudentCodeHitDto {
  studentCode: string;
  id: string;
  fullName: string;
}

/** The column order of the template (and of a paste without a header row). */
export const STUDENT_SHEET_COLUMNS = ['MSSV', 'Họ và tên', 'Email', 'Số điện thoại', 'Ngày sinh', 'Giới tính', 'Quê quán', 'Trường', 'Tình trạng', 'Kỳ', 'Thông tin thêm', 'Liên kết'] as const;
type Col = 'studentCode' | 'fullName' | 'email' | 'phone' | 'birthDate' | 'gender' | 'hometown' | 'university' | 'studyStatus' | 'term' | 'note' | 'links';
const DEFAULT_ORDER: Col[] = ['studentCode', 'fullName', 'email', 'phone', 'birthDate', 'gender', 'hometown', 'university', 'studyStatus', 'term', 'note', 'links'];

const foldText = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const HEADER_WORDS: Array<[Col, string[]]> = [
  ['studentCode', ['mssv', 'ma so sinh vien', 'ma sinh vien', 'ma sv', 'ma so', 'ma', 'student id', 'student code', 'code', 'id']],
  ['fullName', ['ho va ten', 'ho ten', 'ten', 'ten sinh vien', 'full name', 'name', 'ho va ten sinh vien']],
  ['email', ['email', 'e mail', 'mail', 'thu dien tu']],
  ['phone', ['so dien thoai', 'sdt', 'dien thoai', 'phone', 'so dt', 'dt']],
  ['birthDate', ['ngay sinh', 'ngay thang nam sinh', 'sinh ngay', 'birth date', 'birthday', 'dob', 'date of birth']],
  ['gender', ['gioi tinh', 'gender', 'phai', 'sex']],
  ['hometown', ['que quan', 'que', 'nguyen quan', 'que huong', 'hometown', 'tinh thanh', 'noi sinh']],
  ['university', ['truong', 'ma truong', 'school', 'university']],
  ['studyStatus', ['tinh trang', 'trang thai', 'trang thai hoc tap', 'tinh trang hoc tap', 'status']],
  ['term', ['ky', 'ky gan nhat', 'hoc ky', 'ky hoc', 'term', 'semester']],
  ['links', ['lien ket', 'link', 'links', 'github', 'url', 'website', 'mang xa hoi']],
  ['note', ['thong tin them', 'ghi chu', 'note', 'notes', 'mo ta']],
];
const headerOf = (cell: string): Col | null => {
  const f = foldText(cell);
  for (const [col, words] of HEADER_WORDS) if (words.includes(f)) return col;
  return null;
};

function genderOf(v: string): StudentGender | null {
  const f = foldText(v);
  if (['nam', 'male', 'm', 'trai'].includes(f)) return 'MALE';
  if (['nu', 'female', 'f', 'gai'].includes(f)) return 'FEMALE';
  if (['khac', 'other'].includes(f)) return 'OTHER';
  return null;
}
function statusOf(v: string): StudyStatus | null {
  const f = foldText(v);
  if (/dang hoc|studying|con hoc|hoc tiep/.test(f)) return 'STUDYING';
  if (/bao luu|reserve|tam dung|tam nghi/.test(f)) return 'RESERVED';
  if (/dinh chi|suspend|ky luat/.test(f)) return 'SUSPENDED';
  if (/thoi hoc|nghi hoc|bo hoc|drop/.test(f)) return 'DROPPED';
  if (/tot nghiep|graduat/.test(f)) return 'GRADUATED';
  return null;
}
/** YYYY-MM-DD from 2004-03-12, 12/03/2004, 12-3-2004 or 12.03.2004. */
function dateOf(v: string): string | null {
  const s = v.trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  if (m) return `${m[1]}-${m[2]!.padStart(2, '0')}-${m[3]!.padStart(2, '0')}`;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  return null;
}
const isRule = (cells: string[]) => cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c.trim()) || c.trim() === '');

function splitLine(line: string, sep: string): string[] {
  if (sep === '|') {
    const t = line.trim().replace(/^\|/, '').replace(/\|$/, '');
    return t.split('|').map((c) => c.trim());
  }
  if (sep !== ',') return line.split(sep).map((c) => c.trim());
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') (cur += '"'), i++;
      else quoted = !quoted;
    } else if (c === ',' && !quoted) out.push(cur.trim()), (cur = '');
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}

export interface ParsedStudentRow {
  /** Line in the paste (1-based), for messages. */
  line: number;
  input: z.output<typeof studentInputSchema>;
  /** Fields that could not be read and were left empty. */
  warnings: string[];
}

/**
 * Reads a pasted list: rows copied from Excel or Google Sheets (tabs), a Markdown table from an AI (pipes) or CSV,
 * with or without the header row. Rows with a student code already seen earlier in the paste are left out and
 * reported; rows without a name are reported as errors.
 */
export function parseStudentSheet(text: string, schools: Array<{ id: string; code: string; nameVi?: string | null }> = []) {
  const lines = text
    .replace(/\r/g, '')
    .split('\n')
    .map((l, i) => ({ l, n: i + 1 }))
    .filter(({ l }) => l.trim() && !/^\s*```/.test(l));
  const rows: ParsedStudentRow[] = [];
  const errors: string[] = [];
  const duplicates: Array<{ line: number; studentCode: string; firstLine: number; fullName: string }> = [];
  if (!lines.length) return { rows, errors, duplicates };
  const sample = lines.slice(0, 3).map((x) => x.l);
  const sep = sample.some((l) => l.includes('\t')) ? '\t' : sample.some((l) => l.trim().startsWith('|') || (l.match(/\|/g)?.length ?? 0) >= 2) ? '|' : sample.some((l) => l.includes(';')) ? ';' : ',';

  let order: Array<Col | null> = DEFAULT_ORDER;
  let start = 0;
  const firstCells = splitLine(lines[0]!.l, sep);
  const mapped = firstCells.map(headerOf);
  if (mapped.filter(Boolean).length >= 2) {
    order = mapped;
    start = 1;
  }
  const schoolOf = (v: string) => {
    const code = v.trim().toUpperCase();
    if (!code) return null;
    const f = foldText(v);
    return schools.find((s) => s.code.toUpperCase() === code) ?? schools.find((s) => s.nameVi && foldText(s.nameVi) === f) ?? null;
  };
  const seen = new Map<string, number>();

  for (const { l, n } of lines.slice(start)) {
    const cells = splitLine(l, sep);
    if (isRule(cells)) continue;
    // A header row repeated further down (several pastes joined) is not a student.
    if (cells.map(headerOf).filter(Boolean).length >= 2) continue;
    const raw: Partial<Record<Col, string>> = {};
    order.forEach((col, j) => {
      const v = cells[j]?.trim();
      if (col && v && !/^(-|—|n\/?a|null|khong co|không có|trống)$/i.test(v)) raw[col] = v;
    });
    if (!raw.fullName) {
      if (Object.keys(raw).length) errors.push(`Dòng ${n}: thiếu họ và tên, đã bỏ qua.`);
      continue;
    }
    const warnings: string[] = [];
    const school = raw.university ? schoolOf(raw.university) : null;
    if (raw.university && !school) warnings.push(`trường “${raw.university}” không có trong danh sách`);
    const gender = raw.gender ? genderOf(raw.gender) : null;
    if (raw.gender && !gender) warnings.push(`giới tính “${raw.gender}”`);
    const studyStatus = raw.studyStatus ? statusOf(raw.studyStatus) : null;
    if (raw.studyStatus && !studyStatus) warnings.push(`tình trạng “${raw.studyStatus}”`);
    const birthDate = raw.birthDate ? dateOf(raw.birthDate) : null;
    if (raw.birthDate && !birthDate) warnings.push(`ngày sinh “${raw.birthDate}”`);
    const termDigits = raw.term?.match(/\d+/)?.[0];
    const candidate = {
      fullName: raw.fullName,
      studentCode: raw.studentCode ?? null,
      universityId: school?.id ?? null,
      email: raw.email ?? null,
      phone: raw.phone ?? null,
      gender,
      birthDate,
      hometown: raw.hometown ?? null,
      links: (raw.links ?? '')
        .split(/[\s,;]+/)
        .map((u) => u.trim())
        .filter((u) => /^https?:\/\/\S+\.\S+/i.test(u))
        .slice(0, 10)
        .map((url) => ({ url, label: null })),
      studyStatus,
      term: termDigits ? Number(termDigits) : null,
      note: raw.note ?? null,
    };
    // A field that does not pass is left empty (and said); only the name is a must.
    let parsed = studentInputSchema.safeParse(candidate);
    for (let guard = 0; !parsed.success && guard < 10; guard++) {
      const field = String(parsed.error.issues[0]?.path[0] ?? '');
      if (!field || field === 'fullName') break;
      if (field === 'studentCode') break;
      warnings.push(`${STUDENT_FIELD_LABELS[field as keyof typeof STUDENT_FIELD_LABELS] ?? field} “${String((candidate as Record<string, unknown>)[field] ?? '')}”`);
      (candidate as Record<string, unknown>)[field] = null;
      parsed = studentInputSchema.safeParse(candidate);
    }
    if (!parsed.success) {
      errors.push(`Dòng ${n} (${raw.fullName}): ${parsed.error.issues[0]?.message ?? 'không đọc được'}`);
      continue;
    }
    const code = parsed.data.studentCode;
    if (code) {
      const first = seen.get(code);
      if (first) {
        duplicates.push({ line: n, studentCode: code, firstLine: first, fullName: parsed.data.fullName });
        continue;
      }
      seen.set(code, n);
    }
    rows.push({ line: n, input: parsed.data, warnings });
  }
  return { rows, errors, duplicates };
}

const STUDENT_FIELD_LABELS = {
  studentCode: 'MSSV',
  email: 'email',
  phone: 'số điện thoại',
  birthDate: 'ngày sinh',
  term: 'kỳ',
  hometown: 'quê quán',
  note: 'thông tin thêm',
  universityId: 'trường',
  gender: 'giới tính',
  studyStatus: 'tình trạng',
} as const;

/** The instructions and template to hand an AI, which then returns a list ready to paste. */
export function studentTemplateText(schools: Array<{ code: string; nameVi: string }>): string {
  const header = `| ${STUDENT_SHEET_COLUMNS.join(' | ')} |`;
  const rule = `| ${STUDENT_SHEET_COLUMNS.map(() => '---').join(' | ')} |`;
  const s1 = schools[0]?.code ?? 'FPTU';
  return [
    'HƯỚNG DẪN CHO AI: TẠO DANH SÁCH SINH VIÊN ĐỂ DÁN VÀO KANED',
    '',
    'Nhiệm vụ: đọc dữ liệu sinh viên tôi gửi kèm (ảnh chụp, Excel, PDF, văn bản…) và trả về MỘT bảng Markdown duy nhất theo đúng mẫu ở cuối.',
    '',
    'Quy tắc bắt buộc:',
    '1. Chỉ trả về bảng. Không giải thích, không thêm chữ trước hoặc sau bảng, không đặt bảng trong khối code.',
    '2. Dòng đầu là dòng tiêu đề: giữ nguyên tên cột và thứ tự cột như mẫu, kể cả khi một cột trống hết.',
    '3. Mỗi sinh viên một dòng. Không gộp ô, không xuống dòng trong một ô, không dùng ký tự | bên trong ô.',
    '4. Ô không có thông tin thì để trống. Không ghi "N/A", "không có", "-" hay "?".',
    '5. MSSV: viết hoa, không khoảng trắng. MỖI MSSV CHỈ XUẤT HIỆN MỘT LẦN; nếu dữ liệu gốc lặp một sinh viên, giữ dòng đầy đủ thông tin nhất.',
    '6. Họ và tên: bắt buộc, viết đúng dấu tiếng Việt, hoa chữ cái đầu mỗi chữ (Nguyễn Văn An).',
    '7. Email: một địa chỉ, chữ thường.',
    '8. Số điện thoại: chỉ chữ số, giữ số 0 ở đầu (0912345678).',
    '9. Ngày sinh: dạng YYYY-MM-DD (ví dụ 2004-03-12). Dữ liệu gốc ghi 12/03/2004 nghĩa là ngày 12 tháng 3.',
    '9b. Liên kết: các link GitHub, LinkedIn, Facebook, portfolio… đầy đủ https://, nhiều link thì cách nhau bằng dấu cách. Không có thì để trống.',
    '10. Giới tính: chỉ ghi Nam, Nữ hoặc Khác. Quê quán: tên tỉnh/thành phố (ví dụ Cần Thơ, Nghệ An), không rõ thì để trống.',
    `11. Trường: ghi MÃ trường, một trong: ${schools.length ? schools.map((u) => `${u.code} (${u.nameVi})`).join(', ') : 'FPTU, HCMUT, UIT, UEH'}. Không rõ thì để trống.`,
    '12. Tình trạng: chỉ ghi một trong: Đang học, Bảo lưu, Đình chỉ, Thôi học, Đã tốt nghiệp.',
    `13. Kỳ: chỉ ghi số từ 1 đến ${STUDENT_MAX_TERM}, là kỳ gần nhất sinh viên học (ví dụ 5).`,
    '14. Thông tin thêm: ngắn gọn (lớp, CLB, ghi chú…), không xuống dòng.',
    '15. Không bịa hay đoán thông tin không có trong dữ liệu gốc.',
    '16. Danh sách dài thì trả đủ hết, không rút gọn, không ghi "…".',
    '',
    'MẪU (giữ nguyên dòng tiêu đề, thay các dòng ví dụ bằng dữ liệu thật):',
    '',
    header,
    rule,
    `| CE181515 | Nguyễn Văn An | annv@fpt.edu.vn | 0912345678 | 2004-03-12 | Nam | Cần Thơ | ${s1} | Đang học | 5 | Lớp SE1801 | https://github.com/annv |`,
    `| SE170233 | Trần Thị Bình | binhtt@fpt.edu.vn |  | 2003-08-02 | Nữ |  | ${s1} | Bảo lưu | 6 |  |  |`,
    '',
    'Sau khi AI trả bảng: bôi đen cả bảng, sao chép, rồi dán vào ô "Dán danh sách" ở trang Quản trị → Sinh viên của Kaned.',
    '',
  ].join('\n');
}
