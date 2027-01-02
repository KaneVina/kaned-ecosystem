import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, Gift, Sparkles, X } from 'lucide-react';
import { useAuth } from '@/providers/AuthProvider';
import { cn } from '@/lib/cn';

/*
 * "Nhiệm vụ: Hoàn thiện hồ sơ" — a small quest card shown until the student
 * has their school, major and student ID (the ID drives the graduation plan,
 * cohort and on-campus term). Can be hidden for a week.
 */
const HIDE_KEY = 'kaned:quest-profile-hidden';

export function ProfileQuest() {
  const { user } = useAuth();
  const [hidden, setHidden] = useState(() => {
    try {
      return Number(localStorage.getItem(HIDE_KEY) ?? 0) > Date.now();
    } catch {
      return false;
    }
  });
  if (!user || hidden) return null;
  const steps = [
    { label: 'Chọn trường', done: Boolean(user.university) },
    { label: 'Chọn ngành', done: Boolean(user.major) },
    { label: 'Nhập mã số sinh viên', done: Boolean(user.studentCode), key: true },
    { label: 'Ngày sinh', done: Boolean(user.birthDate) },
    { label: 'Số điện thoại', done: Boolean(user.phone) },
  ];
  const done = steps.filter((s) => s.done).length;
  if (steps.slice(0, 3).every((s) => s.done)) return null;
  const pct = Math.round((done / steps.length) * 100);
  const hide = () => {
    try {
      localStorage.setItem(HIDE_KEY, String(Date.now() + 7 * 86_400_000));
    } catch {
      /* shown again next visit */
    }
    setHidden(true);
  };
  return (
    <section className="quest" aria-label="Nhiệm vụ hoàn thiện hồ sơ">
      <div className="quest-badge" aria-hidden>
        <Sparkles className="ic" />
      </div>
      <div className="quest-main">
        <p className="quest-kicker">Nhiệm vụ</p>
        <h2>Hoàn thiện hồ sơ để mở khoá lộ trình tốt nghiệp</h2>
        <p className="quest-desc">
          Mã số sinh viên cho Kaned biết khoá của bạn (ví dụ CE<b>18</b>1515 → K18, học tại trường SU29) để xếp lộ trình kịp hạn và gợi ý đúng môn.
        </p>
        <div className="quest-bar" role="progressbar" aria-label={`Hồ sơ đã điền ${done}/${steps.length} bước`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ width: `${pct}%` }} />
          <span>
            {done}/{steps.length}
          </span>
        </div>
        <ol className="quest-steps">
          {steps.map((s) => (
            <li key={s.label} className={cn(s.done && 'is-done', s.key && !s.done && 'is-key')}>
              <span className="quest-dot">{s.done ? <Check className="ic ic-xs" /> : null}</span>
              {s.label}
            </li>
          ))}
        </ol>
      </div>
      <div className="quest-side">
        <span className="quest-reward">
          <Gift className="ic ic-sm" />
          Phần thưởng: lộ trình tốt nghiệp cá nhân
        </span>
        <Link to="/app/profile?quest=profile" className="btn btn-primary">
          Làm ngay
          <ChevronRight className="ic ic-sm" />
        </Link>
      </div>
      <button type="button" className="quest-x" onClick={hide} aria-label="Ẩn nhiệm vụ 7 ngày" title="Ẩn 7 ngày">
        <X className="ic ic-sm" />
      </button>
    </section>
  );
}
