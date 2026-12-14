import { useEffect, useState } from 'react';
import { Flame, SearchX, Trash2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Avatar } from '@/components/ui/Avatar';
import { toApiError } from '@/lib/api';
import { useOnChange, usePageParams } from '@/lib/usePageParams';
import { useToast } from '@/providers/ToastProvider';
import type { ShrineOfferingDto } from '@kaned/shared';
import { useDeleteShrineOfferings, useShrineOfferings } from './api';
import { AdminHead, ConfirmDialog, EmptyBlock, EmptyRow, Pager, SearchBox, TableCheck, TableSkeleton, useDebounced, type ConfirmState } from './ui';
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
 * Admins can hard-delete one wish or a selection: the rows leave the database, there is no undo.
 */
export function ShrineOfferingsPage() {
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const { page, size, setPage, setSize } = usePageParams('admin-shrine', SIZES, 20);
  useOnChange(() => setPage(1), [query]);
  const { data, isLoading, isError, refetch } = useShrineOfferings({ page, pageSize: size, q: query || undefined });
  useAdminCrumbs([{ label: 'Lời nguyện' }]);
  const items = data?.items ?? [];
  const toast = useToast();
  const remove = useDeleteShrineOfferings();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  // A selection belongs to the rows on screen: a new page or search starts clean.
  useOnChange(() => setSelected(new Set()), [page, size, query]);
  // Deleting the last rows of a page steps back to the one before.
  useEffect(() => {
    if (data && !data.items.length && data.total > 0 && page > 1) setPage(Math.min(page - 1, data.totalPages));
  }, [data, page, setPage]);

  const allChecked = items.length > 0 && items.every((o) => selected.has(o.id));
  const someChecked = !allChecked && items.some((o) => selected.has(o.id));
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const run = (ids: string[], done: string, detail?: string) =>
    remove.mutateAsync(ids).then(
      (r) => {
        setSelected((s) => new Set([...s].filter((id) => !ids.includes(id))));
        toast.success(done, detail ?? `${r.removed} lời nguyện`);
      },
      (e) => {
        toast.error('Không xoá được', toApiError(e).message);
        throw e;
      },
    );

  const askOne = (o: ShrineOfferingDto) =>
    setConfirm({
      title: `Xoá vĩnh viễn lời nguyện của “${o.name}”?`,
      body: (
        <>
          {o.prayer ? <q className="shr-quote">{o.prayer}</q> : null}
          Lời nguyện bị xoá khỏi cơ sở dữ liệu ngay, không khôi phục được.
        </>
      ),
      confirmLabel: 'Xoá vĩnh viễn',
      run: () => run([o.id], 'Đã xoá lời nguyện', o.name),
    });

  const askMany = () => {
    const ids = items.filter((o) => selected.has(o.id)).map((o) => o.id);
    if (!ids.length) return;
    setConfirm({
      title: `Xoá vĩnh viễn ${ids.length} lời nguyện?`,
      body: 'Các lời nguyện đã chọn bị xoá khỏi cơ sở dữ liệu ngay, không khôi phục được.',
      confirmLabel: `Xoá ${ids.length} lời nguyện`,
      typeToConfirm: ids.length > 1 ? 'XOA' : undefined,
      run: () => run(ids, 'Đã xoá lời nguyện'),
    });
  };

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
                <th className="w-check">
                  <TableCheck
                    checked={allChecked}
                    indeterminate={someChecked}
                    label="Chọn tất cả lời nguyện trên trang"
                    onChange={() => setSelected(allChecked ? new Set() : new Set(items.map((o) => o.id)))}
                  />
                </th>
                <th>Tín chủ</th>
                <th>Lời nguyện</th>
                <th>Quẻ</th>
                <th>Thời gian</th>
                <th className="w-menu" aria-label="Thao tác" />
              </tr>
            </thead>
            {isLoading ? (
              <TableSkeleton cols={6} />
            ) : isError ? (
              <EmptyRow cols={6}>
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
              <EmptyRow cols={6}>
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
                    <tr key={o.id} className={selected.has(o.id) ? 'is-selected' : undefined}>
                      <td className="w-check">
                        <TableCheck checked={selected.has(o.id)} label={`Chọn lời nguyện của ${o.name}`} onChange={() => toggle(o.id)} />
                      </td>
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
                      <td className="w-menu">
                        <button type="button" className="icon-btn is-danger" onClick={() => askOne(o)} aria-label={`Xoá vĩnh viễn lời nguyện của ${o.name}`} title="Xoá vĩnh viễn">
                          <Trash2 className="ic ic-sm" />
                        </button>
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

      {selected.size > 0 && (
        <div className="adm-bulk" role="toolbar" aria-label="Thao tác với lời nguyện đã chọn">
          <b>Đã chọn {selected.size}</b>
          <button type="button" className="btn btn-ghost is-danger" onClick={askMany} disabled={remove.isPending}>
            <Trash2 className="ic" />
            Xoá vĩnh viễn
          </button>
          <span className="sep" aria-hidden />
          <button type="button" className="btn btn-ghost btn-icon" onClick={() => setSelected(new Set())} aria-label="Bỏ chọn">
            <X className="ic" />
          </button>
        </div>
      )}
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
