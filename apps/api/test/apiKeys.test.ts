import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { apiEnv, tempDatabase } from './helpers.js';
import { ipAllowed } from '../src/modules/apiKeys/ipRules.js';

const env = apiEnv();
const skip = env ? false : 'no DATABASE_URL in apps/api/.env';

test('api keys: IP rules', () => {
  assert.equal(ipAllowed('203.0.113.10', []), true);
  assert.equal(ipAllowed('203.0.113.10', ['203.0.113.10']), true);
  assert.equal(ipAllowed('::ffff:203.0.113.10', ['203.0.113.0/24']), true);
  assert.equal(ipAllowed('203.0.114.1', ['203.0.113.0/24']), false);
  assert.equal(ipAllowed('2001:db8::1', ['2001:db8::/32']), true);
  assert.equal(ipAllowed('2001:db9::1', ['2001:db8::/32']), false);
  assert.equal(ipAllowed('::1', ['127.0.0.1']), false);
  assert.equal(ipAllowed(null, ['127.0.0.1']), false);
});

test('Kaned API: one-time secret, chosen fields, read only, no blacklisted student, admin-only personal data', { skip }, async () => {
  const db = await tempDatabase(env!.DATABASE_URL);
  try {
    await db.migrate();
    const { CONSENT_VERSION } = await import('@kaned/shared');
    const [uni, other, admin, student] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    await db.sql`insert into universities (id, code, name, name_vi, city) values (${uni}, 'FPTU', 'FPT', 'Đại học FPT', 'Hà Nội'), (${other}, 'UIT', 'UIT', 'UIT', 'TP HCM')`;
    await db.sql`insert into subjects (id, code, name, name_vi, credits, university_id) values (${randomUUID()}, 'PRF192', 'Programming', 'Cơ sở lập trình', 3, ${uni})`;
    for (const [id, role] of [[admin, 'ADMIN'], [student, 'STUDENT']] as const)
      await db.sql`insert into users (id, email, name, role, consent_version, student_verified_at, kaned_verified_at, university_id) values (${id}, ${`${id}@fpt.edu.vn`}, 'Người dùng', ${role}, ${CONSENT_VERSION}, now(), now(), ${uni})`;
    const listed = randomUUID();
    const banned = randomUUID();
    await db.sql`insert into students (id, full_name, student_code, university_id, email, phone, gender, note, blacklisted, blacklist_reason) values
      (${listed}, 'Nguyễn Văn An', 'SE180001', ${uni}, 'an@fpt.edu.vn', '0901', 'MALE', 'ghi chú nội bộ', false, null),
      (${banned}, 'Lê Văn Cấm', 'SE180003', ${uni}, 'cam@fpt.edu.vn', '0903', 'MALE', null, true, 'Gian lận'),
      (${randomUUID()}, 'Phạm Đức', '22520001', ${other}, 'duc@uit.edu.vn', '0904', 'MALE', null, false, null)`;

    Object.assign(process.env, env, { DATABASE_URL: db.url, NODE_ENV: 'test', WEB_URL: 'https://kaned.vercel.app' });
    await import('express-async-errors');
    const { createApp } = await import('../src/app.js');
    const { signAccessToken } = await import('../src/lib/jwt.js');
    const server = createApp().listen(0);
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    const as = (who: string, role: string) => ({ authorization: `Bearer ${signAccessToken({ sub: who, email: `${who}@x`, role } as never)}`, 'content-type': 'application/json' });
    const json = async (r: Response) => ({ status: r.status, body: (await r.json().catch(() => null)) as Record<string, any> });

    try {
      // A student cannot make a key for personal data; an admin can.
      let r = await json(await fetch(`${base}/api-keys`, { method: 'POST', headers: as(student, 'STUDENT'), body: JSON.stringify({ name: 'Web lớp', datasets: { students: ['fullName'] } }) }));
      assert.equal(r.status, 403);
      r = await json(await fetch(`${base}/api-keys`, { method: 'POST', headers: as(admin, 'ADMIN'), body: JSON.stringify({ name: 'Phòng đào tạo', datasets: { students: ['fullName', 'studentCode', 'email'], subjects: ['code'] }, universityIds: [uni] }) }));
      assert.equal(r.status, 201);
      const { clientId, secret, key } = r.body as { clientId: string; secret: string; key: { id: string } };
      assert.match(secret, /^kds_/);

      // The secret is shown once: not in the list, not in the database.
      r = await json(await fetch(`${base}/api-keys`, { headers: as(admin, 'ADMIN') }));
      assert.ok(!JSON.stringify(r.body).includes(secret));
      const stored = await db.sql`select secret_hash from api_keys where id = ${key.id}`;
      assert.equal(stored[0]!.secret_hash.length, 64);
      assert.ok(!(await db.sql`select 1 from api_keys where secret_hash = ${secret}`).length);

      const H = { 'x-client-id': clientId, 'x-secret-key': secret };
      r = await json(await fetch(`${base}/v1/students`, { headers: H }));
      assert.equal(r.status, 200);
      assert.deepEqual(r.body.data.map((s: { studentCode: string }) => s.studentCode), ['SE180001']);
      assert.deepEqual(Object.keys(r.body.data[0]).sort(), ['email', 'fullName', 'id', 'studentCode']);
      r = await json(await fetch(`${base}/v1/students/${banned}`, { headers: H }));
      assert.equal(r.status, 404);
      r = await json(await fetch(`${base}/v1/students?fields=fullName`, { headers: H }));
      assert.deepEqual(Object.keys(r.body.data[0]).sort(), ['fullName', 'id']);
      r = await json(await fetch(`${base}/v1/students?fields=phone`, { headers: H }));
      assert.equal(r.status, 400);

      // Read only: every write method is refused and nothing changes.
      for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
        r = await json(await fetch(`${base}/v1/students/${listed}`, { method, headers: { ...H, 'content-type': 'application/json' }, body: '{}' }));
        assert.equal(r.status, 405, method);
      }
      assert.equal((await db.sql`select count(*)::int as n from students`)[0]!.n, 3);

      // A key whose owner is no longer an admin loses the personal data at once (after the 30 s cache).
      const { forgetKey } = await import('../src/modules/apiKeys/keyCache.js');
      const { hashSecret } = await import('../src/modules/apiKeys/apiKeys.service.js');
      await db.sql`update users set role = 'STUDENT' where id = ${admin}`;
      forgetKey(hashSecret(secret));
      r = await json(await fetch(`${base}/v1/students`, { headers: H }));
      assert.equal(r.status, 403);
      r = await json(await fetch(`${base}/v1/subjects`, { headers: H }));
      assert.equal(r.status, 200);

      // Revoked: refused.
      await fetch(`${base}/api-keys/${key.id}/revoke`, { method: 'POST', headers: as(admin, 'STUDENT') });
      r = await json(await fetch(`${base}/v1/subjects`, { headers: H }));
      assert.equal(r.status, 401);
      assert.equal(r.body.error.code, 'API_KEY_REVOKED');
    } finally {
      server.close();
      const { sqlClient } = await import('../src/db/index.js');
      await sqlClient.end({ timeout: 5 });
    }
  } finally {
    await db.drop();
  }
});
