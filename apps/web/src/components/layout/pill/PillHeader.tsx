import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Bell, Bookmark, Calculator, CalendarDays, ChevronDown, CloudUpload, Compass, GraduationCap, HardDriveDownload, House, LogOut, Moon, Search, ShieldCheck, Smartphone, Sun, User, X } from 'lucide-react';
import { ROLE_LABELS, STAFF_ROLES, addDays, maskEmail, weekStart, type UserNotificationDto } from '@kaned/shared';
import { cn } from '@/lib/cn';
import { isInstalled } from '@/lib/pwa';
import { useAuth } from '@/providers/AuthProvider';
import { useOffline } from '@/features/offline/offline';
import { useSavedDocuments } from '@/features/library/queries';
import { useMyClasses, useTimetableRange } from '@/features/timetable/api';
import { useTasksRange } from '@/features/timetable/tasks/api';
import { toItems, useNow } from '@/features/timetable/model';
import { Avatar } from '@/components/ui/Avatar';
import { MenuButton, MenuLink, MenuSeparator } from '@/components/ui/Dropdown';
import { Wordmark } from '@/components/ui/Wordmark';
import { NotificationList, useNotifications } from '../NotificationBell';
import { SearchBox } from '../SearchPalette';
import { QUOTES, nextQuote } from '../quotes';
import { MENU_TOOLS, ToolPill } from '../tools';
import { nextUp } from './nextUp';
import { useBarTheme } from './barTheme';
import { useLive } from './live';
import { useFolded } from './useFolded';
import './pill.css';

const NAV = [
  { to: '/app', label: 'Tổng quan', end: true, icon: House },
  { to: '/app/library', label: 'Thư viện', icon: Compass },
  { to: '/app/subjects', label: 'Môn học', icon: GraduationCap },
  { to: '/app/timetable', label: 'Thời khoá biểu', icon: CalendarDays },
];

export type PillPanel = 'menu' | 'search' | 'bell' | 'me';
const PANELS: PillPanel[] = ['menu', 'search', 'bell', 'me'];
const PANEL_NAME: Record<PillPanel, string> = { menu: 'Công cụ và các trang', search: 'Tìm trong Kaned', bell: 'Thông báo', me: 'Tài khoản' };
/** How long what is leaving stays drawn, so it can fade. */
const LEAVE = 240;

/** Something the header says by itself for a moment, then folds back. */
type Say = { key: string; kind: 'quote'; text: string; by: string } | { key: string; kind: 'news'; title: string; body: string | null; to: string | null };

const QUOTE_SHOWN = 'kaned.quote.shown';
const QUOTES_OFF = 'kaned.quotes.closed';
const session = {
  has: (k: string) => {
    try {
      return sessionStorage.getItem(k) === '1';
    } catch {
      return false;
    }
  },
  set: (k: string) => {
    try {
      sessionStorage.setItem(k, '1');
    } catch {
      /* private mode: for this visit only */
    }
  },
};

/** What your timetable says about now: this week's classes, exams and tasks, today first. */
function useNextUp() {
  const now = useNow();
  const from = weekStart(now.date);
  const to = addDays(from, 6);
  const range = useTimetableRange(from, to);
  const tasks = useTasksRange(from, to);
  const items = useMemo(() => (range.data ? toItems(range.data.sessions, range.data.exams, range.data.settings, tasks.data ?? []) : null), [range.data, tasks.data]);
  return { ready: Boolean(items) && !tasks.isLoading, next: useMemo(() => (items ? nextUp(items, now) : null), [items, now]) };
}

/** The ring that travels with the pill: a countdown, an upload, or a tick once something is done. */
function Ring({ value, done, badge }: { value: number; done: boolean; badge: string }) {
  return (
    <span className={cn('pz-ring', done && 'is-done')} aria-hidden>
      <svg viewBox="0 0 36 36" fill="none" strokeWidth="4">
        <circle className="pz-ring-track" cx="18" cy="18" r="15" />
        {/* A dash of no length still paints its round caps, so an empty ring has none. */}
        <circle className="pz-ring-value" cx="18" cy="18" r="15" strokeLinecap={value > 0 || done ? 'round' : 'butt'} strokeDasharray="94.3" strokeDashoffset={done ? 0 : 94.3 * (1 - Math.min(1, value))} transform="rotate(-90 18 18)" />
        <path className="pz-ring-tick" d="m12 18.5 4 4 8-8.5" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="19" strokeDashoffset={done ? 0 : 19.5} />
      </svg>
      <b>{badge}</b>
    </span>
  );
}

const row = (i: number) => ({ '--i': i }) as CSSProperties;

/**
 * The header of the signed-in site: one pill. At the top of the page it is wide and holds everything; scrolling
 * down folds it into a small one that keeps saying what is next on your timetable; opening it grows that same pill
 * into the pages and tools, the search, the notifications or the account. Uploads and new notifications change its
 * size for a moment too. Phones keep their own shell (lib/mobileShell.ts).
 *
 * Nothing is swapped along the way: the logo, the timetable line and the ring are single elements that move with the
 * pill's edges on one shared clock (--t and --e in pill.css), and everything else fades around them.
 */
export function PillHeader({ panel, onPanel, onSignOut }: { panel: PillPanel | null; onPanel: (p: PillPanel | null) => void; onSignOut: () => void }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const { ready, next } = useNextUp();
  const classes = useMyClasses();
  const news = useNotifications();
  const { data: saved } = useSavedDocuments();
  const kept = useOffline();
  const activity = useLive();
  const [theme, setTheme] = useBarTheme();
  const folded = useFolded();

  const root = useRef<HTMLElement>(null);
  const pill = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const links = useRef<HTMLElement>(null);

  // ── What it says by itself ────────────────────────────────────────────
  const [say, setSay] = useState<Say | null>(null);
  const [quote, setQuote] = useState(() => nextQuote(null));
  const [text, author] = QUOTES[quote]!;
  const busy = Boolean(panel) || Boolean(activity);
  // Read by timers: whether it may speak is decided when the moment comes, not when the timer was set.
  const quiet = useRef(busy);
  quiet.current = busy;

  useEffect(() => {
    if (!say) return;
    // Long enough to read it, whatever its length; opening the header or an upload ends it.
    const length = say.kind === 'quote' ? say.text.length : say.title.length + (say.body?.length ?? 0);
    const t = window.setTimeout(() => setSay(null), Math.min(11_000, 3200 + length * 55));
    return () => window.clearTimeout(t);
  }, [say]);
  useEffect(() => {
    if (busy) setSay(null);
  }, [busy]);

  // A day with nothing on the timetable opens with a line about learning, once per visit.
  useEffect(() => {
    if (!ready || next || session.has(QUOTE_SHOWN) || session.has(QUOTES_OFF)) return;
    const t = window.setTimeout(() => {
      if (quiet.current || document.hidden) return;
      session.set(QUOTE_SHOWN);
      setSay({ key: 'quote', kind: 'quote', text, by: author });
    }, 2600);
    return () => window.clearTimeout(t);
  }, [ready, next, text, author]);

  // A notification that comes in while you are here is said once.
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (news.isLoading || news.isError) return;
    const before = known.current;
    known.current = new Set(news.list.map((n) => n.id));
    const fresh = before && news.list.find((n: UserNotificationDto) => !n.readAt && !before.has(n.id));
    if (fresh && !quiet.current) setSay({ key: fresh.id, kind: 'news', title: fresh.title, body: fresh.body ?? null, to: fresh.link ?? null });
  }, [news.list, news.isLoading, news.isError]);

  // ── Opening and closing ───────────────────────────────────────────────
  // What was open stays drawn for a moment, fading, while the pill already moves to its next size.
  const [was, setWas] = useState(panel);
  const [leaving, setLeaving] = useState<PillPanel | null>(null);
  if (was !== panel) {
    setWas(panel);
    setLeaving(was);
  }
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => setLeaving(null), LEAVE);
    return () => window.clearTimeout(t);
  }, [leaving, panel]);

  const close = useCallback(() => onPanel(null), [onPanel]);
  const opener = useRef<HTMLElement | null>(null);
  const open = (p: PillPanel) => {
    opener.current = document.activeElement as HTMLElement | null;
    if (p === 'menu') setQuote((q) => nextQuote(q));
    onPanel(p);
  };
  useEffect(() => {
    if (!panel) return;
    const from = window.scrollY;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      close();
      // It may be in the wide row, which can only take focus once the pill is wide again.
      requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }));
    };
    const onScroll = () => Math.abs(window.scrollY - from) > 60 && close();
    // Tabbing out of it, or a click that focuses something else, closes it.
    const onFocus = (e: FocusEvent) => !root.current?.contains(e.target as Node) && close();
    document.addEventListener('keydown', onKey);
    document.addEventListener('focusin', onFocus);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('focusin', onFocus);
      window.removeEventListener('scroll', onScroll);
    };
  }, [panel, close]);

  // The pill takes the height of what it holds, also when that changes while it is open (search results).
  const body = panel ?? (say && !activity ? `say-${say.key}` : null);
  useLayoutEffect(() => {
    const el = pill.current?.querySelector<HTMLElement>('.pz-body:not(.is-leaving)');
    if (!body || !el) return;
    const fit = () => pill.current?.style.setProperty('--ph', `${el.offsetHeight}px`);
    fit();
    if (panel && panel !== 'search') el.focus({ preventScroll: true });
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [body, panel]);

  // ── The highlight under the links, and where the timetable line sits ──
  const over = useRef<HTMLElement | null>(null);
  const place = useCallback(() => {
    const box = links.current;
    const b = bar.current;
    const slot = b?.querySelector<HTMLElement>('.pz-slot');
    if (!box || !b || !slot) return;
    pill.current?.style.setProperty('--er', `${b.offsetWidth - slot.offsetLeft - slot.offsetWidth}px`);
    const el = over.current ?? box.querySelector<HTMLElement>('.active');
    box.querySelectorAll<HTMLElement>('.pz-lk').forEach((l) => l.toggleAttribute('data-lit', l === el));
    box.classList.toggle('no-hl', !el);
    if (!el) return;
    box.style.setProperty('--x', `${el.offsetLeft}px`);
    box.style.setProperty('--w', `${el.offsetWidth}px`);
  }, []);
  useLayoutEffect(place, [place, pathname]);
  useEffect(() => {
    const ro = new ResizeObserver(place);
    if (bar.current) ro.observe(bar.current);
    if (links.current) ro.observe(links.current);
    document.fonts?.ready.then(place).catch(() => undefined);
    return () => ro.disconnect();
  }, [place]);
  const onOver = (e: RPointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const l = (e.target as Element).closest<HTMLElement>('.pz-lk');
    if (l) {
      over.current = l;
      place();
    }
  };
  const onOut = () => {
    over.current = null;
    place();
  };

  if (!user) return null;

  const mode = panel ? 'open' : say && !activity ? 'say' : folded || activity ? 'live' : 'wide';
  const page = NAV.find((n) => (n.end ? pathname === n.to : pathname.startsWith(n.to))) ?? MENU_TOOLS().find((t) => t.to && pathname.startsWith(t.to));
  const noClasses = classes.data?.length === 0;
  const done = !panel && activity?.kind === 'done';
  const spoken = mode === 'say' || panel ? 'gone' : null;
  const line = (on: boolean) => cn('pz-tx', spoken ?? (on && 'on'));
  const tools = MENU_TOOLS();
  const tile = NAV.findIndex((n) => (n.end ? pathname === n.to : pathname.startsWith(n.to)));
  const swap = theme === 'dark' ? 'light' : 'dark';

  const bell = (
    <button type="button" className="pz-rd" aria-label={news.unread ? `Thông báo, ${news.unread} chưa đọc` : 'Thông báo'} onClick={() => open('bell')}>
      <Bell className="ic ic-sm" />
      {news.unread > 0 && <span className="nav-bell-n">{news.unread > 9 ? '9+' : news.unread}</span>}
    </button>
  );
  const me = (
    <button type="button" className="pz-av" aria-label="Tài khoản" onClick={() => open('me')}>
      <Avatar name={user.name} src={user.avatarUrl} size="sm" />
    </button>
  );

  const contents: Record<PillPanel, () => ReactNode> = {
    menu: () => (
      <>
        {next ? (
          <Link className="pz-ev pz-r" style={row(0)} to={next.to}>
            <b>{next.title}</b>
            <span>{next.sub}</span>
          </Link>
        ) : noClasses ? (
          <Link className="pz-ev pz-r" style={row(0)} to="/app/timetable">
            <b>Chọn lớp của bạn</b>
            <span>Header sẽ nhắc buổi học, buổi thi và hạn chót sắp tới</span>
          </Link>
        ) : (
          <p className="pz-ev is-quote pz-r" style={row(0)}>
            <q>{text}</q>
            <cite>{author}</cite>
          </p>
        )}
        <nav className="pz-tiles pz-r" style={row(1)} aria-label="Trang chính">
          {tile >= 0 && <span className="pz-hl" style={{ '--n': tile } as CSSProperties} />}
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className="pz-tile">
              <n.icon className="ic" aria-hidden />
              {n.label}
            </NavLink>
          ))}
        </nav>
        <nav className="pz-tools pz-r" style={row(2)} aria-label="Công cụ">
          {tools.map((t) =>
            t.to ? (
              <NavLink key={t.label} to={t.to} className="pz-tool" title={t.description}>
                <t.icon className="ic ic-sm" aria-hidden />
                <span>{t.short ?? t.label}</span>
                <ToolPill tool={t} />
              </NavLink>
            ) : (
              <span key={t.label} className="pz-tool is-soon" aria-disabled="true">
                <t.icon className="ic ic-sm" aria-hidden />
                <span>{t.short ?? t.label}</span>
                <ToolPill tool={t} />
              </span>
            ),
          )}
        </nav>
        <div className="pz-foot pz-r" style={row(3)}>
          <button type="button" className="pz-find" onClick={() => open('search')}>
            <Search className="ic ic-sm" aria-hidden />
            <span>Tìm tài liệu, môn học, bộ đề</span>
            <kbd aria-hidden>/</kbd>
          </button>
          <Link className="pz-up" to="/app/upload">
            <CloudUpload className="ic ic-sm" aria-hidden />
            Tải lên
          </Link>
          <button type="button" className="pz-rd" aria-label={swap === 'light' ? 'Đổi header sang nền sáng' : 'Đổi header sang nền tối'} title={swap === 'light' ? 'Nền sáng' : 'Nền tối'} onClick={() => setTheme(swap)}>
            {swap === 'light' ? <Sun className="ic ic-sm" /> : <Moon className="ic ic-sm" />}
          </button>
          {bell}
          {me}
        </div>
      </>
    ),
    search: () => (
      <div className="palette pal2 pz-pal pz-r" style={row(0)}>
        <SearchBox open onClose={close} />
      </div>
    ),
    bell: () => (
      <div className="menu-notif pz-r" style={row(0)}>
        <div className="menu-head">
          <b>Thông báo</b>
          {news.unread > 0 && (
            <button type="button" className="vt-linkbtn" onClick={() => void news.read('all')}>
              Đánh dấu đã đọc
            </button>
          )}
        </div>
        <div className="notif-list">
          <NotificationList n={news} />
        </div>
      </div>
    ),
    me: () => (
      <div className="menu open menu-user pz-me pz-r" style={row(0)}>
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
          <MenuLink to="/admin" icon={<ShieldCheck className="ic ic-sm" />}>
            Trang quản trị
          </MenuLink>
        )}
        <MenuSeparator />
        <div className="pz-theme" role="group" aria-label="Màu của header">
          <span>Màu header</span>
          {(['light', 'dark'] as const).map((t) => (
            <button key={t} type="button" aria-pressed={theme === t} onClick={() => setTheme(t)}>
              {t === 'light' ? <Sun className="ic ic-xs" aria-hidden /> : <Moon className="ic ic-xs" aria-hidden />}
              {t === 'light' ? 'Nền sáng' : 'Nền tối'}
            </button>
          ))}
        </div>
        <MenuSeparator />
        <MenuButton onClick={onSignOut} icon={<LogOut className="ic ic-sm" />}>
          Đăng xuất
        </MenuButton>
      </div>
    ),
  };

  const item = (wait: number, out: number, from: number) => ({ '--in': `${wait}s`, '--out': `${out}s`, '--d': `${from}px` }) as CSSProperties;

  return (
    <header className={cn('pz', folded && 'is-down', panel && 'is-open')} ref={root}>
      <div className={cn('pz-veil', panel && 'is-on')} onPointerDown={close} aria-hidden />
      <button type="button" className="pz-sat" data-theme={theme} data-on={mode === 'live'} aria-label="Tìm trong Kaned" onClick={() => open('search')}>
        <Search className="ic ic-sm" />
      </button>

      <div className="pz-isl" ref={pill} data-theme={theme} data-mode={mode} data-panel={panel ?? undefined}>
        {/* The timetable line when wide, the whole pill when folded. */}
        <button type="button" className="pz-core" aria-expanded={panel === 'menu'} aria-label={next ? `${next.title}. Mở bảng chọn` : 'Mở bảng chọn của Kaned'} onClick={() => open('menu')} />

        <div className="pz-bar" ref={bar}>
          <Link className="pz-m pz-logo" to="/" aria-label="Kaned — trang chủ" style={item(0.27, 0.07, 12)}>
            <Wordmark />
          </Link>
          <nav className="pz-links" aria-label="Chính" ref={links} onPointerOver={onOver} onPointerLeave={onOut}>
            <span className="pz-lit" aria-hidden />
            {NAV.map((n, i) => (
              <NavLink key={n.to} to={n.to} end={n.end} className="pz-m pz-lk" style={item([0.21, 0.17, 0.16, 0.2][i]!, 0.08, 12)}>
                {n.label}
              </NavLink>
            ))}
            <button type="button" className="pz-m pz-lk" aria-expanded={panel === 'menu'} style={item(0.24, 0.07, 12)} onClick={() => open('menu')}>
              <span className="pz-long">Công cụ</span>
              <span className="pz-short">Menu</span>
              <ChevronDown className="ic ic-xs" aria-hidden />
            </button>
          </nav>
          <span className="pz-slot" aria-hidden />
          <span className="pz-m pz-only-wide" style={item(0.25, 0.08, -8)}>
            <button type="button" className="pz-rd" aria-label="Tìm trong Kaned" onClick={() => open('search')}>
              <Search className="ic ic-sm" />
            </button>
          </span>
          <span className="pz-m" style={item(0.25, 0.08, -8)}>
            {bell}
          </span>
          <NavLink className="pz-m pz-up" to="/app/upload" aria-label="Tải lên tài liệu" style={item(0.25, 0.08, -8)}>
            <CloudUpload className="ic ic-sm" aria-hidden />
            <span>Tải lên</span>
          </NavLink>
          <span className="pz-m" style={item(0.25, 0.07, -8)}>
            {me}
          </span>
        </div>

        <span className={line(!activity)} aria-hidden>
          {next ? (
            <>
              <span className="pz-what">
                {next.lead} <b>{next.what}</b>
              </span>
              {next.room && <i>{next.room}</i>}
            </>
          ) : (
            <span className="pz-what">{folded && page ? <b>{page.label}</b> : ready ? (noClasses ? 'Chọn lớp để nhắc lịch' : 'Hôm nay trống lịch') : ''}</span>
          )}
        </span>
        <span className={line(activity?.kind === 'up')} role="status">
          {activity?.kind === 'up' && (
            <>
              <b className="pz-what">{activity.name}</b>
              <i className="pz-pct">{activity.pct}%</i>
            </>
          )}
        </span>
        <span className={line(activity?.kind === 'done')} role="status">
          {activity?.kind === 'done' && <b className="pz-what">{activity.text}</b>}
        </span>

        {mode === 'say' && say && (
          <div
            className="pz-body is-say"
            key={say.key}
            role="status"
            onClick={(e) => (e.target as Element).closest('a[href]') && setSay(null)}
          >
            {say.kind === 'quote' ? (
              <p className="pz-say pz-r" style={row(0)}>
                <q>{say.text}</q>
                <cite>{say.by}</cite>
              </p>
            ) : (
              <p className="pz-say pz-r" style={row(0)}>
                {say.to ? <Link to={say.to}>{say.title}</Link> : <b>{say.title}</b>}
                {say.body && <span>{say.body}</span>}
              </p>
            )}
            {say.kind === 'news' ? (
              <span className="pz-rd pz-hush pz-r" style={row(1)} aria-hidden>
                <Bell className="ic ic-xs" />
              </span>
            ) : (
              <button
                type="button"
                className="pz-rd pz-hush pz-r"
                style={row(1)}
                aria-label="Ẩn câu trích dẫn trong lần ghé này"
                onClick={() => {
                  session.set(QUOTES_OFF);
                  setSay(null);
                }}
              >
                <X className="ic ic-xs" />
              </button>
            )}
          </div>
        )}
        {PANELS.map((p) =>
          p === panel || p === leaving ? (
            <div
              key={p}
              className={cn('pz-body', `is-${p}`, p !== panel && 'is-leaving')}
              role={p === panel ? 'dialog' : undefined}
              aria-label={PANEL_NAME[p]}
              aria-hidden={p !== panel || undefined}
              tabIndex={-1}
              // Any link inside closes it, also one to the page already open.
              onClick={(e) => (e.target as Element).closest('a[href]') && close()}
            >
              {contents[p]()}
            </div>
          ) : null,
        )}

        <span className="pz-kic" aria-hidden>
          <img src="/icons/icon-192.png" alt="" width={48} height={48} />
        </span>
        <Ring value={activity?.kind === 'up' && !panel ? activity.pct / 100 : (next?.ring ?? 0)} done={done} badge={next?.badge ?? ''} />
      </div>
    </header>
  );
}
