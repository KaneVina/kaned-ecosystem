import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import type { OfflineManifestDto } from '@kaned/shared';
import { changePass, createVault, openVault, type FetchPiece } from '../src/features/offline/vault/vault.ts';
import type { HeadRecord, NoteRecord, VaultStore } from '../src/features/offline/vault/idb.ts';
import type { KeyRecord, Sealed } from '../src/features/offline/vault/crypto.ts';

/** The same contract as the IndexedDB store, in memory, with its insides open so a test can damage them. */
function memory() {
  const keys = new Map<string, KeyRecord>();
  const profiles = new Map<string, Sealed>();
  const heads = new Map<string, HeadRecord>();
  const pieces = new Map<string, ArrayBuffer>();
  const notes = new Map<string, NoteRecord>();
  let last: string | undefined;
  const dropPieces = async (b: string) => [...pieces.keys()].filter((k) => k.startsWith(`${b}/`)).forEach((k) => pieces.delete(k));
  const store: VaultStore = {
    getKey: async (u) => keys.get(u),
    putKey: async (r) => void keys.set(r.uid, r),
    getProfile: async (u) => profiles.get(u),
    putProfile: async (u, s) => void profiles.set(u, s),
    getLast: async () => last,
    setLast: async (u) => void (last = u ?? undefined),
    heads: async (u) => [...heads.values()].filter((h) => h.uid === u),
    getHead: async (u, n) => heads.get(`${u}/${n}`),
    putHead: async (h, replaces) => {
      heads.set(`${h.uid}/${h.name}`, h);
      if (replaces && replaces !== h.blobId) await dropPieces(replaces);
    },
    removeHead: async (u, n, b) => (heads.delete(`${u}/${n}`), dropPieces(b)),
    notes: async (u) => [...notes.values()].filter((n) => n.uid === u),
    getNote: async (u, n) => notes.get(`${u}/${n}`),
    putNote: async (r) => void notes.set(`${r.uid}/${r.name}`, r),
    removeNote: async (u, n) => void notes.delete(`${u}/${n}`),
    getPiece: async (b, i) => pieces.get(`${b}/${i}`),
    putPiece: async (b, i, ct) => void pieces.set(`${b}/${i}`, ct),
    dropPieces,
    dropOrphans: async () => {
      const used = new Set([...heads.values()].map((h) => h.blobId));
      for (const k of pieces.keys()) if (!used.has(k.split('/')[0]!)) pieces.delete(k);
    },
    wipe: async (u) => {
      keys.delete(u);
      profiles.delete(u);
      for (const [k, n] of notes) if (n.uid === u) notes.delete(k);
      for (const [k, h] of heads) if (h.uid === u) (heads.delete(k), await dropPieces(h.blobId));
    },
  };
  return { store, keys, profiles, heads, pieces, notes };
}

const PIECE = 1000;
const ABOUT = { subject: null };
const sum = (b: Buffer) => createHash('sha256').update(b).digest('hex');
/** A file as the server would describe it. */
function server(id: string, size: number, title = 'Đề thi PRJ301') {
  const body = randomBytes(size);
  const cut = (i: number) => body.subarray(i * PIECE, (i + 1) * PIECE);
  const n = Math.ceil(size / PIECE);
  const manifest: OfflineManifestDto = { id, title, format: 'PDF', ext: 'pdf', version: null, internal: false, bytes: size, pieceBytes: PIECE, pieces: Array.from({ length: n }, (_, i) => sum(cut(i))), sha256: sum(body), fingerprint: 'f1' };
  const asked: number[] = [];
  const fetchPiece: FetchPiece = async (i) => (asked.push(i), Uint8Array.from(cut(i)).buffer);
  return { body, manifest, asked, fetchPiece };
}
const joined = (parts: ArrayBuffer[]) => Buffer.concat(parts.map((p) => Buffer.from(p)));
const code = (c: string) => (e: unknown) => (e as { code?: string }).code === c;
const flip = (b: ArrayBuffer, at: number, bit = 0) => {
  const copy = new Uint8Array(b.slice(0));
  copy[at]! ^= 1 << bit;
  return copy.buffer;
};

test('a file comes back byte for byte, also after the app is closed and opened again', async () => {
  const m = memory();
  const v = await createVault(m.store, 'u1');
  for (const size of [1, PIECE - 1, PIECE, PIECE + 1, 7 * PIECE + 13]) {
    const s = server(`d${size}`, size);
    await v.save(s.manifest, ABOUT, s.fetchPiece);
    const again = (await openVault(m.store, 'u1'))!;
    const got = joined((await again.read(`d${size}`)).parts);
    assert.ok(got.equals(s.body), `size ${size}`);
    assert.equal(sum(got), s.manifest.sha256);
  }
  assert.equal((await v.list()).files.length, 5);
});

test('nothing readable is stored: no title, no document id, no file bytes, and the device key cannot be exported', async () => {
  const m = memory();
  const v = await createVault(m.store, 'u1');
  const s = server('doc-secret-id', 3 * PIECE, 'Tên rất riêng tư');
  await v.save(s.manifest, { subject: { code: 'PRJ301', name: 'Java Web' } }, s.fetchPiece);
  await v.saveProfile({ email: 'sv@fpt.edu.vn' });
  const disk = Buffer.concat([
    ...[...m.pieces.values()].map((p) => Buffer.from(p)),
    ...[...m.heads.values()].flatMap((h) => [Buffer.from(h.ct), Buffer.from(JSON.stringify([h.name, h.blobId]))]),
    ...[...m.profiles.values()].map((p) => Buffer.from(p.ct)),
    ...[...m.keys.values()].map((k) => Buffer.from(k.ct)),
  ]);
  for (const word of ['Tên rất riêng tư', 'doc-secret-id', 'PRJ301', 'sv@fpt.edu.vn', s.manifest.sha256]) assert.equal(disk.indexOf(word), -1, word);
  assert.equal(disk.indexOf(s.body.subarray(100, 132)), -1);
  const rec = m.keys.get('u1')!;
  assert.ok(rec.mode === 'device' && !rec.key.extractable);
  await assert.rejects(crypto.subtle.exportKey('raw', (rec as { key: CryptoKey }).key));
});

test('one changed bit anywhere, in the data or in the seal, is caught and nothing is handed out', async () => {
  const m = memory();
  const v = await createVault(m.store, 'u1');
  const s = server('d', 3 * PIECE + 5);
  await v.save(s.manifest, ABOUT, s.fetchPiece);
  for (const [k, good] of [...m.pieces]) {
    const n = good.byteLength;
    for (const at of [0, 1, n >> 1, n - 17, n - 16, n - 1].filter((x) => x >= 0)) {
      m.pieces.set(k, flip(good, at, at % 8));
      await assert.rejects(v.read('d'), code('TAMPERED'), `${k} byte ${at}`);
    }
    m.pieces.set(k, good);
  }
  assert.ok(joined((await v.read('d')).parts).equals(s.body));
});

test('pieces moved, swapped with another file, cut short, or missing are caught', async () => {
  const m = memory();
  const v = await createVault(m.store, 'u1');
  const a = server('a', 3 * PIECE);
  const b = server('b', 3 * PIECE);
  const fa = await v.save(a.manifest, ABOUT, a.fetchPiece);
  const fb = await v.save(b.manifest, ABOUT, b.fetchPiece);
  const at = (f: { blobId: string }, i: number) => `${f.blobId}/${i}`;
  const clean = new Map(m.pieces);
  const broken = async (what: string, damage: () => void) => {
    damage();
    await assert.rejects(v.read('a'), code('TAMPERED'), what);
    m.pieces.clear();
    clean.forEach((x, k) => m.pieces.set(k, x));
  };
  await broken('order changed', () => (m.pieces.set(at(fa, 0), clean.get(at(fa, 1))!), m.pieces.set(at(fa, 1), clean.get(at(fa, 0))!)));
  await broken('taken from another file', () => m.pieces.set(at(fa, 1), clean.get(at(fb, 1))!));
  await broken('cut short', () => m.pieces.set(at(fa, 2), clean.get(at(fa, 2))!.slice(0, 500)));
  await broken('longer', () => m.pieces.set(at(fa, 2), Uint8Array.from([...new Uint8Array(clean.get(at(fa, 2))!), 0]).buffer));
  await broken('missing', () => m.pieces.delete(at(fa, 1)));
  await broken('emptied', () => m.pieces.set(at(fa, 1), new ArrayBuffer(0)));
  assert.ok(joined((await v.read('a')).parts).equals(a.body));
});

test('a changed description, or one put in another document’s place, does not open', async () => {
  const m = memory();
  const v = await createVault(m.store, 'u1');
  const a = server('a', PIECE);
  const b = server('b', PIECE);
  await v.save(a.manifest, ABOUT, a.fetchPiece);
  await v.save(b.manifest, ABOUT, b.fetchPiece);
  const [ka, kb] = [...m.heads.keys()] as [string, string];
  const [ha, hb] = [m.heads.get(ka)!, m.heads.get(kb)!];
  m.heads.set(ka, { ...ha, ct: flip(ha.ct, 40) });
  await assert.rejects(v.read('a'), code('TAMPERED'));
  m.heads.set(ka, { ...hb, name: ha.name });
  await assert.rejects(v.read('a'), code('TAMPERED'));
  m.heads.set(ka, { ...ha, blobId: hb.blobId });
  await assert.rejects(v.read('a'), code('TAMPERED'));
  const l = await v.list();
  assert.deepEqual([l.files.length, l.broken.length], [1, 1], 'the broken one is reported, the other still listed');
});

test('repair fetches only the damaged pieces and the file is whole again', async () => {
  const m = memory();
  const v = await createVault(m.store, 'u1');
  const s = server('d', 6 * PIECE);
  const f = await v.save(s.manifest, ABOUT, s.fetchPiece);
  m.pieces.set(`${f.blobId}/2`, flip(m.pieces.get(`${f.blobId}/2`)!, 9));
  m.pieces.delete(`${f.blobId}/5`);
  const bad = await v.verify('d');
  assert.deepEqual(bad, [2, 5]);
  s.asked.length = 0;
  await v.repair('d', bad, s.fetchPiece);
  assert.deepEqual(s.asked.sort(), [2, 5]);
  assert.deepEqual(await v.verify('d'), []);
  assert.ok(joined((await v.read('d')).parts).equals(s.body));
  // The server cannot be made to "repair" with other bytes either.
  await assert.rejects(v.repair('d', [1], async () => new ArrayBuffer(PIECE)), code('TRANSFER'));
  assert.deepEqual(await v.verify('d'), []);
});

test('a download that does not match is never stored, and a failed update keeps the old copy', async () => {
  const m = memory();
  const v = await createVault(m.store, 'u1');
  const old = server('d', 4 * PIECE);
  await v.save(old.manifest, ABOUT, old.fetchPiece);
  const kept = [...m.pieces.keys()].sort();
  const next = server('d', 5 * PIECE);
  await assert.rejects(v.save(next.manifest, ABOUT, async (i) => (i === 3 ? Uint8Array.from(randomBytes(PIECE)).buffer : next.fetchPiece(i))), code('TRANSFER'));
  await assert.rejects(v.save(next.manifest, ABOUT, async (i) => (i === 4 ? Promise.reject(new Error('mất mạng')) : next.fetchPiece(i))), /mất mạng/);
  assert.deepEqual([...m.pieces.keys()].sort(), kept, 'no leftovers');
  assert.ok(joined((await v.read('d')).parts).equals(old.body));
  await v.save(next.manifest, ABOUT, next.fetchPiece);
  assert.ok(joined((await v.read('d')).parts).equals(next.body));
  assert.equal(m.pieces.size, 5, 'the old pieces are gone');
});

test('bytes that change on their way to the disk are noticed while saving', async () => {
  const m = memory();
  const v = await createVault(m.store, 'u1');
  const s = server('d', 3 * PIECE);
  const put = m.store.putPiece;
  m.store.putPiece = (b, i, ct) => put(b, i, i === 1 ? flip(ct, 3) : ct);
  await assert.rejects(v.save(s.manifest, ABOUT, s.fetchPiece), code('TAMPERED'));
  assert.equal(m.heads.size, 0);
  assert.equal(m.pieces.size, 0);
});

test('signing out while a file is being saved leaves nothing of it behind', async () => {
  const m = memory();
  const v = await createVault(m.store, 'u1');
  const s = server('d', 5 * PIECE);
  const saving = v.save(s.manifest, ABOUT, async (i) => {
    if (i === 3) {
      v.close();
      await m.store.wipe('u1');
    }
    return s.fetchPiece(i);
  });
  await assert.rejects(saving, code('LOCKED'));
  assert.deepEqual([m.keys.size, m.heads.size, m.pieces.size], [0, 0, 0]);
});

test('saving the same file twice never reuses a key: the stored bytes differ', async () => {
  const m = memory();
  const v = await createVault(m.store, 'u1');
  const s = server('d', PIECE);
  await v.save(s.manifest, ABOUT, s.fetchPiece);
  const first = Buffer.from([...m.pieces.values()][0]!);
  await v.save(s.manifest, ABOUT, s.fetchPiece);
  assert.ok(!Buffer.from([...m.pieces.values()][0]!).equals(first));
});

test('a passphrase locks the vault: needed after a restart, wrong ones refused, any way of typing Vietnamese works', async () => {
  const m = memory();
  const v = await createVault(m.store, 'u1');
  const s = server('d', 2 * PIECE);
  await v.save(s.manifest, ABOUT, s.fetchPiece);
  const pass = 'Mật khẩu của kho';
  await changePass(m.store, 'u1', undefined, pass.normalize('NFC'));
  const rec = m.keys.get('u1')!;
  assert.ok(rec.mode === 'pass' && !('key' in rec), 'the device key is gone');
  await assert.rejects(openVault(m.store, 'u1'), code('LOCKED'));
  await assert.rejects(openVault(m.store, 'u1', 'mat khau cua kho'), code('WRONG_PASS'));
  const again = (await openVault(m.store, 'u1', pass.normalize('NFD')))!;
  assert.ok(joined((await again.read('d')).parts).equals(s.body));
  // Weakening the stored settings does not open it.
  m.keys.set('u1', { ...rec, kdf: { ...rec.kdf, passes: 1 } });
  await assert.rejects(openVault(m.store, 'u1', pass), code('WRONG_PASS'));
  m.keys.set('u1', rec);
  await assert.rejects(changePass(m.store, 'u1', 'sai', null), code('WRONG_PASS'));
  await changePass(m.store, 'u1', pass, null);
  assert.ok(joined((await (await openVault(m.store, 'u1'))!.read('d')).parts).equals(s.body));
});

test('accounts on one device are apart: the same document has its own record, and one cannot read the other', async () => {
  const m = memory();
  const a = await createVault(m.store, 'u1');
  const b = await createVault(m.store, 'u2');
  const s = server('d', PIECE);
  await a.save(s.manifest, ABOUT, s.fetchPiece);
  assert.equal(await b.get('d'), null);
  const h = [...m.heads.values()][0]!;
  await b.save(s.manifest, ABOUT, s.fetchPiece);
  const other = [...m.heads.entries()].find(([, x]) => x.uid === 'u2')!;
  assert.notEqual(other[1].name, h.name);
  m.heads.set(other[0], { ...h, uid: 'u2', name: other[1].name });
  await assert.rejects(b.read('d'), code('TAMPERED'));
  await m.store.wipe('u1');
  assert.equal(await openVault(m.store, 'u1'), null);
});

test('notes (progress waiting to be sent) are sealed, apart per account, and one put in another’s place does not open', async () => {
  const m = memory();
  const a = await createVault(m.store, 'u1');
  const b = await createVault(m.store, 'u2');
  await a.putNote('progress/d1', { bi_mat: 'câu 12 sai' });
  await a.putNote('progress/d2', { x: 2 });
  assert.deepEqual(await a.getNote('progress/d1'), { bi_mat: 'câu 12 sai' });
  assert.equal(await b.getNote('progress/d1'), null);
  const disk = Buffer.concat([...m.notes.values()].map((n) => Buffer.concat([Buffer.from(n.ct), Buffer.from(n.name)])));
  for (const w of ['bi_mat', 'câu 12', 'progress/d1']) assert.equal(disk.indexOf(w), -1);
  const [k1, k2] = [...m.notes.keys()] as [string, string];
  m.notes.set(k1, { ...m.notes.get(k2)!, name: m.notes.get(k1)!.name });
  await assert.rejects(a.getNote('progress/d1'), code('TAMPERED'));
  assert.deepEqual((await a.notes()).map((n) => n.name), ['progress/d2']);
  await a.removeNote('progress/d2');
  assert.equal(await a.getNote('progress/d2'), null);
});

test('leftovers of a save that was cut off are cleared, finished files stay', async () => {
  const m = memory();
  const v = await createVault(m.store, 'u1');
  const s = server('d', 2 * PIECE);
  await v.save(s.manifest, ABOUT, s.fetchPiece);
  m.pieces.set('dead/0', new ArrayBuffer(8));
  await m.store.dropOrphans();
  assert.equal(m.pieces.size, 2);
  assert.ok(joined((await v.read('d')).parts).equals(s.body));
});
