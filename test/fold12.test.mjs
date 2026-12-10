// fold12.test.mjs — twelve bytes <-> one integer, exactly; the same codec as the estate's primorial fold (held to it on its own
// seven rings); and the shield catches every single flipped bit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RINGS, PRIMORIAL, foldResidues, unfoldResidues, shield as oldShield } from '../vendor/geometric-computer/fold.mjs';
import { PRIMES, MODULUS, SHIELD, inverse, crt, foldCode, unfoldCode, shield } from '../src/fold12.mjs';
import { rng } from './helpers.mjs';

const isPrime = (n) => { for (let d = 2; d * d <= n; d++) if (n % d === 0) return false; return n > 1; };
const randCode = (r) => Uint8Array.from({ length: 12 }, () => Math.floor(r() * 256));
const bytes = (...a) => Uint8Array.from(a);

test('the twelve rings are the first twelve primes above 255, and the modulus is their product', () => {
  assert.equal(PRIMES.length, 12);
  assert.equal(Object.isFrozen(PRIMES), true);
  const want = []; for (let n = 256; want.length < 12; n++) if (isPrime(n)) want.push(n);
  assert.deepEqual([...PRIMES], want);
  assert.ok(PRIMES.every((p) => p > 255));
  assert.equal(MODULUS, PRIMES.reduce((a, p) => a * BigInt(p), 1n));
  assert.equal(MODULUS.toString(2).length, 98, 'about 98 bits: a bit more than the 96 that twelve bytes need');
  assert.equal(SHIELD, 127n);
});

test('inverse: a times its inverse is 1 modulo m, and there is none when they share a factor', () => {
  const r = rng(1);
  for (let t = 0; t < 200; t++) {
    const p = BigInt(PRIMES[Math.floor(r() * 12)]), a = BigInt(1 + Math.floor(r() * 1e9));
    if (a % p === 0n) continue;
    const i = inverse(a, p);
    assert.equal((a * i) % p, 1n);
    assert.ok(i >= 0n && i < p);
  }
  assert.equal(inverse(3n, 7n), 5n);
  assert.equal(inverse(-3n, 7n), 2n, 'a negative number is read modulo m');
  assert.equal(inverse(10n, 7n), 5n, 'a number above m is reduced');
  assert.equal(inverse(2n, 4n), null);
  assert.equal(inverse(0n, 7n), null);
  assert.equal(inverse(7n, 7n), null);
  assert.equal(inverse(3n, 1n), null);
  assert.equal(inverse(3n, 0n), null);
  assert.equal(inverse(3n, -7n), null);
  assert.equal(inverse(3, 7n), null);
  assert.equal(inverse(3n, 7), null);
  assert.equal(inverse(1n, 2n), 1n);
});

test('crt: the one integer below the product with those residues; the textbook case, and refusals', () => {
  assert.equal(crt([2, 3, 2], [3, 5, 7]), 23n);
  assert.equal(crt([0, 0, 0], [3, 5, 7]), 0n);
  assert.equal(crt([2, 4, 6], [3, 5, 7]), 104n);
  assert.equal(crt([1], [5]), 1n);
  assert.equal(crt([0, 1], [2, 3]), 4n);
  const r = rng(3);
  for (let t = 0; t < 100; t++) {
    const res = PRIMES.map((p) => Math.floor(r() * p)), n = crt(res, [...PRIMES]);
    assert.ok(n >= 0n && n < MODULUS);
    PRIMES.forEach((p, i) => assert.equal(n % BigInt(p), BigInt(res[i])));
  }
  assert.equal(crt([1, 2], [3]), null);
  assert.equal(crt([1], [3, 5]), null);
  assert.equal(crt([3], [3]), null, 'a residue is below its modulus');
  assert.equal(crt([-1], [3]), null);
  assert.equal(crt([1.5], [3]), null);
  assert.equal(crt(['1'], [3]), null);
  assert.equal(crt([1, 1], [4, 6]), null, 'moduli that share a factor are not one fold');
  assert.equal(crt([], []), null);
  assert.equal(crt([0], [1]), null, 'a modulus is at least 2');
  assert.equal(crt([0.5], [2.5]), null);
  assert.equal(crt(null, [3]), null);
  assert.equal(crt([1], null), null);
  assert.equal(crt([1], 'x'), null);
});

test('on the original seven rings it IS the estate\'s primorial fold codec (vendored, byte for byte)', () => {
  assert.equal(PRIMORIAL, 510510);
  const r = rng(5);
  for (let t = 0; t < 3000; t++) {
    const res = RINGS.map((p) => Math.floor(r() * p)), mine = crt(res, RINGS), theirs = foldResidues(res);
    assert.equal(Number(mine), theirs, JSON.stringify(res));
    assert.deepEqual(unfoldResidues(theirs), res);
  }
  for (const res of [[0, 0, 0, 0, 0, 0, 0], [1, 2, 4, 6, 10, 12, 16], [1, 1, 1, 1, 1, 1, 1]]) assert.equal(Number(crt(res, RINGS)), foldResidues(res));
  for (let n = 0; n < 2000; n++) assert.equal(Number(crt(unfoldResidues(n), RINGS)), n, 'and it is a bijection: every integer below the product is some state');
});

test('foldCode / unfoldCode: twelve bytes and one integer, each from the other, for every byte pattern tried', () => {
  assert.equal(foldCode(new Uint8Array(12)), 0n);
  const r = rng(9), seen = new Map();
  for (let t = 0; t < 3000; t++) {
    const c = randCode(r), n = foldCode(c);
    assert.equal(typeof n, 'bigint');
    assert.ok(n >= 0n && n < MODULUS);
    assert.equal(n, crt([...c], [...PRIMES]));
    const back = unfoldCode(n);
    assert.ok(back instanceof Uint8Array && back.length === 12);
    assert.deepEqual([...back], [...c]);
    const key = c.join(',');
    if (seen.has(n)) assert.equal(seen.get(n), key);
    seen.set(n, key);
  }
  for (let i = 0; i < 12; i++) for (const b of [1, 2, 127, 128, 254, 255]) {
    const c = new Uint8Array(12); c[i] = b;
    assert.deepEqual([...unfoldCode(foldCode(c))], [...c]);
  }
  const full = new Uint8Array(12).fill(255);
  assert.deepEqual([...unfoldCode(foldCode(full))], [...full]);
  assert.notEqual(foldCode(bytes(1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)), foldCode(bytes(0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)));
  assert.notEqual(foldCode(bytes(1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)), foldCode(bytes(2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)), 'the place of a byte matters');
});

test('foldCode refuses what is not twelve bytes; unfoldCode refuses what is not the fold of twelve bytes', () => {
  assert.equal(foldCode(new Uint8Array(11)), null);
  assert.equal(foldCode(new Uint8Array(13)), null);
  assert.equal(foldCode(new Array(12).fill(0)), null);
  assert.equal(foldCode('abcdefghijkl'), null);
  assert.equal(foldCode(null), null);
  assert.equal(foldCode(new Int8Array(12)), null);
  assert.equal(unfoldCode(-1n), null);
  assert.equal(unfoldCode(MODULUS), null);
  assert.equal(unfoldCode(MODULUS + 5n), null);
  assert.equal(unfoldCode(MODULUS - 1n), null, 'the last integer has a residue of 316 in the last ring');
  assert.equal(unfoldCode(5), null);
  assert.equal(unfoldCode('5'), null);
  assert.equal(unfoldCode(null), null);
  assert.equal(unfoldCode(256n), null, '256 is a residue of 256 in the first ring: more than a byte');
  assert.deepEqual([...unfoldCode(0n)], new Array(12).fill(0));
  let notBytes = 0;
  const r = rng(2);
  for (let t = 0; t < 400; t++) { const n = BigInt(Math.floor(r() * 2 ** 52)) * BigInt(Math.floor(r() * 2 ** 40)); if (n < MODULUS && unfoldCode(n) === null) notBytes++; }
  assert.ok(notBytes > 250 && notBytes < 340, 'about three in four integers below the product are not a fold of bytes (256^12 of 2^98): a damaged integer is usually refused outright');
});

test('the shield is the integer modulo 127, agrees with the codec\'s own, and sees EVERY single flipped bit', () => {
  assert.equal(shield(0n), 0);
  assert.equal(shield(127n), 0);
  assert.equal(shield(128n), 1);
  assert.equal(shield(254n), 0);
  assert.equal(shield(MODULUS), Number(MODULUS % 127n));
  const r = rng(7);
  for (let t = 0; t < 300; t++) { const n = Math.floor(r() * Number.MAX_SAFE_INTEGER); assert.equal(shield(BigInt(n)), oldShield(n)); }
  for (let t = 0; t < 60; t++) {
    const n = foldCode(randCode(r)), s = shield(n);
    assert.equal(typeof s, 'number');
    for (let b = 0; b < 98; b++) assert.notEqual(shield(n ^ (1n << BigInt(b))), s, 'bit ' + b);
  }
  assert.equal(shield(-1n), null);
  assert.equal(shield(5), null);
  assert.equal(shield('5'), null);
  assert.equal(shield(null), null);
});

test('the vendored original codec is the file SOURCE.json pins', async () => {
  const { readFileSync } = await import('node:fs');
  const { createHash } = await import('node:crypto');
  const src = JSON.parse(readFileSync(new URL('../vendor/geometric-computer/SOURCE.json', import.meta.url), 'utf8'));
  const bytes = readFileSync(new URL('../vendor/geometric-computer/fold.mjs', import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), src.sha256);
  assert.ok(!bytes.includes(13), 'LF bytes only');
});
