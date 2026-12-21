import { Fragment, useMemo, useRef, useState } from 'react';
import { useEntityTitle } from '@/lib/pageTitle';
import { useOnChange, usePageParams } from '@/lib/usePageParams';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Activity, CalendarClock, EyeOff, ChevronRight, Clock, Download, Eye, FileText, History, KeyRound, Link2, LogIn, LogOut, Ban, Eraser, Trash2, UnlockKeyhole, MonitorSmartphone, Search, ShieldOff, Star, Bookmark, Upload, UserPlus, type LucideIcon, ShieldCheck, ShieldX, GraduationCap, FolderOpen, MapPin } from 'lucide-react';
import {
  OAUTH_PROVIDER_LABELS,
  ROLE_LABELS,
  USER_EVENT_LABELS,
  USER_EVENT_TYPES,
  type ActivitySessionDto,
  type AdminUserDetailDto,
  type OAuthProviderId,
  type PageViewDto,
  type TrackedKind,
  type UserEventDto,
  type UserEventType,
} from '@kaned/shared';
import { Avatar } from '@/components/ui/Avatar';
import { VerificationPanel } from './AdminVerify';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { toApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { fmtClock, fmtDate, fmtDateTime, fmtDuration, fmtInt, fmtRelative } from '@/lib/format';
import { useBanUser, useClearUserHistory, useDeleteUser, useSessionViews, useSignOutEverywhere, useUserActivity, useUserEvents, useUserSessions, useUserTopDocuments, useUserViews } from './api';
import { useAdminCrumbs } from './AdminShell';
import { ActionMenu, ConfirmDialog, EmptyBlock, EmptyRow, Pager, RoleBadge, TableSkeleton, type ConfirmState } from './ui';
import { DeviceLine, KIND_LABEL, KindIcon, methodLabel, Presence } from './presence';
import { UserGradesTab } from './UserGradesTab';
import { UserLibraryTab } from './UserLibraryTab';
import { UserEyeTab } from './UserEyeTab';
import { USER_HISTORY_KINDS, USER_HISTORY_LABELS, ageFrom, parseStudentId, type UserHistoryKind } from '@kaned/shared';
import type { ReactNode } from 'react';
import { Picker } from '@/components/ui/Picker';

type Tab = 'library' | 'grades' | 'sessions' | 'views' | 'documents' | 'events' | 'eye';
const TABS: Array<{ id: Tab; label: string; icon: LucideIcon }> = [
  { id: 'library', label: 'File & dữ liệu', icon: FolderOpen },
  { id: 'grades', label: 'Điểm số', icon: GraduationCap },
  { id: 'sessions', label: 'Phiên truy cập', icon: MonitorSmartphone },
  { id: 'views', label: 'Lịch sử xem', icon: Eye },
  { id: 'documents', label: 'Tài liệu xem nhiều', icon: FileText },
  { id: 'events', label: 'Hoạt động', icon: History },
  { id: 'eye', label: 'Nghỉ mắt', icon: EyeOff },
];

/** Where a viewed item leads inside the console, when it has a page of its own. */
const SIZES = [25, 50, 100] as const;

function viewHref(v: { kind: TrackedKind; entityId: string | null }) {
  return v.kind === 'document' && v.entityId ? `/admin/documents?open=${v.entityId}` : null;
}

/* ───────────────────────────── header + stats ───────────────────────────── */

function MetricCard({ icon: Icon, label, value, sub }: { icon: LucideIcon; label: string; value: string; sub?: string }) {
  return (
    <div className="adm-stat">
      <span className="adm-stat-top">
        {label}
        <Icon className="ic" />
      </span>
      <b>{value}</b>
      {sub && <small>{sub}</small>}
    </div>
  );
}

function DailyChart({ days }: { days: AdminUserDetailDto['daily'] }) {
  const minutes = days.map((d) => Math.round(d.seconds / 60));
  const max = Math.max(...minutes, 0);
  const step = max <= 10 ? 5 : max <= 30 ? 10 : max <= 120 ? 30 : 60;
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks = [0, top / 2, top];
  const last = days.length - 1;
  const label = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
  const total = minutes.reduce((a, b) => a + b, 0);

  return (
    <div className="wk-chart ud-chart" role="img" aria-label={`Thời gian dùng mỗi ngày, 30 ngày qua, tổng ${total} phút`}>
      <div className="wk-axis" aria-hidden>
        {ticks.map((t) => (
          <span key={t} style={{ bottom: `calc(22px + (100% - 22px) * ${t / top})` }}>
            {t}p
          </span>
        ))}
      </div>
      <div className="wk-plot">
        {ticks.slice(1).map((t) => (
          <span key={t} className="wk-grid" style={{ bottom: `${(t / top) * 100}%` }} aria-hidden />
        ))}
        {days.map((d, i) => (
          <div key={d.date} className="wk-col">
            <span className="wk-tip">
              {i === last ? 'Hôm nay' : label(d.date)}: <b>{fmtDuration(d.seconds)}</b>
            </span>
            <span className={cn('wk-bar', minutes[i] === 0 && 'is-zero')} style={{ height: `${(minutes[i] / top) * 100}%`, animationDelay: `${i * 12}ms` }} />
            <span className="wk-x">{i === last ? 'Hôm nay' : i % 5 === 0 && last - i >= 3 ? label(d.date) : ''}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function HourStrip({ hours }: { hours: number[] }) {
  const max = Math.max(...hours, 1);
  const busiest = hours.indexOf(Math.max(...hours));
  return (
    <div className="hours">
      <div className="hours-bars" role="img" aria-label="Thời gian dùng theo giờ trong ngày, 30 ngày qua">
        {hours.map((s, h) => (
          <span key={h} className="hours-col" title={`${h}:00–${h + 1}:00 · ${fmtDuration(s)}`}>
            <i className={cn(s === 0 && 'is-zero')} style={{ height: `${Math.max(4, (s / max) * 100)}%` }} />
          </span>
        ))}
      </div>
      <div className="hours-x" aria-hidden>
        <span>0h</span>
        <span>6h</span>
        <span>12h</span>
        <span>18h</span>
        <span>24h</span>
      </div>
      <p className="hours-note">
        {hours.some((s) => s > 0) ? (
          <>
            Hay dùng nhất khoảng <b>{busiest}h–{busiest + 1}h</b>
          </>
        ) : (
          'Chưa có dữ liệu trong 30 ngày qua'
        )}
      </p>
    </div>
  );
}

/* ─────────────────────────────── sessions ─────────────────────────────── */

function SessionTimeline({ sessionId }: { sessionId: string }) {
  const { data, isLoading } = useSessionViews(sessionId);
  if (isLoading) return <div className="tl-loading">Đang tải…</div>;
  const views = data ?? [];
  if (!views.length) return <div className="tl-loading">Phiên này không có trang nào.</div>;
  const max = Math.max(...views.map((v) => v.seconds), 1);
  return (
    <ol className="sess-tl">
      {views.map((v) => (
        <li key={v.id}>
          <time>{fmtClock(v.startedAt)}</time>
          <KindIcon kind={v.kind} />
          <ViewLabel v={v} />
          <span className="tl-bar" aria-hidden>
            <i style={{ width: `${Math.max(2, (v.seconds / max) * 100)}%` }} />
          </span>
          <span className="tl-dur">{v.live ? <span className="live-tag">Đang xem</span> : fmtDuration(v.seconds)}</span>
        </li>
      ))}
    </ol>
  );
}

/** A raw path as a readable place: "/app/flashcards/<id>/practice" → "Bộ đề · Luyện tập". */
function prettyPath(label: string) {
  if (!label.startsWith('/')) return label;
  const MAP: Record<string, string> = { flashcards: 'Bộ đề', practice: 'Luyện tập', flip: 'Lật thẻ', exam: 'Thi thử', browse: 'Tra cứu', tips: 'Mẹo nhớ', meet: 'Biểu quyết', votes: 'Biểu quyết', library: 'Thư viện', subjects: 'Môn học', saved: 'Đã lưu', settings: 'Cài đặt', lecturers: 'Giảng viên', docs: 'Tài liệu', app: '' };
  const parts = label.split(/[?#]/)[0].split('/').filter(Boolean).filter((x) => !/^[0-9a-f-]{16,}$/i.test(x)).map((x) => MAP[x] ?? x).filter(Boolean);
  return parts.join(' · ') || 'Trang chủ';
}

function ViewLabel({ v: raw }: { v: Pick<PageViewDto, 'kind' | 'entityId' | 'label' | 'path'> }) {
  const v = { ...raw, label: prettyPath(raw.label) };
  const href = viewHref(raw);
  return href ? (
    <Link to={href} className="tl-label" title={v.path}>
      {v.label}
    </Link>
  ) : (
    <span className="tl-label" title={v.path}>
      {v.label}
    </span>
  );
}

const SESSION_SIZES = [15, 30, 60] as const;

function SessionsTab({ userId }: { userId: string }) {
  const { page, size, setPage, setSize } = usePageParams('admin-user-sessions', SESSION_SIZES, 15, 's');
  const [open, setOpen] = useState<string | null>(null);
  const { data, isLoading } = useUserSessions(userId, page, size);
  const items = data?.items ?? [];
  // Sessions that ran at the same time: the same person had several tabs or devices open.
  const overlapOf = (s: ActivitySessionDto) =>
    items.filter((o) => o.id !== s.id && new Date(o.startedAt) < new Date(s.lastSeenAt) && new Date(s.startedAt) < new Date(o.lastSeenAt)).length;

  return (
    <>
      <p className="ses-hint">
        Mỗi <b>tab</b> trình duyệt là một phiên riêng: mở Kaned ở 2 tab (hoặc 2 thiết bị) cùng lúc sẽ có 2 phiên chạy song song. Một tab bỏ không hơn 30 phút rồi dùng lại sẽ bắt đầu phiên mới. Thời gian
        dùng chỉ tính lúc tab đang hiện trên màn hình và có thao tác.
      </p>
      <div className="adm-table-wrap">
        <table className="adm-table is-clickable">
          <thead>
            <tr>
              <th style={{ width: 28 }} />
              <th>Bắt đầu</th>
              <th className="num">Thời gian dùng</th>
              <th className="num">Trang</th>
              <th>Thiết bị</th>
              <th>IP · Vị trí</th>
            </tr>
          </thead>
          {isLoading ? (
            <TableSkeleton cols={6} rows={5} />
          ) : !items.length ? (
            <EmptyRow cols={6}>
              <EmptyBlock icon={MonitorSmartphone} title="Chưa có phiên nào" text="Phiên được ghi khi người này mở Kaned sau khi đăng nhập." />
            </EmptyRow>
          ) : (
            <tbody>
              {items.map((s: ActivitySessionDto) => {
                const expanded = open === s.id;
                const span = (new Date(s.lastSeenAt).getTime() - new Date(s.startedAt).getTime()) / 1000;
                return (
                  <Fragment key={s.id}>
                    <tr className={cn(expanded && 'is-selected')} onClick={() => setOpen(expanded ? null : s.id)} aria-expanded={expanded}>
                      <td>
                        <ChevronRight className={cn('ic chev', expanded && 'is-open')} />
                      </td>
                      <td>
                        <span className="cell-title">{fmtDateTime(s.startedAt)}</span>
                        <span className="cell-sub">
                          {s.online ? <span className="live-tag">Đang diễn ra</span> : `đến ${fmtClock(s.lastSeenAt)} · kéo dài ${fmtDuration(span)}`}
                          {overlapOf(s) > 0 && (
                            <span className="ses-tabs" title="Cùng lúc có phiên khác: người này mở nhiều tab hoặc thiết bị">
                              Song song {overlapOf(s)} tab khác
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="num">
                        <b className="dur">{fmtDuration(s.activeSeconds)}</b>
                      </td>
                      <td className="num">{s.pageCount}</td>
                      <td>
                        <DeviceLine d={s} />
                      </td>
                      <td className="w-date ip-text">
                        {s.ip ?? '—'}
                        {s.place && (
                          <span className="cell-sub ses-place" title={s.placePrecise ? 'Theo vị trí trình duyệt (người dùng cho phép)' : 'Ước lượng theo mạng'}>
                            <MapPin className="ic ic-xs" />
                            {s.place}
                            {!s.placePrecise && <em> · ước lượng</em>}
                          </span>
                        )}
                      </td>
                    </tr>
                    {expanded && (
                      <tr className="tl-row">
                        <td colSpan={6}>
                          <SessionTimeline sessionId={s.id} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          )}
        </table>
      </div>
      {data && <Pager page={page} total={data.total} size={size} sizes={SESSION_SIZES} onPage={setPage} onSize={setSize} unit="phiên" />}
    </>
  );
}

/* ──────────────────────────────── views ──────────────────────────────── */

function ViewsTab({ userId }: { userId: string }) {
  const [kind, setKind] = useState<TrackedKind | undefined>(undefined);
  const { page, size, setPage, setSize } = usePageParams('admin-user-views', SIZES, 25, 'v');
  const { data, isLoading } = useUserViews(userId, { kind, page, pageSize: size });
  const items = data?.items ?? [];

  return (
    <>
      <div className="adm-toolbar">
        <div className="kind-seg" role="radiogroup" aria-label="Loại trang">
          {([undefined, 'document', 'subject', 'page'] as const).map((k) => (
            <button
              key={k ?? 'all'}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => {
                setKind(k);
                setPage(1);
              }}
            >
              {k ? KIND_LABEL[k] : 'Tất cả'}
            </button>
          ))}
        </div>
      </div>
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th>Đã xem</th>
              <th>Loại</th>
              <th className="num">Thời gian xem</th>
              <th>Lúc</th>
            </tr>
          </thead>
          {isLoading ? (
            <TableSkeleton cols={4} rows={6} />
          ) : !items.length ? (
            <EmptyRow cols={4}>
              <EmptyBlock icon={Eye} title="Chưa xem gì" text="Trang, tài liệu và môn học người này mở sẽ hiện ở đây." />
            </EmptyRow>
          ) : (
            <tbody>
              {items.map((v) => (
                <tr key={v.id}>
                  <td>
                    <div className="cell">
                      <KindIcon kind={v.kind} />
                      <div>
                        <ViewLabel v={v} />
                        <span className="cell-sub ip-text">{v.path}</span>
                      </div>
                    </div>
                  </td>
                  <td className="w-date">{KIND_LABEL[v.kind]}</td>
                  <td className="num">{v.live ? <span className="live-tag">Đang xem</span> : <b className="dur">{fmtDuration(v.seconds)}</b>}</td>
                  <td className="w-date">{fmtDateTime(v.startedAt)}</td>
                </tr>
              ))}
            </tbody>
          )}
        </table>
      </div>
      {data && <Pager page={page} total={data.total} size={size} sizes={SIZES} onPage={setPage} onSize={setSize} unit="lượt xem" />}
    </>
  );
}

/* ───────────────────────────── top documents ───────────────────────────── */

function DocumentsTab({ userId }: { userId: string }) {
  const { data, isLoading } = useUserTopDocuments(userId);
  const items = data ?? [];
  const max = Math.max(...items.map((d) => d.seconds), 1);
  return (
    <div className="adm-table-wrap">
      <table className="adm-table">
        <thead>
          <tr>
            <th>Tài liệu</th>
            <th style={{ width: '28%' }}>Tổng thời gian xem</th>
            <th className="num">Số lần mở</th>
            <th>Xem gần nhất</th>
          </tr>
        </thead>
        {isLoading ? (
          <TableSkeleton cols={4} rows={5} />
        ) : !items.length ? (
          <EmptyRow cols={4}>
            <EmptyBlock icon={FileText} title="Chưa mở tài liệu nào" text="Tài liệu được xếp theo tổng thời gian người này đọc." />
          </EmptyRow>
        ) : (
          <tbody>
            {items.map((d) => (
              <tr key={d.documentId}>
                <td>
                  <Link to={`/admin/documents?open=${d.documentId}`} className="cell-title">
                    {d.title}
                  </Link>
                  {d.subjectCode && <span className="cell-sub">{d.subjectCode}</span>}
                </td>
                <td>
                  <span className="bar-cell">
                    <span className="bar-track">
                      <i style={{ width: `${(d.seconds / max) * 100}%` }} />
                    </span>
                    <b className="dur">{fmtDuration(d.seconds)}</b>
                  </span>
                </td>
                <td className="num">{d.views}</td>
                <td className="w-date">{fmtRelative(d.lastViewedAt)}</td>
              </tr>
            ))}
          </tbody>
        )}
      </table>
    </div>
  );
}

/* ──────────────────────────────── events ──────────────────────────────── */

const EVENT_ICON: Record<UserEventType, LucideIcon> = {
  sign_up: UserPlus,
  consent_accepted: ShieldCheck,
  consent_declined: ShieldX,
  sign_in: LogIn,
  sign_out: LogOut,
  password_change: KeyRound,
  provider_link: Link2,
  provider_unlink: Link2,
  search: Search,
  download: Download,
  upload: Upload,
  bookmark: Bookmark,
  review: Star,
  signed_out_by_admin: ShieldOff,
};

function eventText(e: UserEventDto) {
  const d = e.data;
  const doc = (verb: string) =>
    d.documentId ? (
      <>
        {verb}{' '}
        <Link to={`/admin/documents?open=${String(d.documentId)}`} className="ev-link">
          {d.title ? `“${String(d.title)}”` : 'một tài liệu'}
        </Link>
      </>
    ) : (
      verb
    );
  switch (e.type) {
    case 'sign_in':
      return `Đăng nhập bằng ${methodLabel(d.method)}`;
    case 'sign_up':
      return `Tạo tài khoản bằng ${methodLabel(d.method)}`;
    case 'sign_out':
      return 'Đăng xuất';
    case 'password_change':
      return d.first ? 'Đặt mật khẩu lần đầu' : 'Đổi mật khẩu';
    case 'provider_link':
      return `Liên kết ${OAUTH_PROVIDER_LABELS[d.provider as OAuthProviderId] ?? 'tài khoản'}`;
    case 'provider_unlink':
      return `Bỏ liên kết ${OAUTH_PROVIDER_LABELS[d.provider as OAuthProviderId] ?? 'tài khoản'}`;
    case 'search':
      return (
        <>
          Tìm <b>“{String(d.q ?? '')}”</b>
          {typeof d.results === 'number' && <span className="ev-meta"> · {fmtInt(d.results)} kết quả</span>}
        </>
      );
    case 'download':
      return doc('Tải');
    case 'upload':
      return doc('Đăng');
    case 'bookmark':
      return doc(d.saved ? 'Lưu' : 'Bỏ lưu');
    case 'review':
      return doc(`Đánh giá ${String(d.score ?? '')} sao cho`);
    case 'signed_out_by_admin':
      return `Bị quản trị viên đăng xuất khỏi ${String(d.sessions ?? 0)} phiên`;
  }
}

function EventsTab({ userId }: { userId: string }) {
  const [type, setType] = useState<UserEventType | ''>('');
  const { page, size, setPage, setSize } = usePageParams('admin-user-events', SIZES, 25, 'e');
  const { data, isLoading } = useUserEvents(userId, { type: type || undefined, page, pageSize: size });
  const items = data?.items ?? [];

  return (
    <>
      <div className="adm-toolbar">
        <Picker
          className={cn('select', type && 'is-on')}
          value={type}
          onChange={(e) => {
            setType(e.target.value as UserEventType | '');
            setPage(1);
          }}
          aria-label="Loại hoạt động"
        >
          <option value="">Mọi hoạt động</option>
          {USER_EVENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {USER_EVENT_LABELS[t]}
            </option>
          ))}
        </Picker>
      </div>
      {isLoading ? (
        <div className="adm-panel-body">
          <div className="skel" style={{ height: 180, borderRadius: 8 }} />
        </div>
      ) : !items.length ? (
        <EmptyBlock icon={History} title="Chưa có hoạt động" text="Đăng nhập, tìm kiếm, tải, đăng, lưu và đánh giá tài liệu được ghi lại ở đây." />
      ) : (
        <ul className="ev-list">
          {items.map((e) => {
            const Icon = EVENT_ICON[e.type] ?? Activity;
            return (
              <li key={e.id}>
                <span className={cn('ev-ic', `ev-${e.type}`)}>
                  <Icon className="ic" />
                </span>
                <span className="ev-text">{eventText(e)}</span>
                {e.ip && <span className="ev-ip ip-text">{e.ip}</span>}
                <time title={fmtDateTime(e.createdAt)}>{fmtRelative(e.createdAt)}</time>
              </li>
            );
          })}
        </ul>
      )}
      {data && <Pager page={page} total={data.total} size={size} sizes={SIZES} onPage={setPage} onSize={setSize} unit="hoạt động" />}
    </>
  );
}

/* ──────────────────────────────── page ──────────────────────────────── */

export function UserDetailPage() {
  const { id = '' } = useParams();
  const { user: me } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.id === params.get('tab'))?.id ?? 'library') as Tab;
  const { data, isLoading, error } = useUserActivity(id);
  const signOut = useSignOutEverywhere();
  const ban = useBanUser();
  const del = useDeleteUser();
  const clear = useClearUserHistory();
  const navigate = useNavigate();
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const kindsRef = useRef<UserHistoryKind[]>(['views', 'events']);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const fail = (title: string) => (e: unknown) => {
    toast.error(title, toApiError(e).message);
    throw e;
  };
  useAdminCrumbs([{ label: 'Người dùng', to: '/admin/users' }, { label: data?.user.name ?? '…' }], [data?.user.name]);

  const s = data?.stats;
  const u = data?.user;
  useEntityTitle(u?.name);
  const methods = useMemo(() => u?.signInMethods.map((m) => (m === 'password' ? 'Mật khẩu' : OAUTH_PROVIDER_LABELS[m])).join(', '), [u]);

  if (error) {
    return <EmptyBlock icon={ShieldOff} title="Không mở được tài khoản này" text={toApiError(error).message} action={<Link to="/admin/users" className="btn btn-secondary">Về danh sách</Link>} />;
  }

  return (
    <>
      {u && s ? (
        <div className="uni-hero ud-hero">
          <Avatar name={u.name} src={u.avatarUrl} size="lg" />
          <div style={{ minWidth: 0 }}>
            <h1>
              {u.name}
              <RoleBadge role={u.role} />
            </h1>
            <p>
              {u.email}
              {u.university && ` · ${u.university.code}`}
              {u.major && ` · ${u.major.name}`}
              {u.year && ` · năm ${u.year}`}
            </p>
            {u.bannedAt && (
              <p className="ud-banned">
                <Ban className="ic ic-xs" />
                Đã khoá {fmtRelative(u.bannedAt)}
                {u.bannedReason && <span>· {u.bannedReason}</span>}
              </p>
            )}
            <p className="ud-meta">
              <Presence online={s.online} lastSeenAt={s.lastSeenAt} />
              <span>Tham gia {fmtDate(u.createdAt)}</span>
              {methods && <span>Đăng nhập bằng {methods}</span>}
            </p>
          </div>
          <span className="spacer" />
          {(
            <ActionMenu
              label="Thao tác"
              items={[
                {
                  label: 'Xoá lịch sử…',
                  icon: Eraser,
                  onSelect: () => {
                    kindsRef.current = ['views', 'events'];
                    setConfirm({
                      title: `Xoá lịch sử của ${u.name}?`,
                      body: (
                        <>
                          Chọn phần muốn xoá. Dữ liệu đã xoá không lấy lại được; tài khoản và tài liệu đã đăng vẫn giữ nguyên.
                          <HistoryPicker onChange={(k) => (kindsRef.current = k)} />
                        </>
                      ),
                      confirmLabel: 'Xoá lịch sử',
                      run: () => {
                        if (!kindsRef.current.length) {
                          toast.error('Chưa chọn phần nào', 'Đánh dấu ít nhất một mục để xoá.');
                          return Promise.reject(new Error('none'));
                        }
                        return clear.mutateAsync({ id: u.id, kinds: kindsRef.current }).then((r) => {
                          const n = Object.values(r.removed).reduce((a, b) => a + (b ?? 0), 0);
                          toast.success('Đã xoá lịch sử', `${fmtInt(n)} mục của ${u.name} đã bị xoá.`);
                        }, fail('Không xoá được lịch sử'));
                      },
                    });
                  },
                },
                u.bannedAt
                  ? {
                      label: 'Mở khoá tài khoản',
                      icon: UnlockKeyhole,
                      onSelect: () =>
                        setConfirm({
                          title: `Mở khoá ${u.name}?`,
                          body: 'Người này đăng nhập và dùng Kaned lại được như bình thường.',
                          confirmLabel: 'Mở khoá',
                          safe: true,
                          run: () => ban.mutateAsync({ id: u.id, banned: false }).then(() => toast.success('Đã mở khoá', `${u.name} dùng lại được Kaned.`), fail('Không mở khoá được')),
                        }),
                    }
                  : {
                      label: 'Khoá tài khoản…',
                      icon: Ban,
                      danger: true,
                      onSelect: () =>
                        setConfirm({
                          title: `Khoá ${u.name}?`,
                          body: (
                            <>
                              Người này bị đăng xuất khỏi mọi thiết bị trong vòng 1 phút và không đăng nhập lại được cho tới khi bạn mở khoá. Dữ liệu vẫn giữ nguyên.
                              <label className="ud-reason">
                                <span>Lý do (người dùng sẽ thấy khi đăng nhập)</span>
                                <textarea ref={reasonRef} className="input" rows={2} maxLength={300} placeholder="Ví dụ: Đăng tài liệu vi phạm bản quyền nhiều lần" />
                              </label>
                            </>
                          ),
                          confirmLabel: 'Khoá tài khoản',
                          run: () =>
                            ban.mutateAsync({ id: u.id, banned: true, reason: reasonRef.current?.value.trim() }).then(() => toast.success('Đã khoá tài khoản', `${u.name} không dùng được Kaned nữa.`), fail('Không khoá được')),
                        }),
                    },
                {
                  label: 'Xoá tài khoản…',
                  icon: Trash2,
                  danger: true,
                  onSelect: () =>
                    setConfirm({
                      title: `Xoá vĩnh viễn ${u.name}?`,
                      body: `Xoá tài khoản ${u.email} cùng mọi thứ của người này: tài liệu đã đăng (${fmtInt(s?.uploads ?? 0)}), đánh giá, đã lưu, điểm, tiến độ thẻ và lịch sử. Không hoàn tác được. Muốn tạm ngưng thì dùng Khoá tài khoản.`,
                      confirmLabel: 'Xoá vĩnh viễn',
                      typeToConfirm: 'XOA',
                      run: () =>
                        del.mutateAsync(u.id).then(() => {
                          toast.success('Đã xoá tài khoản', `${u.name} (${u.email}) đã bị xoá.`);
                          navigate('/admin/users', { replace: true });
                        }, fail('Không xoá được tài khoản')),
                    }),
                },
                {
                  label: 'Đăng xuất mọi thiết bị',
                  icon: LogOut,
                  danger: true,
                  onSelect: () =>
                    setConfirm({
                      title: `Đăng xuất ${u.name} khỏi mọi thiết bị?`,
                      body: 'Mọi phiên đăng nhập của tài khoản này bị thu hồi. Tab đang mở sẽ bị đăng xuất trong vòng 15 phút, khi mã truy cập hết hạn. Dữ liệu không mất.',
                      confirmLabel: 'Đăng xuất',
                      run: () =>
                        signOut.mutateAsync(u.id).then(
                          (r) => toast.success('Đã đăng xuất', `${r.revoked} phiên của ${u.name} đã bị thu hồi.`),
                          (e) => {
                            toast.error('Không đăng xuất được', toApiError(e).message);
                            throw e;
                          },
                        ),
                    }),
                },
              ].slice(0, u.id === me?.id ? 1 : undefined)}
            />
          )}
        </div>
      ) : (
        <div className="uni-hero">
          <div className="skel" style={{ width: 64, height: 64, borderRadius: 999 }} />
          <div style={{ flex: 1 }}>
            <div className="skel" style={{ width: 240, height: 20, borderRadius: 6 }} />
            <div className="skel" style={{ width: 320, height: 14, borderRadius: 6, marginTop: 10 }} />
          </div>
        </div>
      )}

      {data?.current && (
        <div className="now-strip" role="status">
          <span className="now-dot" aria-hidden />
          <span>
            Đang xem <ViewLabel v={data.current} />
          </span>
          <span className="now-since">từ {fmtRelative(data.current.since)}</span>
        </div>
      )}

      <div className="adm-stats">
        <MetricCard icon={Clock} label="Hôm nay" value={s ? fmtDuration(s.activeSecondsToday) : '…'} sub={s ? `7 ngày qua: ${fmtDuration(s.activeSeconds7d)}` : undefined} />
        <MetricCard
          icon={CalendarClock}
          label="30 ngày qua"
          value={s ? fmtDuration(s.activeSeconds30d) : '…'}
          sub={s ? `${s.sessions30d} phiên · TB ${fmtDuration(s.avgSessionSeconds30d)}/phiên` : undefined}
        />
        <MetricCard
          icon={Eye}
          label="Tài liệu đã xem"
          value={s ? fmtInt(s.documentsViewed30d) : '…'}
          sub={s ? `30 ngày · ${s.downloads30d} lượt tải · ${s.searches30d} lượt tìm` : undefined}
        />
        <MetricCard
          icon={LogIn}
          label="Đăng nhập gần nhất"
          value={s ? (s.lastSignInAt ? fmtRelative(s.lastSignInAt) : '—') : '…'}
          sub={s ? `Tích lũy: ${fmtDuration(s.activeSecondsAll + (s.archivedSeconds ?? 0))}${s.archivedSeconds ? ` (gồm ${fmtDuration(s.archivedSeconds)} trước khi xoá lịch sử)` : ''} · ${s.uploads} tài liệu đã đăng` : undefined}
        />
      </div>

      {u && <ProfilePanel u={u} />}
      {u && <VerificationPanel userId={u.id} name={u.name} />}

      <div className="ud-grid">
        <section className="adm-panel">
          <div className="adm-panel-head">
            <div>
              <h2>Thời gian dùng mỗi ngày</h2>
              <p>30 ngày gần nhất · chỉ tính lúc tab đang mở và có thao tác</p>
            </div>
          </div>
          {data ? <DailyChart days={data.daily} /> : <div className="skel" style={{ height: 204, margin: 16, borderRadius: 8 }} />}
        </section>
        <section className="adm-panel">
          <div className="adm-panel-head">
            <div>
              <h2>Khung giờ & thiết bị</h2>
              <p>30 ngày gần nhất</p>
            </div>
          </div>
          <div className="adm-panel-body">
            {data ? <HourStrip hours={data.hours} /> : <div className="skel" style={{ height: 90, borderRadius: 8 }} />}
            <dl className="ud-facts">
              <div>
                <dt>Thiết bị gần nhất</dt>
                <dd>{data?.lastDevice ? <DeviceLine d={data.lastDevice} /> : '—'}</dd>
              </div>
              <div>
                <dt>IP gần nhất</dt>
                <dd className="ip-text">{data?.lastDevice?.ip ?? '—'}</dd>
              </div>
              <div>
                <dt>Quyền</dt>
                <dd>{u ? ROLE_LABELS[u.role].vi : '—'}</dd>
              </div>
            </dl>
          </div>
        </section>
      </div>

      <section className="adm-panel">
        <div className="adm-tabs" role="tablist" aria-label="Chi tiết người dùng">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" className="adm-tab" aria-selected={tab === t.id} onClick={() => setParams({ tab: t.id }, { replace: true })}>
              <t.icon className="ic" />
              {t.label}
            </button>
          ))}
        </div>
        {id && (
          <>
            {tab === 'library' && <UserLibraryTab userId={id} />}
            {tab === 'grades' && <UserGradesTab userId={id} />}
            {tab === 'sessions' && <SessionsTab userId={id} />}
            {tab === 'views' && <ViewsTab userId={id} />}
            {tab === 'documents' && <DocumentsTab userId={id} />}
            {tab === 'events' && <EventsTab userId={id} />}
            {tab === 'eye' && <UserEyeTab userId={id} />}
          </>
        )}
      </section>

      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

function HistoryPicker({ onChange }: { onChange: (kinds: UserHistoryKind[]) => void }) {
  const [on, setOn] = useState<UserHistoryKind[]>(['views', 'events']);
  const toggle = (k: UserHistoryKind) => {
    const next = on.includes(k) ? on.filter((x) => x !== k) : [...on, k];
    setOn(next);
    onChange(next);
  };
  return (
    <div className="ud-kinds">
      {USER_HISTORY_KINDS.map((k) => (
        <label key={k} className={cn('ud-kind', on.includes(k) && 'is-on')}>
          <input type="checkbox" checked={on.includes(k)} onChange={() => toggle(k)} />
          <span>
            <b>{USER_HISTORY_LABELS[k].label}</b>
            <small>{USER_HISTORY_LABELS[k].hint}</small>
          </span>
        </label>
      ))}
    </div>
  );
}

const GENDER: Record<string, string> = { MALE: 'Nam', FEMALE: 'Nữ', OTHER: 'Khác' };

/** What the person filled in on their profile, with the student ID read out. */
function ProfilePanel({ u }: { u: NonNullable<ReturnType<typeof useUserActivity>['data']>['user'] }) {
  const p = u.profile;
  const id = parseStudentId(p.studentCode, u.university?.code);
  const age = ageFrom(p.birthDate);
  const items = [p.studentCode, u.university, u.major, p.birthDate, p.gender, p.phone, p.secondaryEmail];
  const filled = items.filter(Boolean).length;
  const missing = [!p.studentCode && 'mã số sinh viên', !u.university && 'trường', !u.major && 'ngành'].filter(Boolean) as string[];
  const field = (label: string, value: ReactNode, wide = false) => (
    <div className={cn('pp-field', wide && 'is-wide', !value && 'is-empty')}>
      <dt>{label}</dt>
      <dd>{value || 'Chưa nhập'}</dd>
    </div>
  );
  return (
    <section className="adm-panel pp">
      <div className="adm-panel-head">
        <div>
          <h2>Thông tin cá nhân</h2>
          <p>Người dùng tự nhập ở trang hồ sơ</p>
        </div>
        <span className="pp-meter" title={`Đã điền ${filled}/${items.length} mục`}>
          <span className="pp-meter-bar">
            <i style={{ width: `${(filled / items.length) * 100}%` }} />
          </span>
          {filled}/{items.length}
        </span>
      </div>
      {missing.length > 0 && <p className="ud-missing pp-missing">Chưa có {missing.join(', ')}. Người dùng sẽ thấy nhiệm vụ “Hoàn thiện hồ sơ” khi vào trang học tập.</p>}
      <div className="pp-body">
        <div className={cn('pp-card', !p.studentCode && 'is-empty')}>
          <span className="pp-card-label">Mã số sinh viên</span>
          <b className="pp-sid">{p.studentCode ?? 'Chưa nhập'}</b>
          {id?.cohort ? (
            <div className="pp-chips">
              {id.prefix && <span>Mã ngành {id.prefix}</span>}
              <span>K{id.cohort}</span>
              {id.onCampusTerm && <span className="is-key">Học tại trường {id.onCampusTerm}</span>}
            </div>
          ) : null}
          <dl className="pp-study">
            {field('Trường', u.university?.name)}
            {field('Ngành', u.major?.name)}
            {field('Năm học', u.year ? `Năm ${u.year}` : null)}
          </dl>
        </div>
        <dl className="pp-grid">
          {field('Ngày sinh', p.birthDate && `${fmtDate(p.birthDate)}${age != null ? ` · ${age} tuổi` : ''}`)}
          {field('Giới tính', p.gender ? (GENDER[p.gender] ?? p.gender) : null)}
          {field('Số điện thoại', p.phone)}
          {field('Email phụ', p.secondaryEmail)}
          {field(
            'Email chính',
            <span className="pp-email">
              <span title={u.email}>{u.email}</span>
              <em className={p.emailVerified ? 'is-ok' : 'is-bad'}>{p.emailVerified ? 'Đã xác minh' : 'Chưa xác minh'}</em>
            </span>,
            true,
          )}
        </dl>
      </div>
    </section>
  );
}
