import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollText, Trash2, X } from 'lucide-react';
import { TOOL_LABELS, USER_EVENT_LABELS, type AdminEventsDelete, type UserEventDto } from '@kaned/shared';
import { useOnChange, usePageParams } from '@/lib/usePageParams';
import { toApiError } from '@/lib/api';
import { fmtDateTime, fmtInt } from '@/lib/format';
import { useToast } from '@/providers/ToastProvider';
import { useAllEvents, useDeleteEvents } from './api';
import { AdminHead, ConfirmDialog, EmptyBlock, Pager, TableCheck, type ConfirmState } from './ui';
import { useAdminCrumbs } from './AdminShell';
import { EventFilters, EventList, eventText, type EventFilterState } from './events';
import { Picker } from '@/components/ui/Picker';

const SIZES = [50, 100, 200] as const;
const SPANS: Array<[string, string]> = [
  ['', 'Mọi lúc'],
  ['1', '24 giờ qua'],
  ['7', '7 ngày qua'],
  ['30', '30 ngày qua'],
  ['-7', 'Cũ hơn 7 ngày'],
  ['-30', 'Cũ hơn 30 ngày'],
  ['-90', 'Cũ hơn 90 ngày'],
];

/**
 * Everyone's activity in one place, to trace who did what: sign-ins, every search box, questions to Kai, each
 * tool used and how, documents downloaded or posted, verification attempts. Newest first.
 * Rows can be deleted for good: one, a selection, or everything the filters show.
 */
export function UserLogPage() {
  useAdminCrumbs([{ label: 'Nhật ký người dùng' }]);
  const [filters, setFilters] = useState<EventFilterState>({ type: '', tool: '', q: '' });
  const [user, setUser] = useState('');
  const [span, setSpan] = useState('');
  const { page, size, setPage, setSize } = usePageParams('admin-user-log', SIZES, 50);
  // Worked out when the span is picked, not on every render: it is part of what is asked for.
  const { from, to } = useMemo(() => {
    const at = span ? new Date(Date.now() - Math.abs(Number(span)) * 86_400_000).toISOString() : undefined;
    return Number(span) < 0 ? { from: undefined, to: at } : { from: at, to: undefined };
  }, [span]);
  const who = user.trim();
  const filter = { type: filters.type || undefined, tool: filters.tool || undefined, q: filters.q || undefined, user: who || undefined, from, to };
  const { data, isLoading, isPlaceholderData } = useAllEvents({ ...filter, page, pageSize: size });
  const onFilters = useCallback((f: EventFilterState) => (setFilters(f), setPage(1)), [setPage]);
  const items = data?.items ?? [];
  const total = data?.total ?? 0;

  const toast = useToast();
  const remove = useDeleteEvents();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const filtered = Boolean(filters.type || filters.tool || filters.q || who || span);
  // A selection belongs to the rows on screen: a new page or filter starts clean.
  useOnChange(() => setSelected(new Set()), [page, size, filters, who, span]);
  // Deleting the last rows of a page steps back to the one before.
  useEffect(() => {
    if (data && !data.items.length && data.total > 0 && page > 1) setPage(Math.min(page - 1, data.totalPages));
  }, [data, page, setPage]);

  const all = items.length > 0 && items.every((e) => selected.has(e.id));
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  const run = (input: AdminEventsDelete) =>
    remove.mutateAsync(input).then(
      (r) => {
        setSelected(new Set());
        toast.success('Đã xoá vĩnh viễn', `${fmtInt(r.removed)} mục nhật ký`);
      },
      (e) => {
        toast.error('Không xoá được', toApiError(e).message);
        throw e;
      },
    );
  const GONE = 'Xoá khỏi cơ sở dữ liệu ngay, không khôi phục được. Nhật ký thay đổi chỉ ghi bạn đã xoá bao nhiêu mục, không ghi nội dung.';

  const askOne = (e: UserEventDto) =>
    setConfirm({
      title: 'Xoá vĩnh viễn mục này?',
      body: (
        <>
          <span className="ev-quote">
            <b>{e.user?.name}</b> {eventText(e)}
            <small>{fmtDateTime(e.createdAt)}</small>
          </span>
          {GONE}
        </>
      ),
      confirmLabel: 'Xoá vĩnh viễn',
      run: () => run({ ids: [e.id] }),
    });
  const askChosen = () => {
    const ids = items.filter((e) => selected.has(e.id)).map((e) => e.id);
    if (!ids.length) return;
    setConfirm({ title: `Xoá vĩnh viễn ${ids.length} mục đã chọn?`, body: GONE, confirmLabel: `Xoá ${ids.length} mục`, typeToConfirm: ids.length > 1 ? 'XOA' : undefined, run: () => run({ ids }) });
  };
  const askAll = () => {
    // Up to this moment: what people do while the question is on screen stays.
    const until = to ?? new Date().toISOString();
    const parts = [
      filters.tool ? TOOL_LABELS[filters.tool] : filters.type && USER_EVENT_LABELS[filters.type],
      filters.q && `có “${filters.q}”`,
      who && `của người dùng khớp “${who}”`,
      span && SPANS.find(([v]) => v === span)![1].toLowerCase(),
    ].filter(Boolean);
    setConfirm({
      title: filtered ? `Xoá vĩnh viễn ${fmtInt(total)} mục đang lọc?` : `Xoá toàn bộ ${fmtInt(total)} mục nhật ký?`,
      body: (
        <>
          {filtered ? (
            <>
              Gồm mọi trang của kết quả: <b>{parts.join(', ')}</b>.{' '}
            </>
          ) : (
            'Bạn chưa lọc gì, nên nhật ký của tất cả người dùng sẽ bị xoá. '
          )}
          {GONE}
        </>
      ),
      confirmLabel: `Xoá ${fmtInt(total)} mục`,
      typeToConfirm: 'XOA',
      run: () => run({ filter: { ...filter, to: until } }),
    });
  };

  return (
    <>
      <AdminHead
        title="Nhật ký người dùng"
        count={data?.total}
        description="Mọi việc người dùng làm: đăng nhập, mọi ô tìm kiếm, câu hỏi cho Kai, công cụ đã dùng và dùng thế nào, tải và đăng tài liệu, xác thực. Mới nhất trước."
        actions={
          // While new filters are still loading the count is the old one, so there is nothing to agree to yet.
          <button type="button" className="btn btn-danger btn-sm" onClick={askAll} disabled={!total || isPlaceholderData || remove.isPending}>
            <Trash2 className="ic ic-sm" />
            {filtered ? `Xoá ${fmtInt(total)} mục đang lọc` : 'Xoá toàn bộ'}
          </button>
        }
      />
      <section className="adm-panel">
        <EventFilters value={filters} onChange={onFilters} on={[who, span].filter(Boolean).length}>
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
        ) : !items.length ? (
          <EmptyBlock icon={ScrollText} title="Không có hoạt động nào" text={filtered ? 'Thử bỏ bớt bộ lọc.' : 'Hoạt động mới của người dùng sẽ hiện ở đây.'} />
        ) : (
          <>
            <div className="ev-all">
              <TableCheck checked={all} indeterminate={!all && selected.size > 0} label="Chọn cả trang" onChange={() => setSelected(all ? new Set() : new Set(items.map((e) => e.id)))} />
              <span aria-hidden>Chọn cả trang</span>
            </div>
            <EventList items={items} withUser pick={{ has: (id) => selected.has(id), toggle, onDelete: askOne }} />
          </>
        )}
        {data && <Pager page={page} total={data.total} size={size} sizes={SIZES} onPage={setPage} onSize={setSize} unit="hoạt động" />}
      </section>

      {selected.size > 0 && (
        <div className="adm-bulk" role="toolbar" aria-label="Thao tác với mục đã chọn">
          <b>Đã chọn {selected.size}</b>
          <button type="button" className="btn btn-ghost is-danger" onClick={askChosen} disabled={remove.isPending}>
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
