import test from 'node:test';
import assert from 'node:assert/strict';
import { kagitRepoUrl, parseKagitUrl } from '../src/kagit.js';

test('KaGit URL parsing: the usual ways to write a repo', () => {
  const plain = { owner: 'vercel', repo: 'next.js', ref: null, path: '' };
  assert.deepEqual(parseKagitUrl('vercel/next.js'), plain);
  assert.deepEqual(parseKagitUrl('github.com/vercel/next.js'), plain);
  assert.deepEqual(parseKagitUrl('https://github.com/vercel/next.js'), plain);
  assert.deepEqual(parseKagitUrl('https://www.github.com/vercel/next.js.git'), plain);
  assert.deepEqual(parseKagitUrl('git@github.com:vercel/next.js.git'), plain);
  assert.deepEqual(parseKagitUrl('https://github.com/vercel/next.js?tab=readme#top'), plain);
  assert.deepEqual(parseKagitUrl('https://github.com/a/b/tree/dev/packages/web'), { owner: 'a', repo: 'b', ref: 'dev', path: 'packages/web' });
  assert.deepEqual(parseKagitUrl('https://github.com/a/b/issues/3'), { owner: 'a', repo: 'b', ref: null, path: '' });
});

test('KaGit URL parsing: refuses other sites and nonsense', () => {
  for (const bad of ['', 'vercel', 'https://gitlab.com/a/b', 'https://evil.com/github.com/a/b', 'a/..', '-bad/x', 'a b/c', 'javascript:alert(1)']) {
    assert.equal(parseKagitUrl(bad), null, bad);
  }
  assert.deepEqual(parseKagitUrl('https://github.com/a/b/tree/main/../x'), { owner: 'a', repo: 'b', ref: 'main', path: 'x' });
  assert.equal(kagitRepoUrl({ owner: 'a', repo: 'b', ref: 'dev', path: 'x/y' }), 'https://github.com/a/b/tree/dev/x/y');
});
