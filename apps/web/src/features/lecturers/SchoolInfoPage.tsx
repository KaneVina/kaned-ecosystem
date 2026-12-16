import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Pagination } from '@/components/ui/Pagination';
import { usePageParams } from '@/lib/usePageParams';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  Bell,
  BookOpen,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  GraduationCap,
  Landmark,
  Link2,
  Lock,
  Mail,
  MapPin,
  Phone,
  Search,
  UserCog,
  Users,
} from 'lucide-react';
import {
  NOTICE_KINDS,
  NOTICE_KIND_LABELS,
  RESOURCE_CATEGORIES,
  RESOURCE_CATEGORY_LABELS,
  STAFF_ROLES,
  UNIVERSITY_KIND_LABELS,
  departmentName,
  foldVi,
  termProgress,
  type DepartmentDto,
  type LecturerDto,
  type LecturerKind,
  type NoticeKind,
  type Paginated,
  type ResourceDto,
  type SchoolOverviewDto,
  type UniversityKind,
} from '@kaned/shared';
import { PageHead } from '@/components/ui/Panel';
import { Avatar } from '@/components/ui/Avatar';
import { BigSearch } from '@/components/ui/BigSearch';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/Feedback';
import { CountUp } from '@/components/ui/CountUp';
import { Dropdown } from '@/components/ui/Dropdown';
import { Input } from '@/components/ui/Field';
import { useUniversities } from '@/features/catalog/queries';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { http } from '@/lib/api';
import { cn } from '@/lib/cn';
import { fmtInt } from '@/lib/format';
import { NoticeCard, noticesQuery, useNoticeActions } from '@/features/notices/NoticeBoard';
import { urgencyOf } from '@/features/notices/parts';
import { useLecturerDepartments, useLecturers } from './api';
import { LecturerCard } from './LecturerProfile';
import './lecturers.css';
import './schoolInfo.css';

type Tab = 'notices' | 'lecturers' | 'staff' | 'departments' | 'resources';
const TABS: Array<{ key: Tab; label: string; icon: typeof Bell }> = [
  { key: 'notices', label: 'Thông báo học vụ', icon: Bell },
  { key: 'lecturers', label: 'Giảng viên', icon: GraduationCap },
  { key: 'staff', label: 'Cán bộ', icon: UserCog },
  { key: 'departments', label: 'Phòng ban', icon: Building2 },
  { key: 'resources', label: 'Tài nguyên', icon: Link2 },
];
const isTab = (v: string | null): v is Tab => TABS.some((t) => t.key === v);

const schoolKeys = {
  overview: (id: string) => ['school-info', id, 'overview'] as const,
  departments: (id: string) => ['school-info', id, 'departments'] as const,
  resources: (id: string) => ['school-info', id, 'resources'] as const,
};

/** "Tra cứu thông tin học đường": a school's campuses, current term, notices, lecturers, staff, offices and links. */
export function SchoolInfoPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const unis = useUniversities();
  const mine = user?.university?.id ?? user?.universityId ?? '';
  const staff = Boolean(user && STAFF_ROLES.includes(user.role));
  /** Members see only their own school; moderators and admins may switch to any. */
  const uni = staff ? params.get('university') || mine || unis.data?.[0]?.id || '' : mine;
  const myUni = unis.data?.find((u) => u.id === mine) ?? user?.university ?? null;
  const tab: Tab = isTab(params.get('tab')) ? (params.get('tab') as Tab) : 'notices';
  const overview = useQuery({
    queryKey: schoolKeys.overview(uni),
    queryFn: async () => (await http.get<SchoolOverviewDto>(`/school-info/${uni}/overview`)).data,
    enabled: Boolean(uni),
    staleTime: 60_000,
  });
  const notices = useQuery(noticesQuery);
  const unread = (notices.data ?? []).filter((n) => !n.readAt && urgencyOf(n.deadline) !== 'past').length;

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };
  const goTab = (t: Tab, extra: Record<string, string | null> = {}) => {
    set({ tab: t === 'notices' ? null : t, page: null, q: null, dept: null, ...extra });
    document.getElementById('si-tabs')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  };
  const o = overview.data;

  return (
    <>
      <PageHead
        crumbs={[{ label: 'Tổng quan', to: '/app' }, { label: 'Tra cứu thông tin học đường' }]}
        title="Tra cứu thông tin học đường"
        description="Thông báo học vụ, giảng viên, cán bộ, phòng ban và tài nguyên của trường bạn."
        actions={
          staff ? (
            <Link className="btn btn-secondary btn-sm" to={uni ? `/admin/universities/${uni}?tab=info` : '/admin/universities'}>
              Quản lý thông tin trường
            </Link>
          ) : undefined
        }
      />
      <div className="container si-body">
        {staff ? (
          <div className="si-switch">
            <label htmlFor="si-uni">Trường</label>
            <select id="si-uni" className="select" value={uni} onChange={(e) => set({ university: e.target.value === mine ? null : e.target.value, page: null, dept: null })}>
              {(unis.data ?? []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.code} · {u.nameVi}
                  {u.id === mine ? ' (trường của bạn)' : ''}
                </option>
              ))}
            </select>
          </div>
        ) : mine ? (
          <div className="si-switch">
            <span className="si-switch-l" id="si-uni-l">
              Trường
            </span>
            <div className="si-lock" role="note" aria-labelledby="si-uni-l" title="Bạn chỉ xem được thông tin trường của mình">
              <Lock className="ic ic-sm" aria-hidden />
              <span className="si-lock-t">{myUni ? `${myUni.code} · ${myUni.nameVi ?? myUni.name}` : 'Trường của bạn'}</span>
            </div>
          </div>
        ) : null}

        {!staff && !mine ? (
          <EmptyState
            title="Bạn chưa chọn trường"
            description="Chọn trường trong hồ sơ để xem thông báo, giảng viên, cán bộ, phòng ban và tài nguyên của trường mình."
            action={
              <Link className="btn btn-primary btn-sm" to="/app/profile">
                Chọn trường
              </Link>
            }
          />
        ) : (
          <>

        {overview.isError ? (
          <ErrorState title="Không tải được thông tin trường" onRetry={() => void overview.refetch()} />
        ) : !o ? (
          <div className="si-hero-skel" aria-busy="true">
            <Skeleton style={{ height: 212, borderRadius: 20 }} />
            <div className="si-stats">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} style={{ height: 88, borderRadius: 14 }} />
              ))}
            </div>
          </div>
        ) : (
          <>
            <Hero o={o} />
            <div className="si-stats" role="list">
              <Stat icon={GraduationCap} tone="blue" label="Giảng viên" value={o.counts.lecturers} onClick={() => goTab('lecturers')} />
              <Stat icon={UserCog} tone="violet" label="Cán bộ" value={o.counts.staff} onClick={() => goTab('staff')} />
              <Stat icon={Building2} tone="teal" label="Phòng ban" value={o.counts.departments} onClick={() => goTab('departments')} />
              <Stat icon={Landmark} tone="amber" label="Khoa" value={o.counts.faculties} to={`/app/library?universityId=${o.university.id}`} />
              <Stat icon={MapPin} tone="rose" label="Cơ sở" value={o.counts.campuses} onClick={() => document.getElementById('si-campus-btn')?.click()} />
              <Stat icon={FileText} tone="green" label="Tài liệu" value={o.counts.documents} to={`/app/library?universityId=${o.university.id}`} />
            </div>
          </>
        )}

        <div className="si-tabs-wrap" id="si-tabs">
          <div className="tabs si-tabs" role="tablist" aria-label="Thông tin học đường">
            {TABS.map((t) => (
              <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => goTab(t.key)}>
                <t.icon className="ic ic-sm" />
                <span className="si-tab-l">{t.label}</span>
                {t.key === 'notices' && unread > 0 && uni === mine && <span className="count si-unread">{unread}</span>}
              </button>
            ))}
          </div>
        </div>

        <div className="si-panel" role="tabpanel">
          {tab === 'notices' && <NoticesTab own={uni === mine} />}
          {(tab === 'lecturers' || tab === 'staff') && <PeopleTab key={`${tab}-${uni}`} kind={tab === 'staff' ? 'STAFF' : 'LECTURER'} universityId={uni} onDepartment={(id) => goTab('departments', { dept: id })} />}
          {tab === 'departments' && <DepartmentsTab universityId={uni} open={params.get('dept')} onOpen={(id) => set({ dept: id })} />}
          {tab === 'resources' && <ResourcesTab universityId={uni} />}
        </div>
          </>
        )}
      </div>
    </>
  );
}

/* ───────────────────────────── hero ───────────────────────────── */

function Monogram({ code, color }: { code: string; color: string }) {
  return (
    <span className="si-mono" style={{ background: color }} aria-hidden>
      {code.slice(0, 4)}
    </span>
  );
}

function Hero({ o }: { o: SchoolOverviewDto }) {
  const u = o.university;
  const [logoOk, setLogoOk] = useState(true);
  useEffect(() => setLogoOk(true), [u.logoUrl]);
  const main = o.campuses.find((c) => c.isMain) ?? o.campuses[0];
  const others = o.campuses.length - (main ? 1 : 0);
  const host = u.website ? (() => { try { return new URL(u.website).host.replace(/^www\./, ''); } catch { return u.website; } })() : null;
  return (
    <section className="si-hero" style={{ '--uc': u.color } as CSSProperties} aria-label={u.nameVi}>
      <div className="si-hero-id">
        {u.logoUrl && logoOk ? <img className="si-logo" src={u.logoUrl} alt={`Logo ${u.code}`} onError={() => setLogoOk(false)} /> : <Monogram code={u.code} color={u.color} />}
        <div className="si-hero-names">
          <h2 className="si-name" title={u.nameVi}>
            {u.nameVi}
          </h2>
          <p className="si-name-en" title={u.name}>
            {u.name}
          </p>
          <p className="si-facts">
            <span className="si-code">{u.code}</span>
            <span>{UNIVERSITY_KIND_LABELS[u.kind as UniversityKind] ?? u.kind}</span>
            {u.foundedYear && <span>Thành lập {u.foundedYear}</span>}
            {host && (
              <a href={u.website!} target="_blank" rel="noopener noreferrer" className="si-web">
                <Globe className="ic ic-xs" />
                {host}
              </a>
            )}
          </p>
          <div className="si-campus">
            {main ? (
              <>
                <MapPin className="ic ic-xs" />
                <span className="si-campus-main" title={main.address ?? main.name}>
                  {main.name}
                  {main.address ? ` · ${main.address}` : ''}
                </span>
              </>
            ) : (
              <span className="si-muted">Trường chưa cập nhật cơ sở</span>
            )}
            {o.campuses.length > 0 && (
              <Dropdown
                className="si-campus-menu"
                portal
                trigger={(p) => (
                  <button type="button" id="si-campus-btn" className="si-campus-more" {...p}>
                    {others > 0 ? `+${others} cơ sở` : 'Xem bản đồ'}
                    <ChevronDown className="ic ic-xs" />
                  </button>
                )}
              >
                <p className="menu-label">Các cơ sở</p>
                {o.campuses.map((c) => (
                  <a key={c.id} role="menuitem" href={c.mapUrl ?? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${u.nameVi} ${c.name}`)}`} target="_blank" rel="noopener noreferrer" className="si-campus-item">
                    <MapPin className="ic ic-sm" />
                    <span>
                      <b>
                        {c.name}
                        {c.isMain ? ' (cơ sở chính)' : ''}
                      </b>
                      {c.address && <small>{c.address}</small>}
                    </span>
                    <ExternalLink className="ic ic-xs" />
                  </a>
                ))}
              </Dropdown>
            )}
          </div>
        </div>
      </div>
      <TermBox o={o} />
    </section>
  );
}

const fmtD = (d: string) => d.split('-').reverse().join('/');

function TermBox({ o }: { o: SchoolOverviewDto }) {
  const t = o.term;
  if (!t) {
    return (
      <div className="si-term is-empty">
        <CalendarDays className="ic" />
        <span>Trường chưa cập nhật kỳ học</span>
      </div>
    );
  }
  const p = termProgress(t);
  const pill = p.state === 'running' ? { cls: 'is-running', text: 'Đang diễn ra' } : p.state === 'upcoming' ? { cls: 'is-upcoming', text: `Sắp bắt đầu · ${p.daysToStart} ngày` } : p.state === 'ended' ? { cls: 'is-ended', text: 'Đã kết thúc' } : { cls: 'is-ended', text: 'Chưa có ngày' };
  return (
    <div className="si-term">
      <div className="si-term-top">
        <span className="si-term-year">{t.schoolYear}</span>
        <span className={cn('si-pill', pill.cls)}>{pill.text}</span>
      </div>
      <b className="si-term-name" title={t.name}>
        {t.name}
      </b>
      {t.startsOn && t.endsOn && (
        <>
          <span className="si-term-dates">
            {fmtD(t.startsOn)} – {fmtD(t.endsOn)}
          </span>
          <span className="si-term-bar" role="progressbar" aria-label="Tiến độ kỳ học" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p.elapsed * 100)}>
            <i style={{ width: `${p.elapsed * 100}%` }} />
          </span>
          <small className="si-term-cap">{p.state === 'running' ? `Đã qua ${Math.round(p.elapsed * 100)}% kỳ học` : p.state === 'upcoming' ? 'Kỳ học tiếp theo' : 'Kỳ học gần nhất'}</small>
        </>
      )}
    </div>
  );
}

function Stat({ icon: Icon, tone, label, value, onClick, to }: { icon: typeof Bell; tone: string; label: string; value: number; onClick?: () => void; to?: string }) {
  const body = (
    <>
      <span className="si-stat-ic">
        <Icon className="ic" />
      </span>
      <span className="si-stat-t">
        <b>
          <CountUp value={value} durationMs={700} />
        </b>
        <small>{label}</small>
      </span>
    </>
  );
  return to ? (
    <Link role="listitem" to={to} className={cn('si-stat', `is-${tone}`)} aria-label={`${label}: ${value}`}>
      {body}
    </Link>
  ) : (
    <button role="listitem" type="button" className={cn('si-stat', `is-${tone}`)} onClick={onClick} aria-label={`${label}: ${value}`}>
      {body}
    </button>
  );
}

/* ───────────────────────────── notices ───────────────────────────── */

type NoticeFilter = 'live' | 'past' | 'unread' | 'starred';
function NoticesTab({ own }: { own: boolean }) {
  const { data, isLoading, isError, refetch } = useQuery(noticesQuery);
  const { mark, star } = useNoticeActions();
  const [filter, setFilter] = useState<NoticeFilter>('live');
  const [kinds, setKinds] = useState<NoticeKind[]>([]);
  if (!own)
    return (
      <div className="si-disabled" aria-disabled="true">
        <Bell className="ic" />
        <p>Chỉ hiển thị cho trường của bạn</p>
      </div>
    );
  const all = data ?? [];
  const live = all.filter((n) => urgencyOf(n.deadline) !== 'past');
  const groups: Record<NoticeFilter, typeof all> = {
    live,
    past: all.filter((n) => urgencyOf(n.deadline) === 'past').sort((a, b) => b.deadline.localeCompare(a.deadline)),
    unread: live.filter((n) => !n.readAt),
    starred: all.filter((n) => n.starred),
  };
  const list = groups[filter].filter((n) => !kinds.length || kinds.includes(n.kind));
  const FILTERS: Array<[NoticeFilter, string]> = [
    ['live', 'Còn hạn'],
    ['past', 'Hết hạn'],
    ['unread', 'Chưa đọc'],
    ['starred', 'Yêu thích'],
  ];
  return (
    <div className="si-notices">
      <div className="si-filter-row">
        <div className="seg" role="group" aria-label="Lọc thông báo">
          {FILTERS.map(([k, l]) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>
              {l}
              <span className="si-n">{groups[k].length}</span>
            </button>
          ))}
        </div>
        <div className="si-kinds" role="group" aria-label="Loại thông báo">
          {NOTICE_KINDS.map((k) => (
            <button key={k} type="button" className={cn('si-chip', kinds.includes(k) && 'is-on')} aria-pressed={kinds.includes(k)} onClick={() => setKinds((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]))}>
              {NOTICE_KIND_LABELS[k]}
            </button>
          ))}
        </div>
      </div>
      {isLoading ? (
        <div className="si-list-skel">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} style={{ height: 120, borderRadius: 14 }} />
          ))}
        </div>
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : !list.length ? (
        <EmptyState compact title="Không có thông báo nào" description={filter === 'live' ? 'Lịch thi, hạn đăng ký môn, học phí… sẽ hiện ở đây khi trường có thông báo mới.' : 'Thử bộ lọc khác.'} />
      ) : (
        <ul className="nb-list">
          {list.map((n, i) => (
            <NoticeCard key={n.id} n={n} i={i} onRead={(read) => mark.mutate({ id: n.id, read })} onStar={(on) => star.mutate({ id: n.id, on })} />
          ))}
        </ul>
      )}
    </div>
  );
}

/* ───────────────────────────── lecturers & staff ───────────────────────────── */

/** The lecturers API allows up to 60 a page. */
const PEOPLE_SIZES = [12, 24, 48] as const;

function PeopleTab({ kind, universityId, onDepartment }: { kind: LecturerKind; universityId: string; onDepartment: (id: string) => void }) {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [debounced, setDebounced] = useState(q);
  const dept = params.get('department') ?? '';
  const pg = usePageParams(`school-info-${kind.toLowerCase()}`, PEOPLE_SIZES, 24);
  const page = pg.page;
  const depts = useLecturerDepartments(universityId);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  };
  useEffect(() => {
    if ((params.get('q') ?? '') !== debounced) set('q', debounced);
  }, [debounced]); // eslint-disable-line react-hooks/exhaustive-deps
  const query = { q: debounced || undefined, universityId: universityId || undefined, department: dept || undefined, kind, page, pageSize: pg.size };
  const { data, isLoading, isError, refetch, isFetching } = useLecturers(query);
  const { clamp } = pg;
  useEffect(() => {
    if (data) clamp(data.totalPages);
  }, [data, clamp]);
  const who = kind === 'STAFF' ? 'cán bộ' : 'giảng viên';
  return (
    <div className="si-people">
      <BigSearch id={`si-q-${kind}`} value={q} onChange={setQ} label={`Tìm ${who}`} placeholder={kind === 'STAFF' ? 'Tên, mã, phòng ban hoặc email' : 'Tên, mã, bộ môn hoặc email'} hints={kind === 'STAFF' ? ['“Phòng đào tạo”', '“@fpt.edu.vn”'] : ['“Nguyễn”', '“Kỹ thuật phần mềm”', '“@fe.edu.vn”']} />
      <div className="lec-filters">
        <label className="sr-only" htmlFor={`si-dept-${kind}`}>
          {kind === 'STAFF' ? 'Đơn vị' : 'Bộ môn'}
        </label>
        <select id={`si-dept-${kind}`} className="select" value={dept} onChange={(e) => set('department', e.target.value)} disabled={!depts.data?.length}>
          <option value="">{kind === 'STAFF' ? 'Tất cả đơn vị' : 'Tất cả bộ môn'}</option>
          {(depts.data ?? []).map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <span className="lec-count" aria-live="polite">
          {data ? `${fmtInt(data.total)} ${who}` : ''}
        </span>
      </div>
      {isLoading ? (
        <div className="lec-grid">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} style={{ height: 96, borderRadius: 14 }} />
          ))}
        </div>
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : !data?.items.length ? (
        <EmptyState compact title={`Không có ${who} nào`} description={debounced || dept ? 'Thử từ khoá ngắn hơn hoặc bỏ bớt bộ lọc.' : `Danh bạ ${who} của trường chưa được cập nhật.`} />
      ) : (
        <>
          <div className={isFetching ? 'lec-grid is-busy' : 'lec-grid'}>
            {data.items.map((l) => (
              <LecturerCard key={l.id} l={l} onDepartment={kind === 'STAFF' ? onDepartment : undefined} />
            ))}
          </div>
          <Pagination page={page} total={data.total} size={pg.size} sizes={PEOPLE_SIZES} unit={who} onPage={pg.setPage} onSize={pg.setSize} scrollTarget=".lec-grid" />
        </>
      )}
    </div>
  );
}

/* ───────────────────────────── departments ───────────────────────────── */

function CopyBtn({ text, label }: { text: string; label: string }) {
  const toast = useToast();
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className="si-copy"
      aria-label={`Sao chép ${label}`}
      title={`Sao chép ${label}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        } catch {
          toast.error('Không sao chép được');
        }
      }}
    >
      {ok ? <Check className="ic ic-xs" /> : <Copy className="ic ic-xs" />}
    </button>
  );
}

function DepartmentsTab({ universityId, open, onOpen }: { universityId: string; open: string | null; onOpen: (id: string | null) => void }) {
  const q = useQuery({
    queryKey: schoolKeys.departments(universityId),
    queryFn: async () => (await http.get<DepartmentDto[]>(`/school-info/${universityId}/departments`)).data,
    enabled: Boolean(universityId),
    staleTime: 60_000,
  });
  const [text, setText] = useState('');
  const list = useMemo(() => {
    const t = foldVi(text.trim());
    return (q.data ?? []).filter((d) => !t || foldVi(`${d.name ?? ''} ${d.nameEn ?? ''} ${d.code ?? ''} ${d.description ?? ''} ${d.email ?? ''} ${d.location ?? ''}`).includes(t));
  }, [q.data, text]);
  useEffect(() => {
    if (open && q.data) setTimeout(() => document.getElementById(`dep-${open}`)?.scrollIntoView({ block: 'center' }), 60);
  }, [open, q.data]);
  return (
    <div className="si-deps">
      <Input icon={<Search className="ic" />} value={text} onChange={(e) => setText(e.target.value)} placeholder="Tìm phòng ban, email, vị trí" aria-label="Tìm phòng ban" />
      {q.isLoading ? (
        <div className="si-dep-grid">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} style={{ height: 172, borderRadius: 14 }} />
          ))}
        </div>
      ) : q.isError ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : !list.length ? (
        <EmptyState compact title={q.data?.length ? 'Không có phòng ban nào khớp' : 'Trường chưa cập nhật phòng ban'} description={q.data?.length ? 'Thử từ khoá khác.' : 'Phòng đào tạo, công tác sinh viên, tài chính… sẽ hiện ở đây khi trường cập nhật.'} />
      ) : (
        <div className="si-dep-grid">
          {list.map((d) => (
            <DepartmentCard key={d.id} d={d} universityId={universityId} expanded={open === d.id} onToggle={() => onOpen(open === d.id ? null : d.id)} />
          ))}
        </div>
      )}
    </div>
  );
}

/** A short mark for an office: its code, else the first letters of its name without the "Phòng"/"Ban"… prefix. */
function officeMark(d: DepartmentDto): string {
  if (d.code && d.code.trim().length <= 5) return d.code.trim().toUpperCase();
  const words = (d.name || d.nameEn || d.code || '')
    .replace(/^(phòng|ban|trung tâm|văn phòng|khoa|bộ phận)\s+/i, '')
    .replace(/\s+(office|department|division|centre|center)$/i, '')
    .split(/\s+/)
    .filter((w) => w && !/^(và|của|&|of|and|for|the)$/i.test(w));
  return words
    .slice(0, 3)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}
const OFFICE_TONES = ['#0F8A86', '#4F46E5', '#D97706', '#DB2777', '#7C3AED', '#0284C7', '#059669', '#EA580C'];
function officeTone(d: DepartmentDto): string {
  // FNV-1a over the code (or name), so neighbouring offices rarely share a colour
  let h = 0x811c9dc5;
  for (const ch of d.code || d.name || d.nameEn || d.id) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  return OFFICE_TONES[(h ^ (h >>> 16)) % OFFICE_TONES.length]!;
}

function DepartmentCard({ d, universityId, expanded, onToggle }: { d: DepartmentDto; universityId: string; expanded: boolean; onToggle: () => void }) {
  const staff = useQuery({
    queryKey: ['lecturers', 'list', { universityId, departmentId: d.id, kind: 'STAFF', page: 1, pageSize: 60 }],
    queryFn: async () => (await http.get<Paginated<LecturerDto>>('/lecturers', { params: { universityId, departmentId: d.id, kind: 'STAFF', page: 1, pageSize: 60 } })).data,
    enabled: expanded,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  const nav = useNavigate();
  const mark = officeMark(d);
  const title = departmentName(d) ?? 'Phòng ban chưa đặt tên';
  // under the name: its English name; without one, a short description reads as the office's other name
  const desc = d.description?.trim() || '';
  const en = d.name && d.nameEn && d.nameEn.trim().toLowerCase() !== d.name.trim().toLowerCase() ? d.nameEn.trim() : '';
  const alias = !en && desc && desc.length <= 48 && !/[.!?]$/.test(desc);
  const sub = en || (alias ? desc : '');
  const contacts = [
    d.email && { key: 'mail', icon: Mail, label: 'Email', value: d.email, href: `mailto:${d.email}`, copy: 'email' },
    d.phone && { key: 'tel', icon: Phone, label: 'Điện thoại', value: d.phone, href: `tel:${d.phone.replace(/\s+/g, '')}`, copy: 'số điện thoại' },
    d.website && { key: 'web', icon: Globe, label: 'Website', value: d.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), href: d.website, external: true },
    d.location && { key: 'loc', icon: MapPin, label: 'Vị trí', value: d.location },
  ].filter(Boolean) as Array<{ key: string; icon: typeof Mail; label: string; value: string; href?: string; copy?: string; external?: boolean }>;
  const n = d.staffCount;
  return (
    <article id={`dep-${d.id}`} className={cn('si-dep', expanded && 'is-open')} style={{ '--dep': officeTone(d) } as CSSProperties}>
      <header className="si-dep-head">
        <span className={cn('si-dep-mark', mark.length > 3 && 'is-long')} aria-hidden>
          {mark || <Building2 className="ic" />}
        </span>
        <div className="si-dep-titles">
          <h3 title={title} className={cn(!departmentName(d) && 'is-unnamed')}>
            {title}
          </h3>
          {sub && (
            <p className="si-dep-alias" lang={en ? 'en' : undefined} title={sub}>
              {sub}
            </p>
          )}
        </div>
      </header>
      {desc && !alias && <p className="si-dep-desc clamp-2">{desc}</p>}

      {contacts.length ? (
        <ul className="si-dep-contacts">
          {contacts.map((c) => (
            <li key={c.key}>
              <span className="si-dep-cic">
                <c.icon className="ic ic-xs" />
              </span>
              <span className="si-dep-cbody">
                <small>{c.label}</small>
                {c.href ? (
                  <a href={c.href} title={c.value} {...(c.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                    {c.value}
                    {c.external && <ExternalLink className="ic ic-xs si-dep-ext" />}
                  </a>
                ) : (
                  <span title={c.value}>{c.value}</span>
                )}
              </span>
              {c.copy && <CopyBtn text={c.key === 'mail' ? d.email! : d.phone!} label={c.copy} />}
            </li>
          ))}
        </ul>
      ) : (
        <p className="si-dep-nocontact">Phòng ban chưa cập nhật thông tin liên hệ.</p>
      )}

      <footer className="si-dep-foot">
        {n > 0 ? (
          <button type="button" className="si-dep-toggle" aria-expanded={expanded} onClick={onToggle}>
            <Users className="ic ic-xs" />
            <span>
              <b>{fmtInt(n)}</b> cán bộ
            </span>
            <span className="si-dep-more">{expanded ? 'Thu gọn' : 'Xem danh sách'}</span>
            <ChevronDown className={cn('ic ic-xs', expanded && 'is-up')} />
          </button>
        ) : (
          <span className="si-dep-empty">
            <Users className="ic ic-xs" />
            Chưa có cán bộ được gắn với phòng ban này
          </span>
        )}
      </footer>
      {expanded && n > 0 && (
        <ul className="si-dep-staff">
          {staff.isLoading ? (
            Array.from({ length: Math.min(n, 3) }, (_, i) => (
              <li key={i}>
                <Skeleton style={{ height: 44, borderRadius: 10 }} />
              </li>
            ))
          ) : !staff.data?.items.length ? (
            <li className="si-muted">Chưa có cán bộ nào được gắn với phòng ban này.</li>
          ) : (
            staff.data.items.map((l) => (
              <li key={l.id}>
                <button type="button" className="si-staff" onClick={() => nav(`/app/school-info/lecturers/${l.id}`)}>
                  <Avatar name={l.fullName} size="sm" />
                  <span className="si-staff-body">
                    <b title={l.fullName}>{l.fullName}</b>
                    {l.email && <small title={l.email}>{l.email}</small>}
                  </span>
                  <ChevronRight className="ic ic-xs si-staff-go" />
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </article>
  );
}

/* ───────────────────────────── resources ───────────────────────────── */

function ResourcesTab({ universityId }: { universityId: string }) {
  const q = useQuery({
    queryKey: schoolKeys.resources(universityId),
    queryFn: async () => (await http.get<ResourceDto[]>(`/school-info/${universityId}/resources`)).data,
    enabled: Boolean(universityId),
    staleTime: 60_000,
  });
  const [text, setText] = useState('');
  const t = foldVi(text.trim());
  const shown = (q.data ?? []).filter((r) => !t || foldVi(`${r.title} ${r.description ?? ''} ${r.url}`).includes(t));
  const groups = RESOURCE_CATEGORIES.map((c) => ({ c, items: shown.filter((r) => r.category === c) })).filter((g) => g.items.length);
  const host = (u: string) => {
    try {
      return new URL(u).host.replace(/^www\./, '');
    } catch {
      return u;
    }
  };
  return (
    <div className="si-res">
      <Input icon={<Search className="ic" />} value={text} onChange={(e) => setText(e.target.value)} placeholder="Tìm tài nguyên" aria-label="Tìm tài nguyên" />
      {q.isLoading ? (
        <Skeleton style={{ height: 220, borderRadius: 14 }} />
      ) : q.isError ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : !groups.length ? (
        <EmptyState compact title={q.data?.length ? 'Không có tài nguyên nào khớp' : 'Trường chưa cập nhật tài nguyên'} description={q.data?.length ? 'Thử từ khoá khác.' : 'Cổng thông tin, quy chế, biểu mẫu… sẽ hiện ở đây.'} />
      ) : (
        groups.map(({ c, items }) => (
          <details key={c} className="si-res-group" open>
            <summary>
              <BookOpen className="ic ic-sm" />
              <span>{RESOURCE_CATEGORY_LABELS[c]}</span>
              <span className="si-n">{items.length}</span>
              <ChevronDown className="ic ic-xs si-res-chev" />
            </summary>
            <ul>
              {items.map((r) => (
                <li key={r.id}>
                  <a href={r.url} target="_blank" rel="noopener noreferrer" className="si-res-item">
                    <span className="si-res-ic">
                      <ExternalLink className="ic ic-sm" />
                    </span>
                    <span className="si-res-t">
                      <b title={r.title}>{r.title}</b>
                      {r.description && <small className="clamp-2">{r.description}</small>}
                      <i>{host(r.url)}</i>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </details>
        ))
      )}
    </div>
  );
}
