import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { TranscriptDto, TranscriptSummaryDto } from '@kaned/shared';
import { apiEnv, tempDatabase } from './helpers.js';

const env = apiEnv();
const skip = env ? false : 'no DATABASE_URL in apps/api/.env';

test('transcripts: private, translated in steps, gone after 3 days or when deleted, with nothing left behind', { skip }, async () => {
  const db = await tempDatabase(env!.DATABASE_URL);
  const realFetch = globalThis.fetch;
  try {
    await db.migrate();
    const { CONSENT_VERSION } = await import('@kaned/shared');
    const [me, other] = [randomUUID(), randomUUID()];
    for (const [id, email] of [[me, 'a@fpt.edu.vn'], [other, 'b@fpt.edu.vn']])
      await db.sql`insert into users (id, email, name, consent_version, student_verified_at, kaned_verified_at, kaned_verified_via) values (${id!}, ${email!}, 'A', ${CONSENT_VERSION}, now(), now(), 'CODE')`;
    Object.assign(process.env, env, { DATABASE_URL: db.url, NODE_ENV: 'test' });
    await import('express-async-errors');
    const { createApp } = await import('../src/app.js');
    const { signAccessToken } = await import('../src/lib/jwt.js');
    const { sweepTranscripts } = await import('../src/lib/retention.js');

    // The translator: upper case, and one answer that loses a line break, so that block is done line by line.
    let broken = 0;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (!url.startsWith('https://translate.googleapis.com/')) return realFetch(input as string, init);
      const q = new URL(url).searchParams.get('q')!;
      const lines = q.split('\n');
      if (lines.length > 1 && !broken++) return new Response(JSON.stringify([[[q.replaceAll('\n', ' ')]], null, 'vi']));
      return new Response(JSON.stringify([lines.map((l, i) => [l.toUpperCase() + (i < lines.length - 1 ? '\n' : '')]), null, 'vi']));
    }) as typeof fetch;

    const server = createApp().listen(0);
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/transcripts`;
    const call = (path: string, id: string, method = 'GET', body?: unknown, key?: string) =>
      realFetch(base + path, {
        method,
        headers: { authorization: `Bearer ${signAccessToken({ sub: id, email: 'x@x', role: 'STUDENT' })}`, 'content-type': 'application/json', ...(key ? { 'idempotency-key': key } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    try {
      assert.equal((await realFetch(base)).status, 401);
      const secret = 'câu bí mật của tôi';
      const input = { title: 'Bài giảng riêng', seconds: 600, lang: 'vi', lines: Array.from({ length: 300 }, (_, i) => ({ s: i * 2, e: i * 2 + 2, t: `${secret} ${i}` })) };
      assert.equal((await call('', me, 'POST', { ...input, lines: [] })).status, 400);
      const key = randomUUID();
      const made = (await (await call('', me, 'POST', input, key)).json()) as { id: string; createdAt: string; expiresAt: string };
      assert.equal(new Date(made.expiresAt).getTime() - new Date(made.createdAt).getTime() > 71.9 * 3_600_000, true);
      const again = (await (await call('', me, 'POST', input, key)).json()) as { id: string };
      assert.equal(again.id, made.id, 'the same save sent twice is kept once');

      const list = (await (await call('', me)).json()) as { items: TranscriptSummaryDto[] };
      assert.equal(list.items.length, 1);
      assert.ok(list.items[0]!.preview.startsWith(`${secret} 0 ${secret} 1`));
      assert.ok(!('lines' in list.items[0]!));
      assert.equal(((await (await call('', other)).json()) as { items: unknown[] }).items.length, 0);
      for (const [path, method] of [[`/${made.id}`, 'GET'], [`/${made.id}`, 'DELETE'], [`/${made.id}/translate`, 'POST']] as const) assert.equal((await call(path, other, method, method === 'POST' ? {} : undefined)).status, 404, `${method} by someone else`);

      let steps = 0;
      for (let left = 1; left > 0; steps++) left = ((await (await call(`/${made.id}/translate`, me, 'POST', {})).json()) as { left: number }).left;
      assert.ok(steps > 1, 'a long one takes several requests');
      const full = (await (await call(`/${made.id}`, me)).json()) as TranscriptDto;
      assert.equal(full.translated, true);
      assert.ok(full.lines.every((l) => l.v === l.t.toUpperCase()));

      // Corrections: kept, private, never overwritten by the translator; an emptied line is out and can come back.
      const edit = (edits: unknown, who = me) => call(`/${made.id}/lines`, who, 'PATCH', { edits });
      assert.equal((await edit([{ n: 0, t: 'x' }], other)).status, 404);
      assert.equal((await edit([{ n: 5000, t: 'x' }])).status, 400);
      assert.equal((await edit([])).status, 400);
      assert.equal((await edit([{ n: 0, t: ' Câu đã\n sửa ' }, { n: 1, v: 'my own words' }, { n: 2, t: '' }])).status, 204);
      const read = async () => (await (await call(`/${made.id}`, me)).json()) as TranscriptDto;
      let now = await read();
      assert.deepEqual([now.lines[0]!.t, now.lines[1]!.v, now.lines[2]!.t, now.lines.length], ['Câu đã sửa', 'my own words', '', 300]);
      assert.equal((await call(`/${made.id}/lines/0/translate`, other, 'POST', {})).status, 404);
      assert.deepEqual(await (await call(`/${made.id}/lines/0/translate`, me, 'POST', {})).json(), { v: 'CÂU ĐÃ SỬA' });
      assert.equal((await call(`/${made.id}/lines/2/translate`, me, 'POST', {})).status, 404);
      await db.sql`update transcripts set translated = false, lines = jsonb_set(jsonb_set(lines, '{4}', (lines->4) - 'v'), '{7}', (lines->7) - 'v')`;
      // Line 7 is corrected by hand while the translator works on 4 and 7.
      const working = call(`/${made.id}/translate`, me, 'POST', {});
      const [, r] = await Promise.all([edit([{ n: 7, v: 'by hand' }]), working]);
      assert.equal(((await r.json()) as { left: number }).left, 0);
      now = await read();
      assert.deepEqual([now.translated, now.lines[1]!.v, now.lines[4]!.v, now.lines[7]!.v], [true, 'my own words', now.lines[4]!.t.toUpperCase(), 'by hand']);

      // One day over: not served any more, even before the sweep, and the sweep removes the row.
      await db.sql`update transcripts set expires_at = now() - interval '1 second'`;
      assert.equal((await call(`/${made.id}`, me)).status, 404);
      assert.equal(((await (await call('', me)).json()) as { items: unknown[] }).items.length, 0);
      assert.equal(await sweepTranscripts(), 1);

      // Deleted by its owner: the row is gone, and neither the activity log nor the idempotency ledger holds the text.
      const second = (await (await call('', me, 'POST', input, randomUUID())).json()) as { id: string };
      assert.equal((await call(`/${second.id}`, me, 'DELETE')).status, 204);
      await new Promise((r) => setTimeout(r, 200));
      const [n] = await db.sql<{ n: number }[]>`select count(*)::int as n from transcripts`;
      assert.equal(n!.n, 0);
      const left = JSON.stringify([await db.sql`select * from user_events`, await db.sql`select * from idempotency_keys`]);
      assert.ok(left.includes('transcribe'), 'the use is logged');
      assert.ok(!left.includes(secret) && !left.includes(input.title), 'but not the text or the name');
    } finally {
      server.close();
    }
  } finally {
    globalThis.fetch = realFetch;
    await db.drop();
  }
});
