import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { apiEnv, tempDatabase } from './helpers.js';

const env = apiEnv();
const skip = env ? false : 'no DATABASE_URL in apps/api/.env';

test('department migration: offices come from staff office names and staff are linked by name', { skip }, async () => {
  const db = await tempDatabase(env!.DATABASE_URL);
  try {
    await db.migrate('0049_votes');
    const uni = randomUUID();
    await db.sql`insert into universities (id, code, name, name_vi, city) values (${uni}, 'TSTU', 'Test University', 'Đại học Thử', 'Cần Thơ')`;
    const staff = [
      ['S1', 'Phòng Đào tạo', 'STAFF'],
      ['S2', ' phòng đào tạo ', 'STAFF'],
      ['S3', 'Phòng Công tác sinh viên', 'STAFF'],
      ['L1', 'Kỹ thuật phần mềm', 'LECTURER'],
      ['S4', null, 'STAFF'],
    ] as const;
    for (const [code, dep, kind] of staff) {
      await db.sql`insert into lecturers (id, university_id, kind, code, full_name, department) values (${randomUUID()}, ${uni}, ${kind}, ${code}, ${'Người ' + code}, ${dep})`;
    }
    const before = await db.sql`select count(*)::int as n from lecturers`;
    await db.migrate();
    const deps = await db.sql<{ name: string }[]>`select name from departments where university_id = ${uni} order by name`;
    // Two offices: "Phòng Đào tạo" once (case and spaces forgiven), and student affairs. Lecturers' bộ môn is not an office.
    assert.equal(deps.length, 2);
    assert.ok(!deps.some((d) => /phần mềm/i.test(d.name)));
    const linked = await db.sql<{ code: string; department_id: string | null; department: string | null }[]>`select code, department_id, department from lecturers order by code`;
    const by = Object.fromEntries(linked.map((r) => [r.code, r]));
    assert.ok(by.S1!.department_id && by.S1!.department_id === by.S2!.department_id);
    assert.ok(by.S3!.department_id && by.S3!.department_id !== by.S1!.department_id);
    assert.equal(by.L1!.department_id, null);
    assert.equal(by.S4!.department_id, null);
    // Nothing lost: same rows, office text kept as the fallback.
    const after = await db.sql`select count(*)::int as n from lecturers`;
    assert.equal(after[0]!.n, before[0]!.n);
    assert.equal(by.S2!.department, ' phòng đào tạo ');
  } finally {
    await db.drop();
  }
});

test('overview endpoint: school, campuses, hero term and counts that never mix faculties with offices', { skip }, async () => {
  const db = await tempDatabase(env!.DATABASE_URL);
  try {
    await db.migrate();
    const uni = randomUUID();
    await db.sql`insert into universities (id, code, name, name_vi, city, website) values (${uni}, 'TSTU', 'Test University', 'Đại học Thử', 'Cần Thơ', 'https://example.edu')`;
    await db.sql`insert into faculties (id, university_id, code, name, name_vi) values (${randomUUID()}, ${uni}, 'IT', 'IT', 'Công nghệ thông tin')`;
    await db.sql`insert into departments (id, university_id, name) values (${randomUUID()}, ${uni}, 'Phòng Đào tạo'), (${randomUUID()}, ${uni}, 'Phòng Tài chính')`;
    await db.sql`insert into university_campuses (id, university_id, name, is_main, sort_order) values (${randomUUID()}, ${uni}, 'Cơ sở phụ', false, 1), (${randomUUID()}, ${uni}, 'Cơ sở chính', true, 5)`;
    await db.sql`insert into lecturers (id, university_id, kind, code, full_name) values (${randomUUID()}, ${uni}, 'LECTURER', 'L1', 'Giảng viên'), (${randomUUID()}, ${uni}, 'STAFF', 'S1', 'Cán bộ')`;
    const day = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
    await db.sql`insert into academic_terms (id, university_id, code, name, school_year, semester, starts_on, ends_on) values
      (${randomUUID()}, ${uni}, 'OLD', 'Old', '2024–2025', 'S1', ${day(-200)}, ${day(-100)}),
      (${randomUUID()}, ${uni}, 'NEXT', 'Next', '2026–2027', 'S2', ${day(20)}, ${day(120)}),
      (${randomUUID()}, ${uni}, 'LATER', 'Later', '2027–2028', 'S1', ${day(200)}, ${day(300)})`;
    await db.sql`insert into notices (id, title, body, deadline, kind, university_id) values
      (${randomUUID()}, 'Mine', 'x', now() + interval '2 days', 'EXAM', ${uni}),
      (${randomUUID()}, 'Everyone', 'x', now() + interval '2 days', 'EVENT', null),
      (${randomUUID()}, 'Expired', 'x', now() - interval '2 days', 'EVENT', ${uni})`;

    Object.assign(process.env, env, { DATABASE_URL: db.url, NODE_ENV: 'test' });
    const { overview } = await import('../src/modules/schoolInfo/schoolInfo.service.js');
    const o = await overview(uni);
    assert.equal(o.university.website, 'https://example.edu');
    assert.equal(o.campuses[0]!.name, 'Cơ sở chính');
    // No current term: the next upcoming one.
    assert.equal(o.term?.code, 'NEXT');
    assert.deepEqual(o.counts, { lecturers: 1, staff: 1, departments: 2, faculties: 1, campuses: 2, documents: 0, activeNotices: 2 });
    const { sqlClient } = await import('../src/db/index.js');
    await sqlClient.end({ timeout: 5 });
  } finally {
    await db.drop();
  }
});
