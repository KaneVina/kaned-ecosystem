/*
 * Kaned's service worker. vite.config.ts fills in the constants and writes it to /sw.js on build.
 *
 * It only makes the app itself open without a network; it never touches people's data:
 *  - /api, /health and /version.json always go to the network and are never stored here. Documents kept for offline
 *    use live encrypted in IndexedDB (src/features/offline), not in this cache.
 *  - Pages come from the network whenever it answers, so lib/updater.ts keeps applying new versions as before.
 *  - The files the app needs to start offline are downloaded on install and checked against their SHA-256; one that
 *    does not match stops the install and the previous version keeps working.
 */
const BUILD = '__BUILD_ID__';
/** [address, integrity] of everything needed to start offline; index.html apart. */
const PRECACHE = __PRECACHE__;
/** The entry script: a cached index.html must be the one that belongs to this build. */
const ENTRY = '__ENTRY__';
/** Every file under /assets/ in this build. */
const CURRENT = new Set(__ASSETS__);

const SHELL = `kaned-shell-${BUILD}`;
const SEEN = 'kaned-assets';
const VENDOR = 'kaned-vendor';
const FONTS = 'kaned-fonts';
const PAGE = '/index.html';
/** Past this a page load falls back to the stored app, as with no network at all. */
const PAGE_WAIT_MS = 6000;
/** Models and other very large files are left to the browser's own cache. */
const SEEN_MAX = 12 * 1024 * 1024;

const known = new Set(PRECACHE.map(([url]) => url));

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      const page = await fetch(PAGE, { cache: 'no-store' });
      if (!page.ok || !(await page.clone().text()).includes(ENTRY)) throw new Error('index.html is from another build');
      await Promise.all(
        PRECACHE.map(async ([url, integrity]) => {
          // A copy damaged in the browser's own cache would fail for ever: the second try goes past it.
          const res = await fetch(url, { integrity }).catch(() => fetch(url, { integrity, cache: 'reload' }));
          if (!res.ok) throw new Error(`${url}: ${res.status}`);
          await cache.put(url, res);
        }),
      );
      await cache.put(PAGE, page);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith('kaned-shell-') && name !== SHELL) await caches.delete(name);
      const seen = await caches.open(SEEN);
      for (const req of await seen.keys()) if (!CURRENT.has(new URL(req.url).pathname)) await seen.delete(req);
      await self.clients.claim();
    })(),
  );
});

async function openPage(req) {
  const stored = await caches.match(PAGE, { cacheName: SHELL });
  const fresh = fetch(req);
  if (!stored) return fresh;
  fresh.catch(() => undefined);
  const late = new Promise((resolve) => setTimeout(resolve, PAGE_WAIT_MS));
  try {
    const res = await Promise.race([fresh, late]);
    return res && res.status < 500 ? res : stored;
  } catch {
    return stored;
  }
}

/** Files under /assets/ carry their content in their name: once here, always right. */
async function asset(event) {
  const hit = await caches.match(event.request, { ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(event.request);
  const html = (res.headers.get('content-type') || '').includes('text/html');
  if (res.ok && res.type === 'basic' && !html && Number(res.headers.get('content-length') || 0) < SEEN_MAX) {
    const copy = res.clone();
    event.waitUntil(caches.open(SEEN).then((c) => c.put(event.request, copy)).catch(() => undefined));
  }
  return res;
}

/** The network's answer, kept for next time; the kept one when there is no network. */
async function freshFirst(event, name) {
  try {
    const res = await fetch(event.request);
    if (res.ok) {
      const copy = res.clone();
      event.waitUntil(caches.open(name).then((c) => c.put(event.request, copy)).catch(() => undefined));
    }
    return res;
  } catch (e) {
    const hit = await caches.match(event.request, { ignoreVary: true });
    if (hit) return hit;
    throw e;
  }
}

async function font(event) {
  const hit = await caches.match(event.request, { cacheName: FONTS, ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(event.request);
  if (res.ok) {
    const copy = res.clone();
    event.waitUntil(caches.open(FONTS).then((c) => c.put(event.request, copy)).catch(() => undefined));
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    if (url.hostname === 'fonts.gstatic.com') event.respondWith(font(event));
    else if (url.hostname === 'fonts.googleapis.com') event.respondWith(freshFirst(event, FONTS));
    return;
  }
  const path = url.pathname;
  if (/^\/(api|health|downloads)(\/|$)/.test(path) || path === '/version.json' || path === '/sw.js') return;
  if (req.mode === 'navigate') event.respondWith(openPage(req));
  else if (path.startsWith('/assets/')) event.respondWith(asset(event));
  else if (path.startsWith('/vendor/')) event.respondWith(freshFirst(event, VENDOR));
  else if (known.has(path)) event.respondWith(freshFirst(event, SHELL));
});

/* ── "Nhắc lịch mỗi ngày" ──
 * The text is written by the server (packages/shared/src/reminder.ts). Every push must show something: Safari takes
 * the permission back from an app that receives one silently.
 */
self.addEventListener('push', (event) => {
  let m = {};
  try {
    m = event.data.json();
  } catch {
    // An unreadable message still has to be shown.
  }
  event.waitUntil(
    self.registration.showNotification(m.title || 'Kaned', {
      body: m.body || '',
      tag: m.tag || 'kaned',
      renotify: true,
      lang: 'vi',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      data: { url: m.url || '/app', join: m.join || null },
      actions: m.join ? [{ action: 'join', title: 'Vào lớp online' }, { action: 'open', title: 'Xem lịch' }] : [],
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  const { url, join } = event.notification.data || {};
  event.notification.close();
  event.waitUntil(
    (async () => {
      if (event.action === 'join' && join) return self.clients.openWindow(join);
      const to = new URL(url || '/app', self.location.origin);
      // Only a window resting on the home page or the timetable is reused: a quiz or an exam in progress stays put.
      const open = await self.clients.matchAll({ type: 'window' });
      const here = open.find((c) => /^\/app(\/timetable)?\/?$/.test(new URL(c.url).pathname));
      if (!here) return self.clients.openWindow(to.href);
      await here.focus();
      return here.url === to.href ? undefined : here.navigate(to.href);
    })(),
  );
});
