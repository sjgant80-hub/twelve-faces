// search.test.mjs — asymmetric search: the table holds query-by-codeword dot products, a stored vector's score is 12 lookups
// added up, and that score is the same number as the query's dot with the decoded vector.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { train, encode, decode, normalize } from '../src/pq.mjs';
import { table, scores, unitMatrix, exactScores, topK, recallAt } from '../src/search.mjs';
import { rng, vec, fl } from './helpers.mjs';

const F = (...a) => Float32Array.from(a);
const model = { shape: { dim: 4, faces: 2, k: 2 }, books: [F(1, 0, 0, 1), F(0.5, 0.5, 1, 0)] };
const approx = (a, b, e = 1e-6) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= e);

test('table: for every face and codeword, the dot of the query\'s slice with it; the rest of the 256 are -Infinity', () => {
  const t = table([3, 0, 0, 4], model);   // unit: 0.6, 0, 0, 0.8
  assert.ok(t instanceof Float32Array);
  assert.equal(t.length, 2 * 256);
  const q = [0.6000000238418579, 0, 0, 0.800000011920929];
  assert.ok(Math.abs(t[0] - q[0]) < 1e-6);                       // face 0, codeword 0 = (1, 0)
  assert.ok(Math.abs(t[1] - q[1]) < 1e-6);                       // face 0, codeword 1 = (0, 1)
  assert.ok(Math.abs(t[256] - (0.5 * q[2] + 0.5 * q[3])) < 1e-6); // face 1, codeword 0 = (.5, .5)
  assert.ok(Math.abs(t[257] - (1 * q[2] + 0 * q[3])) < 1e-6);     // face 1, codeword 1 = (1, 0)
  assert.equal(t[2], -Infinity);
  assert.equal(t[255], -Infinity);
  assert.equal(t[258], -Infinity);
  assert.equal(t[511], -Infinity);
  assert.deepEqual(fl(table([30, 0, 0, 40], model)), fl(t), 'the length of the query is dropped');
  assert.equal(table([1, 2, 3], model), null);
  assert.equal(table([0, 0, 0, 0], model), null);
  assert.equal(table([1, 2, 3, 4], null), null);
  assert.equal(table([1, 2, 3, 4], { ...model, books: [model.books[0]] }), null);
});

test('scores: twelve lookups added up, one score per stored code; a code the book does not hold ranks last', () => {
  const t = table([3, 0, 0, 4], model);
  const codes = Uint8Array.of(0, 0, 1, 1, 0, 1, 1, 0);
  const s = scores(t, codes, 2);
  assert.ok(s instanceof Float32Array);
  assert.equal(s.length, 4);
  assert.ok(approx(fl(s), [t[0] + t[256], t[1] + t[257], t[0] + t[257], t[1] + t[256]], 1e-6));
  assert.equal(scores(t, Uint8Array.of(0, 5), 2)[0], -Infinity);
  assert.equal(scores(t, Uint8Array.of(), 2).length, 0);
  assert.equal(scores(t, Uint8Array.of(0, 0, 1), 2), null, 'codes are whole vectors');
  assert.deepEqual(fl(scores(F(5, 6).constructor.from({ length: 256 }, (_, i) => i), Uint8Array.of(3, 200, 255), 1)), [3, 200, 255], 'one face is a whole vector too');
  assert.equal(scores(t, [0, 0], 2), null);
  assert.equal(scores(Array.from(t), codes, 2), null);
  assert.equal(scores(t, codes, 3), null, 'the table must be faces * 256 long');
  assert.equal(scores(t, codes, 0), null);
  assert.equal(scores(t, codes, 1.5), null);
  assert.equal(scores(t, codes, '2'), null);
  assert.equal(scores(t.subarray(1), codes, 2), null);
});

test('the score of a code is the query\'s dot with the decoded vector (the whole point), over a trained model', () => {
  const r = rng(4), shape = { dim: 16, faces: 4, k: 16 };
  const data = Array.from({ length: 120 }, () => vec(r, 16)), m = train(data, shape, 6, 3);
  const codes = new Uint8Array(120 * 4);
  data.forEach((v, i) => codes.set(encode(v, m), i * 4));
  for (let t = 0; t < 10; t++) {
    const q = vec(r, 16), s = scores(table(q, m), codes, 4), u = normalize(q, 16);
    for (let i = 0; i < 120; i += 7) {
      const d = decode(codes.subarray(i * 4, i * 4 + 4), m);
      let dot = 0;
      for (let j = 0; j < 16; j++) dot += u[j] * d[j];
      assert.ok(Math.abs(s[i] - dot) < 1e-5, `${s[i]} ${dot}`);
    }
  }
});

test('unitMatrix: every vector made unit length, laid end to end', () => {
  const m = unitMatrix([[3, 4], [0, 2], F(5, 12)], 2);
  assert.ok(m instanceof Float32Array);
  assert.ok(approx(fl(m), [0.6, 0.8, 0, 1, 5 / 13, 12 / 13], 1e-6));
  assert.equal(unitMatrix([], 2).length, 0);
  assert.deepEqual(fl(unitMatrix([[3], [-2]], 1)), [1, -1]);
  assert.equal(unitMatrix([], 1.5), null);
  assert.equal(unitMatrix([], 0), null);
  assert.equal(unitMatrix({ length: 0 }, 2), null);
  assert.equal(unitMatrix([[3, 4], [0, 0]], 2), null);
  assert.equal(unitMatrix([[3, 4], [1]], 2), null);
  assert.equal(unitMatrix('ab', 2), null);
  assert.equal(unitMatrix([[3, 4]], 0), null);
  assert.equal(unitMatrix([[3, 4]], 1.5), null);
  assert.equal(unitMatrix([[3, 4]], '2'), null);
});

test('exactScores: the cosine of the query to every row of a unit matrix', () => {
  const flat = unitMatrix([[1, 0], [0, 1], [1, 1], [-1, 0]], 2);
  const s = exactScores([2, 0], flat, 2);
  assert.ok(s instanceof Float32Array);
  assert.ok(approx(fl(s), [1, 0, Math.SQRT1_2, -1], 1e-6));
  assert.equal(s.length, 4);
  assert.deepEqual(fl(exactScores([3], F(1, -1, 0.5), 1)), [1, -1, 0.5]);
  assert.equal(exactScores([0, 0], flat, 2), null);
  assert.equal(exactScores([1, 0, 0], flat, 2), null);
  assert.equal(exactScores([1, 0], Array.from(flat), 2), null);
  assert.equal(exactScores([1, 0], flat, 3), null);
  assert.equal(exactScores([1, 0], flat, 0), null);
  assert.equal(exactScores([1, 0], flat, 2.5), null);
  assert.equal(exactScores([1, 0], new Float32Array(0), 2).length, 0);
});

test('topK: the best k, best first, the lower index on a tie, one index left out, checked against a full sort', () => {
  assert.deepEqual(topK(F(1, 5, 3, 5, 2), 3), [1, 3, 2]);
  assert.deepEqual(topK(F(1, 5, 3, 5, 2), 2), [1, 3]);
  assert.deepEqual(topK(F(5, 5, 5, 5), 2), [0, 1], 'ties go to the lower index');
  assert.deepEqual(topK(F(1, 5, 3, 5, 2), 3, 1), [3, 2, 4]);
  assert.deepEqual(topK(F(1, 5, 3), 9), [1, 2, 0]);
  assert.deepEqual(topK(F(1, 5, 3), 0), []);
  assert.deepEqual(topK(F(), 3), []);
  assert.deepEqual(topK(F(2, 9), 1, 1), [0]);
  assert.deepEqual(topK(F(9, 2), 1, 0), [1]);
  assert.deepEqual(topK(F(1, 2, 3, 4, 5), 5), [4, 3, 2, 1, 0]);
  assert.deepEqual(topK(F(5, 4, 3, 2, 1), 5), [0, 1, 2, 3, 4]);
  assert.deepEqual(topK(F(3, 1, 2), 3), [0, 2, 1]);
  assert.equal(topK([1, 2], 1), null);
  assert.equal(topK(F(1, 2), -1), null);
  assert.equal(topK(F(1, 2), 1.5), null);
  assert.equal(topK(F(1, 2), '1'), null);
  const r = rng(6);
  for (let t = 0; t < 200; t++) {
    const n = 1 + Math.floor(r() * 40), k = Math.floor(r() * 12), skip = r() < 0.4 ? Math.floor(r() * n) : -1;
    const sc = Float32Array.from({ length: n }, () => Math.floor(r() * 6));   // many ties
    const want = [...sc.keys()].filter((i) => i !== skip).sort((a, b) => sc[b] - sc[a] || a - b).slice(0, k);
    assert.deepEqual(topK(sc, k, skip), want, `${[...sc]} k${k} skip${skip}`);
  }
});

test('recallAt: the share of the true answers that were found', () => {
  assert.equal(recallAt([1, 2, 3], [1, 2, 3]), 1);
  assert.equal(recallAt([3, 2, 1], [1, 2, 3]), 1);
  assert.equal(recallAt([1, 2, 9], [1, 2, 3]), 2 / 3);
  assert.equal(recallAt([7, 8, 9], [1, 2, 3]), 0);
  assert.equal(recallAt([], [1, 2]), 0);
  assert.equal(recallAt([1, 2, 3, 4, 5], [1, 2]), 1);
  assert.equal(recallAt([1], []), null);
  assert.equal(recallAt('x', [1]), null);
  assert.equal(recallAt([1], 'x'), null);
  assert.equal(recallAt(null, null), null);
});

test('the whole path on made-up meanings: books from the train side, codes for all, held-out queries find their neighbours', () => {
  const r = rng(12), dim = 32, centres = Array.from({ length: 8 }, () => vec(r, dim, 1));
  const data = Array.from({ length: 400 }, (_, i) => centres[i % 8].map((x) => x + (r() - 0.5) * 0.4));
  const trainSet = data.filter((_, i) => i % 4 !== 0), queries = data.filter((_, i) => i % 4 === 0);
  const m = train(trainSet, { dim, faces: 4, k: 32 }, 8, 1);
  const codes = new Uint8Array(400 * 4);
  data.forEach((v, i) => codes.set(encode(v, m), i * 4));
  const flat = unitMatrix(data, dim);
  let same = 0, all = 0, hit = 0;
  queries.forEach((q, qi) => {
    const self = qi * 4;   // data index of this query is 4 * qi, and its cluster is that index modulo 8
    const truth = topK(exactScores(q, flat, dim), 10, self), found = topK(scores(table(q, m), codes, 4), 10, self);
    found.forEach((i) => { all++; if (i % 8 === self % 8) same++; });
    hit += recallAt(found, truth);
    assert.equal(found.includes(self), false, 'a query is never its own neighbour');
  });
  assert.ok(same / all > 0.97, "the neighbours that codes find are in the query's own cluster: " + same / all);
  assert.ok(hit / queries.length > 0, 'and some of them are the very ones full precision finds');
});
