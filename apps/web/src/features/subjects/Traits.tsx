import { useEffect, useState } from 'react';
import { CalendarRange, Award, BadgeCheck, CalendarX2, Flame, Info, Shuffle, TriangleAlert, ExternalLink } from 'lucide-react';
import { parseStudentId, type CurriculumSubjectDto, PassCriteriaValues, SubjectSummaryDto } from '@kaned/shared';
import { cn } from '@/lib/cn';

export const DIFFICULTY_LABEL = ['', 'Dễ', 'Vừa', 'Khá khó', 'Khó', 'Rất khó'];

/** Five pips, filled up to the subject's difficulty. */
export function Difficulty({ level, compact }: { level?: number | null; compact?: boolean }) {
  if (!level) return null;
  return (
    <span className={cn('st-diff', `d${level}`, compact && 'is-compact')} title={`Độ khó ${level}/5: ${DIFFICULTY_LABEL[level]}`} aria-label={`Độ khó ${level} trên 5`}>
      <span className="st-pips" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (
          <i key={i} className={cn(i <= level && 'on')} />
        ))}
      </span>
      {!compact && <span>{DIFFICULTY_LABEL[level]}</span>}
    </span>
  );
}

/** Small chips: Coursera, hard to pass, few classes in block 3. */
export function TraitChips({ s, compact }: { s: SubjectSummaryDto; compact?: boolean }) {
  return (
    <>
      {s.coursera && (
        <span className={cn('st-chip', s.coursera === 'bonus' ? 'is-bonus' : 'is-cert')} title={s.coursera === 'bonus' ? 'Cần chứng chỉ Coursera để thi cuối kỳ, có +1 điểm thưởng' : 'Cần chứng chỉ Coursera để thi cuối kỳ, không có điểm thưởng'}>
          <Award className="ic ic-xs" />
          {compact ? (s.coursera === 'bonus' ? 'Coursera +1' : 'Coursera') : s.coursera === 'bonus' ? 'Coursera · +1 điểm' : 'Cần chứng chỉ Coursera'}
        </span>
      )}
      {s.hardPass && (
        <span className="st-chip is-hard" title="Môn khó qua">
          <Flame className="ic ic-xs" />
          Khó qua
        </span>
      )}
      {s.block3Rare && (
        <span className="st-chip is-b3" title="Ít hoặc không có lớp trong block 3">
          <CalendarX2 className="ic ic-xs" />
          {compact ? 'Ít/không lớp B3' : 'Ít hoặc không có lớp block 3'}
        </span>
      )}
    </>
  );
}

/** Keys kept in the grade's criteria for the Coursera certificate. */
export const CERT_KEY = 'coursera_cert';
export const CERT_ONTIME_KEY = 'coursera_ontime';
export const FIRST_TRY_KEY = 'coursera_first';

/** +1 when the subject gives a Coursera bonus and the student earned it (certificate, first try, on time). */
export function courseraBonus(s: SubjectSummaryDto, values: PassCriteriaValues | undefined) {
  const v = values ?? {};
  return s.coursera === 'bonus' && v[CERT_KEY] === true && v[CERT_ONTIME_KEY] === true && v[FIRST_TRY_KEY] !== false ? 1 : 0;
}

/** The Coursera rules for this subject, and the student's own certificate state. */
export function CourseraPanel({ s, values, onChange }: { s: CurriculumSubjectDto; values: PassCriteriaValues; onChange: (v: PassCriteriaValues) => void }) {
  if (!s.coursera) return null;
  const has = values[CERT_KEY] === true;
  const onTime = values[CERT_ONTIME_KEY] === true;
  const first = values[FIRST_TRY_KEY] !== false;
  const bonus = s.coursera === 'bonus' && has && onTime && first;
  const set = (k: string, v: boolean) => onChange({ ...values, [k]: v });
  return (
    <section className={cn('st-cert', !has && 'is-missing')} aria-label="Chứng chỉ Coursera">
      <h3>
        <Award className="ic ic-sm" />
        Chứng chỉ Coursera
        <span className={cn('st-chip', s.coursera === 'bonus' ? 'is-bonus' : 'is-cert')}>{s.coursera === 'bonus' ? 'Có +1 điểm thưởng' : 'Không có điểm thưởng'}</span>
        {s.courseraUrl && (
          <a className="st-cert-link" href={s.courseraUrl} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="ic ic-xs" />
            Truy cập khoá học
          </a>
        )}
      </h3>
      {!has ? (
        <p className="st-cert-warn" role="alert">
          <TriangleAlert className="ic ic-sm" />
          <span>
            Chưa có chứng chỉ thì <b>không được thi cuối kỳ</b> và kết quả môn bị huỷ.
          </span>
        </p>
      ) : (
        <p className="st-cert-ok">
          <BadgeCheck className="ic ic-sm" />
          Đã đủ điều kiện chứng chỉ để thi cuối kỳ.
          {s.coursera === 'bonus' && (bonus ? <b> Được cộng 1 điểm vào điểm tổng.</b> : <> Không được cộng điểm thưởng.</>)}
        </p>
      )}
      <div className="st-cert-ticks">
        <label>
          <input type="checkbox" checked={has} onChange={(e) => set(CERT_KEY, e.target.checked)} />
          Tôi đã có chứng chỉ Coursera
        </label>
        {s.coursera === 'bonus' && (
          <>
            <label>
              <input type="checkbox" checked={first} onChange={(e) => set(FIRST_TRY_KEY, e.target.checked)} />
              Đây là lần học đầu tiên
            </label>
            <label>
              <input type="checkbox" checked={onTime} disabled={!has} onChange={(e) => set(CERT_ONTIME_KEY, e.target.checked)} />
              Hoàn thành chứng chỉ trước hạn
            </label>
          </>
        )}
      </div>
      <details className="st-rules">
        <summary>
          <Info className="ic ic-xs" />
          Luật Coursera
        </summary>
        <ul>
          <li>Bắt buộc có chứng chỉ Coursera, nếu không kết quả môn bị huỷ.</li>
          {s.coursera === 'bonus' ? (
            <>
              <li>Học lần đầu và có chứng chỉ trước hạn: được cộng 1 điểm vào điểm tổng.</li>
              <li>Trượt lần đầu: chỉ cần đăng ký thi lại, vẫn bắt buộc có chứng chỉ, không còn điểm thưởng.</li>
            </>
          ) : (
            <li>Chứng chỉ chỉ là điều kiện được thi cuối kỳ, không cộng điểm.</li>
          )}
        </ul>
      </details>
    </section>
  );
}

/** "Take this or one of its alternatives — only one counts." */
export function AlternativesPanel({ s, takenAs, onChange }: { s: CurriculumSubjectDto; takenAs: string | null | undefined; onChange: (code: string | null) => void }) {
  if (!s.alternatives?.length) return null;
  const options = [s.code, ...s.alternatives];
  const current = takenAs && s.alternatives.includes(takenAs) ? takenAs : s.code;
  return (
    <section className="st-alt" aria-label="Môn thay thế">
      <h3>
        <Shuffle className="ic ic-sm" />
        Môn thay thế
      </h3>
      <p>Chỉ được học <b>một</b>: môn chính hoặc một môn thay thế, không học cả hai. Chọn môn bạn học để điểm tính đúng chỗ.</p>
      <div className="st-alt-opts" role="radiogroup" aria-label="Môn bạn học">
        {options.map((c) => (
          <label key={c} className={cn(c === current && 'is-on')}>
            <input type="radio" name={`alt-${s.id}`} checked={c === current} onChange={() => onChange(c === s.code ? null : c)} />
            <span>{c}</span>
            {c === s.code && <small>môn chính</small>}
          </label>
        ))}
      </div>
    </section>
  );
}

/** FPT term rules: three terms a year, two blocks per term, and the student's on-campus term. */
export function TermRules({ studentCode }: { studentCode: string | null }) {
  const info = parseStudentId(studentCode, 'FPTU');
  return (
    <details className="st-terms">
      <summary>
        <CalendarRange className="ic ic-sm" />
        Quy định học kỳ
        {info?.cohort != null && (
          <span className="st-chip is-bonus">
            K{info.cohort} · học tại trường {info.onCampusTerm}
          </span>
        )}
      </summary>
      <ul>
        <li>Mỗi năm 3 kỳ theo thứ tự <b>SP → SU → FA</b>.</li>
        <li>Mỗi kỳ có 2 block: <b>Block 10</b> (ít nhất 1 môn) và <b>Block 3</b> (từ 1 đến tối đa 3 môn). Môn gắn nhãn “Ít lớp block 3” thường không mở lớp ở block 3.</li>
        <li>Môn có môn thay thế: chỉ học một, môn chính hoặc môn thay thế, không học cả hai.</li>
        <li>Kỳ học tại trường theo khoá: K18 học kỳ SU29, K19 học kỳ SU30, mỗi khoá sau tăng thêm một năm.</li>
        {!studentCode && <li>Thêm mã số sinh viên vào hồ sơ để xác định khoá và kỳ học tại trường.</li>}
      </ul>
    </details>
  );
}

const HIDE_KEY = 'kaned:hide-scores';
/**
 * Privacy switch: blurs every score on the subjects page (list, board, detail,
 * components) and blocks editing until it is turned off. Remembered per device.
 */
export function useHideScores() {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(HIDE_KEY) === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    document.documentElement.classList.toggle('hide-scores', on);
    return () => document.documentElement.classList.remove('hide-scores');
  }, [on]);
  const set = (v: boolean) => {
    setOn(v);
    try {
      localStorage.setItem(HIDE_KEY, v ? '1' : '0');
    } catch {
      /* ignore */
    }
  };
  return [on, set] as const;
}

/** The year of study for a programme term. FPT's year 1 is the English preparatory year, so term 1 is year 2. */
export function studyYear(termNo: number | null | undefined, universityCode?: string | null) {
  if (!termNo) return null;
  const y = Math.ceil(termNo / 3);
  return universityCode === 'FPTU' ? y + 1 : y;
}

/**
 * "Bài tập (Assignment): 20% Thi thực hành (Practical Exam): 25% …" pasted as
 * one line, read back as rows of name and weight. Null when it is not a list.
 */
export function parseAssessmentText(text: string): Array<{ name: string; weight: number }> | null {
  const re = /([^:%\n;·|]+?)\s*[:：-]\s*(\d+(?:[.,]\d+)?)\s*%/g;
  const out: Array<{ name: string; weight: number }> = [];
  for (const m of text.matchAll(re)) {
    const name = m[1].replace(/^[\s,.;·+-]+|[\s,.;·+-]+$/g, '').trim();
    if (name) out.push({ name, weight: Number(m[2].replace(',', '.')) });
  }
  if (out.length >= 2) return out;
  // "Workshop 10% · Progress test 20% · Final exam 30%"
  const alt = text
    .split(/[·;\n|]+/)
    .map((x) => /^\s*(.+?)\s+(\d+(?:[.,]\d+)?)\s*%\s*$/.exec(x))
    .filter((m): m is RegExpExecArray => Boolean(m))
    .map((m) => ({ name: m[1].trim(), weight: Number(m[2].replace(',', '.')) }));
  return alt.length >= 2 ? alt : null;
}
