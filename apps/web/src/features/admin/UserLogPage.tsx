import { useCallback, useState } from 'react';
import { ScrollText } from 'lucide-react';
import { usePageParams } from '@/lib/usePageParams';
import { useAllEvents } from './api';
import { AdminHead, EmptyBlock, Pager } from './ui';
import { useAdminCrumbs } from './AdminShell';
import { EventFilters, EventList, type EventFilterState } from './events';
import { Picker } from '@/components/ui/Picker';

const SIZES = [50, 100, 200] as const;
const SPANS: Array<[string, string]> = [
  ['', 'Mọi lúc'],
  ['1', '24 giờ qua'],
  ['7', '7 ngày qua'],
  ['30', '30 ngày qua'],
];

/**
 * Everyone's activity in one place, to trace who did what: sign-ins, every search box, questions to Kai, each
 * tool used and how, documents downloaded or posted, verification attempts. Newest first.
 */
export function UserLogPage() {
  useAdminCrumbs([{ label: 'Nhật ký người dùng' }]);
  const [filters, setFilters] = useState<EventFilterState>({ type: '', tool: '', q: '' });
  const [user, setUser] = useState('');
  const [span, setSpan] = useState('');
  const { page, size, setPage, setSize } = usePageParams('admin-user-log', SIZES, 50);
  const from = span ? new Date(Date.now() - Number(span) * 86_400_000).toISOString() : undefined;
  const { data, isLoading } = useAllEvents({ type: filters.type || undefined, tool: filters.tool || undefined, q: filters.q || undefined, user: user.trim() || undefined, from, page, pageSize: size });
  const onFilters = useCallback((f: EventFilterState) => (setFilters(f), setPage(1)), [setPage]);

  return (
    <>
      <AdminHead title="Nhật ký người dùng" count={data?.total} description="Mọi việc người dùng làm: đăng nhập, mọi ô tìm kiếm, câu hỏi cho Kai, công cụ đã dùng và dùng thế nào, tải và đăng tài liệu, xác thực. Mới nhất trước." />
      <section className="adm-panel">
        <EventFilters value={filters} onChange={onFilters} on={[user.trim(), span].filter(Boolean).length}>
          <input className="input ev-q" type="search" placeholder="Người dùng: tên, email, MSSV" value={user} onChange={(e) => (setUser(e.target.value), setPage(1))} aria-label="Người dùng" />
          <Picker className="select" value={span} onChange={(e) => (setSpan(e.target.value), setPage(1))} aria-label="Thời gian">
            {SPANS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Picker>
        </EventFilters>
        {isLoading ? (
          <div className="adm-panel-body">
            <div className="skel" style={{ height: 240, borderRadius: 8 }} />
          </div>
        ) : !data?.items.length ? (
          <EmptyBlock icon={ScrollText} title="Không có hoạt động nào" text="Thử bỏ bớt bộ lọc." />
        ) : (
          <EventList items={data.items} withUser />
        )}
        {data && <Pager page={page} total={data.total} size={size} sizes={SIZES} onPage={setPage} onSize={setSize} unit="hoạt động" />}
      </section>
    </>
  );
}
