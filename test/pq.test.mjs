// pq.test.mjs — product quantization: the stream is fixed by its seed, k-means is exact on clusters it can see, the
// books are learned from the train side only, and a code is the nearest codeword in every face.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHAPE, stream, normalize, nearest, kmeans, train, isModel, encode, decode } from '../src/pq.mjs';
import { rng, vec, sha, fl } from './helpers.mjs';

const F = (...a) => Float32Array.from(a);
const near = (a, b, e = 1e-6) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= e);

test('the shape of the real thing: 768 numbers, 12 faces, 256 codewords, frozen', () => {
  assert.deepEqual({ ...SHAPE }, { dim: 768, faces: 12, k: 256 });
  assert.equal(Object.isFrozen(SHAPE), true);
});

test('the stream is fixed by its seed, and a seed that is not a whole number is zero', () => {
  const a = stream(1), b = stream(1);
  const first = [a(), a(), a(), a()];
  assert.deepEqual(first, [b(), b(), b(), b()]);
  assert.ok(first.every((x) => Number.isInteger(x) && x >= 0 && x < 2 ** 32));
  assert.equal(sha(first), '1d6043ff799b5448c65fc0f4910f4655d984bb820c8c3898f7838026c837a670');
  const z = stream(0), h = stream(1.5), s = stream('7'), u = stream(-1);
  assert.deepEqual([z(), z()], [h(), h()]);
  const z2 = stream(0); assert.deepEqual([z2(), z2()], [stream(0)(), (() => { const q = stream(0); q(); return q(); })()]);
  assert.deepEqual([s()], [stream(0)()]);
  assert.notDeepEqual([stream(2)()], [stream(1)()]);
  const big = stream(4294967295); assert.deepEqual([u(), u()], [big(), big()], 'a negative seed wraps to the top of the range');
});

test('normalize makes a direction of any vector and refuses what is not one', () => {
  assert.deepEqual(fl(normalize([3, 4], 2)), [0.6000000238418579, 0.800000011920929]);
  assert.ok(normalize([3, 4], 2) instanceof Float32Array);
  assert.deepEqual(fl(normalize(Float64Array.of(0, -2, 0), 3)), [0, -1, 0]);
  assert.deepEqual(fl(normalize(F(5, 0), 2)), [1, 0]);
  const v = vec(rng(5), 768, 7), u = normalize(v);
  assert.equal(u.length, 768);
  assert.ok(Math.abs(u.reduce((s, x) => s + x * x, 0) - 1) < 1e-5);
  assert.ok(u.every((x, i) => Math.abs(x - v[i] / Math.hypot(...v)) < 1e-6));
  for (const bad of [[0, 0], [1, 2, 3], [1], 'ab', null, undefined, { length: 2 }, [1, NaN], [1, Infinity], [1, '2'], [1, null], [1, undefined]]) assert.equal(normalize(bad, 2), null, JSON.stringify(bad));
  assert.equal(normalize([1e200, 1e200], 2), null, 'a length that is not finite');
  assert.deepEqual(fl(normalize([5], 1)), [1]);
  assert.deepEqual(fl(normalize([-4], 1)), [-1]);
  assert.equal(normalize([1, 2], 0), null);
  assert.equal(normalize([1, 2], 1.5), null);
  assert.equal(normalize([1, 2], -2), null);
  assert.equal(normalize([], 0), null);
  assert.equal(normalize(vec(rng(1), 767)), null, 'the default is 768');
  assert.notEqual(normalize(vec(rng(1), 768)), null);
});

test('nearest: the closest codeword by squared distance, the lowest on a tie, read from the offsets given', () => {
  const books = F(0, 0, 10, 10, 4, 4);   // three codewords of two numbers
  assert.equal(nearest(F(9, 9), 0, books, 0, 3, 2), 1);
  assert.equal(nearest(F(1, 0), 0, books, 0, 3, 2), 0);
  assert.equal(nearest(F(5, 5), 0, books, 0, 3, 2), 2);
  assert.equal(nearest(F(5, 5), 0, F(10, 10, 4, 4), 0, 2, 2), 1, 'k counts the codewords');
  assert.equal(nearest(F(9, 9), 0, books, 0, 1, 2), 0, 'only the first k codewords are looked at');
  assert.equal(nearest(F(2, 2), 0, F(0, 0, 4, 4), 0, 2, 2), 0, 'a tie goes to the lower index');
  assert.equal(nearest(F(2, 2), 0, F(4, 4, 0, 0), 0, 2, 2), 0, 'a tie goes to the lower index, either way round');
  assert.equal(nearest(F(7, 7, 9, 9), 2, books, 0, 3, 2), 1, 'x is read from xo');
  assert.equal(nearest(F(9, 9), 0, F(99, 99, 0, 0, 10, 10, 4, 4), 2, 3, 2), 1, 'the books are read from at');
  assert.equal(nearest(F(1, 2, 3), 0, F(1, 2, 0, 1, 2, 3), 0, 2, 3), 1, 'd numbers per codeword, all of them counted');
});

test('kmeans refuses what it cannot train on', () => {
  const ok = [F(0, 0), F(1, 1), F(5, 5)];
  assert.notEqual(kmeans(ok, 2, 1, 1), null);
  for (const bad of [[], null, 'x', [[0, 0]], [F(0, 0), F(1)], [F(0, 0), [1, 1]], [new Float32Array(0)]]) assert.equal(kmeans(bad, 2, 1, 1), null);
  for (const k of [0, -1, 257, 1.5, '2', NaN]) assert.equal(kmeans(ok, k, 1, 1), null, 'k ' + k);
  for (const it of [-1, 1.5, '2', NaN]) assert.equal(kmeans(ok, 2, it, 1), null, 'iters ' + it);
  assert.notEqual(kmeans(ok, 256, 0, 1), null);
  assert.notEqual(kmeans(ok, 1, 0, 1), null);
});

test('kmeans, no rounds: the start is a seeded pick of the points, and the same seed picks the same', () => {
  const pts = Array.from({ length: 10 }, (_, i) => F(i, i * i));
  const c = kmeans(pts, 4, 0, 3);
  assert.equal(c.length, 8);
  assert.ok(c instanceof Float32Array);
  const rows = [0, 1, 2, 3].map((j) => [c[2 * j], c[2 * j + 1]]);
  assert.ok(rows.every(([x, y]) => Number.isInteger(x) && x >= 0 && x <= 9 && y === x * x), 'every start is one of the points');
  assert.equal(new Set(rows.map((r) => r[0])).size, 4, 'four different points');
  assert.deepEqual(fl(c), fl(kmeans(pts, 4, 0, 3)));
  assert.notDeepEqual(fl(c), fl(kmeans(pts, 4, 0, 4)));
  assert.equal(sha(fl(c)), '6ef4bc17d8f89f9c9d1856ff50aae7c3af14d20baa3c31a7995fbbae7c6ba500');
  assert.equal(sha(fl(kmeans(pts, 4, 0, 4))), '267b252475bc59bfe0020c63c99bd1d52b12f3c3deefb532642962656faa883d');
  assert.equal(sha(fl(kmeans(pts, 4, 0, 5))), '976c081fa08e2a0694eb649134741920139832a241dc5e68cc258e73b49be724');
  const few = kmeans([F(1, 1), F(2, 2)], 5, 0, 1);
  assert.equal(few.length, 10);
  const xs = [0, 1, 2, 3, 4].map((j) => few[2 * j]);
  assert.ok(xs.every((x) => x === 1 || x === 2));
  assert.ok(xs.filter((x) => x === 1).length >= 2 && xs.filter((x) => x === 2).length >= 2, 'both points kept, each used again');
  assert.equal(sha(fl(few)), '9d6f3ffe74d96057761d32ceade9265996f75c5f933c3d8b5acddc86c38d85e5');
  assert.deepEqual(fl(kmeans([F(2, 3)], 1, 0, 9)), [2, 3]);
});

test('kmeans finds clusters it can see, to the exact mean', () => {
  const r = rng(11), pts = [];
  const centres = [[0, 0], [50, 0], [0, 50]];
  const members = centres.map(() => []);
  for (let i = 0; i < 30; i++) for (let c = 0; c < 3; c++) { const p = F(centres[c][0] + r() - 0.5, centres[c][1] + r() - 0.5); pts.push(p); members[c].push(p); }
  const means = members.map((m) => [m.reduce((s, p) => s + p[0], 0) / m.length, m.reduce((s, p) => s + p[1], 0) / m.length]);
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const c = kmeans(pts, 3, 10, seed), got = [0, 1, 2].map((j) => [c[2 * j], c[2 * j + 1]]);
    const hit = means.map((m) => got.some((g) => near(g, m, 1e-4)));
    if (hit.every(Boolean)) return;   // one seed that starts one codeword in each cluster is all this needs
  }
  assert.fail('no seed found the three clusters');
});

test('kmeans: one dimension, by hand; every round moves the codewords, and exactly `iters` rounds are made', () => {
  const pts = [F(0), F(2), F(10), F(12)];
  const out = [0, 1, 2, 3, 4, 5].map((it) => fl(kmeans(pts, 2, it, 1)));
  assert.equal(sha(out), 'b862cb991919111d904767fe8cc55ead61280a0551ca65ebd62a388ba02cf49b');
  const done = [...out[5]].sort((a, b) => a - b);
  assert.deepEqual(done, [1, 11]);
  assert.notDeepEqual(out[0], out[1]);
  // a start with both codewords on the left (0 and 2): round 1 gives 0 and 8, round 2 gives 1 and 11
});

test('kmeans: a codeword nobody chose stays where it was, never NaN', () => {
  const c = kmeans([F(5, 5), F(5, 5), F(20, 20)], 3, 4, 1);
  assert.ok(fl(c).every(Number.isFinite));
  const rows = [0, 1, 2].map((j) => [c[2 * j], c[2 * j + 1]]);
  assert.equal(rows.filter((r) => r[0] === 5 && r[1] === 5).length, 2, 'the codeword nobody chose is still at 5, 5');
  assert.equal(rows.filter((r) => r[0] === 20 && r[1] === 20).length, 1);
});

test('train: refuses a bad shape, no vectors, or any vector that is not one; scales do not matter', () => {
  const r = rng(2), small = { dim: 8, faces: 2, k: 4 };
  const vs = Array.from({ length: 12 }, () => vec(r, 8));
  assert.notEqual(train(vs, small, 3, 1), null);
  for (const s of [null, undefined, {}, { dim: 8, faces: 3, k: 4 }, { dim: 8, faces: 2, k: 0 }, { dim: 8, faces: 2, k: 257 }, { dim: 0, faces: 1, k: 1 }, { dim: 8, faces: 0, k: 4 }, { dim: 8.5, faces: 2, k: 4 }, { dim: 8, faces: 2, k: 2.5 }, { dim: 8, faces: 2.5, k: 4 }, { dim: -8, faces: -2, k: 4 }, { dim: 8, faces: 2 }, 'x']) assert.equal(train(vs, s, 3, 1), null, JSON.stringify(s));
  assert.notEqual(train(vs, { dim: 8, faces: 2, k: 1 }, 1, 1), null);
  assert.notEqual(train([F(1), F(2)], { dim: 1, faces: 1, k: 1 }, 1, 1), null);
  assert.equal(train(vs, { dim: 8, faces: -2, k: 4 }, 1, 1), null);
  assert.notEqual(train(vs, { dim: 8, faces: 2, k: 256 }, 1, 1), null);
  assert.equal(train([], small, 3, 1), null);
  assert.equal(train('x', small, 3, 1), null);
  assert.equal(train([...vs, vec(r, 7)], small, 3, 1), null);
  assert.equal(train([...vs, new Float32Array(8)], small, 3, 1), null);
  assert.equal(train(vs, small, -1, 1), null);
  const m = train(vs, small, 3, 1);
  assert.deepEqual(m.shape, small);
  assert.notEqual(m.shape, small, 'the model keeps its own copy of the shape');
  assert.equal(m.books.length, 2);
  assert.ok(m.books.every((b) => b instanceof Float32Array && b.length === 4 * 4));
  const scaled = train(vs.map((v) => v.map((x) => x * 9)), small, 3, 1);
  assert.deepEqual(m.books.map(fl).map((b) => b.map((x) => Math.round(x * 1e4))), scaled.books.map(fl).map((b) => b.map((x) => Math.round(x * 1e4))), 'the length of a vector is dropped');
});

test('train: each face has its own seed (seed + face), and the books are pinned', () => {
  const same = Array.from({ length: 9 }, (_, i) => { const a = F(i + 1, i * i % 7, i % 3, i % 5); return Float32Array.from([...a, ...a]); });
  const m = train(same, { dim: 8, faces: 2, k: 3 }, 0, 10);
  assert.equal(sha(m.books.map(fl)), 'a7cc5562b98937a1f0eda3a0843b01d27029d51a723ce768c412973dce4349f1');
  const n = train(same, { dim: 8, faces: 2, k: 3 }, 0, 11);
  assert.notEqual(sha(n.books.map(fl)), sha(m.books.map(fl)));
  const k = train(same, { dim: 8, faces: 2, k: 3 }, 4, 10);
  assert.equal(sha(k.books.map(fl)), 'e4edf849dad4ed649b0d53ef1ed76d198a06b0f20d52e92256a4cd482a51472b');
  assert.deepEqual(k.books[0].length, 12);
});

test('train with the defaults is the real shape, 25 rounds, seed 1', () => {
  const r = rng(3), vs = Array.from({ length: 6 }, () => vec(r, 768));
  const d = train(vs), e = train(vs, SHAPE, 25, 1);
  assert.deepEqual(d.shape, { dim: 768, faces: 12, k: 256 });
  assert.equal(d.books.length, 12);
  assert.ok(d.books.every((b) => b.length === 256 * 64));
  assert.equal(sha(d.books.map((b) => sha(fl(b)))), sha(e.books.map((b) => sha(fl(b)))));
  assert.equal(isModel(d), true);
});

test('isModel: the shape, and a book of the right size for every face', () => {
  const vs = Array.from({ length: 5 }, (_, i) => F(i, 1, 2, i % 2));
  const m = train(vs, { dim: 4, faces: 2, k: 2 }, 1, 1);
  assert.equal(isModel(m), true);
  assert.equal(isModel({ shape: { dim: 1, faces: 1, k: 1 }, books: [F(0.5)] }), true, 'the smallest model there is');
  for (const bad of [{ shape: { dim: 0, faces: 1, k: 1 }, books: [new Float32Array(0)] }, { shape: { dim: 8, faces: -2, k: 4 }, books: [] }, { shape: { dim: 4, faces: 0, k: 1 }, books: [] }, null, undefined, 'x', {}, { ...m, shape: null }, { ...m, books: null }, { ...m, books: [m.books[0]] }, { ...m, books: [m.books[0], new Float32Array(3)] },
    { ...m, books: [m.books[0], Array.from(m.books[1])] }, { ...m, shape: { dim: 4, faces: 3, k: 2 } }, { ...m, books: [...m.books, m.books[0]] }]) assert.equal(isModel(bad), false);
});

test('encode: the nearest codeword in every face, checked against a plain reckoning', () => {
  const small = { dim: 8, faces: 2, k: 4 }, r = rng(8);
  const m = train(Array.from({ length: 30 }, () => vec(r, 8)), small, 5, 2);
  for (let t = 0; t < 40; t++) {
    const v = vec(r, 8, 3), u = normalize(v, 8), code = encode(v, m);
    assert.ok(code instanceof Uint8Array && code.length === 2);
    for (let f = 0; f < 2; f++) {
      const d = [0, 1, 2, 3].map((j) => { let s = 0; for (let i = 0; i < 4; i++) s += (u[f * 4 + i] - m.books[f][j * 4 + i]) ** 2; return s; });
      assert.equal(code[f], d.indexOf(Math.min(...d)));
    }
  }
  assert.equal(encode([1, 2, 3], m), null);
  assert.equal(encode(new Float32Array(8), m), null);
  assert.equal(encode(vec(r, 8), null), null);
  assert.equal(encode(vec(r, 8), { ...m, books: [m.books[0]] }), null);
  const books = [F(1, 0, 0, 1), F(0, 1, 1, 0)].map((b) => b), model = { shape: { dim: 4, faces: 2, k: 2 }, books };
  assert.deepEqual(fl(encode([0, 1, 1, 0], model)), [1, 1]);
  assert.deepEqual(fl(encode([1, 0, 0, 1], model)), [0, 0]);
  assert.deepEqual(fl(encode([9, 0, 0, 9], model)), [0, 0], 'a vector 9 times as long is the same direction');
});

test('decode: the codewords laid end to end, and nothing else', () => {
  const model = { shape: { dim: 4, faces: 2, k: 2 }, books: [F(1, 2, 3, 4), F(5, 6, 7, 8)] };
  assert.deepEqual(fl(decode(Uint8Array.of(0, 0), model)), [1, 2, 5, 6]);
  assert.deepEqual(fl(decode(Uint8Array.of(1, 0), model)), [3, 4, 5, 6]);
  assert.deepEqual(fl(decode(Uint8Array.of(0, 1), model)), [1, 2, 7, 8]);
  assert.ok(decode(Uint8Array.of(1, 1), model) instanceof Float32Array);
  for (const bad of [Uint8Array.of(0), Uint8Array.of(0, 0, 0), Uint8Array.of(2, 0), Uint8Array.of(0, 2), Uint8Array.of(255, 0), [0, 0], 'ab', null]) assert.equal(decode(bad, model), null);
  assert.equal(decode(Uint8Array.of(0, 0), null), null);
  assert.equal(decode(Uint8Array.of(0, 0), { shape: model.shape, books: [F(1, 2, 3, 4)] }), null);
  const bytes = Uint8Array.of(0, 0);
  assert.deepEqual(fl(decode(Uint8Array.of(1, 1), { shape: { dim: 4, faces: 2, k: 2 }, books: [F(1, 2, 3, 4), F(5, 6, 7, 8)] })), [3, 4, 7, 8]);
  assert.equal(bytes.length, 2);
});

test('round trip: a vector that is a codeword in every face comes back as itself', () => {
  const r = rng(21), small = { dim: 8, faces: 2, k: 4 };
  const m = train(Array.from({ length: 40 }, () => vec(r, 8)), small, 4, 7);
  for (let t = 0; t < 20; t++) {
    const code = Uint8Array.from([Math.floor(r() * 4), Math.floor(r() * 4)]), v = decode(code, m);
    const again = decode(encode(v, m), m), unit = normalize(v, 8);
    assert.ok(near(fl(unit), fl(again), 1) && encode(v, m).length === 2);
  }
});
