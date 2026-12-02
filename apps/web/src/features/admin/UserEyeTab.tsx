import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlarmClockOff, BellRing, EyeOff, Percent } from 'lucide-react';
import { http } from '@/lib/api';
import { cn } from '@/lib/cn';
import { fmtInt } from '@/lib/format';

type EyeKind = 'shown' | 'rested' | 'snoozed';
interface EyeHistory {
  days: number;
  items: Array<{ kind: EyeKind; at: string }>;
}

const LABEL: Record<EyeKind, string> = { shown: 'Được nhắc nghỉ mắt', rested: 'Đã nghỉ 20 giây', snoozed: 'Để sau 5 phút' };
const time = (d: Date) => d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
const dayOf = (d: Date) => d.toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });

/** How often a learner got the eye-break reminder, at what hours, and what they did. */
export function UserEyeTab({ userId }: { userId: string }) {
  const [days, setDays] = useState(30);
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'user-eye', userId, days],
    queryFn: async () => (await http.get<EyeHistory>(`/admin/users/${userId}/eye-breaks`, { params: { days } })).data,
  });
  const items = useMemo(() => data?.items ?? [], [data]);
  const n = (k: EyeKind) => items.filter((e) => e.kind === k).length;
  const shown = n('shown');
  const rested = n('rested');
  const hours = useMemo(() => {
    const h = Array<number>(24).fill(0);
    for (const e of items) if (e.kind === 'shown') h[new Date(e.at).getHours()]++;
    return h;
  }, [items]);
  const peak = Math.max(1, ...hours);
  const byDay = useMemo(() => {
    const m = new Map<string, Array<{ kind: EyeKind; d: Date }>>();
    for (const e of items) {
      const d = new Date(e.at);
      const k = dayOf(d);
      m.set(k, [...(m.get(k) ?? []), { kind: e.kind, d }]);
    }
    return [...m.entries()];
  }, [items]);

  return (
    <div className="dka eyeb">
      <p className="ses-hint">Ghi lại từ khi bật tính năng: mỗi lần Kai nhắc nghỉ mắt, và người dùng chọn nghỉ 20 giây hay để sau. Giờ hiển thị theo giờ máy bạn.</p>
      <div className="dka-range" role="radiogroup" aria-label="Khoảng thời gian">
        {[7, 30, 90].map((d) => (
          <button key={d} type="button" role="radio" aria-checked={days === d} className={cn(days === d && 'is-on')} onClick={() => setDays(d)}>
            {d} ngày
          </button>
        ))}
      </div>
      <div className="dka-kpis">
        <div><BellRing className="ic ic-sm" /><b>{fmtInt(shown)}</b><small>lần được nhắc</small></div>
        <div className="is-good"><EyeOff className="ic ic-sm" /><b>{fmtInt(rested)}</b><small>lần nghỉ 20 giây</small></div>
        <div><AlarmClockOff className="ic ic-sm" /><b>{fmtInt(n('snoozed'))}</b><small>lần để sau</small></div>
        <div><Percent className="ic ic-sm" /><b>{shown ? `${Math.round((rested / shown) * 100)}%` : '—'}</b><small>tỉ lệ chịu nghỉ</small></div>
      </div>

      <section className="dka-card">
        <h4>Nhắc vào giờ nào</h4>
        {!shown ? (
          <p className="dka-empty">{isLoading ? 'Đang tải…' : 'Chưa có lần nhắc nào trong khoảng này.'}</p>
        ) : (
          <div className="eyeb-hours" role="img" aria-label="Số lần nhắc theo giờ trong ngày">
            {hours.map((v, h) => (
              <div key={h} className="eyeb-h" data-tip={`${h}h–${h + 1}h: ${v} lần`}>
                <span style={{ height: `${(v / peak) * 100}%` }} className={cn(v > 0 && 'has')} />
                <small>{h % 3 === 0 ? `${h}h` : ''}</small>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="dka-card">
        <h4>Chi tiết từng lần</h4>
        {!items.length ? (
          <p className="dka-empty">{isLoading ? 'Đang tải…' : 'Chưa có dữ liệu.'}</p>
        ) : (
          <div className="eyeb-days">
            {byDay.map(([day, list]) => (
              <div key={day}>
                <h5>
                  {day} <em>{list.filter((e) => e.kind === 'shown').length} lần nhắc</em>
                </h5>
                <ul>
                  {list.map((e, i) => (
                    <li key={i} className={`is-${e.kind}`}>
                      <time>{time(e.d)}</time>
                      {LABEL[e.kind]}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
