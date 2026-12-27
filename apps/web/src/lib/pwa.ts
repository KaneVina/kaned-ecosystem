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
