import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, ExternalLink, Megaphone, Pin } from 'lucide-react';
import type { NoticeDto } from '@kaned/shared';
import { http } from '@/lib/api';
import { Avatar } from '@/components/ui/Avatar';
import { fmtRelative } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Countdown, fmtDeadline, KindChip, urgencyOf } from './parts';

const KEY = ['notices'] as const;

/** Dashboard: academic notices with a countdown to each deadline; learners mark them read. */
export function NoticeBoard() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: KEY, queryFn: async () => (await http.get<NoticeDto[]>('/notices')).data, staleTime: 60_000 });
  const [filter, setFilter] = useState<'unread' | 'all'>('all');
  const mark = useMutation({
    mutationFn: ({ id, read }: { id: string; read: boolean }) => http.put(`/notices/${id}/read`, { read }),
    onMutate: ({ id, read }) => {
      const prev = qc.getQueryData<NoticeDto[]>(KEY);
      qc.setQueryData<NoticeDto[]>(KEY, (l) => l?.map((n) => (n.id === id ? { ...n, readAt: read ? new Date().toISOString() : null } : n)));
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(KEY, ctx.prev),
  });
  const unread = (data ?? []).filter((n) => !n.readAt && urgencyOf(n.deadline) !== 'past').length;
  const list = useMemo(() => {
    const all = data ?? [];
    const live = all.filter((n) => urgencyOf(n.deadline) !== 'past');
    const past = all.filter((n) => urgencyOf(n.deadline) === 'past');
    const ordered = [...live, ...past];
    return filter === 'unread' ? ordered.filter((n) => !n.readAt) : ordered;
  }, [data, filter]);
  if (!data?.length) return null;

  return (
    <section className="section nt-board" aria-labelledby="nt-board-title">
      <header className="nt-board-head">
        <span className="nt-board-ic" aria-hidden>
          <Megaphone className="ic" />
        </span>
        <div>
          <h2 id="nt-board-title">
            Bảng tin học vụ
            {unread > 0 && <span className="nt-badge">{unread} chưa đọc</span>}
          </h2>
          <p>Lịch thi, hạn đăng ký, học phí… kèm đồng hồ đếm ngược đến hạn chót.</p>
        </div>
        <div className="seg nt-board-seg" role="group" aria-label="Lọc thông báo">
          <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
            Tất cả
          </button>
          <button type="button" aria-pressed={filter === 'unread'} onClick={() => setFilter('unread')}>
            Chưa đọc
          </button>
        </div>
      </header>
      {!list.length ? (
        <p className="nt-empty">
          <Check className="ic ic-sm" />
          Bạn đã đọc hết thông báo.
        </p>
      ) : (
        <ul className="nt-list">
          {list.map((n, i) => (
            <NoticeCard key={n.id} n={n} i={i} onRead={(read) => mark.mutate({ id: n.id, read })} />
          ))}
        </ul>
      )}
    </section>
  );
}

function NoticeCard({ n, i, onRead }: { n: NoticeDto; i: number; onRead: (read: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const u = urgencyOf(n.deadline);
  const long = n.body.length > 220 || n.body.split('\n').length > 3;
  const read = Boolean(n.readAt);
  return (
    <li className={cn('nt-card', `is-${n.kind.toLowerCase()}`, `is-${u}`, read && 'is-read')} style={{ animationDelay: `${Math.min(i, 6) * 60}ms` }}>
      <div className="nt-main">
        <div className="nt-tags">
          <KindChip kind={n.kind} />
          {n.pinned && (
            <span className="nt-pin">
              <Pin className="ic ic-xs" />
              Ghim
            </span>
          )}
          {!read && u !== 'past' && <span className="nt-new">Mới</span>}
          {n.university && <span className="nt-uni">{n.university.code}</span>}
        </div>
        <h3>{n.title}</h3>
        <p className={cn('nt-body', long && !open && 'is-clamped')}>{n.body}</p>
        {long && (
          <button type="button" className="nt-more" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? 'Thu gọn' : 'Xem thêm'}
            <ChevronDown className={cn('ic ic-xs', open && 'is-up')} />
          </button>
        )}
        <div className="nt-foot">
          {n.author && (
            <span className="nt-author">
              <Avatar name={n.author.name} src={n.author.avatarUrl} size="sm" />
              <span>
                <b>{n.author.name}</b>
                <small>đăng {fmtRelative(n.createdAt)}</small>
              </span>
            </span>
          )}
          <span className="nt-actions">
            {n.link && (
              <a className="btn btn-secondary btn-sm" href={n.link} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="ic ic-sm" />
                Mở liên kết
              </a>
            )}
            <button type="button" className={cn('nt-read', read && 'is-on')} aria-pressed={read} onClick={() => onRead(!read)}>
              <Check className="ic ic-sm" />
              {read ? 'Đã đọc' : 'Đánh dấu đã đọc'}
            </button>
          </span>
        </div>
      </div>
      <aside className="nt-when">
        <span className="nt-when-l">Hạn chót</span>
        <b className="nt-when-d">{fmtDeadline(n.deadline)}</b>
        <Countdown deadline={n.deadline} />
      </aside>
    </li>
  );
}
