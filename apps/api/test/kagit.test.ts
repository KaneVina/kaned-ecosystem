import test from 'node:test';
import assert from 'node:assert/strict';
import { apiEnv } from './helpers.js';

const env = apiEnv();
const skip = env ? false : 'no apps/api/.env';
const TOKEN = 'ghp_test_secret_never_leaks_123';

/** A fake GitHub: a small Node project with an .env.example. Records every request. */
function fakeGitHub(calls: { url: string; auth: string | null }[]) {
  const files: Record<string, string> = {
    'README.md': '# Demo\n\nA demo app.\n\n## Getting started\n\n```bash\nnpm install\nnpm run dev\n```\n',
    'package.json': JSON.stringify({ name: 'demo', engines: { node: '>=20' }, scripts: { dev: 'vite', build: 'vite build', test: 'vitest' } }),
    'package-lock.json': '{}',
    '.env.example': 'DATABASE_URL=postgres://localhost/demo\nAPI_SECRET=change-me\n',
  };
  return async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const h = new Headers(init?.headers);
    calls.push({ url, auth: h.get('authorization') });
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    if (url.startsWith('https://raw.githubusercontent.com/')) {
      const path = decodeURIComponent(url.split('/main/')[1] ?? '');
      return path in files ? new Response(files[path]) : new Response('nope', { status: 404 });
    }
    if (url.endsWith('/repos/acme/missing')) return json({ message: 'Not Found' }, 404);
    if (url.endsWith('/repos/acme/limited')) return new Response('{}', { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1900000000' } });
    if (url.endsWith('/repos/acme/demo'))
      return json({ full_name: 'acme/demo', description: 'Demo', default_branch: 'main', language: 'TypeScript', stargazers_count: 5, license: { spdx_id: 'MIT' }, html_url: 'https://github.com/acme/demo', pushed_at: '2026-12-01T00:00:00Z', topics: [], private: false });
    if (url.includes('/git/trees/')) return json({ tree: Object.keys(files).map((path) => ({ type: 'blob', path, size: files[path]!.length })), truncated: false });
    if (url.includes('/releases')) return json([]);
    if (url.includes('/git/ref/heads/')) return json({ object: { sha: 'a'.repeat(40) } });
    return json({ message: 'Not Found' }, 404);
  };
}

test('KaGit engine: detection, error mapping, the token stays on the server', { skip }, async () => {
  Object.assign(process.env, env, { GITHUB_TOKEN: TOKEN, NODE_ENV: 'test' });
  const calls: { url: string; auth: string | null }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = fakeGitHub(calls) as typeof fetch;
  try {
    const { analyzeRepo } = await import('../src/modules/kagit/engine/pipeline.js');
    const { guideOf } = await import('../src/modules/kagit/engine/manual.js');
    const { getRepoMeta, GitHubError } = await import('../src/modules/kagit/engine/github.js');

    const data = await analyzeRepo({ owner: 'acme', repo: 'demo' });
    const guide = guideOf(data, '', Date.now());
    // Detection from the repo's own files.
    assert.ok(guide.parts.runtimes.some((r) => /Node/.test(r)));
    assert.ok(guide.parts.packageManagers.includes('npm'));
    const env = Object.fromEntries(guide.envVars.map((e) => [e.name, e]));
    assert.equal(env.DATABASE_URL?.secret, false);
    assert.equal(env.API_SECRET?.secret, true);
    const cmds = guide.systems.linux.steps.flatMap((s) => s.commands).join('\n');
    assert.match(cmds, /git clone https:\/\/github\.com\/acme\/demo\.git/);
    assert.match(cmds, /npm (ci|install)/);
    assert.equal(guide.commit, 'a'.repeat(40));
    assert.ok(guide.readmeUrl?.endsWith('/blob/main/README.md'));

    // The token goes only to api.github.com, never to raw file downloads, and never into the guide.
    for (const c of calls) {
      if (c.url.startsWith('https://api.github.com/')) assert.equal(c.auth, `Bearer ${TOKEN}`);
      else assert.equal(c.auth, null, c.url);
    }
    assert.ok(!JSON.stringify(guide).includes(TOKEN));

    // GitHub's answers become clear errors.
    await assert.rejects(getRepoMeta({ owner: 'acme', repo: 'missing' }), (e: unknown) => e instanceof GitHubError && e.status === 404);
    await assert.rejects(getRepoMeta({ owner: 'acme', repo: 'limited' }), (e: unknown) => e instanceof GitHubError && e.status === 429 && e.retryAt === 1900000000 * 1000 && !e.message.includes(TOKEN));
  } finally {
    globalThis.fetch = realFetch;
  }
});
