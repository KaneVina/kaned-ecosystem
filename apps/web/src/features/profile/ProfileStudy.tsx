import type { ReactNode } from 'react';
import type { TermSummary } from '@kaned/shared';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Clock, Download, Eye, EyeOff, Flame, MessageSquareText, Star } from 'lucide-react';
import type { CurrentUserDto } from '@kaned/shared';
import { useGradeSummary, usePlanner } from '@/features/grades/queries';
import { Skeleton } from '@/components/ui/Feedback';
import { http } from '@/lib/api';
import { fmtDuration, fmtInt } from '@/lib/format';
import { useHideScores } from '@/features/subjects/Traits';
import { cn } from '@/lib/cn';

/** GPA, how it moved term by term, and the credits done. */
export function StudyResult({ user, onEdit }: { user: CurrentUserDto; onEdit: (field?: string) => void }) {
  const { data: gpa, isLoading } = useGradeSummary();
  const { data: plan } = usePlanner(user.majorId ?? undefined);
  const [hidden, setHidden] = useHideScores();
  const s = plan?.summary;

  if (!user.majorId)
    return (
      <section className="panel pfr is-empty">
        <h2>Kết quả học tập</h2>
        <p>Chọn trường và ngành để Kaned tính GPA, tín chỉ và gợi ý môn cho bạn.</p>
        <button type="button" className="btn btn-primary" onClick={() => onEdit(user.universityId ? 'pf-major' : 'pf-uni')}>
          {user.universityId ? 'Chọn ngành' : 'Chọn trường'}
        </button>
      </section>
    );

  if (isLoading) return <Skeleton style={{ height: 380, borderRadius: 14 }} />;

  const graded = (gpa?.gradedCount ?? 0) > 0;
  const terms = (gpa?.byTerm ?? []).filter((t) => t.termNo > 0 && t.credits > 0).sort((a, b) => a.termNo - b.termNo);
  const pct = Math.max(0, Math.min(100, s?.progressPercent ?? 0));
  return (
    <section className="panel pfr" aria-labelledby="pfr-h">
      <header>
        <h2 id="pfr-h">Kết quả học tập</h2>
        {graded && (
          <button type="button" className="btn btn-ghost btn-sm" aria-pressed={hidden} onClick={() => setHidden(!hidden)}>
            {hidden ? <Eye className="ic ic-sm" /> : <EyeOff className="ic ic-sm" />}
            {hidden ? 'Hiện điểm' : 'Ẩn điểm'}
          </button>
        )}
      </header>
      {graded ? (
        <div className="pfr-gpa">
          <div className="pfr-big">
            <p>GPA tích luỹ</p>
            <p>
              <b>{hidden ? '•••' : gpa!.gpa4.toFixed(2)}</b>
              <span>/ 4.0</span>
            </p>
            {!hidden && <p className="pfr-class">Xếp loại {gpa!.classification.vi.toLowerCase()}, điểm trung bình {gpa!.gpa10.toFixed(2)} hệ 10</p>}
            <Link className="link" to="/app/tools/gpa">
              Mở bảng điểm
            </Link>
          </div>
          {terms.length > 1 && <TermChart terms={terms} hidden={hidden} />}
        </div>
      ) : (
        <div className="pfr-none">
          <p>Chưa có điểm nào. Nhập điểm các môn đã học để xem GPA và kỳ tới học được môn gì.</p>
          <Link className="btn btn-primary btn-sm" to="/app/subjects">
            Nhập điểm
          </Link>
        </div>
      )}
      {s && (
        <div className="pfr-credits">
          <p>
            <span>
              <b>{s.earnedCredits}</b> trên {s.totalCredits} tín chỉ đã qua, {pct}% chương trình
            </span>
            <Link className="link" to="/app/subjects">
              Xem môn học
            </Link>
          </p>
          <span className="pfr-bar progress progress-green" role="progressbar" aria-label="Tín chỉ đã qua" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <span style={{ width: `${pct}%` }} />
          </span>
        </div>
      )}
    </section>
  );
}

/** What the account did on Kaned. Saved and uploaded counts sit on their tabs. */
export function ActivityList({ user, avgRating }: { user: CurrentUserDto; avgRating: number }) {
  // Same cache entry as the board on the dashboard.
  const { data: board } = useQuery({
    queryKey: ['activity', 'leaderboard'],
    queryFn: async () => (await http.get<{ me: { streak: number } }>('/activity/leaderboard')).data,
    staleTime: 60_000,
  });
  const st = user.stats;
  const rows: Array<[typeof Clock, string, string, ReactNode]> = [
    [Clock, 'tone-violet', 'Thời gian học', fmtDuration(st?.studySeconds ?? 0)],
    [Flame, 'tone-amber', 'Chuỗi ngày học', `${board?.me.streak ?? 0} ngày`],
    [Download, 'tone-green', 'Lượt tải nhận được', fmtInt(st?.downloadsReceived ?? 0)],
    [Star, 'tone-rose', 'Đánh giá nhận được', avgRating ? `${avgRating.toFixed(1)} / 5` : 'Chưa có'],
    [MessageSquareText, 'tone-teal', 'Đánh giá đã viết', fmtInt(st?.reviews ?? 0)],
  ];
  return (
    <section className="panel pfa" aria-labelledby="pfa-h">
      <h2 id="pfa-h">Hoạt động trên Kaned</h2>
      <dl>
        {rows.map(([Icon, tone, label, value]) => (
          <div key={label}>
            <dt>
              <span className={tone} aria-hidden>
                <Icon className="ic" />
              </span>
              {label}
            </dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** GPA term by term as a smooth line; the values sit on the points so no axis is needed. */
function TermChart({ terms, hidden }: { terms: TermSummary[]; hidden: boolean }) {
  const H = 168;
  const vals = terms.map((t) => t.gpa4);
  const lo = Math.max(0, Math.min(...vals) - 0.7);
  const hi = Math.min(4, Math.max(...vals) + 0.35);
  const x = (k: number) => (terms.length === 1 ? 0.5 : k / (terms.length - 1));
  const y = (v: number) => (hidden ? 0.55 : 1 - (v - lo) / Math.max(0.01, hi - lo)) * (H - 64) + 30;
  let d = `M0 ${y(vals[0])}`;
  for (let k = 1; k < vals.length; k++) {
    const x0 = x(k - 1) * 1000;
    const x1 = x(k) * 1000;
    const m = (x0 + x1) / 2;
    d += ` C${m} ${y(vals[k - 1])} ${m} ${y(vals[k])} ${x1} ${y(vals[k])}`;
  }
  return (
    <div className={cn('pfr-chart', hidden && 'is-hidden')} style={{ height: H }} aria-label="GPA từng kỳ" role="img">
      <svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id="pfr-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#5B82FF" stopOpacity=".28" />
            <stop offset="1" stopColor="#5B82FF" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${d} L1000 ${H - 26} L0 ${H - 26}Z`} fill="url(#pfr-fill)" />
        <path d={d} className="pfr-line" vectorEffect="non-scaling-stroke" />
      </svg>
      {terms.map((t, k) => (
        <span key={t.termNo} className={cn('pfr-pt', k === terms.length - 1 && 'is-last', k === 0 && 'is-first')} style={{ left: `${x(k) * 100}%`, top: y(t.gpa4) }}>
          <b>{hidden ? '' : t.gpa4.toFixed(2)}</b>
          <i />
        </span>
      ))}
      {terms.map((t, k) => (
        <small key={t.termNo} className={cn(k === terms.length - 1 && 'is-last', k === 0 && 'is-first')} style={{ left: `${x(k) * 100}%` }}>
          Kỳ {t.termNo}
        </small>
      ))}
    </div>
  );
}
