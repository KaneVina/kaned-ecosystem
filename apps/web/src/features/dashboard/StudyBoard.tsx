import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Crown, Flame, Medal, Timer, TrendingDown, TrendingUp, Trophy } from 'lucide-react';
import { http } from '@/lib/api';
import { cn } from '@/lib/cn';
import { CountUp } from '@/components/ui/CountUp';

/*
 * "Bảng xếp hạng hôm nay": the five people who studied longest today (real
 * accounts, emails masked), refreshed every 5 minutes. Until at least three
 * people have studied today it shows the student's own day instead.
 */

interface Board {
  updatedAt: string;
  nextUpdateAt: string;
  show: boolean;
  learners: number;
  top: Array<{ rank: number; email: string; seconds: number; me: boolean }>;
  me: { seconds: number; yesterday: number; rank: number | null; streak: number };
}

const GOALS = [15, 30, 45, 60, 90, 120, 180, 240];
const minutes = (s: number) => Math.floor(s / 60);
const hm = (s: number) => {
  const m = minutes(s);
  return m >= 60 ? `${Math.floor(m / 60)} giờ ${m % 60 ? `${m % 60} phút` : ''}`.trim() : `${m} phút`;
};

function useCountdown(to: string | undefined) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  if (!to) return '';
  const s = Math.max(0, Math.round((new Date(to).getTime() - now) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function StudyBoard() {
  const { data } = useQuery({
    queryKey: ['activity', 'leaderboard'],
    queryFn: async () => (await http.get<Board>('/activity/leaderboard')).data,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: true,
    staleTime: 60_000,
  });
  const left = useCountdown(data?.nextUpdateAt);
  if (!data) return <div className="sb sb-skel" aria-hidden />;
  const { me } = data;
  const goal = GOALS.find((g) => g > minutes(me.seconds)) ?? minutes(me.seconds) + 60;
  const pct = Math.min(100, Math.round((minutes(me.seconds) / goal) * 100));
  const diff = minutes(me.seconds) - minutes(me.yesterday);

  return (
    <section className="sb" aria-label="Bảng xếp hạng thời gian học hôm nay">
      <header className="sb-head">
        <div>
          <p className="sb-kicker">
            <Trophy className="ic ic-xs" />
            Bảng xếp hạng hôm nay
          </p>
          <h2>{data.show ? 'Ai học chăm nhất hôm nay?' : 'Ngày học của bạn'}</h2>
        </div>
        <span className="sb-refresh" title="Bảng cập nhật mỗi 5 phút">
          <span className="sb-live" aria-hidden />
          Cập nhật sau {left}
        </span>
      </header>

      <div className={cn('sb-body', !data.show && 'is-solo')}>
        {data.show ? (
          <ol className="sb-list">
            {data.top.map((r, i) => (
              <li key={r.email} className={cn('sb-row', `r${r.rank}`, r.me && 'is-me')} style={{ ['--i' as string]: i, ['--w' as string]: `${Math.max(6, (r.seconds / data.top[0]!.seconds) * 100)}%` }}>
                <span className="sb-rank">{r.rank === 1 ? <Crown className="ic ic-sm" /> : r.rank <= 3 ? <Medal className="ic ic-sm" /> : r.rank}</span>
                <span className="sb-who">
                  <b>{r.email}</b>
                  {r.me && <em>Bạn</em>}
                </span>
                <span className="sb-bar" aria-hidden>
                  <i />
                </span>
                <span className="sb-time">
                  <CountUp value={minutes(r.seconds)} /> <small>phút</small>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="sb-empty">
            Bảng xếp hạng hiện khi có từ 3 bạn học trong ngày. Hôm nay mới có {data.learners} người, học thêm để mở bảng nhé.
          </p>
        )}

        <div className="sb-me">
          <div className="sb-ring" style={{ ['--p' as string]: pct }}>
            <svg viewBox="0 0 120 120" aria-hidden>
              <circle cx="60" cy="60" r="52" className="sb-ring-bg" />
              <circle cx="60" cy="60" r="52" className="sb-ring-fg" pathLength={100} style={{ strokeDasharray: `${pct} 100` }} />
            </svg>
            <div>
              <b>
                <CountUp value={minutes(me.seconds)} />
              </b>
              <small>phút hôm nay</small>
            </div>
          </div>
          <div className="sb-me-facts">
            <p>
              <Timer className="ic ic-xs" />
              <span>
                Mốc tiếp theo <b>{goal} phút</b> · còn {Math.max(0, goal - minutes(me.seconds))} phút
              </span>
            </p>
            <p className={diff >= 0 ? 'up' : 'down'}>
              {diff >= 0 ? <TrendingUp className="ic ic-xs" /> : <TrendingDown className="ic ic-xs" />}
              <span>
                {diff >= 0 ? `Hơn hôm qua ${diff} phút` : `Kém hôm qua ${-diff} phút`} (hôm qua {hm(me.yesterday)})
              </span>
            </p>
            <p>
              <Flame className="ic ic-xs sb-flame" />
              <span>
                Chuỗi <b>{me.streak}</b> ngày học liên tiếp
              </span>
            </p>
            {data.show && <p className="sb-myrank">{me.rank ? `Bạn đang hạng ${me.rank} hôm nay` : 'Học ít nhất 1 phút để vào bảng hôm nay'}</p>}
          </div>
        </div>
      </div>
    </section>
  );
}
