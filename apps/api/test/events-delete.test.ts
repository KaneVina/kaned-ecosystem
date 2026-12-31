import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { apiEnv, tempDatabase } from './helpers.js';

const env = apiEnv();
const skip = env ? false : 'no DATABASE_URL in apps/api/.env';

test('user log: admins delete rows for good, by choice or by filter; nobody else can, and nothing beyond the filter goes', { skip }, async () => {
  const db = await tempDatabase(env!.DATABASE_URL);
  try {
    await db.migrate();
    const { CONSENT_VERSION } = await import('@kaned/shared');
    const [minh, lan, admin, mod] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    for (const [id, email, name, role] of [[minh, 'minh@fpt.edu.vn', 'Nguyễn Minh', 'STUDENT'], [lan, 'lan@fpt.edu.vn', 'Trần Lan', 'STUDENT'], [admin, 'admin@kaned.vn', 'Admin', 'ADMIN'], [mod, 'mod@kaned.vn', 'Mod', 'MODERATOR']] as const)
      await db.sql`insert into users (id, email, name, consent_version, role) values (${id}, ${email}, ${name}, ${CONSENT_VERSION}, ${role})`;
    const put = async (user: string, type: string, data: object, daysAgo: number) => {
      const id = randomUUID();
      await db.sql`insert into user_events (id, user_id, type, data, created_at) values (${id}, ${user}, ${type}, ${JSON.stringify(data)}::text::jsonb, now() - ${`${daysAgo} days`}::interval)`;
      return id;
    };
    const a = await put(minh, 'search', { q: 'đề thi' }, 1);
    await put(minh, 'search', { q: 'swr302' }, 40);
    await put(minh, 'tool', { tool: 'pdf', action: 'ghép PDF' }, 2);
    await put(lan, 'search', { q: 'đề thi' }, 3);
    await put(lan, 'sign_in', { method: 'google' }, 100);

    Object.assign(process.env, env, { DATABASE_URL: db.url, NODE_ENV: 'test' });
    await import('express-async-errors');
    const { createApp } = await import('../src/app.js');
    const { signAccessToken } = await import('../src/lib/jwt.js');
    const server = createApp().listen(0);
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/admin/events/delete`;
    const del = async (id: string, role: string, body: unknown) => {
      const r = await fetch(base, { method: 'POST', headers: { authorization: `Bearer ${signAccessToken({ sub: id, email: 'x@x', role: role as 'ADMIN' })}`, 'idempotency-key': randomUUID(), 'content-type': 'application/json' }, body: JSON.stringify(body) });
      return { status: r.status, removed: ((await r.json()) as { removed?: number }).removed };
    };
    const left = async () => Number((await db.sql`select count(*)::int as n from user_events`)[0]!.n);
    const now = () => new Date().toISOString();
    try {
      assert.equal((await del(minh, 'STUDENT', { ids: [a] })).status, 403);
      assert.equal((await del(mod, 'MODERATOR', { ids: [a] })).status, 403, 'moderators cannot see the log, so not delete it either');
      for (const bad of [{}, { ids: [] }, { filter: {} }, { filter: { to: now(), usr: 'minh' } }, { ids: [a], filter: { to: now() } }]) {
        const r = await del(admin, 'ADMIN', bad);
        assert.ok(r.status >= 400 && r.status < 500, JSON.stringify(bad));
      }
      assert.equal(await left(), 5, 'nothing went by mistake');

      assert.deepEqual(await del(admin, 'ADMIN', { ids: [a, a] }), { status: 200, removed: 1 });
      assert.equal((await del(admin, 'ADMIN', { filter: { user: 'minh', type: 'search', to: now() } })).removed, 1, 'only that person, only that kind');
      assert.equal((await del(admin, 'ADMIN', { filter: { to: new Date(Date.now() - 90 * 86_400_000).toISOString() } })).removed, 1, 'older than 90 days');
      assert.equal(await left(), 2);
      const until = now();
      await new Promise((r) => setTimeout(r, 20));
      await put(lan, 'search', { q: 'mới' }, 0);
      assert.equal((await del(admin, 'ADMIN', { filter: { to: until } })).removed, 2);
      assert.equal(await left(), 1, 'what came in after the question was asked stays');

      const log = await db.sql<{ summary: string }[]>`select summary from admin_activity where entity = 'userLog' order by created_at`;
      assert.deepEqual(log.map((l) => l.summary), ['Xoá vĩnh viễn 1 mục nhật ký người dùng', 'Xoá vĩnh viễn 1 mục nhật ký người dùng (Tìm kiếm)', 'Xoá vĩnh viễn 1 mục nhật ký người dùng', 'Xoá vĩnh viễn 2 mục nhật ký người dùng']);
    } finally {
      server.close();
    }
  } finally {
    await db.drop();
  }
});
