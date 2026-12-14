import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Check, CheckCheck, ChevronDown, Clock, ExternalLink, Heart, History, Pin, RotateCcw } from 'lucide-react';
import { NOTICE_KIND_LABELS, ROLE_LABELS, type AcademicTermDto, type NoticeDto } from '@kaned/shared';
import { useSearchParams } from 'react-router-dom';
import { http } from '@/lib/api';
import { ShareButton } from '@/components/ui/ShareButton';
import { buildShareUrl } from '@/lib/share';
import { Avatar } from '@/components/ui/Avatar';
import { fmtRelative } from '@/lib/format';
import { cn } from '@/lib/cn';

/** "08/12/2026 14:32" for the tooltip on a relative time. */
const fullTime = (iso: string) => new Date(iso).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
import { MiniMd } from '@/components/ui/MiniMd';
import { Countdown, urgencyOf } from './parts';

const KEY = ['notices'] as const;
type Tab = 'all' | 'unread' | 'starred' | 'past';

/** Shared by the board and the browser-tab badge, so both read one cache. */
export const noticesQuery = {
  queryKey: KEY,
  queryFn: async () => (await http.get<NoticeDto[]>('/notices')).data,
  staleTime: 60_000,
  refetchInterval: 5 * 60_000,
};

/** Dashboard: academic notices with a countdown to each deadline; learners mark them read. */
/** Read / star a notice, optimistically, on the shared notices cache. Used by the board and the school-info page. */
export function useNoticeActions() {
  const qc = useQueryClient();
  const mark = useMutation({
    mutationFn: ({ id, read }: { id: string; read: boolean }) => http.put(`/notices/${id}/read`, { read }),
    onMutate: ({ id, read }) => {
      const prev = qc.getQueryData<NoticeDto[]>(KEY);
      qc.setQueryData<NoticeDto[]>(KEY, (l) => l?.map((n) => (n.id === id ? { ...n, readAt: read ? new Date().toISOString() : null } : n)));
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(KEY, ctx.prev),
  });
  const star = useMutation({
    mutationFn: ({ id, on }: { id: string; on: boolean }) => http.put(`/notices/${id}/star`, { on }),
    onMutate: ({ id, on }) => {
      const prev = qc.getQueryData<NoticeDto[]>(KEY);
      qc.setQueryData<NoticeDto[]>(KEY, (l) => l?.map((n) => (n.id === id ? { ...n, starred: on } : n)));
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(KEY, ctx.prev),
  });
  return { mark, star };
}

/** Dashboard: academic notices with a countdown to each deadline; learners mark them read. */
export function NoticeBoard({ term, terms }: { term?: AcademicTermDto; terms?: AcademicTermDto[] }) {
  const { data } = useQuery(noticesQuery);
  const [filter, setFilter] = useState<Tab>('all');
  const { mark, star } = useNoticeActions();
  // Expired notices leave "Tất cả" for "Hết hạn"; favourites stay in "Yêu thích" whatever their deadline.
  const groups = useMemo(() => {
    const all = data ?? [];
    const live = all.filter((n) => urgencyOf(n.deadline) !== 'past');
    const past = all.filter((n) => urgencyOf(n.deadline) === 'past').sort((a, b) => b.deadline.localeCompare(a.deadline));
    return {
      all: live,
      unread: live.filter((n) => !n.readAt),
      starred: [...live.filter((n) => n.starred), ...past.filter((n) => n.starred)],
      past,
    } satisfies Record<Tab, NoticeDto[]>;
  }, [data]);
  const list = groups[filter];
  const unread = groups.unread.length;
  // A shared link (?notice=ID): open the tab it is in, scroll to it, flash it, then tidy the address.
  const [params, setParams] = useSearchParams();
  const linked = params.get('notice');
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => {
    if (!linked || !data) return;
    const tab: Tab | null = groups.all.some((n) => n.id === linked) ? 'all' : groups.past.some((n) => n.id === linked) ? 'past' : null;
    if (tab) {
      setFilter(tab);
      setFlash(linked);
      const t = window.setTimeout(() => {
        const el = document.getElementById(`notice-${linked}`);
        el?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
      }, 120);
      const off = window.setTimeout(() => setFlash(null), 2600);
      const next = new URLSearchParams(params);
      next.delete('notice');
      setParams(next, { replace: true });
      return () => {
        window.clearTimeout(t);
        window.clearTimeout(off);
      };
    }
    const next = new URLSearchParams(params);
    next.delete('notice');
    setParams(next, { replace: true });
  }, [linked, data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data?.length && !term) return null;
  const total = data?.length ?? 0;
  const TABS: Array<{ v: Tab; label: string }> = [
    { v: 'all', label: 'Tất cả' },
    { v: 'unread', label: 'Chưa đọc' },
    { v: 'starred', label: 'Yêu thích' },
    { v: 'past', label: 'Hết hạn' },
  ];

  return (
    <section className="nb" aria-labelledby="nt-board-title">
      {term && <TermPill t={term} terms={terms ?? [term]} />}
      <header className="nb-head">
        <div>
          <h2 id="nt-board-title">Bảng tin học vụ</h2>
          <p>
            {!total ? 'Chưa có thông báo nào trong kỳ này' : unread > 0 ? `${unread} thông báo chưa đọc` : 'Bạn đã đọc hết thông báo còn hạn'}
          </p>
        </div>
        {total > 0 && (
          <div className="nb-head-r">
          {unread > 0 && (
            <button
              type="button"
              className="nb-allread"
              onClick={() => groups.unread.forEach((n) => mark.mutate({ id: n.id, read: true }))}
            >
              <CheckCheck className="ic ic-sm" />
              Đọc hết
            </button>
          )}
          <div className="nb-tabs" role="tablist" aria-label="Lọc thông báo">
            {TABS.map((t) => (
              <button key={t.v} type="button" role="tab" aria-selected={filter === t.v} className={`t-${t.v}`} onClick={() => setFilter(t.v)}>
                {t.label} <span>{groups[t.v].length}</span>
              </button>
            ))}
          </div>
          </div>
        )}
      </header>
      {!total ? (
        <p className="nb-empty">Lịch thi, hạn đăng ký môn, học phí… sẽ hiện ở đây khi trường có thông báo mới.</p>
      ) : !list.length ? (
        <p className="nb-empty">
          {filter === 'unread'
            ? 'Không còn thông báo nào chưa đọc.'
            : filter === 'starred'
              ? 'Bấm hình trái tim trên một thông báo để giữ nó ở đây, kể cả khi đã hết hạn.'
              : filter === 'past'
                ? 'Chưa có thông báo nào hết hạn.'
                : 'Không có thông báo nào còn hạn.'}
        </p>
      ) : (
        <ul className="nb-list">
          {list.map((n, i) => (
            <NoticeCard key={n.id} n={n} i={i} linked={flash === n.id} onRead={(read) => mark.mutate({ id: n.id, read })} onStar={(on) => star.mutate({ id: n.id, on })} />
          ))}
        </ul>
      )}
    </section>
  );
}

const DAY = 86_400_000;
const dayStart = (d: string) => new Date(`${d}T00:00:00`).getTime();
const dayEnd = (d: string) => new Date(`${d}T23:59:59`).getTime();
const fmtD = (d: string) => d.split('-').reverse().join('/');
function span(days: number) {
  if (days < 45) return `${days} ngày`;
  const m = Math.round(days / 30);
  return m < 12 ? `${m} tháng` : `${Math.round(days / 365)} năm`;
}

/** The school's current term, set into the frame's top edge; hovering it shows the terms either side. */
function TermPill({ t, terms }: { t: AcademicTermDto; terms: AcademicTermDto[] }) {
  const [open, setOpen] = useState(false);
  const closeT = useRef<number>();
  const openedAt = useRef(0);
  const show = () => {
    window.clearTimeout(closeT.current);
    setOpen((v) => {
      if (!v) openedAt.current = Date.now();
      return true;
    });
  };
  const hide = () => {
    window.clearTimeout(closeT.current);
    closeT.current = window.setTimeout(() => setOpen(false), 120);
  };
  useEffect(() => () => window.clearTimeout(closeT.current), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const dated = Boolean(t.startsOn && t.endsOn);
  const start = dated ? dayStart(t.startsOn!) : 0;
  const end = dated ? dayEnd(t.endsOn!) : 0;
  const pct = dated ? Math.min(100, Math.max(0, ((Date.now() - start) / (end - start)) * 100)) : 0;
  const left = dated ? Math.max(0, Math.ceil((end - Date.now()) / DAY)) : 0;

  const ordered = useMemo(
    () => [...terms].filter((x) => x.startsOn).sort((a, b) => a.startsOn!.localeCompare(b.startsOn!)),
    [terms],
  );
  const i = ordered.findIndex((x) => x.id === t.id);
  const prev = i > 0 ? ordered[i - 1] : undefined;
  const next = i >= 0 ? ordered[i + 1] : undefined;
  const hasMore = Boolean(prev || next);

  return (
    <div className={cn('nb-term-wrap', open && 'is-open')} onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
      <button
        type="button"
        className="nb-term"
        aria-expanded={hasMore ? open : undefined}
        aria-haspopup={hasMore ? 'dialog' : undefined}
        // A tap fires focus (opens) then click; don't let the click close it again.
        onClick={() => (Date.now() - openedAt.current < 400 ? setOpen(true) : setOpen((v) => !v))}
      >
        <span className="nb-term-code">
          <CalendarDays className="ic ic-sm" />
          Kỳ {t.code}
        </span>
        {dated && (
          <>
            <span className="nb-term-dates">
              <span className="nb-d-long">
                {fmtD(t.startsOn!)} – {fmtD(t.endsOn!)}
              </span>
              <span className="nb-d-short">
                {fmtD(t.startsOn!).slice(0, 5)} – {fmtD(t.endsOn!).slice(0, 5)}
              </span>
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
      </button>
      {hasMore && (
        <div className="nb-tl" role="dialog" aria-label="Các kỳ học">
          <p className="nb-tl-head">
            <span>Lịch các kỳ</span>
            <span>Hôm nay {fmtD(new Date().toLocaleDateString('sv-SE')).slice(0, 5)}</span>
          </p>
          <ol>
            {prev && <TermRow x={prev} />}
            <TermRow x={t} current />
            {next && t.endsOn && next.startsOn && <Gap from={t.endsOn} to={next.startsOn} />}
            {next && <TermRow x={next} />}
          </ol>
        </div>
      )}
    </div>
  );
}

function Gap({ from, to }: { from: string; to: string }) {
  const days = Math.round((dayStart(to) - dayEnd(from)) / DAY);
  if (days < 1) return null;
  return (
    <li className="nb-tl-gap">
      <span>Nghỉ giữa kỳ {days} ngày</span>
    </li>
  );
}

function TermRow({ x, current }: { x: AcademicTermDto; current?: boolean }) {
  const now = Date.now();
  const s = x.startsOn ? dayStart(x.startsOn) : null;
  const e = x.endsOn ? dayEnd(x.endsOn) : null;
  const state: 'past' | 'now' | 'next' = current ? 'now' : e && e < now ? 'past' : 'next';
  const weeks = s && e ? Math.ceil((e - s) / (7 * DAY)) : 0;
  const week = s ? Math.min(weeks, Math.max(1, Math.floor((now - s) / (7 * DAY)) + 1)) : 0;
  const pct = s && e ? Math.min(100, Math.max(0, ((now - s) / (e - s)) * 100)) : 0;
  const label = state === 'past' ? 'Đã kết thúc' : state === 'now' ? 'Đang học' : 'Sắp tới';
  let note = '';
  if (state === 'past' && e) note = `Kết thúc ${span(Math.max(1, Math.round((now - e) / DAY)))} trước`;
  if (state === 'next') note = s ? (s > now ? `Bắt đầu sau ${span(Math.ceil((s - now) / DAY))}` : 'Đã bắt đầu') : 'Chưa có lịch';
  return (
    <li className={cn('nb-tl-row', `is-${state}`)}>
      <span className="nb-tl-dot" aria-hidden>
        {state === 'past' && <Check className="ic" />}
      </span>
      <div className="nb-tl-main">
        <p className="nb-tl-top">
          <b>{x.code}</b>
          <span className="nb-tl-name">{x.name}</span>
          <span className="nb-tl-state">{label}</span>
        </p>
        <p className="nb-tl-dates">
          {x.startsOn && x.endsOn ? `${fmtD(x.startsOn)} – ${fmtD(x.endsOn)}` : 'Chưa có ngày'}
          {weeks > 0 && <span> · {weeks} tuần</span>}
        </p>
        {state === 'now' && weeks > 0 ? (
          <div className="nb-tl-prog">
            <span className="nb-tl-bar" aria-hidden>
              <i style={{ width: `${pct}%` }} />
            </span>
            <span>
              Tuần {week}/{weeks} · {Math.round(pct)}%
            </span>
          </div>
        ) : (
          note && <p className="nb-tl-note">{note}</p>
        )}
      </div>
    </li>
  );
}

const MONTHS = ['Th1', 'Th2', 'Th3', 'Th4', 'Th5', 'Th6', 'Th7', 'Th8', 'Th9', 'Th10', 'Th11', 'Th12'];

const READ_AFTER = 2600;

/**
 * One notice. It marks itself read: a short one after it has been on screen for a moment (the
 * blue bar on its left fills while that happens), a long one when "Xem thêm" or its link is
 * opened. The status chip on the right undoes it.
 */
export function NoticeCard({ n, i, linked, onRead, onStar }: { n: NoticeDto; i: number; linked?: boolean; onRead: (read: boolean) => void; onStar: (on: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const [reading, setReading] = useState(false);
  const [justRead, setJustRead] = useState(false);
  const ref = useRef<HTMLLIElement>(null);
  const u = urgencyOf(n.deadline);
  const long = n.body.length > 200 || n.body.split('\n').length > 2;
  const read = Boolean(n.readAt);
  const live = u !== 'past';
  const d = new Date(n.deadline);
  const markRead = () => {
    if (read) return;
    setJustRead(true);
    onRead(true);
    window.setTimeout(() => setJustRead(false), 1600);
  };
  const cb = useRef(markRead);
  cb.current = markRead;

  useEffect(() => {
    const el = ref.current;
    if (read || !live || long || !el || typeof IntersectionObserver === 'undefined') return;
    let t = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        const seen = e.isIntersecting && e.intersectionRatio >= 0.75 && document.visibilityState === 'visible';
        setReading(seen);
        window.clearTimeout(t);
        if (seen) t = window.setTimeout(() => cb.current(), READ_AFTER);
      },
      { threshold: [0, 0.75, 1] },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearTimeout(t);
    };
  }, [read, live, long]);

  return (
    <li
      ref={ref}
      id={`notice-${n.id}`}
      className={cn('nb-item', linked && 'is-linked', `is-${u}`, read ? 'is-read' : live ? 'is-unread' : 'is-old', reading && !read && 'is-reading', justRead && 'is-justread')}
      style={{ animationDelay: `${Math.min(i, 6) * 60}ms`, ['--read-ms' as string]: `${READ_AFTER}ms` }}
      onClick={(e) => {
        // Clicking the card itself (not a button or link) opens it in full and counts as read.
        if ((e.target as Element).closest('button, a') || window.getSelection()?.toString()) return;
        markRead();
        if (long) setOpen(true);
      }}
    >
      <span className="nb-rail" aria-hidden />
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
          {n.kind === 'SYSTEM' ? <span className="nb-from-kaned">từ Kaned</span> : n.university && <span className="nb-uni">{n.university.code}</span>}
        </p>
        <h3 className="nb-title">
          <span>{n.title}</span>
        </h3>
        <MiniMd className={cn('nb-body', long && !open && 'is-clamped')} text={n.body} />
        {long && (
          <button
            type="button"
            className="nb-more"
            aria-expanded={open}
            onClick={() => {
              if (!open) markRead();
              setOpen((v) => !v);
            }}
          >
            {open ? 'Thu gọn' : 'Xem thêm'}
            <ChevronDown className={cn('ic ic-xs', open && 'is-up')} />
          </button>
        )}
        <div className="nb-by">
          {n.author && (
            <span className="nb-author">
              <Avatar name={n.author.name} src={n.author.avatarUrl} size="xs" />
              <span className="nb-author-name">{n.author.name}</span>
              {n.author.role && n.author.role !== 'STUDENT' && <span className={cn('nb-role', `is-${n.author.role.toLowerCase()}`)}>{ROLE_LABELS[n.author.role].vi}</span>}
            </span>
          )}
          <span className="nb-when" title={fullTime(n.createdAt)}>
            <Clock className="ic ic-xs" aria-hidden />
            Đăng {fmtRelative(n.createdAt)}
          </span>
          {Date.parse(n.updatedAt) - Date.parse(n.createdAt) > 60_000 && (
            <span className="nb-when" title={fullTime(n.updatedAt)}>
              <History className="ic ic-xs" aria-hidden />
              Cập nhật {fmtRelative(n.updatedAt)}
            </span>
          )}
          {n.link && (
            <a href={n.link} target="_blank" rel="noopener noreferrer" onClick={markRead}>
              Mở liên kết
              <ExternalLink className="ic ic-xs" />
            </a>
          )}
        </div>
      </div>
      <div className="nb-side">
        <div className="nb-side-top">
          <span className={cn('nb-due', `is-${u}`)}>
            <span className="nb-due-l">{u === 'past' ? 'Hạn chót' : 'Còn lại'}</span>
            <Countdown deadline={n.deadline} compact />
          </span>
          <span className="nb-acts">
            <button
              type="button"
              className={cn('nb-fav', n.starred && 'is-on')}
              aria-pressed={Boolean(n.starred)}
              onClick={() => onStar(!n.starred)}
              title={n.starred ? 'Bỏ khỏi Yêu thích' : 'Thêm vào Yêu thích'}
              aria-label={n.starred ? 'Bỏ khỏi Yêu thích' : 'Thêm vào Yêu thích'}
            >
              <Heart className="ic ic-sm" />
            </button>
            <ShareButton url={buildShareUrl('notice', n.id)} title={n.title} />
          </span>
        </div>
        <button
          type="button"
          className={cn('nb-state', read ? 'is-read' : 'is-new')}
          onClick={() => (read ? onRead(false) : markRead())}
          title={read ? 'Đánh dấu lại là chưa đọc' : 'Đánh dấu đã đọc'}
          aria-label={read ? 'Đã đọc. Bấm để đánh dấu chưa đọc' : 'Chưa đọc. Bấm để đánh dấu đã đọc'}
        >
          {read ? (
            <>
              <span className="nb-state-a">
                <Check className="ic ic-xs" />
                Đã đọc
              </span>
              <span className="nb-state-h">
                <RotateCcw className="ic ic-xs" />
                Chưa đọc
              </span>
            </>
          ) : (
            <>
              <span className="nb-state-a">
                <i className="nb-state-dot" />
                Mới
              </span>
              <span className="nb-state-h">
                <Check className="ic ic-xs" />
                Đã đọc
              </span>
            </>
          )}
        </button>
      </div>
    </li>
  );
}
