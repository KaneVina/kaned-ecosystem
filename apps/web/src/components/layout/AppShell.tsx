import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/providers/AuthProvider';
import { useStudySettingsSync } from '@/features/decks/settingsSync';
import { SelectionTranslate } from '@/components/ui/SelectionTranslate';
import { useActivityTracker } from '@/lib/activity';
import { STAFF_ROLES } from '@kaned/shared';
import { useToast } from '@/providers/ToastProvider';
import { SiteFooter } from './SiteFooter';
import { Wordmark } from '@/components/ui/Wordmark';
import { StarDefs } from '@/components/ui/Stars';
import { SearchPalette } from './SearchPalette';
import { cn } from '@/lib/cn';
import { useTabBadge } from '@/features/notices/useTabBadge';
import { useRevealNav } from '@/lib/useRevealNav';
import { useGlobalCertificates } from '@/features/certificates/api';
import { CompletionCelebration } from '@/features/certificates/CompletionCelebration';
import type { CertificateDto, CertificateKind } from '@kaned/shared';

export { MENU_TOOLS, TOOLS, TOOL_GROUPS, type Tool, type ToolGroup } from './tools';
import { OfflineBar, OfflineGate } from '@/features/offline/OfflineGate';
import { useOffline } from '@/features/offline/offline';
import { countShelf } from '@/features/convert/shelf';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { ShellContext, useMobileShell, useShellThemeColor, useTuckingNav, type ShellApi } from '@/lib/mobileShell';
import { PillHeader, type PillPanel } from './pill/PillHeader';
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
  const [scrolled, setScrolled] = useState(false);
  // Computers and tablets: what the header is open on. Phones: the search as its own dialog.
  const [panel, setPanel] = useState<PillPanel | null>(null);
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
  useEffect(() => {
    setSheet(null);
    setPanel(null);
  }, [location.pathname, location.search]);
  const openPalette = (q = '') => {
    if (!mobile) return setPanel('search');
    setPaletteQuery(q);
    setPalette(true);
  };
  const search = useRef(openPalette);
  search.current = openPalette;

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
        search.current();
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        search.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Picking another subject in the workspace changes the URL but is the same
  // page: it must not jump back to the top or replay the page animation.
  const pageKey = location.pathname.startsWith('/app/subjects') ? '/app/subjects' : location.pathname;
  useEffect(() => {
    document.getElementById('app')?.classList.remove('page-in');
    // Restart the page-in animation on every real page change.
    requestAnimationFrame(() => document.getElementById('app')?.classList.add('page-in'));
    window.scrollTo({ top: 0 });
  }, [pageKey]);

  // Copies that only this browser unlocks, and converted files, are deleted on sign-out: say so first.
  const kept = useOffline();
  const loses = kept.mode === 'device' ? kept.files.length : 0;
  const [leaving, setLeaving] = useState(false);
  const [made, setMade] = useState(0);
  const signOut = async (sure?: unknown) => {
    if (sure !== true) {
      const files = await countShelf(user?.id ?? '');
      setMade(files);
      if (loses || files) return setLeaving(true);
    }
    setLeaving(false);
    await logout();
    toast.info('Đã đăng xuất', 'Hẹn gặp lại bạn.');
    navigate('/login', { replace: true });
  };

  if (!user) return null;

  return (
    <ShellContext.Provider value={shell}>
      <a className="skip-link" href="#app">
        Bỏ qua tới nội dung
      </a>
      <StarDefs />

      {mobile ? (
        <header className={cn('nav is-shell', scrolled && 'scrolled')}>
          <div className="container nav-in">
            {/* The logo is the way home, and back to the top when already there (as in Instagram). */}
            <Link
              to="/app"
              className="nav-logo"
              aria-label="Kaned — trang chủ"
              onClick={(e) => {
                if (location.pathname !== '/app') return;
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              <Wordmark />
            </Link>
          </div>
        </header>
      ) : (
        <PillHeader panel={panel} onPanel={setPanel} onSignOut={() => void signOut()} />
      )}
      <OfflineBar />
      {won && <CompletionCelebration created={won.created} items={won.items} onClose={() => setWon(null)} />}
      {!mobile && <div className="pz-space" aria-hidden />}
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
        description={`${[loses && `${loses} mục đã lưu ngoại tuyến`, made && `${made} tệp đã đổi định dạng`].filter(Boolean).join(' và ')} trên máy này sẽ bị xoá để người dùng máy sau không mở được.${loses ? ' Đặt mật khẩu kho nếu muốn giữ lại mục ngoại tuyến.' : ''}${made ? ' Tải về những tệp bạn còn cần trước khi đăng xuất.' : ''}`}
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
