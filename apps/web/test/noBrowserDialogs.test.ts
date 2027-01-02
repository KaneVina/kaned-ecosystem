import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : /\.(tsx?|js)$/.test(f.name) ? [join(dir, f.name)] : []));

test("the browser's own prompt, confirm and alert boxes are never opened (components/ui/Ask.tsx instead)", () => {
  const found = files(new URL('../src', import.meta.url).pathname).flatMap((f) =>
    readFileSync(f, 'utf8')
      .split('\n')
      .flatMap((l, i) => (/\b(window|globalThis|self)\s*\.\s*(prompt|confirm|alert)\s*\(|(^|[^\w.$])(prompt|alert)\s*\((?!\))/.test(l) && !/^\s*(\*|\/\/|\/\*)/.test(l) ? [`${f}:${i + 1}`] : [])),
  );
  assert.deepEqual(found, []);
});
