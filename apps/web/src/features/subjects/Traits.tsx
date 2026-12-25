import { useEffect, useState } from 'react';
import { Award, CalendarClock, CalendarRange, CalendarX2, ExternalLink, Flame, Gauge, Shuffle, type LucideIcon } from 'lucide-react';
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
          {compact ? (s.coursera === 'bonus' ? 'Coursera +1' : 'Coursera') : s.coursera === 'bonus' ? 'Coursera - +1 điểm' : 'Cần chứng chỉ Coursera'}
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

export interface SubjectTag {
  id: 'difficulty' | 'late' | 'hard' | 'block3' | 'coursera';
  label: string;
  icon: LucideIcon;
  /** What the label means for the student, for the notes at the end of the page. */
  help: string;
  /** The label in full, where there is room for it. */
  full?: string;
}

const DIFFICULTY_HELP = ['', 'Môn nhẹ, xếp chung với môn nào cũng được.', 'Vừa sức, học đều là theo kịp.', 'Cần học đều mỗi tuần, đừng để dồn cuối kỳ.', 'Nên xếp chung với các môn nhẹ hơn trong kỳ.', 'Rất nặng. Nên dành phần lớn thời gian của kỳ đó cho môn này.'];

/** Everything worth knowing about a subject before enrolling, one tag each, with its meaning. */
export function subjectTags(s: SubjectSummaryDto, late: boolean): SubjectTag[] {
  const tags: SubjectTag[] = [];
  if (s.difficulty) tags.push({ id: 'difficulty', label: DIFFICULTY_LABEL[s.difficulty]!, full: `${DIFFICULTY_LABEL[s.difficulty]} (độ khó ${s.difficulty} trên 5)`, icon: Gauge, help: DIFFICULTY_HELP[s.difficulty]! });
  if (late) tags.push({ id: 'late', label: 'Chậm kỳ', icon: CalendarClock, help: 'Môn cùng kỳ hoặc kỳ sau đã có điểm, còn môn này thì chưa học kịp. Nên học sớm để không chặn các môn phía sau.' });
  if (s.hardPass) tags.push({ id: 'hard', label: 'Khó qua', full: 'Môn khó qua', icon: Flame, help: 'Dễ trượt nếu học dồn. Nên xếp vào kỳ nhẹ và ôn đề sớm.' });
  if (s.block3Rare) tags.push({ id: 'block3', label: 'Ít/không lớp block 3', full: 'Ít hoặc không có lớp block 3', icon: CalendarX2, help: 'Cần tập trung để qua ngay ở kỳ chính. Nếu trượt, bạn phải đợi đến kỳ sau mới có lớp học lại.' });
  if (s.coursera === 'bonus') tags.push({ id: 'coursera', label: 'Coursera +1', icon: Award, help: 'Phải có chứng chỉ Coursera mới được thi cuối kỳ. Học lần đầu và xong trước hạn thì được cộng 1 điểm vào điểm tổng.' });
  else if (s.coursera) tags.push({ id: 'coursera', label: 'Coursera', icon: Award, help: 'Phải có chứng chỉ Coursera mới được thi cuối kỳ. Môn này không có điểm cộng.' });
  return tags;
}

export function LateChip() {
  return (
    <span className="st-chip is-late" title="Chậm kỳ: đã có điểm môn cùng kỳ hoặc kỳ sau, còn môn này chưa học kịp">
      Chậm kỳ
    </span>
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
  const isBonus = s.coursera === 'bonus';
  return (
    <section className={cn('tk', has ? 'is-done' : 'is-todo')} aria-label="Chứng chỉ Coursera">
      <div className="tk-about">
        <h3>
          <Award className="ic" aria-hidden />
          {has ? 'Đã có chứng chỉ Coursera' : 'Cần chứng chỉ Coursera'}
        </h3>
        <p>
          {!has ? 'Chưa có thì không được thi cuối kỳ và kết quả môn bị huỷ.' : !isBonus ? 'Bạn đủ điều kiện chứng chỉ để thi cuối kỳ.' : bonus ? 'Bạn được cộng 1 điểm vào điểm tổng.' : 'Bạn được thi cuối kỳ, nhưng không có điểm cộng.'}
          {!has && isBonus && ' Học lần đầu và xong trước hạn thì được cộng 1 điểm.'}
        </p>
        {s.courseraUrl && (
          <a className="btn btn-primary btn-sm" href={s.courseraUrl} target="_blank" rel="noopener noreferrer">
            Mở khoá học
            <ExternalLink className="ic ic-sm" />
          </a>
        )}
      </div>
      <div className="tk-ticks">
        <label>
          <input type="checkbox" checked={has} onChange={(e) => set(CERT_KEY, e.target.checked)} />
          Tôi đã có chứng chỉ
        </label>
        {isBonus && (
          <>
            <label>
              <input type="checkbox" checked={first} onChange={(e) => set(FIRST_TRY_KEY, e.target.checked)} />
              Tôi học môn này lần đầu
            </label>
            <label className={cn(!has && 'is-off')}>
              <input type="checkbox" checked={onTime} disabled={!has} onChange={(e) => set(CERT_ONTIME_KEY, e.target.checked)} />
              Có chứng chỉ trước hạn
            </label>
          </>
        )}
      </div>
      {isBonus && (
        <details className="tk-more">
          <summary>Trượt lần đầu thì sao?</summary>
          <p>Bạn chỉ cần đăng ký thi thẩm định. Vẫn bắt buộc có chứng chỉ, nhưng không còn điểm cộng.</p>
        </details>
      )}
    </section>
  );
}

/** "Take this or one of its alternatives — only one counts." */
export function AlternativesPanel({ s, takenAs, onChange }: { s: CurriculumSubjectDto; takenAs: string | null | undefined; onChange: (code: string | null) => void }) {
  if (!s.alternatives?.length) return null;
  const options = [s.code, ...s.alternatives];
  const current = takenAs && s.alternatives.includes(takenAs) ? takenAs : s.code;
  return (
    <section className="sd-sec" aria-label="Môn thay thế">
      <div className="sd-h">
        <h3>
          <Shuffle className="ic" aria-hidden />
          Bạn học môn nào trong nhóm này?
        </h3>
      </div>
      <p className="sd-sub">Chỉ học một môn: môn chính hoặc một môn thay thế. Chọn đúng để điểm tính vào đúng chỗ.</p>
      <div className="al" role="radiogroup" aria-label="Môn bạn học">
        {options.map((c) => (
          <label key={c} className={cn(c === current && 'is-on')}>
            <input type="radio" name={`alt-${s.id}`} checked={c === current} onChange={() => onChange(c === s.code ? null : c)} />
            {c}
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
            K{info.cohort} - học tại trường {info.onCampusTerm}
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
