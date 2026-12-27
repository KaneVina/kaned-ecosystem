import { useSyncExternalStore } from 'react';
import type { PushStateDto } from '@kaned/shared';
import { http } from '@/lib/api';
import { queryClient } from '@/lib/queryClient';
import { inAppBrowser, iosVersion, isAndroid, isInstalled, isIos } from '@/lib/pwa';

/*
 * This browser's side of "Nhắc lịch mỗi ngày": asking for the permission, subscribing with the push service and telling
 * Kaned's server where to send. What is remembered here is only which account turned it on and the server's id for it.
 */

export const REMINDERS_KEY = ['reminders'] as const;

/** install: iPhone and iPad only notify from the Home Screen. update: this iOS is too old. */
export type PushSupport = 'ok' | 'install' | 'update' | 'none';
export function pushSupport(): PushSupport {
  if (isIos()) {
    if (iosVersion()?.push === false) return 'update';
    if (!isInstalled()) return 'install';
  }
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !inAppBrowser() ? 'ok' : 'none';
}
export const isBlocked = () => 'Notification' in window && Notification.permission === 'denied';

/* ─────────────────────────── what this device remembers ─────────────────────────── */

const STORE = 'kaned.push';
interface Kept {
  userId: string;
  id: string;
}
const listeners = new Set<() => void>();
const read = (): string | null => {
  try {
    return localStorage.getItem(STORE);
  } catch {
    return null;
  }
};
const parse = (raw: string | null): Kept | null => {
  try {
    return raw ? (JSON.parse(raw) as Kept) : null;
  } catch {
    return null;
  }
};
function keep(v: Kept | null) {
  try {
    if (v) localStorage.setItem(STORE, JSON.stringify(v));
    else localStorage.removeItem(STORE);
  } catch {
    // Private mode: the subscription still works until the page is closed.
  }
  listeners.forEach((l) => l());
}
/** The server's id of this device, while it is on for this account. */
export function useThisDevice(userId: string | undefined): string | null {
  const raw = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
  );
  const kept = parse(raw);
  return kept && kept.userId === userId ? kept.id : null;
}

/* ─────────────────────────────── subscribing ─────────────────────────────── */

export class PushProblem extends Error {}

async function registration(): Promise<ServiceWorkerRegistration> {
  const late = new Promise<never>((_, no) => setTimeout(() => no(new PushProblem('Kaned chưa tải xong phần chạy nền. Tải lại trang rồi thử lại.')), 8000));
  return Promise.race([navigator.serviceWorker.ready, late]);
}
const current = async () => (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription() ?? null;

function bytes(base64url: string): Uint8Array<ArrayBuffer> {
  const raw = atob(base64url.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function deviceLabel(): string {
  const ua = navigator.userAgent;
  if (isIos()) return /iPhone/.test(ua) ? 'iPhone' : 'iPad';
  const os = isAndroid() ? 'Điện thoại Android' : /Windows/.test(ua) ? 'Máy tính Windows' : /Mac/.test(ua) ? 'Máy Mac' : 'Máy tính';
  if (isInstalled()) return os;
  const browser = /Edg/.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox/.test(ua) ? 'Firefox' : /Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : null;
  return browser ? `${os} · ${browser}` : os;
}

async function register(userId: string, publicKey: string) {
  const reg = await registration();
  const key = bytes(publicKey);
  let sub = await reg.pushManager.getSubscription();
  const old = sub?.options.applicationServerKey;
  if (sub && old && new Uint8Array(old).some((b, i) => b !== key[i])) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }).catch((e: Error) => {
    throw new PushProblem(isBlocked() ? 'Thông báo của Kaned đang bị chặn trên máy này.' : `Trình duyệt chưa đăng ký được thông báo. ${e.name === 'AbortError' ? 'Kiểm tra mạng rồi thử lại.' : ''}`.trim());
  });
  const { endpoint, keys } = sub.toJSON();
  const { data } = await http.post<{ id: string }>('/reminders/devices', { endpoint, keys, label: deviceLabel() });
  keep({ userId, id: data.id });
}

/** Asks for the permission and turns reminders on here. Call it straight from the tap: Safari refuses it otherwise. */
export async function enablePush(userId: string, publicKey: string) {
  const answer = await Notification.requestPermission();
  if (answer === 'denied') throw new PushProblem('Thông báo của Kaned đang bị chặn trên máy này.');
  if (answer !== 'granted') throw new PushProblem('Bạn chưa cho phép thông báo. Bật lại rồi chọn Cho phép nhé.');
  await register(userId, publicKey);
}

/** Turns reminders off here, on the server and in the browser. Never fails: signing out must go on. */
export async function forgetPush() {
  const kept = parse(read());
  if (!kept) return;
  keep(null);
  await http.delete(`/reminders/devices/${kept.id}`, { timeout: 5000 }).catch(() => undefined);
  await silence();
}
async function silence() {
  try {
    await (await current())?.unsubscribe();
    // What was already shown belongs to that account too.
    const reg = await navigator.serviceWorker?.getRegistration();
    for (const n of (await reg?.getNotifications()) ?? []) n.close();
  } catch {
    // Without a subscription there is nothing to silence.
  }
}

let synced: string | null = null;
/**
 * On opening the app: browsers replace addresses now and then and the server drops the ones that stopped working, so
 * a device that is on registers again. If someone else turned it on, it is turned off.
 */
export async function syncPush(userId: string, again = false) {
  const kept = parse(read());
  if (!kept || (synced === userId && !again)) return;
  synced = userId;
  if (kept.userId !== userId) {
    keep(null);
    return silence();
  }
  if (pushSupport() !== 'ok' || Notification.permission !== 'granted') return;
  try {
    const { data } = await http.get<PushStateDto>('/reminders');
    await register(userId, data.publicKey);
    await queryClient.invalidateQueries({ queryKey: REMINDERS_KEY });
  } catch {
    synced = null;
  }
}
