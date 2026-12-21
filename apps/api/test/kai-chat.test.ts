import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { apiEnv, tempDatabase } from './helpers.js';

const env = apiEnv();
const skip = env ? false : 'no DATABASE_URL in apps/api/.env';

/** A stand-in for an OpenAI-compatible provider: answers each call with the next scripted stream. */
function fakeProvider(script: Array<(body: Record<string, unknown>) => unknown[]>) {
  const seen: Array<Record<string, unknown>> = [];
  const server = createServer(async (req: IncomingMessage, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    const body = JSON.parse(raw) as Record<string, unknown>;
    seen.push({ ...body, auth: req.headers.authorization, url: req.url });
    const step = script[seen.length - 1];
    if (!step) {
      res.writeHead(500).end('no more script');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const chunk of step(body)) res.write(`data: ${JSON.stringify(chunk)}\n\n`);
    res.end('data: [DONE]\n\n');
  });
  return { server, seen };
}
const text = (t: string) => ({ choices: [{ delta: { content: t } }] });

test('Kai chat: tool calls look up the subject, the answer streams, cards and the daily limit', { skip }, async () => {
  const db = await tempDatabase(env!.DATABASE_URL);
  const provider = fakeProvider([
    // 1. A word, then a tool call split across chunks, with a provider extra to echo back.
    () => [
      text('Để mình xem môn này. '),
      { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'get_subject', arguments: '{"code":' } }] } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"pro192"}' }, extra_content: { google: { thought_signature: 'sig' } } }] }, finish_reason: 'tool_calls' }] },
    ],
    // 2. The answer.
    () => [text('**PRO192** có '), text('3 tín chỉ.'), { choices: [{ delta: {}, finish_reason: 'stop' }] }],
    // 3. A plain answer, no tools.
    () => [text('Chào bạn!')],
  ]);
  provider.server.listen(0);
  try {
    await db.migrate();
    const { CONSENT_VERSION } = await import('@kaned/shared');
    const uni = randomUUID();
    await db.sql`insert into universities (id, code, name, name_vi, city) values (${uni}, 'FPTU', 'FPT University', 'Trường Đại học FPT', 'Cần Thơ')`;
    await db.sql`insert into subjects (id, code, name, name_vi, university_id, credits, description) values (${randomUUID()}, 'PRO192', 'Object-Oriented Programming', 'Lập trình hướng đối tượng', ${uni}, 3, 'Java OOP')`;
    const me = randomUUID();
    await db.sql`insert into users (id, email, name, consent_version, university_id, student_verified_at, kaned_verified_at, kaned_verified_via) values (${me}, 'me@fpt.edu.vn', 'Trần Bảo Ngọc', ${CONSENT_VERSION}, ${uni}, now(), now(), 'CODE')`;

    Object.assign(process.env, env, {
      DATABASE_URL: db.url,
      NODE_ENV: 'test',
      AI_API_KEY: 'test-key',
      AI_BASE_URL: `http://127.0.0.1:${(provider.server.address() as AddressInfo).port}/v1`,
      AI_MODEL: 'fake-model',
      AI_DAILY_LIMIT: '2',
    });
    await import('express-async-errors');
    const { createApp } = await import('../src/app.js');
    const { signAccessToken } = await import('../src/lib/jwt.js');
    const server = createApp().listen(0);
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    const token = signAccessToken({ sub: me, email: 'me@fpt.edu.vn', role: 'STUDENT' });
    const ask = async (q: string) => {
      const r = await fetch(`${base}/assistant/chat`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: q }], path: '/app/subjects' }),
      });
      assert.equal(r.status, 200);
      assert.match(r.headers.get('content-type') ?? '', /ndjson/);
      return (await r.text()).trim().split('\n').map((l) => JSON.parse(l) as { t: string; [k: string]: unknown });
    };
    try {
      const config = (await (await fetch(`${base}/assistant/config`)).json()) as { ai: boolean; model: string };
      assert.deepEqual([config.ai, config.model], [true, 'fake-model']);

      const events = await ask('PRO192 có mấy tín chỉ?');
      const said = events.filter((e) => e.t === 'delta').map((e) => e.text).join('');
      assert.equal(said, 'Để mình xem môn này. **PRO192** có 3 tín chỉ.');
      const step = events.find((e) => e.t === 'step') as { step: { tool: string; label: string } };
      assert.equal(step.step.tool, 'get_subject');
      assert.match(step.step.label, /PRO192/);
      const cards = events.find((e) => e.t === 'cards') as { subjects: Array<{ code: string }> };
      assert.equal(cards.subjects[0]!.code, 'PRO192');
      const done = events.at(-1) as { t: string; model: string; left: number };
      assert.deepEqual([done.t, done.model, done.left], ['done', 'fake-model', 1]);

      // What the provider was sent.
      const [first, second] = provider.seen;
      assert.equal(first!.auth, 'Bearer test-key');
      assert.equal(first!.url, '/v1/chat/completions');
      assert.equal(first!.model, 'fake-model');
      assert.ok((first!.tools as unknown[]).length >= 4, 'the tools are offered');
      const sys = (first!.messages as Array<{ role: string; content: string }>)[0]!;
      assert.equal(sys.role, 'system');
      assert.match(sys.content, /Trần Bảo Ngọc/);
      assert.match(sys.content, /\/app\/tools\/gpa/, 'the site map is in the prompt');
      assert.match(sys.content, /\/app\/subjects\b/, 'the current page is in the prompt');
      const msgs = second!.messages as Array<{ role: string; content: string | null; tool_calls?: Array<Record<string, unknown>> }>;
      const call = msgs.find((m) => m.role === 'assistant')!;
      assert.equal(call.tool_calls![0]!.id, 'call_1');
      assert.deepEqual(call.tool_calls![0]!.extra_content, { google: { thought_signature: 'sig' } }, 'provider extras go back untouched');
      const result = msgs.find((m) => m.role === 'tool')!;
      const subject = JSON.parse(result.content!) as { code: string; credits: number; description: string };
      assert.deepEqual([subject.code, subject.credits, subject.description], ['PRO192', 3, 'Java OOP']);

      // A second question, then the daily limit.
      assert.equal((await ask('chào')).filter((e) => e.t === 'delta').map((e) => e.text).join(''), 'Chào bạn!');
      const limited = await ask('thêm một câu');
      assert.deepEqual([limited[0]!.t, limited[0]!.code], ['error', 'AI_LIMIT']);
      assert.equal(provider.seen.length, 3, 'a question over the limit never reaches the provider');

      // Signed out: no chat.
      const anon = await fetch(`${base}/assistant/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'x' }] }) });
      assert.equal(anon.status, 401);
    } finally {
      server.close();
    }
  } finally {
    provider.server.close();
    await db.drop();
  }
});
