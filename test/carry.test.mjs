// carry.test.mjs — codes -> one fold each -> one LIGHT vault -> codes, byte for byte, through the REAL LIGHT (the store shim
// with the public dictionary v2); a flipped bit is refused or harmless and never read as a different good code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packBytes, unpackBytes } from '../vendor/light/light-store.mjs';
import { foldCode, shield, MODULUS } from '../src/fold12.mjs';
import { encodeCodes, decodeCodes, open, carry } from '../src/carry.mjs';
import { rng } from './helpers.mjs';

const LIGHT = { packBytes, unpackBytes };
const td = (b) => new TextDecoder().decode(b), te = (s) => new TextEncoder().encode(s);
const code = (...a) => Uint8Array.from(a);
const randRecords = (n, seed) => { const r = rng(seed); return Array.from({ length: n }, (_, i) => ({ id: 'part:' + i.toString(16).padStart(8, '0'), code: Uint8Array.from({ length: 12 }, () => Math.floor(r() * 256)) })); };
const same = (a, b) => a.length === b.length && a.every((x, i) => x.id === b[i].id && [...x.code].join() === [...b[i].code].join());
// a LIGHT stand-in that keeps the bytes as they are behind one marker byte, to put faults in the places the real one would not
const fake = (over = {}) => ({ packBytes: (b) => ({ ok: true, bytes: Uint8Array.from([1, ...b]) }), unpackBytes: (v) => ({ ok: true, bytes: v.subarray(1), format: 'light' }), ...over });

test('encodeCodes writes "id, fold, shield" lines and decodeCodes reads exactly those back', () => {
  const recs = [{ id: 'repo:a', code: code(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12) }, { id: 'cur:0123456789abcdef', code: new Uint8Array(12) }];
  const b = encodeCodes(recs), lines = td(b).split('\n');
  assert.ok(b instanceof Uint8Array);
  assert.equal(lines.length, 2);
  const n = foldCode(recs[0].code);
  assert.equal(lines[0], 'repo:a\t' + n + '\t' + shield(n));
  assert.equal(lines[1], 'cur:0123456789abcdef\t0\t0');
  assert.ok(same(decodeCodes(b), recs));
  assert.deepEqual(decodeCodes(encodeCodes([])), []);
  assert.equal(td(encodeCodes([])), '');
});

test('encodeCodes refuses a record that is not an id with twelve bytes, and a list that is not a list', () => {
  const ok = code(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12);
  for (const bad of [{ id: '', code: ok }, { id: 'a b', code: ok }, { id: 'a\tb', code: ok }, { id: 'a\nb', code: ok }, { id: 7, code: ok }, { code: ok }, { id: 'x', code: code(1, 2) }, { id: 'x', code: Array.from(ok) }, { id: 'x' }, null, 'x', 7, { id: 'a'.repeat(201), code: ok }, { id: 'é', code: ok }])
    assert.equal(encodeCodes([{ id: 'good', code: ok }, bad]), null, JSON.stringify(bad));
  assert.notEqual(encodeCodes([{ id: 'a'.repeat(200), code: ok }]), null);
  assert.notEqual(encodeCodes([{ id: 'A-z_0.9:/x'.replace('_', '-'), code: ok }]), null);
  assert.equal(encodeCodes(null), null);
  assert.equal(encodeCodes('x'), null);
  assert.equal(encodeCodes({ length: 0 }), null);
});

test('decodeCodes refuses anything that is not exactly what encodeCodes writes', () => {
  const c = code(9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 1, 2), n = foldCode(c), s = shield(n);
  assert.deepEqual([...decodeCodes(te(`x\t${n}\t${s}`))[0].code], [...c]);
  for (const line of [`x\t${n}\t${(s + 1) % 127}`, `x\t0${n}\t${s}`, `x\t${n}\t0${s}`, `x\t${n}`, `x\t${n}\t${s}\t1`, `\t${n}\t${s}`, `a b\t${n}\t${s}`, `x\t${n} \t${s}`, `x\t-${n}\t${s}`, `x\t${n}\t-${s}`, `x\t${n}.0\t${s}`,
    `x\t${MODULUS}\t${shield(MODULUS)}`, `x\t${MODULUS + 1n}\t${shield(MODULUS + 1n)}`, `x\t256\t${shield(256n)}`, `x\t${n}\t${s}\n`, `\nx\t${n}\t${s}`, `x\t${n}\t${s}\n\ny\t${n}\t${s}`, `x\t${n}\t${s}\r`, 'plain text', `x\t1e5\t0`, `${'a'.repeat(201)}\t${n}\t${s}`])
    assert.equal(decodeCodes(te(line)), null, JSON.stringify(line));
  assert.equal(decodeCodes(Uint8Array.of(0xff, 0xfe, 0x00)), null, 'not text');
  assert.equal(decodeCodes(Array.from(te(`x\t${n}\t${s}`))), null);
  assert.equal(decodeCodes('x'), null);
  assert.equal(decodeCodes(null), null);
  assert.deepEqual(decodeCodes(new Uint8Array(0)), []);
  assert.equal(decodeCodes(te(`x\t${n}\t${s}\ny\t${n}\t${(s + 1) % 127}`)), null, 'one bad line spoils the set');
});

test('the real LIGHT: 3,000 random codes go in as folds and come back byte for byte', () => {
  const recs = randRecords(3000, 31), r = carry(recs, LIGHT);
  assert.equal(r.ok, true, r.why);
  assert.ok(same(r.records, recs));
  assert.equal(r.records.length, 3000);
  assert.ok(Number.isInteger(r.lightBytes) && r.lightBytes > 0 && r.lightBytes < r.plainBytes);
  assert.equal(r.plainBytes, encodeCodes(recs).length);
  const one = carry([recs[0]], LIGHT);
  assert.ok(one.ok && same(one.records, [recs[0]]));
  const none = carry([], LIGHT);
  assert.ok(none.ok && none.records.length === 0);
});

test('a flipped bit in the vault is refused or harmless, never a different good set (the control)', () => {
  const recs = randRecords(40, 8), vault = LIGHT.packBytes(encodeCodes(recs)).bytes, r = rng(77);
  let refused = 0, inert = 0;
  for (let t = 0; t < 120; t++) {
    const bit = Math.floor(r() * vault.length * 8), bad = Uint8Array.from(vault);
    bad[bit >> 3] ^= 1 << (bit & 7);
    const got = open(bad, LIGHT);
    if (got === null) refused++;
    else { assert.ok(same(got, recs), 'a flipped bit changed the codes and nothing said so: bit ' + bit); inert++; }
  }
  assert.ok(refused > 80, 'the vault carries a SHA-256 of what is inside: ' + refused + ' refused, ' + inert + ' harmless');
});

test('a flipped bit in a fold is refused by the shield, every one, in every position', () => {
  const recs = randRecords(20, 4), r = rng(5);
  for (const rec of recs) {
    const n = foldCode(rec.code), s = shield(n);
    for (let b = 0; b < 98; b++) assert.equal(decodeCodes(te(`${rec.id}\t${n ^ (1n << BigInt(b))}\t${s}`)), null, 'bit ' + b);
  }
  assert.ok(r() >= 0);
});

test('open: needs LIGHT, a vault, and a LIGHT vault (plain bytes are not one)', () => {
  const recs = randRecords(5, 1), vault = LIGHT.packBytes(encodeCodes(recs)).bytes;
  assert.ok(same(open(vault, LIGHT), recs));
  assert.equal(open(vault, null), null);
  assert.equal(open(vault, {}), null);
  assert.equal(open(vault, { unpackBytes: 5 }), null);
  assert.equal(open(Array.from(vault), LIGHT), null);
  assert.equal(open(encodeCodes(recs), LIGHT), null, 'plain bytes come back as plain, and plain is refused');
  assert.equal(open(vault, fake({ unpackBytes: () => { throw new Error('boom'); } })), null);
  assert.equal(open(vault, fake({ unpackBytes: () => null })), null);
  assert.equal(open(vault, fake({ unpackBytes: (v) => ({ ok: false, why: 'no' }) })), null);
  assert.equal(open(vault, fake({ unpackBytes: (v) => ({ ok: true, bytes: encodeCodes(recs), format: 'plain' }) })), null);
  assert.equal(open(vault, fake({ unpackBytes: (v) => ({ ok: true, bytes: 'text', format: 'light' }) })), null);
  assert.ok(same(open(Uint8Array.from([1, ...encodeCodes(recs)]), fake()), recs));
});

test('carry says why it will not: no LIGHT, a bad record, LIGHT that fails or throws or hands back something else', () => {
  const recs = randRecords(4, 6);
  assert.deepEqual(carry(recs, null), { ok: false, why: 'no LIGHT given' });
  assert.deepEqual(carry(recs, {}), { ok: false, why: 'no LIGHT given' });
  assert.deepEqual(carry(recs, { packBytes: () => 1 }), { ok: false, why: 'no LIGHT given' });
  assert.deepEqual(carry(recs, { unpackBytes: () => 1 }), { ok: false, why: 'no LIGHT given' });
  assert.match(carry([{ id: 'x', code: code(1) }], LIGHT).why, /twelve bytes/);
  assert.equal(carry('x', LIGHT).ok, false);
  assert.match(carry(recs, fake({ packBytes: () => ({ ok: false }) })).why, /would not pack/);
  assert.match(carry(recs, fake({ packBytes: () => { throw new Error('boom'); } })).why, /would not pack/);
  assert.match(carry(recs, fake({ packBytes: () => null })).why, /would not pack/);
  assert.match(carry(recs, fake({ packBytes: (b) => ({ ok: true, bytes: 'x' }) })).why, /would not pack/);
  assert.match(carry(recs, fake({ unpackBytes: () => ({ ok: false }) })).why, /not a set of folds/);
  assert.match(carry(recs, fake({ unpackBytes: () => { throw new Error('boom'); } })).why, /not a set of folds/);
  const keep = encodeCodes(recs.slice(0, 3));
  assert.match(carry(recs, fake({ unpackBytes: () => ({ ok: true, bytes: keep, format: 'light' }) })).why, /did not come back the same/, 'a record dropped');
  const other = randRecords(4, 7);
  assert.match(carry(recs, fake({ unpackBytes: () => ({ ok: true, bytes: encodeCodes(other), format: 'light' }) })).why, /did not come back the same/, 'other codes under the same ids');
  const renamed = recs.map((x, i) => ({ id: 'z' + i, code: x.code }));
  assert.match(carry(recs, fake({ unpackBytes: () => ({ ok: true, bytes: encodeCodes(renamed), format: 'light' }) })).why, /did not come back the same/, 'the same codes under other ids');
  const swapped = [recs[1], recs[0], recs[2], recs[3]];
  assert.match(carry(recs, fake({ unpackBytes: () => ({ ok: true, bytes: encodeCodes(swapped), format: 'light' }) })).why, /did not come back the same/, 'the order matters');
  const lastOnly = recs.map((x, i) => (i === 3 ? { id: x.id, code: Uint8Array.from(x.code, (b, j) => (j === 11 ? (b + 1) % 256 : b)) } : x));
  assert.match(carry(recs, fake({ unpackBytes: () => ({ ok: true, bytes: encodeCodes(lastOnly), format: 'light' }) })).why, /did not come back the same/, 'one byte of the last code');
  const r = carry(recs, fake());
  assert.equal(r.ok, true);
  assert.equal(r.lightBytes, encodeCodes(recs).length + 1);
});
