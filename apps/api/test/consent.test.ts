import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { apiEnv, tempDatabase } from './helpers.js';

const env = apiEnv();
const skip = env ? false : 'no DATABASE_URL in apps/api/.env';

test('onboarding consent: gate, allowlist, accept, stale, decline fresh vs old, existing users unaffected', { skip }, async () => {
  const db = await tempDatabase(env!.DATABASE_URL);
  try {
    await db.migrate('0050_school_info');
    // An account from before onboarding existed: the migration marks it as consented.
    const old = randomUUID();
    await db.sql`insert into users (id, email, name, created_at) values (${old}, 'old@example.com', 'Old', now() - interval '400 days')`;
    await db.migrate();
    const [o] = await db.sql<{ consent_version: string | null }[]>`select consent_version from users where id = ${old}`;
    assert.ok(o!.consent_version);

    const fresh = randomUUID();
    const busy = randomUUID();
    const late = randomUUID();
    await db.sql`insert into users (id, email, name) values (${fresh}, 'fresh@example.com', 'Fresh'), (${busy}, 'busy@example.com', 'Busy')`;
    await db.sql`insert into users (id, email, name, created_at) values (${late}, 'late@example.com', 'Late', now() - interval '3 days')`;
    // Busy already has a grade: declining must not delete it.
    const uni = randomUUID();
    const subj = randomUUID();
    await db.sql`insert into universities (id, code, name, name_vi, city) values (${uni}, 'TSTU', 'T', 'T', 'X')`;
    await db.sql`insert into subjects (id, code, name, name_vi, university_id) values (${subj}, 'ABC101', 'A', 'A', ${uni})`;
    await db.sql`insert into grades (user_id, subject_id, score_10) values (${busy}, ${subj}, 8)`;

    // This test is about consent; the two verification steps are taken as done (see verification.test.ts).
    await db.sql`update users set student_verified_at = now(), kaned_verified_at = now(), kaned_verified_via = 'ADMIN'`;
    Object.assign(process.env, env, { DATABASE_URL: db.url, NODE_ENV: 'test' });
    await import('express-async-errors');
    const { createApp } = await import('../src/app.js');
    const { signAccessToken } = await import('../src/lib/jwt.js');
    const { CONSENT_VERSION } = await import('@kaned/shared');
    const server = createApp().listen(0);
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    const tok = (id: string) => signAccessToken({ sub: id, email: `${id}@x`, role: 'STUDENT' });
    const call = (path: string, id: string, init: RequestInit = {}) =>
      fetch(base + path, { ...init, headers: { authorization: `Bearer ${tok(id)}`, 'content-type': 'application/json', ...(init.headers ?? {}) } });
    try {
      // Gate: everything but /auth/* answers 403 CONSENT_REQUIRED.
      const gated = await call('/notifications', fresh);
      assert.equal(gated.status, 403);
      assert.equal(((await gated.json()) as { error: { code: string } }).error.code, 'CONSENT_REQUIRED');
      assert.equal((await call('/auth/me', fresh)).status, 200);
      // Existing users are not affected.
      assert.equal((await call('/notifications', old)).status, 200);
      // A stale version is refused, the current one opens the gate on the next request.
      assert.equal((await call('/auth/consent', fresh, { method: 'POST', body: JSON.stringify({ version: 'old' }) })).status, 409);
      const ok = await call('/auth/consent', fresh, { method: 'POST', body: JSON.stringify({ version: CONSENT_VERSION }) });
      assert.equal(ok.status, 200);
      assert.equal(((await ok.json()) as { user: { consentVersion: string } }).user.consentVersion, CONSENT_VERSION);
      assert.equal((await call('/notifications', fresh)).status, 200);
      // Decline: a fresh empty account is deleted; one with a grade or older than a day only signs out.
      const fresh2 = randomUUID();
      await db.sql`insert into users (id, email, name) values (${fresh2}, 'fresh2@example.com', 'Fresh 2')`;
      const d1 = await call('/auth/consent/decline', fresh2, { method: 'POST' });
      assert.deepEqual(await d1.json(), { deleted: true });
      assert.equal((await db.sql`select 1 from users where id = ${fresh2}`).length, 0);
      const d2 = await call('/auth/consent/decline', busy, { method: 'POST' });
      assert.deepEqual(await d2.json(), { deleted: false });
      const d3 = await call('/auth/consent/decline', late, { method: 'POST' });
      assert.deepEqual(await d3.json(), { deleted: false });
      assert.equal((await db.sql`select 1 from users where id in (${busy}, ${late})`).length, 2);
    } finally {
      server.close();
      const { sqlClient } = await import('../src/db/index.js');
      await sqlClient.end({ timeout: 5 });
    }
  } finally {
    await db.drop();
  }
});
