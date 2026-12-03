import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Check, ChevronDown, ExternalLink, Pin } from 'lucide-react';
import { NOTICE_KIND_LABELS, type AcademicTermDto, type NoticeDto } from '@kaned/shared';
import { http } from '@/lib/api';
import { Avatar } from '@/components/ui/Avatar';
import { fmtRelative } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Countdown, urgencyOf } from './parts';

const KEY = ['notices'] as const;

/** Shared by the board and the browser-tab badge, so both read one cache. */
export const noticesQuery = {
  queryKey: KEY,
  queryFn: async () => (await http.get<NoticeDto[]>('/notices')).data,
  staleTime: 60_000,
  refetchInterval: 5 * 60_000,
};

/** Dashboard: academic notices with a countdown to each deadline; learners mark them read. */
export function NoticeBoard({ term }: { term?: AcademicTermDto }) {
  const qc = useQueryClient();
  const { data } = useQuery(noticesQuery);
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
  if (!data?.length && !term) return null;
  const total = data?.length ?? 0;

  return (
    <section className="nb" aria-labelledby="nt-board-title">
      {term && <TermPill t={term} />}
      <header className="nb-head">
        <div>
          <h2 id="nt-board-title">Bảng tin học vụ</h2>
          <p>
            {!total ? 'Chưa có thông báo nào trong kỳ này' : unread > 0 ? `${unread} thông báo chưa đọc` : 'Bạn đã đọc hết thông báo còn hạn'}
          </p>
        </div>
        {total > 0 && (
          <div className="nb-tabs" role="tablist" aria-label="Lọc thông báo">
            <button type="button" role="tab" aria-selected={filter === 'all'} onClick={() => setFilter('all')}>
              Tất cả <span>{total}</span>
            </button>
            <button type="button" role="tab" aria-selected={filter === 'unread'} onClick={() => setFilter('unread')}>
              Chưa đọc <span>{(data ?? []).filter((n) => !n.readAt).length}</span>
            </button>
          </div>
        )}
      </header>
      {!total ? (
        <p className="nb-empty">Lịch thi, hạn đăng ký môn, học phí… sẽ hiện ở đây khi trường có thông báo mới.</p>
      ) : !list.length ? (
        <p className="nb-empty">Không còn thông báo nào chưa đọc.</p>
      ) : (
        <ul className="nb-list">
          {list.map((n, i) => (
            <NoticeCard key={n.id} n={n} i={i} onRead={(read) => mark.mutate({ id: n.id, read })} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** The school's current term, set into the frame's top edge. */
function TermPill({ t }: { t: AcademicTermDto }) {
  const fmt = (d: string) => d.split('-').reverse().join('/');
  const dated = Boolean(t.startsOn && t.endsOn);
  const start = dated ? new Date(`${t.startsOn}T00:00:00`).getTime() : 0;
  const end = dated ? new Date(`${t.endsOn}T23:59:59`).getTime() : 0;
  const pct = dated ? Math.min(100, Math.max(0, ((Date.now() - start) / (end - start)) * 100)) : 0;
  const left = dated ? Math.max(0, Math.ceil((end - Date.now()) / 86_400_000)) : 0;
  return (
    <div className="nb-term" title={dated ? `${t.name}: đã qua ${Math.round(pct)}% kỳ` : t.name}>
      <span className="nb-term-code">
        <CalendarDays className="ic ic-sm" />
        Kỳ {t.code}
      </span>
      {dated && (
        <>
          <span className="nb-term-dates">
            <span className="nb-d-long">{fmt(t.startsOn!)} – {fmt(t.endsOn!)}</span>
            <span className="nb-d-short">{fmt(t.startsOn!).slice(0, 5)} – {fmt(t.endsOn!).slice(0, 5)}</span>
          </span>
          <span className="nb-term-left">
            <span className="nb-term-bar" aria-hidden>
              <i style={{ width: `${pct}%` }} />
            </span>
            <span>
              còn <b>{left}</b> ngày
            </span>
          </span>
        </>
      )}
    </div>
  );
}

const MONTHS = ['Th1', 'Th2', 'Th3', 'Th4', 'Th5', 'Th6', 'Th7', 'Th8', 'Th9', 'Th10', 'Th11', 'Th12'];

function NoticeCard({ n, i, onRead }: { n: NoticeDto; i: number; onRead: (read: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const u = urgencyOf(n.deadline);
  const long = n.body.length > 200 || n.body.split('\n').length > 2;
  const read = Boolean(n.readAt);
  const d = new Date(n.deadline);
  return (
    <li className={cn('nb-item', `is-${u}`, read && 'is-read')} style={{ animationDelay: `${Math.min(i, 6) * 50}ms` }}>
      <div className="nb-date" aria-hidden>
        <span className="nb-date-m">{MONTHS[d.getMonth()]}</span>
        <span className="nb-date-d">{d.getDate()}</span>
        <span className="nb-date-t">{d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span>
      </div>
      <div className="nb-main">
        <p className="nb-meta">
          <span className={cn('nb-kind', `k-${n.kind.toLowerCase()}`)}>{NOTICE_KIND_LABELS[n.kind]}</span>
          {n.pinned && (
            <span className="nb-pin">
              <Pin className="ic ic-xs" />
              Đã ghim
            </span>
          )}
          {n.university && <span>{n.university.code}</span>}
        </p>
        <h3>
          {!read && u !== 'past' && <i className="nb-dot" aria-label="Chưa đọc" />}
          {n.title}
        </h3>
        <p className={cn('nb-body', long && !open && 'is-clamped')}>{n.body}</p>
        {long && (
          <button type="button" className="nb-more" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? 'Thu gọn' : 'Xem thêm'}
            <ChevronDown className={cn('ic ic-xs', open && 'is-up')} />
          </button>
        )}
        <p className="nb-by">
          {n.author && (
            <>
              <Avatar name={n.author.name} src={n.author.avatarUrl} size="xs" />
              <span>{n.author.name}</span>
              <span aria-hidden>·</span>
            </>
          )}
          <span>{fmtRelative(n.createdAt)}</span>
          {n.link && (
            <>
              <span aria-hidden>·</span>
              <a href={n.link} target="_blank" rel="noopener noreferrer">
                Mở liên kết
                <ExternalLink className="ic ic-xs" />
              </a>
            </>
          )}
        </p>
      </div>
      <div className="nb-side">
        <span className="nb-due">
          <span className="nb-due-l">{u === 'past' ? 'Hạn chót' : 'Còn lại'}</span>
          <Countdown deadline={n.deadline} compact />
        </span>
        <button type="button" className={cn('nb-read', read && 'is-on')} aria-pressed={read} onClick={() => onRead(!read)}>
          <span className="nb-box" aria-hidden>
            <Check className="ic" />
          </span>
          {read ? 'Đã đọc' : 'Đánh dấu đã đọc'}
        </button>
      </div>
    </li>
  );
}
