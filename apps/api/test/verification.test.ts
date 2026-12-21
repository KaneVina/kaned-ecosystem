import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { apiEnv, tempDatabase } from './helpers.js';

const env = apiEnv();
const skip = env ? false : 'no DATABASE_URL in apps/api/.env';

interface Me {
  user: { name: string; studentCode: string | null; birthDate: string | null; phone: string | null; universityId: string | null; verification: { required: boolean; student: boolean; kaned: boolean; via: string | null; invitedBy: { id: string; name: string } | null } };
}

test('two-step verification: roster match fills the profile, a 5-minute single-use code from a member, the gate, admin approval', { skip }, async () => {
  const db = await tempDatabase(env!.DATABASE_URL);
  try {
    // Accounts from before verification (created before the migration) keep working: step 2 counts as done.
    await db.migrate('0061_students_links');
    const { CONSENT_VERSION } = await import('@kaned/shared');
    const uni = randomUUID();
    const other = randomUUID();
    await db.sql`insert into universities (id, code, name, name_vi, city) values (${uni}, 'FPTU', 'FPT University', 'Trường Đại học FPT', 'Cần Thơ'), (${other}, 'UIT', 'UIT', 'UIT', 'HCM')`;
    const oldMatch = randomUUID();
    const oldNoMatch = randomUUID();
    await db.sql`insert into users (id, email, name, consent_version, university_id, student_code) values
      (${oldMatch}, 'old.match@fpt.edu.vn', 'Old Match', ${CONSENT_VERSION}, ${uni}, 'ce180001'),
      (${oldNoMatch}, 'old.none@fpt.edu.vn', 'Old None', ${CONSENT_VERSION}, ${uni}, 'CE189999')`;
    const rec = (code: string, extra: Partial<Record<string, string | boolean>> = {}) => ({
      id: randomUUID(), full_name: `SV ${code}`, student_code: code, university_id: uni, email: null as string | null, phone: null as string | null,
      gender: null as string | null, birth_date: null as string | null, blacklisted: false, ...extra,
    });
    const rows = [
      rec('CE180001'),
      rec('CE181578', { full_name: 'Nguyễn Văn Minh', email: 'minh.personal@gmail.com', phone: '0901234567', gender: 'MALE', birth_date: '2004-05-06' }),
      rec('CE182222', { blacklisted: true }),
      rec('CE183333'),
    ];
    for (const r of rows) {
      await db.sql`insert into students (id, full_name, student_code, university_id, email, phone, gender, birth_date, blacklisted) values (${r.id}, ${r.full_name}, ${r.student_code}, ${r.university_id}, ${r.email}, ${r.phone}, ${r.gender}, ${r.birth_date}, ${r.blacklisted})`;
    }
    await db.migrate();
    const [om] = await db.sql<{ s: Date | null; k: string | null }[]>`select student_verified_at as s, kaned_verified_via as k from users where id = ${oldMatch}`;
    assert.ok(om!.s, 'an older account whose code is on the roster is verified by the migration');
    assert.equal(om!.k, 'LEGACY');
    const [on] = await db.sql<{ s: Date | null; k: string | null }[]>`select student_verified_at as s, kaned_verified_via as k from users where id = ${oldNoMatch}`;
    assert.equal(on!.s, null, 'no roster match: step 1 is still asked');
    assert.equal(on!.k, 'LEGACY');

    // A new student and an admin.
    const fresh = randomUUID();
    const second = randomUUID();
    const admin = randomUUID();
    await db.sql`insert into users (id, email, name, consent_version) values (${fresh}, 'fresh@gmail.com', 'Fresh', ${CONSENT_VERSION}), (${second}, 'second@gmail.com', 'Second', ${CONSENT_VERSION})`;
    await db.sql`insert into users (id, email, name, consent_version, role) values (${admin}, 'admin@kaned.vn', 'Admin', ${CONSENT_VERSION}, 'ADMIN')`;

    Object.assign(process.env, env, { DATABASE_URL: db.url, NODE_ENV: 'test' });
    await import('express-async-errors');
    const { createApp } = await import('../src/app.js');
    const { signAccessToken } = await import('../src/lib/jwt.js');
    const server = createApp().listen(0);
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    const call = (path: string, id: string, init: RequestInit = {}, role = 'STUDENT') =>
      fetch(base + path, { ...init, headers: { authorization: `Bearer ${signAccessToken({ sub: id, email: `${id}@x`, role: role as 'STUDENT' })}`, 'content-type': 'application/json', ...(init.headers ?? {}) } });
    // Admin writes carry an Idempotency-Key, as the web client sends.
    const post = (path: string, id: string, body: unknown, role?: string) =>
      call(path, id, { method: 'POST', body: JSON.stringify(body), headers: path.startsWith('/admin') ? { 'idempotency-key': randomUUID() } : {} }, role);
    const code = async (r: Response) => ((await r.json()) as { error: { code: string } }).error.code;
    try {
      // The gate: everything but /auth/* and the list of schools.
      const gated = await call('/notifications', fresh);
      assert.equal(gated.status, 403);
      assert.equal(await code(gated), 'VERIFY_REQUIRED');
      assert.equal((await call('/auth/me', fresh)).status, 200);
      assert.equal((await call('/catalog/universities', fresh)).status, 200);
      assert.equal((await call('/notifications', oldNoMatch)).status, 403, 'an older account without a roster match must verify too');
      assert.equal((await call('/notifications', oldMatch)).status, 200);
      assert.equal((await call('/notifications', admin, {}, 'ADMIN')).status, 200, 'staff are not asked');

      // Step 2 before step 1 is refused.
      assert.equal(await code(await post('/auth/verify/code', fresh, { code: 'AB3CD' })), 'STUDENT_FIRST');

      // Step 1: wrong school, unknown code, blocked record, then a match (lower case and spaces are fine).
      assert.equal((await post('/auth/verify/student', fresh, { universityId: other, studentCode: 'CE181578' })).status, 404);
      assert.equal((await post('/auth/verify/student', fresh, { universityId: uni, studentCode: 'CE000000' })).status, 404);
      assert.equal(await code(await post('/auth/verify/student', fresh, { universityId: uni, studentCode: 'CE182222' })), 'STUDENT_BLOCKED');
      assert.equal(await code(await post('/auth/verify/student', second, { universityId: uni, studentCode: 'CE180001' })), 'STUDENT_TAKEN', 'one account per roster record');
      const s1 = await post('/auth/verify/student', fresh, { universityId: uni, studentCode: ' ce18 1578 ' });
      assert.equal(s1.status, 200);
      const me1 = ((await s1.json()) as Me).user;
      assert.equal(me1.verification.student, true);
      assert.equal(me1.verification.kaned, false);
      // The roster fills the profile.
      assert.equal(me1.name, 'Nguyễn Văn Minh');
      assert.equal(me1.studentCode, 'CE181578');
      assert.equal(me1.birthDate, '2004-05-06');
      assert.equal(me1.phone, '0901234567');
      assert.equal(me1.universityId, uni);
      const [se] = await db.sql<{ e: string | null }[]>`select secondary_email as e from users where id = ${fresh}`;
      assert.equal(se!.e, 'minh.personal@gmail.com');
      assert.equal((await call('/notifications', fresh)).status, 403, 'still gated until step 2');

      // A member's code: only verified members may make one; the newest replaces the older.
      assert.equal((await post('/auth/verify/invite', fresh, {})).status, 403);
      const c1 = (await (await post('/auth/verify/invite', oldMatch, {})).json()) as { code: string; expiresAt: string };
      assert.match(c1.code, /^[A-HJKMNP-Z2-9]{5}$/);
      assert.ok(/[A-Z]/.test(c1.code) && /\d/.test(c1.code));
      const left = Date.parse(c1.expiresAt) - Date.now();
      assert.ok(left > 290_000 && left <= 300_000, `5 minutes, got ${left}`);
      const c2 = (await (await post('/auth/verify/invite', oldMatch, {})).json()) as { code: string };
      const mine = (await (await call('/auth/verify/invite', oldMatch)).json()) as { active: { code: string } | null; invited: number };
      assert.equal(mine.active?.code, c2.code);
      if (c1.code !== c2.code) assert.equal(await code(await post('/auth/verify/code', fresh, { code: c1.code })), 'CODE_INVALID', 'the older code stopped working');

      // Wrong code, then the right one (typed in lower case).
      assert.equal(await code(await post('/auth/verify/code', fresh, { code: 'ZZ99Z' })), 'CODE_INVALID');
      const ok = await post('/auth/verify/code', fresh, { code: c2.code.toLowerCase() });
      assert.equal(ok.status, 200);
      const me2 = ((await ok.json()) as Me).user;
      assert.equal(me2.verification.kaned, true);
      assert.equal(me2.verification.via, 'CODE');
      assert.equal(me2.verification.invitedBy?.id, oldMatch);
      assert.equal((await call('/notifications', fresh)).status, 200, 'the gate opens at once');
      assert.equal(((await (await call('/auth/verify/invite', oldMatch)).json()) as { invited: number }).invited, 1);

      // A code works once.
      await db.sql`update users set student_verified_at = now(), student_record_id = (select id from students where student_code = 'CE183333') where id = ${second}`;
      assert.equal(await code(await post('/auth/verify/code', second, { code: c2.code })), 'CODE_INVALID');
      // An expired code is refused.
      const c3 = (await (await post('/auth/verify/invite', fresh, {})).json()) as { code: string };
      await db.sql`update invite_codes set expires_at = now() - interval '1 second' where code = ${c3.code}`;
      assert.equal(await code(await post('/auth/verify/code', second, { code: c3.code })), 'CODE_INVALID');
      // One's own code is refused.
      const own = (await (await post('/auth/verify/invite', fresh, {})).json()) as { code: string };
      await db.sql`update users set kaned_verified_at = null, kaned_verified_via = null where id = ${fresh}`;
      assert.equal(await code(await post('/auth/verify/code', fresh, { code: own.code })), 'CODE_OWN');
      await db.sql`update users set kaned_verified_at = now(), kaned_verified_via = 'CODE' where id = ${fresh}`;

      // An admin's code: the account counts as invited by the admin.
      assert.equal((await post('/admin/invite-codes', fresh, {})).status, 403);
      const acRes = await post('/admin/invite-codes', admin, {}, 'ADMIN');
      const ac = (await acRes.json()) as { code: string };
      assert.equal(acRes.status, 201, JSON.stringify(ac));
      const vr = await post('/auth/verify/code', second, { code: ac.code });
      const vb = (await vr.json()) as Me;
      assert.equal(vr.status, 200, JSON.stringify(vb));
      const viaAdmin = vb.user;
      assert.equal(viaAdmin.verification.invitedBy?.id, admin);

      // Admin approval by hand: both steps done.
      const approved = await post(`/admin/users/${oldNoMatch}/verify`, admin, {}, 'ADMIN');
      assert.equal(approved.status, 200);
      const st = (await approved.json()) as { studentVerifiedAt: string | null; kanedVerifiedAt: string | null };
      assert.ok(st.studentVerifiedAt && st.kanedVerifiedAt);
      assert.equal((await call('/notifications', oldNoMatch)).status, 200);

      // Guessing is limited.
      const { resetTries } = await import('../src/modules/auth/verify.service.js');
      resetTries();
      const guesser = randomUUID();
      await db.sql`insert into users (id, email, name, consent_version) values (${guesser}, 'g@gmail.com', 'G', ${CONSENT_VERSION})`;
      let last = 0;
      for (let i = 0; i < 9; i++) last = (await post('/auth/verify/student', guesser, { universityId: uni, studentCode: `XX00000${i}` })).status;
      assert.equal(last, 429);
    } finally {
      server.close();
      const { sqlClient } = await import('../src/db/index.js');
      await sqlClient.end({ timeout: 5 });
    }
  } finally {
    await db.drop();
  }
});
