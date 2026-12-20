import { useQuery } from '@tanstack/react-query';
import { PING_EVERY_SECONDS } from '@kaned/shared';
import { http } from '@/lib/api';
import { cn } from '@/lib/cn';
import { hm, hueOf } from './studyTime';

/*
 * "Đang online": people who have Kaned open right now, with how long they
 * studied today. Emails come masked from the API; no ids.
 */

export interface OnlineList {
  count: number;
  people: Array<{ email: string; seconds: number; me: boolean }>;
}

/** Rows shown before "+N người khác". */
const SHOWN = 10;

export function OnlinePanel() {
  const { data } = useQuery({
    queryKey: ['activity', 'online'],
    queryFn: async () => (await http.get<OnlineList>('/activity/online')).data,
    refetchInterval: PING_EVERY_SECONDS * 1000,
    refetchOnWindowFocus: true,
    staleTime: 15_000,
  });
  const people = data?.people.slice(0, SHOWN) ?? [];
  const more = data ? Math.max(0, data.count - people.length) : 0;

  return (
    <aside className="sb-online" aria-label="Đang online">
      <header className="sb-on-head">
        <span className="sb-on-title">
          <span className="sb-live" aria-hidden />
          Đang online
        </span>
        {data && <span className="sb-on-count" aria-label={`${data.count} người đang online`}>{data.count}</span>}
      </header>
      <div className="sb-on-scroll">
        {!data ? (
          <ul className="sb-on-list" aria-hidden>
            {Array.from({ length: 4 }, (_, i) => (
              <li key={i} className="sb-on-row is-skel">
                <i className="sb-on-n" />
                <i className="sb-on-av" />
                <i className="sb-on-line" />
              </li>
            ))}
          </ul>
        ) : people.length === 0 ? (
          <p className="sb-on-empty">Chưa có ai online</p>
        ) : (
          <ol className="sb-on-list">
            {people.map((p, i) => (
              <li key={`${p.email}-${i}`} className={cn('sb-on-row', p.me && 'is-me')} style={{ ['--i' as string]: i, ['--h' as string]: hueOf(p.email) }}>
                <span className={cn('sb-on-n', i === 0 && 'is-gold', i === 1 && 'is-silver', i === 2 && 'is-bronze')}>{i + 1}</span>
                <span className="sb-on-av" aria-hidden>{p.email.charAt(0).toUpperCase()}</span>
                <span className="sb-on-who">
                  <b title={p.email}>{p.email}</b>
                  {p.me && <em>Bạn</em>}
                </span>
                <span className="sb-on-time">{p.seconds < 60 ? 'Vừa vào' : hm(p.seconds)}</span>
              </li>
            ))}
            {more > 0 && <li className="sb-on-more">+{more} người khác</li>}
          </ol>
        )}
      </div>
    </aside>
  );
}
