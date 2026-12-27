import test from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, createPublicKey, randomBytes, randomUUID, verify } from 'node:crypto';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import type { PushStateDto, ReminderItem } from '@kaned/shared';
import { apiEnv, tempDatabase } from './helpers.js';

const env = apiEnv();
const skip = env ? false : 'no DATABASE_URL in apps/api/.env';
const ece = createRequire(import.meta.url)('http_ece') as { decrypt(b: Buffer, o: object): Buffer };

/** A browser that subscribed: its address at Google's push service and the keys only it can read with. */
function browser(name: string) {
  const ecdh = createECDH('prime256v1');
  const auth = randomBytes(16);
  const p256dh = ecdh.generateKeys('base64url');
  return { name, endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, body: { endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, keys: { p256dh, auth: auth.toString('base64url') }, label: name }, read: (b: Buffer) => JSON.parse(ece.decrypt(b, { version: 'aes128gcm', privateKey: ecdh, authSecret: auth.toString('base64url') }).toString('utf8')) as Message };
}
interface Message { title: string; body: string; tag: string; url: string; join: string | null }

test('daily reminder: right minute, right content, once, on the right devices', { skip }, async () => {
  const db = await tempDatabase(env!.DATABASE_URL);
  // Google's push service, for the test: keeps what it is handed, and answers as told.
  const inbox: Array<{ to: string; raw: Buffer; headers: Headers }> = [];
  const answers = new Map<string, number[]>();
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname !== 'fcm.googleapis.com') return realFetch(input, init);
    const to = url.pathname.split('/').at(-1)!;
    const status = answers.get(to)?.shift() ?? 201;
    if (status === 201) inbox.push({ to, raw: Buffer.from(init!.body as Uint8Array), headers: new Headers(init!.headers) });
    return new Response(null, { status });
  }) as typeof fetch;

  try {
    await db.migrate();
    const { CONSENT_VERSION, addDays, vnInstant, vnNow } = await import('@kaned/shared');
    const ids = Array.from({ length: 8 }, () => randomUUID());
    const [uni, prn, swp, an, binh, chi, admin, group] = ids as [string, string, string, string, string, string, string, string];
    const other = randomUUID();
    await db.sql`insert into universities (id, code, name, name_vi, city) values (${uni}, 'FPTU', 'FPT', 'FPT', 'Cần Thơ'), (${other}, 'CTU', 'CTU', 'CTU', 'Cần Thơ')`;
    const foreign = randomUUID();
    for (const [id, code, name, u] of [[prn, 'PRN212', 'Lập trình .NET', uni], [swp, 'SWP391', 'Đồ án phần mềm', uni], [foreign, 'XYZ101', 'Trường khác', other]] as const)
      await db.sql`insert into subjects (id, code, name, name_vi, credits, university_id) values (${id}, ${code}, ${name}, ${name}, 3, ${u})`;
    for (const [id, cls, role] of [[an, 'SE1903', 'STUDENT'], [binh, null, 'STUDENT'], [chi, 'SE1999', 'STUDENT'], [admin, null, 'ADMIN']] as const)
      await db.sql`insert into users (id, email, name, role, consent_version, student_verified_at, kaned_verified_at, university_id, class_name) values (${id}, ${`${id}@fpt.edu.vn`}, 'Người dùng', ${role}, ${CONSENT_VERSION}, now(), now(), ${uni}, ${cls})`;
    // Bình follows two classes, one of them for a single subject.
    await db.sql`insert into user_classes (user_id, class_code, subject_ids) values (${binh}, 'SE1903', ${[swp]}), (${binh}, 'SE1904', null)`;
    await db.sql`insert into task_groups (id, name) values (${group}, 'Nhóm SWP391')`;
    await db.sql`insert into task_types (letter, name) values ('T', 'Khác') on conflict do nothing`;
    await db.sql`insert into task_group_members (group_id, user_id, role) values (${group}, ${chi}, 'LEADER'), (${group}, ${binh}, 'MEMBER')`;

    Object.assign(process.env, env, { DATABASE_URL: db.url, NODE_ENV: 'test', WEB_URL: 'https://kaned.vercel.app' });
    await import('express-async-errors');
    const { createApp } = await import('../src/app.js');
    const { signAccessToken } = await import('../src/lib/jwt.js');
    const { tick, savePrefs, addDevice, state } = await import('../src/modules/reminders/reminders.service.js');
    const { daysOf } = await import('../src/modules/reminders/day.js');
    const { range } = await import('../src/modules/timetable/timetable.service.js');
    const { listTasks } = await import('../src/modules/tasks/tasks.service.js');
    const server = createApp().listen(0);
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/reminders`;
    const call = (who: string, method: string, path = '', body?: unknown) =>
      realFetch(base + path, { method, headers: { authorization: `Bearer ${signAccessToken({ sub: who, email: `${who}@x`, role: 'STUDENT' } as never)}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });

    try {
      const D = '2027-03-01';
      const T = (day: string, hhmm: string, s = 0) => vnInstant(day, Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))) + s * 1000;
      const min = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
      const lesson = (subject: string, cls: string, day: string, from: string, to: string, room: string | null, link: string | null = null) =>
        db.sql`insert into class_sessions (id, subject_id, class_code, term_code, date, start_min, end_min, room, link) values (${randomUUID()}, ${subject}, ${cls}, 'SP27', ${day}, ${min(from)}, ${min(to)}, ${room}, ${link})`;
      const exam = (subject: string, cls: string, day: string, from: string, room: string | null, id = randomUUID()) =>
        db.sql`insert into exam_sessions (id, subject_id, class_code, term_code, date, start_min, end_min, room, form, exam_type) values (${id}, ${subject}, ${cls}, 'SP27', ${day}, ${min(from)}, ${min(from) + 90}, ${room}, 'multiple_choices', 'FE')`;
      let nTask = 0;
      const task = (content: string, eventAt: number | null, deadlineAt: number | null, status = 'NOT_STARTED') =>
        db.sql`insert into tasks (id, code, type_letter, group_id, content, event_at, deadline_at, status) values (${randomUUID()}, ${`TT-${++nTask}`}, 'T', ${group}, ${content}, ${eventAt && new Date(eventAt).toISOString()}, ${deadlineAt && new Date(deadlineAt).toISOString()}, ${status})`;

      const phone = browser('an-phone');
      const laptop = browser('an-laptop');
      const other1 = browser('binh-phone');
      const chiPhone = browser('chi-phone');
      const read = () => {
        const all = [phone, laptop, other1, chiPhone];
        return inbox.splice(0).map((m) => ({ to: m.to, ttl: Number(m.headers.get('ttl')), ...all.find((b) => b.name === m.to)!.read(m.raw) }));
      };

      // An: class at 07:00 on day D, and a class online in the afternoon.
      await lesson(prn, 'SE1903', D, '07:00', '09:15', 'A506');
      await lesson(swp, 'SE1903', D, '12:50', '15:10', 'ON13', 'https://meet.google.com/abc');
      await addDevice(an, phone.body, T(D, '00:30'));
      await addDevice(an, laptop.body, T(D, '00:31'));
      assert.equal((await state(an, T(D, '01:00'))).next!.at, new Date(T(D, '06:40')).toISOString());

      assert.equal(await tick(T(D, '06:39', 50)), 0, 'not a minute early');
      assert.equal(await tick(T(D, '06:40', 5)), 2, 'both devices');
      const first = read();
      assert.deepEqual(first.map((m) => m.to).sort(), ['an-laptop', 'an-phone']);
      assert.deepEqual([first[0]!.title, first[0]!.body, first[0]!.url], ['07:00 Học PRN212 · A506', '12:50 Học SWP391 · Online', `/app/timetable?date=${D}`]);
      assert.ok(first[0]!.ttl > 5 * 3600 && first[0]!.ttl <= 6.2 * 3600, 'kept for a phone that is off, until the last class starts');
      for (const t of ['06:40', '06:41', '06:50', '07:30', '12:30', '23:00']) assert.equal(await tick(T(D, t, 40)), 0, `sent once (${t})`);

      // The message is signed with Kaned's key, for this push service, by a contact Apple accepts.
      await tick(T(D, '23:30'));
      const E = addDays(D, 1);
      await lesson(prn, 'SE1903', E, '07:00', '09:15', 'A506');
      await tick(T(E, '06:40', 1));
      const signed = inbox[0]!.headers.get('authorization')!;
      const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(signed)!;
      const point = Buffer.from(k!, 'base64url');
      const pub = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') } });
      const [h, p, s] = jwt!.split('.') as [string, string, string];
      assert.ok(verify('sha256', Buffer.from(`${h}.${p}`), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')));
      const claims = JSON.parse(Buffer.from(p, 'base64url').toString()) as { aud: string; sub: string };
      assert.deepEqual([claims.aud, claims.sub], ['https://fcm.googleapis.com', 'https://kaned.vercel.app']);
      assert.equal(k, (await state(an)).publicKey);
      assert.deepEqual(read().map((m) => m.body), ['Lập trình .NET, đến 09:15\nToà Alpha, Tầng 5, Phòng 06', 'Lập trình .NET, đến 09:15\nToà Alpha, Tầng 5, Phòng 06']);

      // The example asked for: a task at 04:00 is announced at 03:40. One at 00:10 at 23:50 the evening before.
      const F = addDays(D, 2);
      await task('Ra sân bay đón khách', T(F, '04:00'), null);
      await task('Việc đã xong', T(F, '02:00'), null, 'DONE');
      await addDevice(chi, chiPhone.body, T(F, '00:00'));
      assert.equal(await tick(T(F, '03:39', 45)), 0);
      assert.equal(await tick(T(F, '03:40')), 1);
      assert.deepEqual(read().map((m) => [m.title, m.body]), [['04:00 Ra sân bay đón khách', 'Nhóm SWP391']]);
      const G = addDays(D, 3);
      await task('Mở đăng ký môn', T(G, '00:10'), null);
      assert.equal(await tick(T(F, '23:49', 59)), 0);
      assert.equal(await tick(T(F, '23:53')), 1, 'the plan of the evening looks at tomorrow too');
      assert.equal(read()[0]!.tag, `kaned-day-${G}`);

      // A class moved after the plan was made: the old minute stays silent, the new one speaks.
      const H = addDays(D, 7);
      await lesson(prn, 'SE1903', H, '07:00', '09:15', 'A506');
      assert.equal(await tick(T(H, '06:38')), 0);
      await db.sql`update class_sessions set start_min = ${min('09:30')}, end_min = ${min('11:45')}, room = 'B201' where date = ${H}`;
      assert.equal(await tick(T(H, '06:40')), 0);
      assert.equal(await tick(T(H, '09:10')), 2);
      assert.equal(read()[0]!.title, '09:30 Học PRN212 · B201');

      // The server was away at the time: late, and only with what is still ahead; nothing once the day is over.
      const I = addDays(D, 8);
      await lesson(prn, 'SE1903', I, '07:00', '09:15', 'A506');
      await lesson(swp, 'SE1903', I, '12:50', '15:10', null);
      assert.equal(await tick(T(I, '08:00')), 2);
      assert.equal(read()[0]!.title, '12:50 Học SWP391');
      const J = addDays(D, 9);
      await lesson(prn, 'SE1903', J, '07:00', '09:15', 'A506');
      assert.equal(await tick(T(J, '10:00')), 0);
      assert.equal(await tick(T(J, '10:05')), 0);

      // Turned on in the middle of a day that has begun: silence until tomorrow. Before it begins: at once.
      const K = addDays(D, 10);
      const L = addDays(D, 11);
      for (const day of [K, L]) await lesson(prn, 'SE1904', day, '07:00', '09:15', 'A506');
      await savePrefs(binh, { mode: 'lead', lead: 30, time: 360, kinds: ['class', 'exam', 'task'] }, T(K, '08:00'));
      await addDevice(binh, other1.body, T(K, '08:00'));
      assert.equal(await tick(T(K, '08:01')), 0);
      assert.equal((await state(binh, T(K, '08:01'))).next!.at, new Date(T(L, '06:30')).toISOString());
      await savePrefs(binh, { mode: 'time', lead: 20, time: min('05:15'), kinds: ['class'] }, T(K, '09:00'));
      assert.equal(await tick(T(L, '05:14', 50)), 0);
      assert.equal(await tick(T(L, '05:15', 5)), 1, 'a time chosen by the person');
      read();
      const M = addDays(D, 12);
      await lesson(prn, 'SE1904', M, '07:00', '09:15', 'A506');
      await savePrefs(binh, { mode: 'time', lead: 20, time: min('06:59'), kinds: ['exam'] }, T(L, '20:00'));
      assert.equal(await tick(T(M, '06:59')), 0, 'classes were switched off');
      await savePrefs(binh, { mode: 'lead', lead: 60, time: 360, kinds: ['class'] }, T(M, '06:30'));
      assert.equal(await tick(T(M, '06:30', 5)), 1, 'the new time has passed but the class has not begun');
      read();

      // The busy service is asked again; an address that is gone is forgotten; a refusal keeps the device.
      const N = addDays(D, 14);
      await lesson(prn, 'SE1903', N, '07:00', '09:15', 'A506');
      answers.set('an-phone', [503, 201]);
      answers.set('an-laptop', [410]);
      assert.equal(await tick(T(N, '06:40')), 1);
      assert.deepEqual((await state(an)).devices.map((d) => d.label), ['an-phone']);
      read();

      // Two servers during a deploy: one of them sends.
      const O = addDays(D, 15);
      await lesson(prn, 'SE1903', O, '07:00', '09:15', 'A506');
      const twin = (await import(`../src/modules/reminders/reminders.service.js?twin=${randomUUID()}`)) as { tick: typeof tick };
      assert.notEqual(twin.tick, tick);
      const both = await Promise.all([tick(T(O, '06:40')), twin.tick(T(O, '06:40'))]);
      assert.equal(both[0]! + both[1]!, 1);
      read();

      // Over HTTP: nobody without a session, no address outside the browsers' services, not someone else's device.
      assert.equal((await realFetch(base)).status, 401);
      for (const endpoint of ['https://169.254.169.254/latest', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.com/x', 'https://user@fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'https://evil.com/fcm.googleapis.com'])
        assert.equal((await call(an, 'POST', '/devices', { ...phone.body, endpoint })).status, 400, endpoint);
      for (const endpoint of ['https://web.push.apple.com/QabC', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-sg2p.notify.windows.com/w/?token=x']) {
        const r = await call(chi, 'POST', '/devices', { ...chiPhone.body, endpoint });
        assert.equal(r.status, 200, endpoint);
      }
      const mine = (await (await call(an, 'GET')).json()) as PushStateDto;
      assert.ok(!JSON.stringify(mine).includes('googleapis'), 'addresses stay on the server');
      assert.equal((await call(binh, 'POST', `/devices/${mine.devices[0]!.id}/test`)).status, 404);
      await call(binh, 'DELETE', `/devices/${mine.devices[0]!.id}`);
      assert.equal(((await (await call(an, 'GET')).json()) as PushStateDto).devices.length, 1, 'another account cannot remove it');
      assert.deepEqual(await (await call(an, 'POST', `/devices/${mine.devices[0]!.id}/test`)).json(), { sent: true });
      assert.deepEqual(read().map((m) => [m.to, m.tag]), [['an-phone', 'kaned-test']]);
      assert.equal((await call(an, 'PUT', '/prefs', { mode: 'lead', lead: 20, time: 360, kinds: [] })).status, 400);

      // Someone else signs in on the same browser: it now speaks to them only.
      await call(binh, 'POST', '/devices', phone.body);
      assert.equal(((await (await call(an, 'GET')).json()) as PushStateDto).devices.length, 0);
      const { revokeOtherSessions } = await import('../src/modules/auth/oauth/oauth.service.js');
      await revokeOtherSessions(binh, undefined);
      assert.equal((await state(binh)).devices.length, 0, 'signing out other devices silences them');
      await addDevice(chi, chiPhone.body);
      await db.sql`update users set banned_at = now() where id = ${chi}`;
      const P = addDays(D, 16);
      await task('Tài khoản bị khoá', T(P, '09:00'), null);
      assert.equal(await tick(T(P, '08:40')), 0, 'a blocked account hears nothing');
      await db.sql`update users set banned_at = null where id = ${chi}`;

      // The bulk reading agrees with the timetable page for everyone, on a crowded week.
      const from = '2027-04-05';
      const to = addDays(from, 6);
      const pick = <X,>(xs: X[]) => xs[Math.floor(Math.random() * xs.length)]!;
      await db.sql`insert into timetable_classes (id, university_id, term_code, code) values ('c3', ${uni}, 'SP27', 'SE1903'), ('c4', ${uni}, 'SP27', 'SE1904')`;
      await db.sql`insert into timetable_class_subjects (class_id, subject_id) values ('c3', ${prn}), ('c3', ${swp}), ('c4', ${swp})`;
      const start = ['07:00', '09:30', '12:50', '15:20', '18:00'];
      for (let d = 0; d < 7; d++)
        for (const t of start) {
          await lesson(pick([prn, swp, foreign]), pick(['SE1903', 'SE1904', 'IA1801']), addDays(from, d), t, '20:00', pick(['A506', 'ON13', null, 'B201']));
          if (Math.random() < 0.6) await exam(pick([prn, swp, foreign]), pick(['SE1903', 'SE1904', '*']), addDays(from, d), t, pick(['A301', null]));
          if (Math.random() < 0.4) await task(`Việc ${d} ${t}`, T(addDays(from, d), t), T(addDays(from, 6 - d), t), pick(['NOT_STARTED', 'STARTED', 'DONE', 'SUSPENDED']));
        }
      const someExams = await db.sql<{ id: string }[]>`select id from exam_sessions where date >= ${from}`;
      for (const e of someExams.slice(0, 6)) await db.sql`insert into user_exam_rooms (user_id, exam_id, room) values (${pick([an, binh])}, ${e.id}, 'P999')`;
      await db.sql`update users set class_name = 'se 1904' where id = ${chi}`;
      const everyone = [an, binh, chi, admin];
      const bulk = await daysOf(everyone, from, to);
      let compared = 0;
      for (const who of everyone) {
        const page = await range(who, from, to);
        const tasks = (await listTasks(who, from, to)).filter((t) => t.status !== 'DONE' && t.status !== 'SUSPENDED');
        const expected = [
          ...page.sessions.map((s) => `${s.date} ${s.start} class ${s.subject.code} ${s.room?.startsWith('ON') ? 'Online' : s.room}`),
          ...page.exams.map((e) => `${e.date} ${e.start} exam ${e.subject.code} ${e.room}`),
          ...tasks.flatMap((t) => ([['task', t.eventAt], ['deadline', t.deadlineAt]] as const).flatMap(([kind, iso]) => {
            const n = iso ? vnNow(Date.parse(iso)) : null;
            return n && n.date >= from && n.date <= to ? [`${n.date} ${n.min} ${kind} ${t.content} null`] : [];
          })),
        ].sort();
        const got = [...(bulk.get(who) ?? new Map<string, ReminderItem[]>())].flatMap(([date, items]) => items.map((it) => `${date} ${it.start} ${it.kind} ${it.name} ${it.place}`)).sort();
        assert.deepEqual(got, expected);
        compared += got.length;
      }
      assert.ok(compared > 40, `${compared} items compared`);
    } finally {
      server.close();
      const { sqlClient } = await import('../src/db/index.js');
      await sqlClient.end({ timeout: 5 });
    }
  } finally {
    globalThis.fetch = realFetch;
    await db.drop();
  }
});
