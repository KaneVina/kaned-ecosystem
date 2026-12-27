import { http } from '@/lib/api';

/*
 * Quiet updates after a deploy. Every open tab checks /version.json now and then;
 * when a new build is out it downloads the new files in the background, then swaps
 * to the new version only at a moment that loses nothing:
 *   - the person follows a link to another page (the new page simply loads fresh),
 *   - the tab is in the background,
 *   - the app has just been opened again after a while away and nothing has been touched yet (an installed app is
 *     rarely closed: it sleeps for days and wakes up in the version it fell asleep in),
 *   - nobody has touched the page for a while.
 * Never while something is being typed, saved or uploaded, while a dialog is open,
 * or inside an exam room. Scroll position comes back after the swap.
 */

const CURRENT = import.meta.env.VITE_BUILD_ID as string | undefined;
const CHECK_EVERY_MS = 2 * 60_000;
const IDLE_MS = 15 * 60_000;
/** Away for less than this is only a glance at another app: the page stays as it was left. */
const AWAY_MS = 60_000;
/** Coming back, a new version that takes longer than this to notice waits for the next quiet moment. */
const WAKE_MS = 6000;
/** After typing stops, a form still counts as being worked on until the page changes. */
const RESTORE_KEY = 'kaned:restore';
export const UPDATED_KEY = 'kaned:updated';
const HEALED_KEY = 'kaned:healed';

type State = { ready: boolean; since: number; nudge: boolean };
let state: State = { ready: false, since: 0, nudge: false };
const listeners = new Set<() => void>();
const set = (s: Partial<State>) => {
  state = { ...state, ...s };
  listeners.forEach((l) => l());
};

let dirty = false;
let inflight = 0;
let lastInput = Date.now();
let warmed = false;

export const updateStore = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

/** Exam rooms, practice tests, study sessions and meetings never swap on their own. */
export const isProtectedPath = (p: string) => /^\/(app\/vec\/|vec\/paper\/|m\/|app\/flashcards\/[^/]+\/[^/]+)/.test(p);

export function hasOpenWork() {
  if (dirty || inflight > 0) return true;
  if (document.fullscreenElement) return true;
  return Boolean(document.querySelector('[role="dialog"], [role="alertdialog"], [aria-modal="true"]'));
}

/** The page changed: what was typed on the old page is no longer on screen. */
export function pageChanged() {
  dirty = false;
}

export function markReady() {
  if (state.ready) return;
  set({ ready: true, since: Date.now() });
  void warm();
}

/** Fetches the new build's entry files now, so the swap itself is quick. */
async function warm() {
  if (warmed) return;
  warmed = true;
  // The copy that opens without a network moves to the new version as well.
  void navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => undefined);
  try {
    const html = await (await fetch('/index.html', { cache: 'no-store' })).text();
    const urls = new Set<string>();
    for (const m of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) urls.add(m[1]!);
    for (const href of urls) {
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.href = href;
      if (href.endsWith('.js')) link.as = 'script';
      else if (href.endsWith('.css')) link.as = 'style';
      document.head.appendChild(link);
    }
  } catch {
    /* the swap just downloads them itself */
  }
}

/** False when there was no answer. */
async function check(): Promise<boolean> {
  if (state.ready || !CURRENT) return true;
  if (!navigator.onLine) return false;
  try {
    const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return false;
    const { id } = (await r.json()) as { id?: string };
    if (id && id !== CURRENT) markReady();
    return true;
  } catch {
    return false;
  }
}

/** Loads the new version, coming back to the same place on the page. */
let swapping = false;
export function swap(to?: string) {
  // Leaving the page also hides it; that must not start a second load over the first.
  if (swapping) return;
  swapping = true;
  try {
    sessionStorage.setItem(RESTORE_KEY, JSON.stringify({ path: to ?? location.pathname + location.search, y: to ? 0 : window.scrollY }));
    sessionStorage.setItem(UPDATED_KEY, '1');
  } catch {
    /* no scroll restore */
  }
  if (to) location.assign(to);
  else location.reload();
}

/** Puts the scroll back once the page is tall enough again. */
export function restoreScroll() {
  let saved: { path: string; y: number } | null = null;
  try {
    saved = JSON.parse(sessionStorage.getItem(RESTORE_KEY) ?? 'null');
    sessionStorage.removeItem(RESTORE_KEY);
  } catch {
    return;
  }
  if (!saved || saved.y < 10 || saved.path !== location.pathname + location.search) return;
  const t0 = Date.now();
  const id = window.setInterval(() => {
    if (document.documentElement.scrollHeight >= saved!.y + window.innerHeight * 0.5 || Date.now() - t0 > 4000) {
      window.scrollTo({ top: saved!.y, behavior: 'instant' as ScrollBehavior });
      clearInterval(id);
    }
  }, 100);
  const stop = () => clearInterval(id);
  window.addEventListener('wheel', stop, { once: true, passive: true });
  window.addEventListener('touchstart', stop, { once: true, passive: true });
}

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  if (el instanceof HTMLInputElement) return el.type !== 'search' && el.getAttribute('role') !== 'combobox' && el.getAttribute('role') !== 'searchbox';
  return false;
};

let started = false;

/** Starts checking; call once. */
export function startUpdater(getPath: () => string) {
  if (started) return;
  started = true;

  const onInput = (e: Event) => {
    if (typing(e.target)) dirty = true;
  };
  document.addEventListener('input', onInput, true);
  document.addEventListener('change', onInput, true);
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const) window.addEventListener(ev, () => (lastInput = Date.now()), { capture: true, passive: true });
  // A form that was sent is no longer unsaved work.
  document.addEventListener('submit', () => setTimeout(() => (dirty = false), 1500), true);

  // Saving, uploading, deleting: wait for it.
  http.interceptors.request.use((cfg) => {
    if ((cfg.method ?? 'get').toLowerCase() !== 'get') inflight++;
    return cfg;
  });
  const done = (cfg?: { method?: string }) => {
    if ((cfg?.method ?? 'get').toLowerCase() !== 'get') inflight = Math.max(0, inflight - 1);
  };
  http.interceptors.response.use(
    (r) => (done(r.config), r),
    (e) => (done(e?.config), Promise.reject(e)),
  );

  const safeNow = () => state.ready && !hasOpenWork() && !isProtectedPath(getPath());

  window.addEventListener('pagehide', () => (swapping = true));
  window.addEventListener('pageshow', (e) => e.persisted && (swapping = false));
  // In the background nobody sees the swap.
  let hiddenAt = Date.now();
  const back = async () => {
    const woke = Date.now();
    const away = woke - hiddenAt;
    // A phone's connection can need a moment after waking up.
    if (!(await check())) {
      await new Promise((r) => setTimeout(r, 1500));
      await check();
    }
    if (away > AWAY_MS && lastInput < woke && Date.now() - woke < WAKE_MS && safeNow()) swap();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      if (safeNow()) swap();
    } else void back();
  });
  window.addEventListener('focus', () => void check());
  window.addEventListener('online', () => void check());

  // A link to another page: load that page fresh instead of switching inside the old version.
  document.addEventListener(
    'click',
    (e) => {
      if (!state.ready || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.hasAttribute('download') || a.origin !== location.origin) return;
      if (a.pathname === location.pathname || a.pathname.startsWith('/api')) return;
      if (inflight > 0) return;
      e.preventDefault();
      e.stopPropagation();
      swap(a.pathname + a.search + a.hash);
    },
    true,
  );

  // An old tab asking for a file the new deploy no longer has.
  window.addEventListener('vite:preloadError', (e) => {
    // Without a network it is only a page this device never opened: loading again would go round in circles.
    if (!navigator.onLine) return;
    markReady();
    e.preventDefault();
    // Loading again did not help a moment ago, so it is not an old file (a network that blocks Google Fonts looks the
    // same): the page goes on without it rather than reload for ever.
    let last = 0;
    try {
      last = Number(sessionStorage.getItem(HEALED_KEY) ?? 0);
      sessionStorage.setItem(HEALED_KEY, String(Date.now()));
    } catch {
      /* private mode */
    }
    if (!hasOpenWork() && Date.now() - last > 60_000) swap();
    else set({ nudge: true });
  });

  window.setInterval(() => {
    void check();
    if (safeNow() && Date.now() - lastInput > IDLE_MS) swap();
  }, CHECK_EVERY_MS);
  setTimeout(() => void check(), 20_000);
}
