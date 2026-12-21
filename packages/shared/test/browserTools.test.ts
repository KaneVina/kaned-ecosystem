import test from 'node:test';
import assert from 'node:assert/strict';
import { citationInputKind, examLink, fitScale, missingCitationFields, moveItem, parseAuthors, parsePageRanges, turn } from '../src/browserTools.js';

test('page ranges', () => {
  assert.deepEqual(parsePageRanges('1-3, 5', 10), [0, 1, 2, 4]);
  assert.deepEqual(parsePageRanges('8-', 10), [7, 8, 9]);
  assert.deepEqual(parsePageRanges('-2', 10), [0, 1]);
  assert.equal(parsePageRanges('0', 10), null);
  assert.equal(parsePageRanges('11', 10), null);
  assert.equal(parsePageRanges('5-3', 10), null);
  assert.equal(parsePageRanges('a', 10), null);
  assert.equal(parsePageRanges('', 10), null);
});

test('reorder, rotate, pixel cap', () => {
  assert.deepEqual(moveItem(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveItem(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b']);
  assert.equal(turn(270, 90), 0);
  assert.equal(turn(0, -90), 270);
  assert.equal(fitScale(1000, 1000, 2_000_000), 1);
  assert.ok(Math.abs(fitScale(8000, 8000, 16_000_000) * 8000 * fitScale(8000, 8000, 16_000_000) * 8000 - 16_000_000) < 1);
});

test('citation input kinds', () => {
  assert.deepEqual(citationInputKind('10.1000/xyz123'), { kind: 'doi', value: '10.1000/xyz123' });
  assert.deepEqual(citationInputKind('https://doi.org/10.1038/nphys1170.'), { kind: 'doi', value: '10.1038/nphys1170' });
  assert.deepEqual(citationInputKind('doi: 10.5555/abc'), { kind: 'doi', value: '10.5555/abc' });
  assert.equal(citationInputKind('@article{x, title={T}}').kind, 'bibtex');
  assert.equal(citationInputKind('https://example.com/post').kind, 'url');
  assert.equal(citationInputKind('Some title').kind, 'text');
});

test('missing fields are reported, never guessed', () => {
  assert.deepEqual(missingCitationFields({ type: 'article-journal', title: 'T', author: [{ family: 'A' }] }), ['issued', 'container-title']);
  assert.deepEqual(missingCitationFields({ type: 'webpage', title: 'T', URL: 'https://x.y', issued: { 'date-parts': [[2024]] } }), []);
  assert.deepEqual(parseAuthors('Nguyễn, Văn A\nWHO\n'), [{ family: 'Nguyễn', given: 'Văn A' }, { literal: 'WHO' }]);
});

test('only FuExam exam and subject links go to the extension, cut to the plain address', () => {
  assert.equal(examLink('https://fuexam.me/threads/prm393-sp26-b5-fe.474/unread'), 'https://fuexam.me/threads/prm393-sp26-b5-fe.474/');
  assert.equal(examLink(' fuexam.me/forums/prm393.174/?prefix_id=1 '), 'https://fuexam.me/forums/prm393.174/');
  assert.equal(examLink('https://fuexam.me/threads/x.1/page-2#post-9'), 'https://fuexam.me/threads/x.1/');
  assert.equal(examLink('https://fuexam.me/'), null);
  assert.equal(examLink('https://fuexam.me.evil.com/threads/x.1/'), null);
  assert.equal(examLink('https://example.com/threads/x.1/'), null);
  assert.equal(examLink('javascript:alert(1)'), null);
  assert.equal(examLink(''), null);
});
