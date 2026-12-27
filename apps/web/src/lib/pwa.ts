import { useSyncExternalStore } from 'react';

/*
 * The installed app: registers the service worker (src/pwa/sw.js, built by vite.config.ts) and keeps the browser's
 * install offer for Kaned's own "Cài ứng dụng" button. New versions are still applied by lib/updater.ts: pages always
 * come from the network when there is one, the service worker only answers when there is none.
 */

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let offer: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

export const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
/** iPhone and iPad have no install prompt: people add the app from the Share menu. */
export const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/**
 * This iPhone's or iPad's system version, and whether it lets an app on the Home Screen send notifications (16.4 on).
 * Safari's own number is right on every version; the "OS 18_7" part of the address line stands still from iOS 26 on.
 */
export function iosVersion(): { text: string; push: boolean } | null {
  if (!isIos()) return null;
  const m = /Version\/(\d+)\.(\d+)/.exec(navigator.userAgent) ?? /OS (\d+)_(\d+)/.exec(navigator.userAgent);
  if (!m) return null;
  const [major, minor] = [Number(m[1]), Number(m[2])];
  return { text: `${major}.${minor}`, push: major > 16 || (major === 16 && minor >= 4) };
}
export const isAndroid = () => /Android/.test(navigator.userAgent);
/** The app whose built-in browser this is, if any: nothing can be installed from there. */
export function inAppBrowser(): string | null {
  const ua = navigator.userAgent;
  if (/Zalo/i.test(ua)) return 'Zalo';
  if (/Messenger|MessengerForiOS|Orca-Android/i.test(ua)) return 'Messenger';
  if (/FBAN|FBAV|FB_IAB/.test(ua)) return 'Facebook';
  if (/Instagram/.test(ua)) return 'Instagram';
  if (/TikTok|musical_ly|BytedanceWebview/i.test(ua)) return 'TikTok';
  return null;
}

export function startPwa() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    offer = e as InstallPrompt;
    tell();
  });
  window.addEventListener('appinstalled', () => {
    offer = null;
    tell();
  });
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const register = () => void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => undefined);
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

/** The install action when the browser offers one, else null. */
export function useInstall(): (() => Promise<void>) | null {
  const can = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => offer,
  );
  if (!can) return null;
  return async () => {
    await can.prompt();
    await can.userChoice;
    offer = null;
    tell();
  };
}
