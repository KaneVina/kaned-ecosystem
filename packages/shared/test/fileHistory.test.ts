import test from 'node:test';
import assert from 'node:assert/strict';
import { fileSlug, isReferenced, storageOwner, suggestDocuments } from '../src/fileHistory.js';

const U = '6f1c2d3e-4b5a-4c6d-8e7f-001122334455';

test('reference check: ids, URLs, encoded paths, no partial matches', () => {
  const refs = {
    ids: new Set(['kaned/u1/a-111111111111.pdf', `vs:videos/${U}/1-aaaaaaaaaaaa.mp4`]),
    urls: [
      'https://res.cloudinary.com/x/raw/upload/v1/kaned/u1/b-222222222222.docx',
      'https://res.cloudinary.com/x/image/upload/v9/kaned/u2/avatar-333333333333.jpg',
      '{"img":"https://res.cloudinary.com/x/image/upload/v2/kaned/u3/t%C3%A0i-444444444444.png"}',
    ],
  };
  assert.equal(isReferenced('kaned/u1/a-111111111111.pdf', refs), true);
  assert.equal(isReferenced(`vs:videos/${U}/1-aaaaaaaaaaaa.mp4`, refs), true);
  assert.equal(isReferenced(`videos/${U}/1-aaaaaaaaaaaa.mp4`, refs), true);
  assert.equal(isReferenced('kaned/u1/b-222222222222.docx', refs), true);
  // Cloudinary image ids have no extension; the URL adds it.
  assert.equal(isReferenced('kaned/u2/avatar-333333333333', refs), true);
  assert.equal(isReferenced('kaned/u3/tài-444444444444', refs), true);
  // A different file whose id is a prefix of a referenced one.
  assert.equal(isReferenced('kaned/u1/b-22222222', refs), false);
  assert.equal(isReferenced('kaned/u9/c-555555555555.pdf', refs), false);
});

test('owner, slug and suggestions', () => {
  assert.equal(storageOwner(`kaned/${U}/de-thi-csd201-a1b2c3d4e5f6.pdf`), U);
  assert.equal(storageOwner(`vs:videos/${U}/17000-abc.mp4`), U);
  assert.equal(storageOwner('kaned/x/y.pdf'), null);
  assert.equal(fileSlug(`kaned/${U}/de-thi-csd201-a1b2c3d4e5f6.pdf`), 'de thi csd201');
  const docs = [
    { id: 'd1', title: 'Đề thi CSD201 cuối kỳ', uploaderId: U },
    { id: 'd2', title: 'Slide PRF192', uploaderId: U },
    { id: 'd3', title: 'Đề thi CSD201', uploaderId: 'other' },
  ];
  const s = suggestDocuments(`kaned/${U}/de-thi-csd201-a1b2c3d4e5f6.pdf`, docs);
  assert.equal(s[0]?.documentId, 'd1');
  assert.ok(s.every((x) => x.documentId !== 'd2' || x.score < s[0]!.score));
});
