import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { OfflineManifestDto, OfflineStatusDto } from '@kaned/shared';
import { apiEnv, tempDatabase } from './helpers.js';

const env = apiEnv();
const skip = env ? false : 'no DATABASE_URL in apps/api/.env';
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

test('offline copies: pieces with their sums, the same rules as a download, never a cut-short file, never another host', { skip }, async () => {
  const db = await tempDatabase(env!.DATABASE_URL);
  // Kaned's storage, for the test: a 9 MB file, one that breaks off half way, one that redirects elsewhere.
  const body = randomBytes(9_000_123);
  let reads = 0;
  const files = createServer((req, res) => {
    if (req.url === '/ok.docx') {
      reads++;
      res.writeHead(200, { 'content-length': body.length }).end(body);
    } else if (req.url === '/cut.pdf') {
      res.writeHead(200, { 'content-length': body.length });
      res.write(body.subarray(0, 100_000), () => res.destroy());
    } else if (req.url === '/away.pdf') res.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data' }).end();
    else if (req.url === '/empty.pdf') res.writeHead(200, { 'content-length': 0 }).end();
    else res.writeHead(404).end();
  }).listen(0, '127.0.0.1');
  await new Promise((r) => files.once('listening', r));
  const host = `http://127.0.0.1:${(files.address() as AddressInfo).port}`;
  try {
    await db.migrate();
    const { CONSENT_VERSION, OFFLINE_PIECE_BYTES } = await import('@kaned/shared');
    const [uni, subject, admin, student, friend] = Array.from({ length: 5 }, () => randomUUID()) as [string, string, string, string, string];
    await db.sql`insert into universities (id, code, name, name_vi, city) values (${uni}, 'FPTU', 'FPT', 'FPT', 'Cần Thơ')`;
    await db.sql`insert into subjects (id, code, name, name_vi, credits, university_id) values (${subject}, 'PRJ301', 'Java Web', 'Java Web', 3, ${uni})`;
    for (const [id, role] of [[admin, 'ADMIN'], [student, 'STUDENT'], [friend, 'STUDENT']] as const)
      await db.sql`insert into users (id, email, name, role, consent_version, student_verified_at, kaned_verified_at) values (${id}, ${`${id}@fpt.edu.vn`}, 'Người dùng', ${role}, ${CONSENT_VERSION}, now(), now())`;
    const add = async (id: string, file: string, extra: { format?: string; internal?: boolean; download?: boolean; visibility?: string } = {}) =>
      db.sql`insert into documents (id, title, description, type, format, file_url, file_public_id, file_bytes, internal, allow_download, visibility, year, semester, university_id, subject_id, uploader_id)
        values (${id}, ${`Tài liệu ${id}`}, '', 'EXAM', ${extra.format ?? 'PDF'}, ${file.startsWith('http') ? file : `${host}/${file}`}, 'x', 1, ${extra.internal ?? false}, ${extra.download ?? true}, ${extra.visibility ?? 'public'}, 2026, 'S1', ${uni}, ${subject}, ${admin})`;
    await add('ok', 'ok.docx', { format: 'DOCX' });
    await add('cut', 'cut.pdf');
    await add('away', 'away.pdf');
    await add('empty', 'empty.pdf');
    await add('outside', 'http://169.254.169.254/latest/meta-data');
    await add('link', 'https://example.com', { format: 'LINK' });
    await add('locked', 'ok.docx', { internal: true, download: false });
    await add('private', 'ok.docx', { visibility: 'private' });

    Object.assign(process.env, env, { DATABASE_URL: db.url, NODE_ENV: 'test' });
    await import('express-async-errors');
    const { createApp } = await import('../src/app.js');
    const { signAccessToken } = await import('../src/lib/jwt.js');
    const server = createApp().listen(0);
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/documents`;
    const token = (id: string, role: 'ADMIN' | 'STUDENT') => signAccessToken({ sub: id, email: `${id}@fpt.edu.vn`, role } as never);
    const tokens = { admin: token(admin, 'ADMIN'), student: token(student, 'STUDENT'), friend: token(friend, 'STUDENT') };
    const get = (path: string, who: keyof typeof tokens | null = 'student') => fetch(`${base}${path}`, { headers: who ? { Authorization: `Bearer ${tokens[who]}` } : {} });
    try {
      const r = await get('/ok/offline');
      assert.equal(r.status, 200);
      const m = (await r.json()) as OfflineManifestDto;
      assert.deepEqual([m.bytes, m.pieces.length, m.pieceBytes, m.ext, m.sha256], [body.length, 3, OFFLINE_PIECE_BYTES, 'docx', sha(body)]);
      assert.ok(!JSON.stringify(m).includes('127.0.0.1'), 'the storage address stays on the server');
      const got: Uint8Array[] = [];
      for (let i = 0; i < 3; i++) {
        const p = await get(`/ok/offline/${i}?f=${m.fingerprint}`);
        assert.match(p.headers.get('cache-control') ?? '', /no-store/);
        assert.equal(p.headers.get('content-encoding'), null);
        const b = new Uint8Array(await p.arrayBuffer());
        assert.equal(sha(b), m.pieces[i]);
        got.push(b);
      }
      assert.ok(Buffer.concat(got).equals(body));
      assert.equal(reads, 1, 'storage is read once for the whole file');
      assert.equal((await get(`/ok/offline/3?f=${m.fingerprint}`)).status, 400);
      assert.equal((await get('/ok/offline/0?f=other')).status, 409, 'a replaced file is not mixed with the old one');
      await get('/ok/offline?repair=1');
      const [n] = await db.sql<{ downloads: number }[]>`select downloads from documents where id = 'ok'`;
      assert.equal(n!.downloads, 1, 'a repair is not another download');

      // The rules of an ordinary download.
      assert.equal((await get('/ok/offline', null)).status, 401);
      for (const id of ['locked', 'private']) for (const tail of ['', `/0?f=${m.fingerprint}`]) assert.equal((await get(`/${id}/offline${tail}`)).status, 403, id + tail);
      assert.equal((await get('/locked/offline', 'admin')).status, 200);
      assert.equal((await get('/link/offline')).status, 400);
      assert.equal((await get('/nothing/offline')).status, 404);
      await db.sql`insert into content_viewers (kind, item_id, user_id) values ('document', 'private', ${friend})`;
      assert.equal((await get('/private/offline', 'friend')).status, 200);

      // A file that is not whole, or not Kaned's, is refused.
      for (const id of ['cut', 'empty']) assert.equal((await get(`/${id}/offline`)).status, 502, id);
      for (const id of ['away', 'outside']) assert.equal((await get(`/${id}/offline`)).status, 400, id);

      // What became of copies already on a device.
      const mine = (await (await get('/private/offline', 'friend')).json()) as OfflineManifestDto;
      const status = async (who: 'student' | 'friend', ids: string[]) =>
        Object.fromEntries(((await (await get(`/offline/status?ids=${ids.join(',')}`, who)).json()) as OfflineStatusDto).items.map((x) => [x.id, x.state]));
      assert.deepEqual(await status('friend', [`ok:${m.fingerprint}`, 'ok2:x', `private:${mine.fingerprint}`]), { ok: 'same', ok2: 'gone', private: 'same' });
      await db.sql`delete from content_viewers`;
      await db.sql`update documents set file_url = ${`${host}/new.docx`} where id = 'ok'`;
      assert.deepEqual(await status('friend', [`ok:${m.fingerprint}`, `private:${mine.fingerprint}`]), { ok: 'changed', private: 'revoked' });
      await db.sql`update documents set status = 'REMOVED' where id = 'ok'`;
      assert.deepEqual(await status('student', [`ok:${m.fingerprint}`]), { ok: 'gone' });
      assert.deepEqual(await status('student', []), {});
    } finally {
      server.close();
      const { sqlClient } = await import('../src/db/index.js');
      await sqlClient.end({ timeout: 5 });
    }
  } finally {
    files.close();
    await db.drop();
  }
});
