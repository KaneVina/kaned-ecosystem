import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { apiEnv, tempDatabase } from './helpers.js';

const env = apiEnv();
const skip = env ? false : 'no DATABASE_URL in apps/api/.env';

test('a student code held by another account moves only with a code made on that account', { skip }, async () => {
  const db = await tempDatabase(env!.DATABASE_URL);
  try {
    await db.migrate();
    const { CONSENT_VERSION } = await import('@kaned/shared');
    const uni = randomUUID();
    await db.sql`insert into universities (id, code, name, name_vi, city) values (${uni}, 'FPTU', 'FPT University', 'Trường Đại học FPT', 'Cần Thơ')`;
    const rec = randomUUID();
    await db.sql`insert into students (id, full_name, student_code, university_id) values (${rec}, 'Nguyễn Văn Minh', 'CE181578', ${uni})`;
    const [old, fresh, friend, inviter, third] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    await db.sql`insert into users (id, email, name, consent_version, kaned_verified_at, kaned_verified_via) values (${inviter}, 'inviter@fpt.edu.vn', 'Inviter', ${CONSENT_VERSION}, now(), 'LEGACY')`;
    await db.sql`insert into users (id, email, name, consent_version, university_id, student_code, student_record_id, student_verified_at, kaned_verified_at, kaned_verified_via, invited_by_id)
      values (${old}, 'minhnv.old@fpt.edu.vn', 'Minh', ${CONSENT_VERSION}, ${uni}, 'CE181578', ${rec}, now(), now(), 'CODE', ${inviter})`;
    await db.sql`insert into users (id, email, name, consent_version, student_verified_at, kaned_verified_at, kaned_verified_via) values (${friend}, 'friend@fpt.edu.vn', 'Friend', ${CONSENT_VERSION}, now(), now(), 'CODE')`;
    await db.sql`insert into users (id, email, name, consent_version) values (${fresh}, 'minh.new@gmail.com', 'New', ${CONSENT_VERSION}), (${third}, 'third@gmail.com', 'Third', ${CONSENT_VERSION})`;

    Object.assign(process.env, env, { DATABASE_URL: db.url, NODE_ENV: 'test' });
    await import('express-async-errors');
    const { createApp } = await import('../src/app.js');
    const { signAccessToken } = await import('../src/lib/jwt.js');
    const server = createApp().listen(0);
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    const call = (path: string, id: string, body?: unknown) =>
      fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { authorization: `Bearer ${signAccessToken({ sub: id, email: `${id}@x`, role: 'STUDENT' })}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    type Err = { error: { code: string; message: string; fields?: Record<string, string> } };
    try {
      const taken = await call('/auth/verify/student', fresh, { universityId: uni, studentCode: 'ce181578' });
      assert.equal(taken.status, 409);
      const t = (await taken.json()) as Err;
      assert.equal(t.error.code, 'STUDENT_TAKEN');
      assert.equal(t.error.fields?.owner, 'm***d@fpt.edu.vn', 'the holder is named only by a masked address');

      // A friend's code does not move it; only the holder's does.
      const friendCode = ((await (await call('/auth/verify/invite', friend, {})).json()) as { code: string }).code;
      const wrong = await call('/auth/verify/claim', fresh, { universityId: uni, studentCode: 'CE181578', code: friendCode });
      assert.equal(((await wrong.json()) as Err).error.code, 'CODE_INVALID');

      const ownCode = ((await (await call('/auth/verify/invite', old, {})).json()) as { code: string }).code;
      const ok = await call('/auth/verify/claim', fresh, { universityId: uni, studentCode: 'CE181578', code: ownCode.toLowerCase() });
      assert.equal(ok.status, 200);
      const u = ((await ok.json()) as { user: { name: string; studentCode: string; verification: { student: boolean; kaned: boolean; via: string; invitedBy: { id: string } | null } } }).user;
      assert.deepEqual([u.verification.student, u.verification.kaned, u.verification.via], [true, true, 'MOVED']);
      assert.equal(u.name, 'Nguyễn Văn Minh', 'the profile is filled from the roster');
      assert.equal(u.verification.invitedBy?.id, inviter, 'who brought the person in carries over');
      assert.equal((await call('/notifications', fresh)).status, 200);

      // The older account gave the code up and must verify again.
      const [o] = await db.sql<{ r: string | null; s: Date | null }[]>`select student_record_id as r, student_verified_at as s from users where id = ${old}`;
      assert.deepEqual([o!.r, o!.s], [null, null]);
      assert.equal((await call('/notifications', old)).status, 403);

      // The code was used up, and the new account now holds the student code.
      const again = await call('/auth/verify/claim', third, { universityId: uni, studentCode: 'CE181578', code: ownCode });
      assert.equal(((await again.json()) as Err).error.code, 'CODE_INVALID');
    } finally {
      server.close();
    }
  } finally {
    await db.drop();
  }
});
