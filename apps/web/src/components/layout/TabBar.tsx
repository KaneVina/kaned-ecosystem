import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/providers/AuthProvider';
import { Avatar } from '@/components/ui/Avatar';
import { buzz } from '@/lib/haptics';
import { cn } from '@/lib/cn';
import { TOOLS } from './tools';
import { useNotifications } from './NotificationBell';

export type TabId = 'home' | 'library' | 'subjects' | 'tools' | 'account';
const ORDER: TabId[] = ['home', 'library', 'subjects', 'tools', 'account'];

const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);
const ACCOUNT_PAGES = ['/app/profile', '/app/saved', '/app/settings', '/app/offline'];

/** Which tab a page belongs to; null for pages outside all five (404 and the like). */
export function tabForPath(pathname: string): TabId | null {
  if (pathname === '/app' || pathname === '/app/') return 'home';
  if (under(pathname, '/app/library') || under(pathname, '/app/upload')) return 'library';
  if (under(pathname, '/app/subjects')) return 'subjects';
  if (ACCOUNT_PAGES.some((p) => under(pathname, p))) return 'account';
  if (TOOLS.some((t) => t.to && t.to !== '/app/subjects' && under(pathname, t.to))) return 'tools';
  return null;
}

/* ── Glyphs: one drawing per tab, outlined at rest and filled when it is the open tab ── */

function Glyph({ name, on }: { name: Exclude<TabId, 'account'>; on: boolean }) {
  const fill = on ? 'currentColor' : 'none';
  let art: ReactNode;
  switch (name) {
    case 'home':
      // The door is part of the outline, so the filled house keeps it as a notch.
      art = <path d="M3.75 10.4 12 3.75l8.25 6.65v8.7a1.4 1.4 0 0 1-1.4 1.4h-4.1v-5a2.75 2.75 0 0 0-5.5 0v5h-4.1a1.4 1.4 0 0 1-1.4-1.4z" fill={fill} />;
      break;
    case 'library':
      art = (
        <>
          <path d="M4.75 19V5.25A2.25 2.25 0 0 1 7 3h12.25v13.75H7A2.25 2.25 0 0 0 4.75 19z" fill={fill} />
          <path d="M4.75 19A2.25 2.25 0 0 0 7 21.25h12.25v-4.5" />
          {!on && <path d="M8.75 7.4h6.5" />}
        </>
      );
      break;
    case 'subjects':
      art = on ? (
        <>
          <path d="M12 4.25 2.75 8.9 12 13.55l9.25-4.65z" fill="currentColor" />
          <path d="M5.6 12.2 12 15.45l6.4-3.25v3.55c0 2-2.95 3.9-6.4 3.9s-6.4-1.9-6.4-3.9z" fill="currentColor" stroke="none" />
          <path d="M21.25 8.9V14" />
        </>
      ) : (
        <>
          <path d="M12 4.25 2.75 8.9 12 13.55l9.25-4.65z" />
          <path d="M6.5 11.15v4.6c0 1.55 2.45 3 5.5 3s5.5-1.45 5.5-3v-4.6" />
          <path d="M21.25 8.9V14" />
        </>
      );
      break;
    case 'tools':
      art = (
        <>
          <rect x="3.75" y="3.75" width="7" height="7" rx="2.1" fill={fill} />
          <rect x="13.25" y="3.75" width="7" height="7" rx="2.1" fill={fill} />
          <rect x="3.75" y="13.25" width="7" height="7" rx="2.1" fill={fill} />
          <rect x="13.25" y="13.25" width="7" height="7" rx="2.1" fill={fill} />
        </>
      );
      break;
  }
  return (
    <svg className="tab-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={on ? 1.6 : 1.85} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {art}
    </svg>
  );
}

const LABEL: Record<TabId, string> = {
  home: 'Trang chủ',
  library: 'Thư viện',
  subjects: 'Môn học',
  tools: 'Công cụ',
  account: 'Tài khoản',
};
const LINK: Record<Exclude<TabId, 'tools'>, string> = { home: '/app', library: '/app/library', subjects: '/app/subjects', account: '/app/profile' };

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/**
 * The phone tab bar: a floating, frosted capsule with Trang chủ, Thư viện, Môn học, Công cụ and Tài khoản.
 * A pill slides under the open tab and its icon fills. Tapping the open tab again glides back to the top
 * of the page. Công cụ opens the tools sheet; holding Tài khoản opens the account sheet, and its avatar
 * carries a dot while there are unread notifications.
 */
export function TabBar({ toolsOpen, accountOpen, onTools, onAccount, onLeave }: { toolsOpen: boolean; accountOpen: boolean; onTools: () => void; onAccount: () => void; onLeave: () => void }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const { unread } = useNotifications();
  const route = tabForPath(pathname);
  const sheetOpen = toolsOpen || accountOpen;
  const active = toolsOpen ? 'tools' : accountOpen ? 'account' : route;
  const index = active ? ORDER.indexOf(active) : -1;

  // The pill only slides once the bar is on screen, not from the first tab on load.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const r = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(r);
  }, []);

  // Holding the account tab opens the account sheet, as in Instagram.
  const hold = useRef<number>();
  const held = useRef(false);
  const startHold = () => {
    held.current = false;
    window.clearTimeout(hold.current);
    hold.current = window.setTimeout(() => {
      held.current = true;
      buzz('ok');
      onAccount();
    }, 460);
  };
  const stopHold = () => window.clearTimeout(hold.current);
  useEffect(() => () => window.clearTimeout(hold.current), []);

  const go = (id: Exclude<TabId, 'tools'>) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (id === 'account' && held.current) {
      held.current = false;
      e.preventDefault();
      return;
    }
    buzz('tap');
    if (sheetOpen) onLeave();
    if (id !== route) return;
    // The open tab: no new page, back to the top instead.
    e.preventDefault();
    if (!sheetOpen) window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
  };

  if (!user) return null;
  return (
    <nav className="tabbar" aria-label="Điều hướng chính" onContextMenu={(e) => e.preventDefault()}>
      <div className="tabbar-in">
        <span className={cn('tabbar-pill', ready && 'is-ready', index < 0 && 'is-off')} style={{ '--i': Math.max(0, index) } as CSSProperties} aria-hidden />
        {ORDER.map((id) => {
          const on = active === id;
          if (id === 'tools') {
            return (
              <button
                key={id}
                type="button"
                data-tab={id}
                className={cn('tab', on && 'is-on')}
                aria-label={LABEL[id]}
                aria-haspopup="dialog"
                aria-expanded={toolsOpen}
                onClick={() => {
                  buzz('tap');
                  if (accountOpen) onLeave();
                  onTools();
                }}
              >
                <Glyph name={id} on={on} />
              </button>
            );
          }
          const label = id === 'account' && unread ? `${LABEL[id]}, ${unread} thông báo chưa đọc` : LABEL[id];
          return (
            <Link
              key={id}
              to={LINK[id]}
              data-tab={id}
              className={cn('tab', on && 'is-on')}
              aria-label={label}
              aria-current={route === id ? 'page' : undefined}
              onClick={go(id)}
              draggable={false}
              {...(id === 'account' ? { onPointerDown: startHold, onPointerUp: stopHold, onPointerLeave: stopHold, onPointerCancel: stopHold } : {})}
            >
              {id === 'account' ? (
                <span className="tab-av">
                  <Avatar name={user.name} src={user.avatarUrl} size="sm" />
                  {unread > 0 && <i className="tab-dot" aria-hidden />}
                </span>
              ) : (
                <Glyph name={id} on={on} />
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
