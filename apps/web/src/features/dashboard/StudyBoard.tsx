import { useEffect, useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Flame, Timer, TrendingDown, TrendingUp, Trophy } from 'lucide-react';
import { http } from '@/lib/api';
import { cn } from '@/lib/cn';
import { CountUp } from '@/components/ui/CountUp';
import { Podium } from './Podium';
import { RankOneModal, useRankOne } from './RankOneModal';
import { OnlinePanel } from './OnlinePanel';
import { hm, minutes } from './studyTime';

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
  const r1 = useRankOne(data?.me.rank, Boolean(data?.show));
  const grad = `sb-grad-${useId().replace(/:/g, '')}`;
  if (!data) return <div className="sb sb-skel" aria-hidden />;
  const { me } = data;
  const goal = GOALS.find((g) => g > minutes(me.seconds)) ?? minutes(me.seconds) + 60;
  const pct = Math.min(100, Math.round((minutes(me.seconds) / goal) * 100));
  const diff = minutes(me.seconds) - minutes(me.yesterday);

  const need = 3;
  const left2 = Math.max(0, goal - minutes(me.seconds));

  const meCard = (
    <div className="sb-me">
      <div className="sb-ring" style={{ ['--p' as string]: pct }}>
        <svg viewBox="0 0 120 120" aria-hidden>
          <defs>
            <linearGradient id={grad} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#7C93FF" />
              <stop offset="100%" stopColor="#2448D8" />
            </linearGradient>
          </defs>
          <circle cx="60" cy="60" r="52" className="sb-ring-bg" />
          <circle
            cx="60"
            cy="60"
            r="52"
            className="sb-ring-fg"
            pathLength={100}
            stroke={`url(#${grad})`}
            style={{ strokeDasharray: `${pct} 100`, opacity: pct ? 1 : 0 }}
          />
        </svg>
        <div>
          <b>
            <CountUp value={minutes(me.seconds)} />
          </b>
          <small>phút hôm nay</small>
        </div>
      </div>
      <dl className="sb-stats">
        <div className="is-goal">
          <span className="sb-chip" aria-hidden><Timer className="ic ic-xs" /></span>
          <dt>Mốc tiếp theo</dt>
          <dd>{goal} phút</dd>
          <div className="sb-sub">
            <small>{left2 ? `Còn ${left2} phút` : 'Đã đạt'}</small>
            <span className="sb-goal" aria-hidden><i style={{ width: `${pct}%` }} /></span>
          </div>
        </div>
        <div className={diff >= 0 ? 'is-up' : 'is-down'}>
          <span className="sb-chip" aria-hidden>{diff >= 0 ? <TrendingUp className="ic ic-xs" /> : <TrendingDown className="ic ic-xs" />}</span>
          <dt>So với hôm qua</dt>
          <dd>{diff > 0 ? '+' : diff < 0 ? '−' : ''}{Math.abs(diff)} phút</dd>
          <div className="sb-sub"><small>Hôm qua {hm(me.yesterday)}</small></div>
        </div>
        <div className="is-streak">
          <span className="sb-chip" aria-hidden><Flame className="ic ic-xs sb-flame" /></span>
          <dt>Chuỗi ngày học</dt>
          <dd>{me.streak} ngày</dd>
          <div className="sb-sub"><small>{me.streak > 1 ? 'Liên tiếp' : 'Học mỗi ngày để giữ chuỗi'}</small></div>
        </div>
      </dl>
    </div>
  );

  return (
    <section className={cn('sb', !data.show && 'is-solo')} aria-label="Thời gian học hôm nay">
      {r1.open && (
        <RankOneModal
          minutes={minutes(me.seconds)}
          lead={data.top[1] ? minutes(me.seconds) - minutes(data.top[1].seconds) : null}
          onClose={r1.close}
        />
      )}
      <header className="sb-head">
        <div className="sb-title">
          <span className="sb-ic" aria-hidden><Trophy className="ic ic-sm" /></span>
          <div>
            <h2>{data.show ? 'Bảng xếp hạng hôm nay' : 'Ngày học của bạn'}</h2>
            <p>{data.show ? (me.rank ? `Bạn đang hạng ${me.rank}` : 'Top 5 bạn học lâu nhất hôm nay') : 'Thời gian học được tính khi bạn dùng Kaned'}</p>
          </div>
        </div>
        <span className="sb-refresh" title="Cập nhật mỗi 5 phút">
          <span className="sb-live" aria-hidden />
          Cập nhật sau {left}
        </span>
      </header>

      {data.show ? (
        <>
          <div className="sb-body">
            <div className="sb-left">
              <Podium top={data.top.slice(0, 3)} />
              {data.top.length > 3 && (
                <ol className="sb-list" start={4}>
                  {data.top.slice(3).map((r, i) => (
                    <li key={r.email} className={cn('sb-row', `r${r.rank}`, r.me && 'is-me')} style={{ ['--i' as string]: i, ['--w' as string]: `${Math.max(6, (r.seconds / data.top[0]!.seconds) * 100)}%` }}>
                      <span className="sb-rank">{r.rank}</span>
                      <span className="sb-who">
                        <b title={r.email}>{r.email}</b>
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
              )}
            </div>
            <OnlinePanel />
          </div>
          {meCard}
        </>
      ) : (
        <>
          {meCard}
          <div className="sb-unlock">
            <span className="sb-seats" aria-hidden>
              {Array.from({ length: need }, (_, i) => (
                <i key={i} className={i < data.learners ? 'is-on' : ''} />
              ))}
            </span>
            <p>
              <b>Bảng xếp hạng mở khi có {need} người học trong ngày.</b> Hôm nay: {Math.min(data.learners, need)}/{need} người.
            </p>
          </div>
        </>
      )}
    </section>
  );
}
