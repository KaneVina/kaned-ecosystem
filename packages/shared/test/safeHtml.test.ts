import test from 'node:test';
import assert from 'node:assert/strict';
import { safeImageSrc, safeLinkHref } from '../src/safeHtml.js';

test('links: javascript: and friends are dropped, however they are spelled', () => {
  for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'java\tscript:alert(1)', 'java\nscript:alert(1)', '\u0001javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:msgbox(1)']) {
    assert.equal(safeLinkHref(bad), null, bad);
  }
});

test('links: web, mail, relative and in-page addresses stay', () => {
  assert.equal(safeLinkHref('https://github.com/a/b'), 'https://github.com/a/b');
  assert.equal(safeLinkHref('http://x.test'), 'http://x.test');
  assert.equal(safeLinkHref('mailto:a@b.c'), 'mailto:a@b.c');
  assert.equal(safeLinkHref('docs/setup.md'), 'docs/setup.md');
  assert.equal(safeLinkHref('#install'), '#install');
  assert.equal(safeLinkHref(''), null);
});

test('images: raster data and web addresses only', () => {
  assert.equal(safeImageSrc('https://x.test/a.png'), 'https://x.test/a.png');
  assert.equal(safeImageSrc('img/a.png'), 'img/a.png');
  assert.ok(safeImageSrc('data:image/png;base64,AAAA'));
  assert.equal(safeImageSrc('data:image/svg+xml;base64,PHN2Zz4='), null);
  assert.equal(safeImageSrc('javascript:alert(1)'), null);
});
