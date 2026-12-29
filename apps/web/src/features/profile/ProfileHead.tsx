import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Award, BadgeCheck, Check, ChevronRight, Copy, Download, FileText, Menu, Pencil, Plus, ShieldCheck, Star } from 'lucide-react';
import { STAFF_ROLES, parseStudentId, termAt, type CurrentUserDto } from '@kaned/shared';
import { Avatar } from '@/components/ui/Avatar';
import { SkyBackdrop } from '@/features/dashboard/Sky';
import { RibbonInline } from '@/features/certificates/Ribbons';
import { Monogram, useSchoolOverview } from '@/features/lecturers/SchoolHero';
import { usePlanner } from '@/features/grades/queries';
import { termLabel } from '@/features/subjects/outlook';
import { subjectTone } from '@/components/paper/profiles';
import { fmtInt } from '@/lib/format';
import { useToast } from '@/providers/ToastProvider';
import { cn } from '@/lib/cn';
import { useShell } from '@/lib/mobileShell';
import { useNotifications } from '@/components/layout/NotificationBell';

/*
 * The profile's page head: the same time-of-day sky and grid paper as Thư viện and Môn học, with the
 * student card hanging from a Kaned lanyard as the page's scene. The card swings a little, tilts
 * toward the pointer, and is filled from the profile (school colour, photo, student number).
 */
/** What the head counts; each figure that has a tab opens it. */
export interface HeadCounts {
  /** Null while still loading, so the head shows a dash instead of a 0 that changes. */
  uploads: number | null;
  rating: number | null;
  certs: number | null;
}

export function ProfileHead({ user, onEdit, onTab, counts, tabs }: { user: CurrentUserDto; onEdit: (field?: string) => void; onTab: (tab: 'uploads' | 'certs') => void; counts: HeadCounts; tabs: ReactNode }) {
  return (
    <div className="page-head has-scene page-head-tabs pf-head">
      <SkyBackdrop />
      <div className="container">
        <div className="pf-head-grid">
          <div className="pf-who">
            <nav className="crumbs" aria-label="Breadcrumb">
              <Link to="/app">Tổng quan</Link>
              <ChevronRight className="ic" aria-hidden />
              <span aria-current="page">Hồ sơ</span>
            </nav>
            <div className="pf-name">
              <h1>{user.name}</h1>
              <RibbonInline user={user} />
            </div>
            <p className="pf-mail">
              {user.email}
              {user.emailVerified && (
                <span className="badge badge-green">
                  <BadgeCheck className="ic ic-xs" aria-hidden />
                  Đã xác minh
                </span>
              )}
            </p>
            {user.bio ? (
              <p className="pf-bio">{user.bio}</p>
            ) : (
              <button type="button" className="link pf-addbio" onClick={() => onEdit('pf-bio')}>
                <Plus className="ic ic-xs" aria-hidden />
                Thêm vài dòng giới thiệu về bạn
              </button>
            )}
            <div className="pf-actions">
              <button type="button" className="btn btn-primary" onClick={() => onEdit()}>
                <Pencil className="ic ic-sm" />
                Sửa hồ sơ
              </button>
              <AccountButton />
              {STAFF_ROLES.includes(user.role) && (
                <Link to="/admin" className="btn btn-secondary pf-admin">
                  <ShieldCheck className="ic ic-sm" aria-hidden />
                  Quản trị
                </Link>
              )}
            </div>
            <HeadStats user={user} counts={counts} onTab={onTab} />
            <NowStudying user={user} />
          </div>
          <StudentBadge user={user} onEdit={onEdit} />
        </div>
        {tabs}
      </div>
    </div>
  );
}

/** Phones only: opens the account sheet (notifications, saved, settings, sign out), which the header holds on wider screens. */
function AccountButton() {
  const shell = useShell();
  const { unread } = useNotifications();
  if (!shell) return null;
  return (
    <button type="button" className="btn btn-secondary pf-account" onClick={shell.openAccount} aria-label={unread ? `Tài khoản, ${unread} thông báo chưa đọc` : 'Tài khoản'}>
      <Menu className="ic ic-sm" aria-hidden />
      Tài khoản
      {unread > 0 && <span className="pf-account-n" aria-hidden>{unread > 9 ? '9+' : unread}</span>}
    </button>
  );
}

/* ── What the student gives to Kaned, at a glance ─────────────── */

function HeadStats({ user, counts, onTab }: { user: CurrentUserDto; counts: HeadCounts; onTab: (tab: 'uploads' | 'certs') => void }) {
  const items: Array<{ icon: ReactNode; value: string; label: string; tab?: 'uploads' | 'certs' }> = [
    { icon: <FileText className="ic" />, value: counts.uploads === null ? '—' : fmtInt(counts.uploads), label: 'tài liệu đã đăng', tab: 'uploads' },
    { icon: <Download className="ic" />, value: fmtInt(user.stats?.downloadsReceived ?? 0), label: 'lượt tải nhận được' },
    { icon: <Star className="ic" />, value: counts.rating ? counts.rating.toFixed(1) : '—', label: 'điểm đánh giá' },
    { icon: <Award className="ic" />, value: counts.certs === null ? '—' : fmtInt(counts.certs), label: 'chứng nhận', tab: 'certs' },
  ];
  return (
    <dl className="pf-stats">
      {items.map((it) => {
        const body = (
          <>
            <dt>
              {it.icon}
              {it.label}
            </dt>
            <dd>{it.value}</dd>
          </>
        );
        return it.tab ? (
          <div key={it.label}>
            <button type="button" onClick={() => onTab(it.tab!)} aria-label={`${it.value} ${it.label}, mở tab`}>
              {body}
            </button>
          </div>
        ) : (
          <div key={it.label}>{body}</div>
        );
      })}
    </dl>
  );
}

/** The subjects marked as being taken this term, each opening its page. */
function NowStudying({ user }: { user: CurrentUserDto }) {
  const { data } = usePlanner(user.majorId ?? undefined);
  const list = data?.summary.inProgress ?? [];
  if (!list.length) return null;
  return (
    <div className="pf-now">
      <span>Đang học {termLabel(termAt())}</span>
      <div>
        {list.map((s) => {
          const t = subjectTone(s.code);
          return (
            <Link key={s.subjectId} to={`/app/subjects/${s.code}`} className="subj-chip" title={s.nameVi ?? s.name} style={{ ['--tc' as string]: t.c, ['--tt' as string]: t.t }}>
              {s.code}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/* ── The badge ─────────────────────────────────────────────────── */

/** Bars for the strip under the student number: the same code always draws the same bars. */
function Barcode({ code }: { code: string }) {
  const bars: Array<[number, number]> = [];
  let x = 0;
  const seq = `*${code}*`;
  for (let i = 0; i < seq.length; i++) {
    const c = seq.charCodeAt(i);
    for (let k = 0; k < 5; k++) {
      const w = ((c >> k) & 1) + 1 + (k === 2 ? 1 : 0);
      if (k % 2 === 0) bars.push([x, w]);
      x += w + 1;
    }
    x += 2;
  }
  return (
    <svg className="pfb-bars" viewBox={`0 0 ${x} 30`} preserveAspectRatio="none" aria-hidden>
      {bars.map(([bx, w], i) => (
        <rect key={i} x={bx} width={w} height="30" />
      ))}
    </svg>
  );
}

function CopyCode({ code }: { code: string }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Không sao chép được', 'Hãy chép mã số bằng tay.');
    }
  };
  return (
    <button type="button" className="pfb-copy" onClick={() => void copy()} aria-label={copied ? 'Đã chép mã số sinh viên' : 'Sao chép mã số sinh viên'} title={copied ? 'Đã chép' : 'Sao chép'}>
      {copied ? <Check className="ic ic-sm" /> : <Copy className="ic ic-sm" />}
    </button>
  );
}

function StudentBadge({ user, onEdit }: { user: CurrentUserDto; onEdit: (field?: string) => void }) {
  const uni = user.university ?? null;
  const logo = useSchoolOverview(uni?.id).data?.university.logoUrl ?? null;
  const [logoOk, setLogoOk] = useState(true);
  useEffect(() => setLogoOk(true), [logo]);
  const info = parseStudentId(user.studentCode, uni?.code);
  const card = useRef<HTMLDivElement>(null);

  // The card leans toward a mouse pointer; touch and reduced motion leave it still.
  const still = useRef(false);
  useEffect(() => {
    const m = window.matchMedia('(prefers-reduced-motion: reduce)');
    still.current = m.matches;
  }, []);
  const lean = (e: PointerEvent<HTMLDivElement>) => {
    const el = card.current;
    if (!el || still.current || e.pointerType !== 'mouse') return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--ry', `${((x - 0.5) * 16).toFixed(2)}deg`);
    el.style.setProperty('--rx', `${((0.5 - y) * 12).toFixed(2)}deg`);
    el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
    el.classList.add('is-lean');
  };
  const rest = () => {
    const el = card.current;
    if (!el) return;
    el.classList.remove('is-lean');
    el.style.removeProperty('--rx');
    el.style.removeProperty('--ry');
  };

  const fill = (field: string, text: string) => (
    <button type="button" className="pfb-fill" onClick={() => onEdit(field)}>
      {text}
    </button>
  );
  const cohort = info?.cohort != null ? `K${info.cohort}` : info?.entryYear ? String(info.entryYear) : null;

  return (
    <div className="pfb" style={{ '--uc': uni?.color ?? 'var(--brand)' } as CSSProperties}>
      <div className="pfb-swing">
        <svg className="pfb-strap" viewBox="0 0 120 84" aria-hidden>
          <defs>
            <path id="pfb-l" d="M18 -4 L54 76" />
            <path id="pfb-r" d="M102 -4 L66 76" />
          </defs>
          <path d="M18 -4 L54 76" className="pfb-band" />
          <path d="M102 -4 L66 76" className="pfb-band" />
          <text className="pfb-band-t">
            <textPath href="#pfb-l" startOffset="8">KANED · KANED · KANED</textPath>
          </text>
          <text className="pfb-band-t">
            <textPath href="#pfb-r" startOffset="8">KANED · KANED · KANED</textPath>
          </text>
          <rect x="49" y="66" width="22" height="16" rx="4" className="pfb-clasp" />
          <rect x="55" y="70" width="10" height="8" rx="2" className="pfb-clasp-in" />
        </svg>
        <div className="pfb-card" ref={card} onPointerMove={lean} onPointerLeave={rest} role="group" aria-label="Thẻ sinh viên">
          <header className="pfb-top">
            <span className="pfb-slot" aria-hidden />
            {uni ? (
              logo && logoOk ? (
                <img className="pfb-logo" src={logo} alt={`Logo ${uni.code}`} onError={() => setLogoOk(false)} />
              ) : (
                <Monogram code={uni.code} color={uni.color} />
              )
            ) : null}
            <div className="pfb-school">
              <b>{uni ? uni.nameVi || uni.name : 'Chưa chọn trường'}</b>
              <span>Thẻ sinh viên</span>
            </div>
          </header>
          <div className="pfb-body">
            <div className="pfb-photo">
              <Avatar name={user.name} src={user.avatarUrl} size="xl" />
            </div>
            <dl>
              <div className="pfb-fullname">
                <dt className="sr-only">Họ và tên</dt>
                <dd>{user.name}</dd>
              </div>
              <div>
                <dt>Ngành</dt>
                <dd>{user.major?.name ?? fill(uni ? 'pf-major' : 'pf-uni', uni ? 'Chọn ngành' : 'Chọn trường')}</dd>
              </div>
              <div className="pfb-pair">
                <div>
                  <dt>Khoá</dt>
                  <dd>{cohort ?? '—'}</dd>
                </div>
                <div>
                  <dt>Năm học</dt>
                  <dd>{user.year ? `Năm ${user.year}` : fill('pf-year', 'Chọn')}</dd>
                </div>
              </div>
            </dl>
          </div>
          <footer className="pfb-foot">
            {user.studentCode ? (
              <>
                <div className="pfb-sid">
                  <span>Mã số sinh viên</span>
                  <b>
                    {user.studentCode}
                    <CopyCode code={user.studentCode} />
                  </b>
                </div>
                <Barcode code={user.studentCode} />
              </>
            ) : (
              <button type="button" className="pfb-add" onClick={() => onEdit('pf-sid')}>
                <Plus className="ic ic-sm" aria-hidden />
                Thêm mã số sinh viên
              </button>
            )}
          </footer>
          <i className={cn('pfb-shine')} aria-hidden />
        </div>
      </div>
    </div>
  );
}
