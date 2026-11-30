import { Award, BadgeCheck, CalendarX2, Flame, Info, Shuffle, TriangleAlert } from 'lucide-react';
import type { CurriculumSubjectDto, PassCriteriaValues, SubjectSummaryDto } from '@kaned/shared';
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
          {compact ? 'Ít lớp B3' : 'Ít lớp block 3'}
        </span>
      )}
    </>
  );
}

/** Keys kept in the grade's criteria for the Coursera certificate. */
export const CERT_KEY = 'coursera_cert';
export const CERT_ONTIME_KEY = 'coursera_ontime';
export const FIRST_TRY_KEY = 'coursera_first';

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
      </h3>
      {!has ? (
        <p className="st-cert-warn" role="alert">
          <TriangleAlert className="ic ic-sm" />
          Chưa có chứng chỉ thì <b>không được thi cuối kỳ</b> và kết quả môn bị huỷ.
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
          <li>Phải có chứng chỉ Coursera; không có chứng chỉ thì kết quả môn bị huỷ.</li>
          {s.coursera === 'bonus' ? (
            <>
              <li>Học lần đầu, xong khoá và có chứng chỉ trước hạn: được cộng 1 điểm vào điểm tổng.</li>
              <li>Trượt lần đầu: lần sau chỉ cần đăng ký thi lại (vẫn bắt buộc có chứng chỉ) và không còn điểm thưởng.</li>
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
