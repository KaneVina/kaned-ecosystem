import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { apiEnv, tempDatabase } from './helpers.js';

const env = apiEnv();
const skip = env ? false : 'no apps/api/.env';

test('several subjects and lecturers: backfill, found once by any subject, facets, subject delete', { skip }, async () => {
  const db = await tempDatabase(env!.DATABASE_URL);
  try {
    await db.migrate('0053_document_file_versions');
    const user = randomUUID();
    const uni = randomUUID();
    const [A, B, C] = [randomUUID(), randomUUID(), randomUUID()];
    const old = randomUUID();
    await db.sql`insert into users (id, email, name, role) values (${user}, 'u@x.vn', 'U', 'ADMIN')`;
    await db.sql`insert into universities (id, code, name, name_vi, city) values (${uni}, 'TU', 'T', 'T', 'X')`;
    await db.sql`insert into subjects (id, code, name, name_vi, university_id) values (${A}, 'AAA101', 'Alpha', 'Môn Alpha', ${uni}), (${B}, 'BBB202', 'Beta', 'Môn Beta', ${uni}), (${C}, 'CCC303', 'Gamma', 'Môn Gamma', ${uni})`;
    await db.sql`insert into documents (id, title, description, type, format, file_url, file_public_id, file_bytes, year, semester, university_id, subject_id, uploader_id, lecturer)
      values (${old}, 'Tài liệu cũ', '', 'EXAM', 'PDF', 'https://x/a.pdf', 'a', 1, 2026, 'S1', ${uni}, ${C}, ${user}, 'Cô Lan')`;
    await db.migrate();
    // Backfill: the old single subject and lecturer became position 0.
    assert.deepEqual([...(await db.sql`select subject_id, position from document_subjects where document_id = ${old}`)].map((r) => [r.subject_id, r.position]), [[C, 0]]);
    assert.deepEqual([...(await db.sql`select name from document_lecturers where document_id = ${old}`)].map((r) => r.name), ['Cô Lan']);

    Object.assign(process.env, env, { DATABASE_URL: db.url, NODE_ENV: 'test' });
    const lib = await import('../src/modules/documents/documents.service.js');
    const subjectsAdmin = await import('../src/modules/admin/subjects.service.js');
    const { documentQuerySchema } = await import('@kaned/shared');
    try {
      const doc = await lib.createDocument(user, {
        title: 'Đề chung hai môn', description: '', type: 'EXAM', format: 'LINK', fileUrl: 'https://example.com/x', filePublicId: '', fileBytes: 0,
        year: 2026, semester: 'S1', subjectId: A, subjects: [{ subjectId: A }, { subjectId: B }], lecturers: [{ name: 'Thầy Minh' }, { name: 'Cô Hoa' }],
        internal: false, allowDownload: true, allowShare: true, tags: [],
      } as never);
      assert.deepEqual(doc.subjects?.map((s) => s.code), ['AAA101', 'BBB202']);
      assert.deepEqual(doc.lecturers?.map((l) => l.name), ['Thầy Minh', 'Cô Hoa']);
      assert.equal(doc.subject.code, 'AAA101');

      const q = (x: object) => documentQuerySchema.parse({ page: 1, pageSize: 24, ...x });
      for (const filter of [{ subjectId: [A] }, { subjectId: [B] }, { subjectId: [A, B] }, { q: 'BBB202' }, { q: 'Môn Beta' }, { q: 'Cô Hoa' }]) {
        const r = await lib.listDocuments(q(filter));
        assert.equal(r.items.filter((d) => d.id === doc.id).length, 1, JSON.stringify(filter));
        assert.equal(r.total, r.items.length, `total counts once: ${JSON.stringify(filter)}`);
      }
      const facets = await lib.documentFacets(q({}));
      assert.equal(facets.subjectId[A], 1);
      assert.equal(facets.subjectId[B], 1);
      assert.equal(facets.subjectId[C], 1);

      // Deleting a non-only subject unlinks it and promotes the next; deleting the only one is refused.
      await subjectsAdmin.deleteSubject(user, A);
      const [row] = await db.sql`select subject_id from documents where id = ${doc.id}`;
      assert.equal(row!.subject_id, B);
      await assert.rejects(subjectsAdmin.deleteSubject(user, B), /môn duy nhất/);
      await assert.rejects(subjectsAdmin.deleteSubject(user, C), /môn duy nhất/);
      assert.equal((await db.sql`select count(*)::int as n from documents`)[0]!.n, 2);
    } finally {
      const { sqlClient } = await import('../src/db/index.js');
      await sqlClient.end({ timeout: 5 });
    }
  } finally {
    await db.drop();
  }
});
