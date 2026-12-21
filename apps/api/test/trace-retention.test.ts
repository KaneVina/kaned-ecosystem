import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { apiEnv, tempDatabase } from './helpers.js';

const env = apiEnv();
const skip = env ? false : 'no DATABASE_URL in apps/api/.env';

test('activity log: browser-reported tool use and searches, the admin log with filters; tool data and votes expire', { skip }, async () => {
  const db = await tempDatabase(env!.DATABASE_URL);
  try {
    await db.migrate();
    const { CONSENT_VERSION } = await import('@kaned/shared');
    const [me, admin] = [randomUUID(), randomUUID()];
    await db.sql`insert into users (id, email, name, consent_version, student_verified_at, kaned_verified_at, kaned_verified_via) values (${me}, 'minh@fpt.edu.vn', 'Nguyễn Minh', ${CONSENT_VERSION}, now(), now(), 'CODE')`;
    await db.sql`insert into users (id, email, name, consent_version, role) values (${admin}, 'admin@kaned.vn', 'Admin', ${CONSENT_VERSION}, 'ADMIN')`;

    Object.assign(process.env, env, { DATABASE_URL: db.url, NODE_ENV: 'test' });
    await import('express-async-errors');
    const { createApp } = await import('../src/app.js');
    const { signAccessToken } = await import('../src/lib/jwt.js');
    const server = createApp().listen(0);
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    const call = (path: string, id: string, role: string, body?: unknown) =>
      fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { authorization: `Bearer ${signAccessToken({ sub: id, email: 'x@x', role: role as 'STUDENT' })}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    try {
      assert.equal((await call('/activity/event', me, 'STUDENT', { type: 'tool', data: { tool: 'pdf', action: 'ghép PDF', files: ['de-thi-prn212.pdf'], bytes: 20480 } })).status, 204);
      assert.equal((await call('/activity/event', me, 'STUDENT', { type: 'search', data: { q: 'đề thi swr302', where: '/app/subjects', box: 'Tìm môn' } })).status, 204);
      assert.equal((await call('/activity/event', me, 'STUDENT', { type: 'sign_in', data: {} })).status, 400, 'only tool and search come from the browser');
      await new Promise((r) => setTimeout(r, 200));

      type Page = { total: number; items: Array<{ type: string; data: Record<string, unknown>; user?: { name: string } }> };
      const all = (await (await call('/admin/events?user=minh', admin, 'ADMIN')).json()) as Page;
      assert.equal(all.total, 2);
      assert.equal(all.items[0]!.user?.name, 'Nguyễn Minh');
      const byTool = (await (await call('/admin/events?tool=pdf', admin, 'ADMIN')).json()) as Page;
      assert.deepEqual(byTool.items.map((e) => e.data.action), ['ghép PDF']);
      const byWord = (await (await call(`/admin/events?q=${encodeURIComponent('prn212')}`, admin, 'ADMIN')).json()) as Page;
      assert.equal(byWord.total, 1, 'words match file names and search terms');
      assert.equal((await call('/admin/events', me, 'STUDENT')).status, 403);

      // Retention: a KaGit guide older than 3 days and a vote older than 7 days are gone; newer ones stay.
      await db.sql`insert into kagit_guides (key, repo, commit_sha, data, created_at) values ('old', 'a/b', 'x', '{}'::jsonb, now() - interval '4 days'), ('new', 'a/b', 'y', '{}'::jsonb, now())`;
      await db.sql`insert into votes (id, slug, owner_id, title, questions, created_at) values (${randomUUID()}, 'oldvote', ${me}, 'Cũ', '[]'::jsonb, now() - interval '8 days'), (${randomUUID()}, 'newvote', ${me}, 'Mới', '[]'::jsonb, now() - interval '6 days')`;
      const { sweepToolData } = await import('../src/lib/retention.js');
      const n = await sweepToolData();
      assert.deepEqual([n.kagitGuides, n.votes], [1, 1]);
      const left = await db.sql<{ slug: string }[]>`select slug from votes`;
      assert.deepEqual(left.map((r) => r.slug), ['newvote']);
    } finally {
      server.close();
    }
  } finally {
    await db.drop();
  }
});
