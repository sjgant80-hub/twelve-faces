// search.mjs — search without decoding. The query stays full precision; the stored vectors are codes (12 bytes each).
// For one query the table holds, for every face and every codeword, the dot product of the query's slice with that codeword;
// the score of a stored vector is then 12 table lookups added together (asymmetric distance). Pure and total.
//
//   table(query, model)             -> Float32Array(faces * 256): [face * 256 + codeword]; codewords the book does not have are -Infinity
//   scores(t, codes, faces)         -> Float32Array(n): one score per stored code (codes = n * faces bytes laid end to end), or null
//   unitMatrix(vectors, dim)        -> Float32Array(n * dim): every vector made unit length, or null if any one is not a vector
//   exactScores(query, flat, dim)   -> Float32Array(n): cosine of the query to every row of a unit matrix, or null
//   topK(sc, k, skip)               -> the indices of the k best scores, best first, the lower index first on a tie; index `skip` left out
//   recallAt(found, truth)          -> the share of `truth` that `found` holds, or null when truth is empty
import { isModel, normalize } from './pq.mjs';

const STRIDE = 256;

export function table(query, model) {
  if (!isModel(model)) return null;
  const q = normalize(query, model.shape.dim);
  if (q === null) return null;
  const { faces, k, dim } = model.shape, sub = dim / faces, t = new Float32Array(faces * STRIDE).fill(-Infinity);
  for (let f = 0; f < faces; f++) {
    const b = model.books[f];
    for (let j = 0; j < k; j++) {
      let s = 0;
      for (let i = 0; i < sub; i++) s += q[f * sub + i] * b[j * sub + i];
      t[f * STRIDE + j] = s;
    }
  }
  return t;
}

export function scores(t, codes, faces) {
  if (!(t instanceof Float32Array) || !(codes instanceof Uint8Array) || !Number.isInteger(faces) || faces < 1 || t.length !== faces * STRIDE || codes.length % faces !== 0) return null;
  const n = codes.length / faces, out = new Float32Array(n);
  for (let p = 0, o = 0; p !== n; p++, o += faces) {
    let s = 0;
    for (let f = 0; f < faces; f++) s += t[f * STRIDE + codes[o + f]];
    out[p] = s;
  }
  return out;
}

export function unitMatrix(vectors, dim) {
  if (!Array.isArray(vectors) || !Number.isInteger(dim) || dim < 1) return null;
  const out = new Float32Array(vectors.length * dim);
  for (let i = 0; i < vectors.length; i++) {
    const u = normalize(vectors[i], dim);
    if (u === null) return null;
    out.set(u, i * dim);
  }
  return out;
}

export function exactScores(query, flat, dim) {
  const q = normalize(query, dim);   // this also refuses a dim that is not a whole number of at least 1
  if (q === null || !(flat instanceof Float32Array) || flat.length % dim !== 0) return null;
  const n = flat.length / dim, out = new Float32Array(n);
  for (let p = 0, o = 0; p !== n; p++, o += dim) {
    let s = 0;
    for (let i = 0; i < dim; i++) s += q[i] * flat[o + i];
    out[p] = s;
  }
  return out;
}

export function topK(sc, k, skip = -1) {
  if (!(sc instanceof Float32Array) || !Number.isInteger(k) || k < 0) return null;
  const idx = [], val = [];
  for (let p = 0; p < sc.length; p++) {
    if (p === skip) continue;
    const s = sc[p];
    if (idx.length === k && !(s > val[k - 1])) continue;
    let at = idx.length === k ? k - 1 : idx.length;
    while (val[at - 1] < s) { idx[at] = idx[at - 1]; val[at] = val[at - 1]; at--; }   // at 0 there is no val[-1]: undefined is below nothing, so the loop stops
    idx[at] = p; val[at] = s;
  }
  return idx;
}

export function recallAt(found, truth) {
  if (!Array.isArray(found) || !Array.isArray(truth) || truth.length === 0) return null;
  const f = new Set(found);
  return truth.filter((x) => f.has(x)).length / truth.length;
}

export default { table, scores, unitMatrix, exactScores, topK, recallAt };
