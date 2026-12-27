import { generateRequestDetails, generateVAPIDKeys } from 'web-push';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { appMeta, pushDevices } from '../../db/schema.js';
import { env } from '../../env.js';

/*
 * Web push: a message is encrypted for one device and handed to the push service of its browser (Google, Apple,
 * Mozilla or Microsoft), which delivers it even when Kaned is closed.
 */

export type PushDevice = typeof pushDevices.$inferSelect;
export interface PushMessage {
  title: string;
  body: string;
  /** A later message with the same tag takes the place of the earlier one. */
  tag: string;
  /** Page opened by a tap. */
  url: string;
  /** Where the online class is joined, offered as a button where the system shows buttons. */
  join?: string | null;
}

/**
 * The browsers' push services. The address of a device comes from the browser, so without this list anyone signed in
 * could make the server call any address, inside its own network included.
 */
const SERVICES = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)+push\.apple\.com$/, /^([a-z0-9-]+\.)+notify\.windows\.com$/];
export function isPushService(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && !u.username && SERVICES.some((s) => s.test(u.hostname));
  } catch {
    return false;
  }
}

/** Kaned's identity towards the push services. Made once and kept: devices subscribe to this very key. */
type Keys = { publicKey: string; privateKey: string };
let keys: Promise<Keys> | null = null;
export function vapidKeys(): Promise<Keys> {
  keys ??= (async () => {
    const KEY = 'push_vapid';
    // Two servers starting at once must end up with the same pair: the first one stored wins.
    const read = async () => (await db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, KEY)).limit(1))[0];
    if (!(await read())) await db.insert(appMeta).values({ key: KEY, value: JSON.stringify(generateVAPIDKeys()) }).onConflictDoNothing();
    return JSON.parse((await read())!.value) as Keys;
  })();
  keys.catch(() => (keys = null));
  return keys;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Apple turns down a contact address that is not a real one. */
const contact = env.webUrl.startsWith('https://') ? env.webUrl : 'mailto:kaned@example.com';

/** `gone`: the person removed the app or took the permission back, so the address will never work again. */
async function sendTo(device: PushDevice, message: PushMessage, ttlSeconds: number): Promise<'sent' | 'gone' | 'failed'> {
  const vapid = await vapidKeys();
  for (let attempt = 0; ; attempt++) {
    let status = 0;
    try {
      const { endpoint, method, headers, body } = generateRequestDetails({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, JSON.stringify(message), {
        vapidDetails: { subject: contact, ...vapid },
        TTL: Math.max(60, Math.round(ttlSeconds)),
        urgency: 'high',
        topic: message.tag,
      });
      const res = await fetch(endpoint, { method, headers: headers as Record<string, string>, body: body as Uint8Array<ArrayBuffer>, redirect: 'error', signal: AbortSignal.timeout(15_000) });
      status = res.status;
      if (res.ok) return 'sent';
      if (status === 404 || status === 410) return 'gone';
      if (attempt >= 2 || (status < 500 && status !== 429)) {
        console.warn(`  [push] ${new URL(endpoint).hostname} answered ${status}: ${(await res.text().catch(() => '')).slice(0, 160)}`);
        return 'failed';
      }
    } catch (e) {
      if (attempt >= 2) {
        console.warn(`  [push] not sent: ${(e as Error).message}`);
        return 'failed';
      }
    }
    await pause(status === 429 ? 10_000 : 2_000 * (attempt + 1));
  }
}

const AT_ONCE = 12;
/** Sends every message, a dozen at a time, and forgets the devices that are gone. Returns how many arrived at a push service. */
export async function sendAll(list: Array<{ device: PushDevice; message: PushMessage; ttlSeconds: number }>): Promise<number> {
  const queue = [...list];
  const gone: string[] = [];
  let sent = 0;
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, queue.length) }, async () => {
      for (let one = queue.shift(); one; one = queue.shift()) {
        const r = await sendTo(one.device, one.message, one.ttlSeconds);
        if (r === 'sent') sent++;
        else if (r === 'gone') gone.push(one.device.id);
      }
    }),
  );
  if (gone.length) await db.delete(pushDevices).where(inArray(pushDevices.id, gone));
  return sent;
}
