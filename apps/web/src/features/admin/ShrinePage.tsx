import { useState } from 'react';
import { Flame, SearchX } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Avatar } from '@/components/ui/Avatar';
import { useOnChange, usePageParams } from '@/lib/usePageParams';
import { useShrineOfferings } from './api';
import { AdminHead, EmptyBlock, EmptyRow, Pager, SearchBox, TableSkeleton, useDebounced } from './ui';
import { useAdminCrumbs } from './AdminShell';

const SIZES = [20, 50, 100] as const;

/** "21:06:42 · Thứ Hai, 14/12/2026": the exact moment, in Vietnam time. */
function exact(iso: string) {
  const d = new Date(iso);
  const time = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(d);
  const day = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
  return { time, day: day.charAt(0).toUpperCase() + day.slice(1) };
}

/**
 * Admin: everyone who lit incense at Miếu Qua Môn, newest first — the name they gave, their wish, the fortune
 * drawn and the exact time, with the account when they were signed in. Searchable by name or wish.
 */
export function ShrineOfferingsPage() {
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const { page, size, setPage, setSize } = usePageParams('admin-shrine', SIZES, 20);
  useOnChange(() => setPage(1), [query]);
  const { data, isLoading, isError, refetch } = useShrineOfferings({ page, pageSize: size, q: query || undefined });
  useAdminCrumbs([{ label: 'Lời nguyện' }]);
  const items = data?.items ?? [];

  return (
    <>
      <AdminHead title="Lời nguyện" count={data?.total} description="Ai đã thắp hương ở Miếu Qua Môn, ước nguyện gì và vào lúc nào. Mới nhất trước." />
      <section className="adm-panel">
        <div className="adm-toolbar">
          <SearchBox value={q} onChange={setQ} placeholder="Tìm theo tên tín chủ hoặc lời nguyện…" />
          <Link className="btn btn-secondary btn-sm" to="/mieu" target="_blank" rel="noopener">
            <Flame className="ic ic-sm" />
            Mở Miếu Qua Môn
          </Link>
        </div>
        <div className="adm-table-wrap">
          <table className="adm-table shr-table">
            <thead>
              <tr>
                <th>Tín chủ</th>
                <th>Lời nguyện</th>
                <th>Quẻ</th>
                <th>Thời gian</th>
              </tr>
            </thead>
            {isLoading ? (
              <TableSkeleton cols={4} />
            ) : isError ? (
              <EmptyRow cols={4}>
                <EmptyBlock
                  icon={SearchX}
                  title="Không tải được danh sách"
                  text="Kiểm tra kết nối rồi thử lại."
                  action={
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void refetch()}>
                      Thử lại
                    </button>
                  }
                />
              </EmptyRow>
            ) : !items.length ? (
              <EmptyRow cols={4}>
                {query ? (
                  <EmptyBlock icon={SearchX} title="Không có lời nguyện khớp" text="Thử tìm bằng từ khác." />
                ) : (
                  <EmptyBlock icon={Flame} title="Chưa có ai thắp hương" text="Mỗi lần dâng hương ở Miếu Qua Môn sẽ hiện ở đây." />
                )}
              </EmptyRow>
            ) : (
              <tbody>
                {items.map((o) => {
                  const t = exact(o.createdAt);
                  return (
                    <tr key={o.id}>
                      <td>
                        <div className="cell">
                          {o.user ? <Avatar name={o.user.name} src={o.user.avatarUrl} size="sm" /> : <span className="shr-guest" aria-hidden>{o.name.charAt(0).toUpperCase()}</span>}
                          <div>
                            <span className="cell-title">{o.name}</span>
                            <span className="cell-sub">
                              {o.user ? (
                                <Link to={`/admin/users/${o.user.id}`} className="shr-acc">
                                  {o.user.email}
                                </Link>
                              ) : (
                                'Khách, chưa đăng nhập'
                              )}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="shr-prayer">{o.prayer ? <span>{o.prayer}</span> : <span className="shr-none">Không ghi lời nguyện</span>}</td>
                      <td>
                        <span className="shr-q">Quẻ {o.fortune}</span>
                        <span className="cell-sub">{o.grade}</span>
                      </td>
                      <td>
                        <time dateTime={o.createdAt} className="shr-time">
                          {t.time}
                        </time>
                        <span className="cell-sub">{t.day}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            )}
          </table>
        </div>
        {data && data.total > 0 && <Pager page={page} total={data.total} size={size} sizes={SIZES} unit="lời nguyện" onPage={setPage} onSize={setSize} />}
      </section>
    </>
  );
}
