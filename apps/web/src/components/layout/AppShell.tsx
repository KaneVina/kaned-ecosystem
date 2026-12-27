import { Suspense, lazy, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useScrollLock } from '@/lib/scrollLock';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bookmark,
  Calculator,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CloudUpload,
  Compass,
  House,
  LayoutGrid,
  LogOut,
  Menu as MenuIcon,
  Search,
  ShieldCheck,
  Smartphone,
  User,
  X,
  ArrowRight,
  ArrowUpRight,
  HardDriveDownload,
} from 'lucide-react';
import { useAuth } from '@/providers/AuthProvider';
import { useStudySettingsSync } from '@/features/decks/settingsSync';
import { SelectionTranslate } from '@/components/ui/SelectionTranslate';
import { useActivityTracker } from '@/lib/activity';
import { ROLE_LABELS, STAFF_ROLES, maskEmail } from '@kaned/shared';
import { useToast } from '@/providers/ToastProvider';
import { SiteFooter } from './SiteFooter';
import { Wordmark } from '@/components/ui/Wordmark';
import { Avatar } from '@/components/ui/Avatar';
import { Dropdown, MenuButton, MenuLink, MenuSeparator } from '@/components/ui/Dropdown';
import { StarDefs } from '@/components/ui/Stars';
import { SearchPalette } from './SearchPalette';
import { NotificationBell } from './NotificationBell';
import { useSavedDocuments } from '@/features/library/queries';
import { cn } from '@/lib/cn';
import { useTabBadge } from '@/features/notices/useTabBadge';
import { useRevealNav } from '@/lib/useRevealNav';
import { useGlobalCertificates } from '@/features/certificates/api';
import { CompletionCelebration } from '@/features/certificates/CompletionCelebration';
import type { CertificateDto, CertificateKind } from '@kaned/shared';
import { ToolArt } from '@/components/illustrations/ToolArt';
import { MENU_TOOLS, TOOLS, TOOL_GROUPS, ToolPill, type Tool } from './tools';

export { MENU_TOOLS, TOOLS, TOOL_GROUPS, type Tool, type ToolGroup } from './tools';
import { OfflineBar, OfflineGate } from '@/features/offline/OfflineGate';
import { useOffline } from '@/features/offline/offline';
import { isInstalled } from '@/lib/pwa';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { ShellContext, useMobileShell, useShellThemeColor, useTuckingNav, type ShellApi } from '@/lib/mobileShell';
import { TabBar } from './TabBar';
import { ToolsSheet } from './ToolsSheet';
import { AccountSheet } from './AccountSheet';

const Assistant = lazy(() => import('@/features/assistant/Assistant'));

/** Kai loads once the page has settled, so it never slows the first paint. */
function DeferredAssistant() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(() => setReady(true), { timeout: 1500 });
    else setTimeout(() => setReady(true), 800);
  }, []);
  return ready ? (
    <Suspense fallback={null}>
      <Assistant />
    </Suspense>
  ) : null;
}

const LINKS = [
  { to: '/app', label: 'Tổng quan', end: true },
  { to: '/app/library', label: 'Thư viện' },
  { to: '/app/subjects', label: 'Môn học' },
  { to: '/app/timetable', label: 'Thời khoá biểu' },
];

/** A tool's row in the "Công cụ" menu: thumbnail, name with its pill, a two-line description. */
function ToolRow({ tool, i, current }: { tool: Tool; i: number; current: boolean }) {
  const body = (
    <>
      <span className="tm-thumb">
        <ToolArt name={tool.art} className="tool-thumb" />
      </span>
      <span className="tm-text">
        <b className="tm-name">
          <span className="tool-label">{tool.label}</span>
          <ToolPill tool={tool} />
        </b>
        <small>{tool.description}</small>
      </span>
    </>
  );
  return tool.to ? (
    <Link role="menuitem" to={tool.to} className={cn('tool-item tm-item', current && 'is-current')} aria-current={current ? 'page' : undefined} style={{ '--i': i } as CSSProperties}>
      {body}
      <ArrowUpRight className="ic ic-sm tm-go" aria-hidden />
    </Link>
  ) : (
    <div className="tool-item tm-item is-soon" aria-disabled="true" style={{ '--i': i } as CSSProperties}>
      {body}
    </div>
  );
}

/**
 * The "Công cụ" mega menu: the featured tools on the left (Luyện đề, Cầu nguyện), the rest in their groups on
 * the right, two per row; one column with the featured tool on top on narrow screens.
 */
function ToolsMenu() {
  const { pathname } = useLocation();
  const tools = MENU_TOOLS();
  const featured = tools.filter((t) => t.to && t.featured);
  const isHere = (t: Tool) => Boolean(t.to && (pathname === t.to || pathname.startsWith(`${t.to}/`)));
  let n = 0;
  return (
    <Dropdown
      align="left"
      hover
      className="menu-tools tm"
      centered
      trigger={(props) => (
        <button type="button" className="nav-apps" {...props}>
          <LayoutGrid className="ic ic-sm" />
          <span>Công cụ</span>
          <ChevronDown className="ic ic-xs nav-apps-chev" />
        </button>
      )}
    >
      <div className="tm-wrap">
        {featured.length > 0 && (
          <aside className="tm-side" aria-label="Nổi bật">
            <p className="tm-eyebrow">Nổi bật</p>
            {featured.map((f, k) => (
              <Link key={f.label} role="menuitem" to={f.to!} className={cn('tm-feat', isHere(f) && 'is-current')} style={{ '--i': k } as CSSProperties}>
                <span className="tm-feat-art">
                  <ToolArt name={f.art} className="tool-thumb" />
                </span>
                {f.tag && <span className={cn('tm-feat-tag', f.tag.tone !== 'amber' && 'is-new')}>{f.tag.text}</span>}
                <b className="tm-feat-name">{f.label}</b>
                <small className="tm-feat-desc">{f.description}</small>
                <span className="tm-feat-cta">
                  Mở {f.label.toLowerCase()}
                  <ArrowRight className="ic ic-xs" aria-hidden />
                </span>
              </Link>
            ))}
            <p className="tm-hint">
              <kbd>/</kbd>
              <span>Tìm nhanh tài liệu, môn học và công cụ</span>
            </p>
          </aside>
        )}
        <div className="tm-main">
          {TOOL_GROUPS.map((g) => {
            const list = tools.filter((t) => t.group === g.id && !featured.includes(t));
            return list.length ? (
              <div key={g.id} className="tm-group" role="group" aria-label={g.label}>
                <p className="tm-label">
                  <span>{g.label}</span>
                  <i aria-hidden />
                  <em aria-hidden>{list.length}</em>
                </p>
                <div className="tm-grid">
                  {list.map((tool) => (
                    <ToolRow key={tool.label} tool={tool} i={n++} current={isHere(tool)} />
                  ))}
                </div>
              </div>
            ) : null;
          })}
        </div>
      </div>
    </Dropdown>
  );
}

export function AppShell() {
  const { user, logout } = useAuth();
  // Study settings follow the account (local first; this only reconciles in the background).
  useStudySettingsSync(Boolean(user));
  useActivityTracker();
  useTabBadge();
  useRevealNav();
  const [won, setWon] = useState<{ created: CertificateKind[]; items: CertificateDto[] } | null>(null);
  useGlobalCertificates(setWon);
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: saved } = useSavedDocuments();
  const [scrolled, setScrolled] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  // Phones: an Instagram-like shell, a logo-only header that tucks away and a tab bar with two sheets.
  const mobile = useMobileShell();
  useTuckingNav(mobile);
  useShellThemeColor(mobile);
  const [sheet, setSheet] = useState<'tools' | 'account' | null>(null);
  const shell = useMemo<ShellApi>(() => ({ openAccount: () => setSheet('account'), openTools: () => setSheet('tools') }), []);
  useEffect(() => {
    if (!mobile) setSheet(null);
  }, [mobile]);
  useEffect(() => setSheet(null), [location.pathname, location.search]);
  const openPalette = (q = '') => {
    setPaletteQuery(q);
    setPalette(true);
  };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // "/" opens search from anywhere that is not a text field, as in the prototype.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.closest('input, textarea, select, [contenteditable=true]');
      if (e.key === '/' && !typing) {
        e.preventDefault();
        setPaletteQuery('');
        setPalette(true);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteQuery('');
        setPalette(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Picking another subject in the workspace changes the URL but is the same
  // page: it must not jump back to the top or replay the page animation.
  const pageKey = location.pathname.startsWith('/app/subjects') ? '/app/subjects' : location.pathname;
  useEffect(() => {
    setDrawer(false);
    document.getElementById('app')?.classList.remove('page-in');
    // Restart the page-in animation on every real page change.
    requestAnimationFrame(() => document.getElementById('app')?.classList.add('page-in'));
    window.scrollTo({ top: 0 });
  }, [pageKey]);

  useScrollLock(drawer);

  // Copies that only this browser unlocks are deleted on sign-out: say so first.
  const kept = useOffline();
  const loses = kept.mode === 'device' ? kept.files.length : 0;
  const [leaving, setLeaving] = useState(false);
  const signOut = async (sure?: unknown) => {
    if (loses && sure !== true) return setLeaving(true);
    setLeaving(false);
    await logout();
    toast.info('Đã đăng xuất', 'Hẹn gặp lại bạn.');
    navigate('/login', { replace: true });
  };

  if (!user) return null;
  const subtitle = [user.major?.name, user.year ? `Năm ${user.year}` : null].filter(Boolean).join(', ');

  return (
    <ShellContext.Provider value={shell}>
      <a className="skip-link" href="#app">
        Bỏ qua tới nội dung
      </a>
      <StarDefs />

      <header className={cn('nav is-shell', scrolled && 'scrolled')}>
        <div className="container nav-in">
          {/* Phones: the logo is the way home, and back to the top when already there (as in Instagram). */}
          <Link
            to={mobile ? '/app' : '/'}
            className="nav-logo"
            aria-label="Kaned — trang chủ"
            onClick={(e) => {
              if (!mobile || location.pathname !== '/app') return;
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            <Wordmark />
          </Link>

          <nav className="nav-links" aria-label="Chính">
            {LINKS.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => (isActive ? 'active' : undefined)}>
                {l.label}
              </NavLink>
            ))}
          </nav>

          <ToolsMenu />

          <button type="button" className="nav-search" onClick={() => openPalette()} aria-label="Tìm trong Kaned">
            <Search className="ic ic-sm" />
            <span>Tìm tài liệu, môn học…</span>
            <kbd aria-hidden>/</kbd>
          </button>

          <div className="nav-actions">
            <Link className="btn btn-primary btn-sm nav-upload" to="/app/upload" aria-label="Tải lên tài liệu">
              <CloudUpload className="ic ic-sm" aria-hidden />
              <span className="nav-upload-label">Tải lên</span>
            </Link>
            <NotificationBell />
            <Dropdown
              className="menu-user"
              hover
              trigger={(props) => (
                <button type="button" className="avatar-btn" aria-label="Tài khoản" {...props}>
                  <Avatar name={user.name} src={user.avatarUrl} size="sm" />
                </button>
              )}
            >
              <div className="menu-me">
                <Avatar name={user.name} src={user.avatarUrl} size="lg" />
                <div className="menu-me-text">
                  <span className="menu-me-name">
                    <b title={user.name}>{user.name}</b>
                    <span className={cn('role-pill', `role-${user.role.toLowerCase()}`)} title={ROLE_LABELS[user.role].vi}>
                      {ROLE_LABELS[user.role].short}
                    </span>
                  </span>
                  <span className="menu-me-email" title={maskEmail(user.email)}>
                    {maskEmail(user.email)}
                  </span>
                  <span className="menu-me-school" title={user.university?.name ?? undefined}>
                    {user.university?.name ?? 'Chưa chọn trường'}
                  </span>
                </div>
              </div>
              <MenuLink to="/app/profile" icon={<User className="ic ic-sm" />}>
                Hồ sơ của bạn
              </MenuLink>
              <MenuLink to="/app/saved" icon={<Bookmark className="ic ic-sm" />} count={saved?.length ?? 0}>
                Tài liệu đã lưu
              </MenuLink>
              <MenuLink to="/app/offline" icon={<HardDriveDownload className="ic ic-sm" />} count={kept.files.length}>
                Học ngoại tuyến
              </MenuLink>
              {!isInstalled() && (
                <MenuLink to="/install" icon={<Smartphone className="ic ic-sm" />}>
                  Cài lên điện thoại
                </MenuLink>
              )}
              <MenuLink to="/app/tools/gpa" icon={<Calculator className="ic ic-sm" />}>
                Bảng điểm của bạn
              </MenuLink>
              {STAFF_ROLES.includes(user.role) && (
                <>
                  <MenuSeparator />
                  <MenuLink to="/admin" icon={<ShieldCheck className="ic ic-sm" />}>
                    Trang quản trị
                  </MenuLink>
                </>
              )}
              <MenuSeparator />
              <MenuButton onClick={signOut} icon={<LogOut className="ic ic-sm" />}>
                Đăng xuất
              </MenuButton>
            </Dropdown>
          </div>

          <button
            type="button"
            className="icon-btn nav-burger"
            aria-label="Mở menu"
            aria-expanded={drawer}
            onClick={() => setDrawer(true)}
          >
            <MenuIcon className="ic" />
          </button>
        </div>
      </header>
      <OfflineBar />

      {/* Mobile drawer */}
      <div className={cn('drawer-wrap', drawer && 'open')} hidden={!drawer}>
        <div className="drawer-backdrop" onClick={() => setDrawer(false)} />
        <aside className="drawer" aria-label="Menu">
          <div className="drawer-head">
            <Link to="/" aria-label="Kaned — trang chủ">
              <Wordmark />
            </Link>
            <button type="button" className="icon-btn" aria-label="Đóng menu" onClick={() => setDrawer(false)}>
              <X className="ic" />
            </button>
          </div>
          <button
            type="button"
            className="drawer-search"
            onClick={() => {
              setDrawer(false);
              openPalette();
            }}
          >
            <Search className="ic ic-sm" />
            Tìm tài liệu, môn học…
          </button>
          <nav className="drawer-nav" aria-label="Di động">
            <NavLink to="/app" end>
              <House className="ic" />
              Tổng quan
            </NavLink>
            <NavLink to="/app/library">
              <Compass className="ic" />
              Thư viện học liệu
            </NavLink>
            <NavLink to="/app/offline">
              <HardDriveDownload className="ic" />
              Học ngoại tuyến
            </NavLink>
            {!isInstalled() && (
              <NavLink to="/install">
                <Smartphone className="ic" />
                Cài lên điện thoại
              </NavLink>
            )}
            <NavLink to="/app/timetable">
              <CalendarDays className="ic" />
              Thời khoá biểu
            </NavLink>
            <p className="drawer-label">Công cụ</p>
            {TOOLS.filter((t) => t.to !== '/app/timetable').map((tool) =>
              tool.to ? (
                <NavLink key={tool.label} to={tool.to}>
                  <tool.icon className="ic" />
                  <span className="drawer-tool-label">{tool.label}</span>
                  <ToolPill tool={tool} />
                </NavLink>
              ) : (
                <span key={tool.label} className="drawer-soon" aria-disabled="true">
                  <tool.icon className="ic" />
                  <span className="drawer-tool-label">{tool.label}</span>
                  <ToolPill tool={tool} />
                </span>
              ),
            )}
            {STAFF_ROLES.includes(user.role) && <p className="drawer-label">Tài khoản</p>}
            {STAFF_ROLES.includes(user.role) && (
              <NavLink to="/admin">
                <ShieldCheck className="ic" />
                Trang quản trị
              </NavLink>
            )}
          </nav>
          <Link className="btn btn-primary btn-block" to="/app/upload">
            <CloudUpload className="ic ic-sm" />
            Tải lên tài liệu
          </Link>
          <Link className="drawer-me" to="/app/profile">
            <Avatar name={user.name} src={user.avatarUrl} size="md" />
            <div>
              <b>{user.name}</b>
              <span>{subtitle || user.email}</span>
            </div>
            <ChevronRight className="ic ic-sm" />
          </Link>
          <button type="button" className="drawer-out" onClick={signOut}>
            <LogOut className="ic ic-sm" />
            Đăng xuất
          </button>
        </aside>
      </div>

      {won && <CompletionCelebration created={won.created} items={won.items} onClose={() => setWon(null)} />}
      <main id="app" tabIndex={-1} className="page-in">
        <OfflineGate>
          <Outlet />
        </OfflineGate>
      </main>
      <Modal
        open={leaving}
        onClose={() => setLeaving(false)}
        size="sm"
        title="Đăng xuất?"
        description={`${loses} mục đã lưu ngoại tuyến trên máy này sẽ bị xoá để người dùng máy sau không mở được. Đặt mật khẩu kho nếu muốn giữ lại.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setLeaving(false)}>
              Ở lại
            </Button>
            <Button variant="danger" onClick={() => void signOut(true)}>
              Đăng xuất và xoá
            </Button>
          </>
        }
      />
      <SelectionTranslate />
      <DeferredAssistant />

      <div className="shell-foot">
      <SiteFooter
        columns={[
          {
            title: 'Thư viện',
            links: [
              { label: 'Tất cả tài liệu', to: '/app/library' },
              { label: 'Đề thi các năm', to: '/app/library?type=EXAM' },
              { label: 'Ghi chép bài giảng', to: '/app/library?type=NOTES' },
              { label: 'Slide', to: '/app/library?type=SLIDES' },
              { label: 'Giáo trình', to: '/app/library?type=TEXTBOOK' },
            ],
          },
          {
            title: 'Học tập',
            links: [
              { label: 'Môn học & điều kiện', to: '/app/subjects' },
              { label: 'Tính GPA', to: '/app/tools/gpa' },
              { label: 'Đã lưu', to: '/app/saved' },
              { label: 'Học ngoại tuyến', to: '/app/offline' },
              { label: 'Chia sẻ tài liệu', to: '/app/upload' },
            ],
          },
          {
            title: 'Tài khoản',
            links: [
              { label: 'Hồ sơ', to: '/app/profile' },
                            ...(user && STAFF_ROLES.includes(user.role) ? [{ label: 'Trang quản trị', to: '/admin' }] : []),
              { label: 'Đăng xuất', onClick: signOut },
            ],
          },
        ]}
      />
      </div>

      {/* Phones: the tab bar and its two sheets (hidden by CSS elsewhere). */}
      <div className="tabbar-space" aria-hidden />
      <TabBar
        toolsOpen={sheet === 'tools'}
        accountOpen={sheet === 'account'}
        onTools={() => setSheet((v) => (v === 'tools' ? null : 'tools'))}
        onAccount={() => setSheet('account')}
        onLeave={() => setSheet(null)}
      />
      {mobile && (
        <>
          <ToolsSheet
            open={sheet === 'tools'}
            onClose={() => setSheet(null)}
            onSearch={(q) => {
              setSheet(null);
              openPalette(q);
            }}
          />
          <AccountSheet open={sheet === 'account'} onClose={() => setSheet(null)} onSignOut={() => void signOut()} />
        </>
      )}

      <SearchPalette open={palette} onClose={() => setPalette(false)} initialQuery={paletteQuery} />
    </ShellContext.Provider>
  );
}
