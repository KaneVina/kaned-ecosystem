import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { apiEnv, tempDatabase } from './helpers.js';

const env = apiEnv();
const skip = env ? false : 'no apps/api/.env';

test('file history: replace records the old file, delete keeps the current one, references are found anywhere', { skip }, async () => {
  const db = await tempDatabase(env!.DATABASE_URL);
  try {
    await db.migrate();
    const admin = randomUUID();
    const uni = randomUUID();
    const subj = randomUUID();
    const doc = randomUUID();
    await db.sql`insert into users (id, email, name, role, avatar_url) values (${admin}, 'a@x.vn', 'Admin', 'ADMIN', 'https://res.cloudinary.com/demo/image/upload/v1/kaned/u/avatar-aaaaaaaaaaaa.jpg')`;
    await db.sql`insert into universities (id, code, name, name_vi, city) values (${uni}, 'TU', 'T', 'T', 'X')`;
    await db.sql`insert into subjects (id, code, name, name_vi, university_id) values (${subj}, 'ABC101', 'A', 'A', ${uni})`;
    await db.sql`insert into documents (id, title, description, type, format, file_url, file_public_id, file_bytes, year, semester, university_id, subject_id, uploader_id)
      values (${doc}, 'Đề thi', '', 'EXAM', 'PDF', 'https://res.cloudinary.com/demo/raw/upload/v1/kaned/u/old-111111111111.pdf', 'kaned/u/old-111111111111.pdf', 100, 2026, 'S1', ${uni}, ${subj}, ${admin})`;

    Object.assign(process.env, env, { DATABASE_URL: db.url, NODE_ENV: 'test', CLOUDINARY_CLOUD_NAME: '', CLOUDINARY_API_KEY: '', CLOUDINARY_API_SECRET: '' });
    const docs = await import('../src/modules/admin/documents.service.js');
    const fh = await import('../src/modules/admin/fileHistory.service.js');
    const { isReferenced } = await import('@kaned/shared');
    try {
      await docs.updateDocument(admin, 'ADMIN', doc, { replaceFile: { format: 'PDF', fileUrl: 'https://res.cloudinary.com/demo/raw/upload/v2/kaned/u/new-222222222222.pdf', filePublicId: 'kaned/u/new-222222222222.pdf', fileBytes: 200, pages: 3 } } as never);
      const h = await fh.history(doc);
      assert.equal(h.versions.length, 1);
      assert.match(h.versions[0]!.fileUrl, /old-111111111111/);
      assert.equal(h.versions[0]!.replacedBy?.id, admin);
      assert.match(h.current.fileUrl, /new-222222222222/);

      // Reference check over every table: the avatar, the current file and the old version are all in use.
      const refs = await fh.storedRefs();
      assert.equal(isReferenced('kaned/u/avatar-aaaaaaaaaaaa', refs), true);
      assert.equal(isReferenced('kaned/u/new-222222222222.pdf', refs), true);
      assert.equal(isReferenced('kaned/u/old-111111111111.pdf', refs), true);
      assert.equal(isReferenced('kaned/u/lost-333333333333.pdf', refs), false);

      // Deleting versions never touches the current file; with no storage configured the delete succeeds.
      const r = await fh.deleteVersions(admin, doc, { all: true });
      assert.equal(r.deleted.length, 1);
      assert.equal((await fh.history(doc)).versions.length, 0);
      const [cur] = await db.sql`select file_public_id from documents where id = ${doc}`;
      assert.equal(cur!.file_public_id, 'kaned/u/new-222222222222.pdf');

      // A version row goes with its document.
      await docs.updateDocument(admin, 'ADMIN', doc, { replaceFile: { format: 'PDF', fileUrl: 'https://x/raw/upload/kaned/u/third-444444444444.pdf', filePublicId: 'kaned/u/third-444444444444.pdf', fileBytes: 1 } } as never);
      await docs.deleteDocument(admin, doc);
      assert.equal((await db.sql`select 1 from document_file_versions where document_id = ${doc}`).length, 0);
    } finally {
      const { sqlClient } = await import('../src/db/index.js');
      await sqlClient.end({ timeout: 5 });
    }
  } finally {
    await db.drop();
  }
});
