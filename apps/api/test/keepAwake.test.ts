import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { keepAwake } from '../src/lib/keepAwake.js';

test('keepAwake calls /health?db=1 on the given address at each interval, and stops when told', async () => {
  const hits: string[] = [];
  const server = http.createServer((req, res) => {
    hits.push(req.url ?? '');
    res.end('{"status":"ok"}');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as AddressInfo;
  const stop = keepAwake(`http://127.0.0.1:${port}`, 40);
  await new Promise((r) => setTimeout(r, 190));
  stop();
  const seen = hits.length;
  await new Promise((r) => setTimeout(r, 120));
  server.close();
  assert.ok(seen >= 3, `expected at least 3 pings, got ${seen}`);
  assert.ok(hits.every((u) => u === '/health?db=1'));
  assert.equal(hits.length, seen, 'no ping after stop');
});

test('keepAwake does nothing without an address', () => {
  const stop = keepAwake(undefined, 10);
  assert.equal(typeof stop, 'function');
  stop();
});

test('keepAwake survives an address that does not answer', async () => {
  const stop = keepAwake('http://127.0.0.1:9', 20);
  await new Promise((r) => setTimeout(r, 80));
  stop();
});
