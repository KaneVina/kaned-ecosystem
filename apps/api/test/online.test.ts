import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { apiEnv, tempDatabase } from './helpers.js';

const env = apiEnv();
const skip = env ? false : 'no DATABASE_URL in apps/api/.env';

interface Online {
  count: number;
  people: Array<{ email: string; seconds: number; me: boolean } & Record<string, unknown>>;
}

test('GET /activity/online: window respected, banned excluded, masked, capped at 20, sorted, me marked', { skip }, async () => {
  const db = await tempDatabase(env!.DATABASE_URL);
  try {
    await db.migrate();
    const { CONSENT_VERSION } = await import('@kaned/shared');
    const me = randomUUID();
    const add = async (email: string, seenSecondsAgo: number | null, seconds: number, banned = false, id = randomUUID()) => {
      const seen = seenSecondsAgo === null ? null : new Date(Date.now() - seenSecondsAgo * 1000).toISOString();
      // verified accounts (both steps), so the verification gate lets them through
      await db.sql`insert into users (id, email, name, consent_version, last_seen_at, banned_at, student_verified_at, kaned_verified_at)
        values (${id}, ${email}, ${email}, ${CONSENT_VERSION}, ${seen}, ${banned ? new Date().toISOString() : null}, now(), now())`;
      if (seconds) {
        const [s] = await db.sql<{ id: string }[]>`insert into activity_sessions (id, user_id, client_id) values (${randomUUID()}, ${id}, ${'c' + id.slice(0, 12)}) returning id`;
        await db.sql`insert into page_views (id, session_id, user_id, path, kind, seconds) values (${randomUUID()}, ${s!.id}, ${id}, '/app', 'page', ${seconds})`;
        // Yesterday's time never counts towards today.
        await db.sql`insert into page_views (id, session_id, user_id, path, kind, seconds, started_at, last_ping_at)
          values (${randomUUID()}, ${s!.id}, ${id}, '/app', 'page', 9999, now() - interval '2 days', now() - interval '2 days')`;
      }
      return id;
    };
    await add('nguyenvana.student@fpt.edu.vn', 10, 300, false, me);
    await add('longest.learner@fpt.edu.vn', 30, 3600);
    await add('tie.bbbbbb@fpt.edu.vn', 60, 600);
    await add('tie.aaaaaa@fpt.edu.vn', 60, 600);
    await add('justnow@fpt.edu.vn', 5, 0);
    await add('gone.away@fpt.edu.vn', 600, 9000); // outside the 120 s window
    await add('never.seen@fpt.edu.vn', null, 0);
    await add('banned.person@fpt.edu.vn', 5, 99999, true);

    Object.assign(process.env, env, { DATABASE_URL: db.url, NODE_ENV: 'test' });
    await import('express-async-errors');
    const { createApp } = await import('../src/app.js');
    const { signAccessToken } = await import('../src/lib/jwt.js');
    const { maskEmail, resetOnlineCache } = await import('../src/modules/activity/activity.service.js');
    const server = createApp().listen(0);
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    const get = async (id: string) => {
      const r = await fetch(`${base}/activity/online`, {
        headers: { authorization: `Bearer ${signAccessToken({ sub: id, email: `${id}@x`, role: 'STUDENT' })}` },
      });
      assert.equal(r.status, 200);
      return (await r.json()) as Online;
    };
    try {
      assert.equal((await fetch(`${base}/activity/online`)).status, 401);

      resetOnlineCache();
      const a = await get(me);
      assert.equal(a.count, 5);
      assert.deepEqual(
        a.people.map((p) => p.email),
        [
          'longest.learner@fpt.edu.vn',
          'tie.aaaaaa@fpt.edu.vn',
          'tie.bbbbbb@fpt.edu.vn',
          'nguyenvana.student@fpt.edu.vn',
          'justnow@fpt.edu.vn',
        ].map(maskEmail),
      );
      assert.deepEqual(a.people.map((p) => p.seconds), [3600, 600, 600, 300, 0]);
      assert.deepEqual(a.people.map((p) => p.me), [false, false, false, true, false]);
      // Only masked emails, seconds and the "me" flag leave the API.
      for (const p of a.people) {
        assert.deepEqual(Object.keys(p).sort(), ['email', 'me', 'seconds']);
        assert.ok(p.email.includes('***'), p.email);
      }
      const raw = JSON.stringify(a);
      for (const hidden of ['nguyenvana.student', 'longest.learner', 'banned.person', 'gone.away', me]) assert.ok(!raw.includes(hidden), hidden);

      // Capped at 20, but the count is everyone online.
      for (let i = 0; i < 22; i++) await add(`crowd${String(i).padStart(2, '0')}@fpt.edu.vn`, 20, 60 + i);
      const cached = await get(me);
      assert.equal(cached.count, 5, 'served from the 30 s cache');
      resetOnlineCache();
      const b = await get(me);
      assert.equal(b.count, 27);
      assert.equal(b.people.length, 20);
      for (let i = 1; i < b.people.length; i++) assert.ok(b.people[i - 1]!.seconds >= b.people[i]!.seconds);
    } finally {
      server.close();
      const { sqlClient } = await import('../src/db/index.js');
      await sqlClient.end({ timeout: 5 });
    }
  } finally {
    await db.drop();
  }
});
