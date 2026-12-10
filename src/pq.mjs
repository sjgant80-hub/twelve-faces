// pq.mjs — product quantization: a meaning of 768 numbers becomes 12 bytes. Pure and total: no I/O, no clock, never throws.
//
// The 768 numbers are cut into 12 faces of 64. Each face has its own book of 256 codewords, learned by k-means from a training
// split; a vector is stored as the number of the nearest codeword in each face, one byte per face. A vector is made unit length
// first, so what is kept is its direction (the ranking is by cosine; the length is dropped on purpose).
//
//   normalize(v, dim)                       -> a unit-length Float32Array, or null (not numbers, wrong length, zero or not finite)
//   kmeans(points, k, iters, seed)          -> Float32Array(k * d) codewords, or null; fixed init from the seed, exactly `iters` rounds
//   train(vectors, shape, iters, seed)      -> { shape, books: Float32Array[faces] of (k * sub) } or null
//   encode(v, model)                        -> Uint8Array(faces), or null
//   decode(code, model)                     -> Float32Array(dim): the codewords laid end to end, or null
// shape = { dim, faces, k }: dim divisible by faces, k from 1 to 256 (a code must fit a byte).
export const SHAPE = Object.freeze({ dim: 768, faces: 12, k: 256 });

const isShape = (s) => s !== null && typeof s === 'object' && Number.isInteger(s.dim) && Number.isInteger(s.faces) && Number.isInteger(s.k)
  && s.dim >= 1 && s.faces >= 1 && s.dim % s.faces === 0 && s.k >= 1 && s.k <= 256;
// numbers, as many as asked for; whether they are finite is decided by the length of the vector they make (normalize), which is not finite if any is not
const isNums = (v, n) => (Array.isArray(v) || v instanceof Float32Array || v instanceof Float64Array) && v.length === n
  && Array.prototype.every.call(v, (x) => typeof x === 'number');

/** the SplitMix32 stream of a seed: the same seed gives the same numbers on every machine */
export function stream(seed) {
  let s = (Number.isInteger(seed) ? seed : 0) >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return (z ^ (z >>> 16)) >>> 0;
  };
}

export function normalize(v, dim = SHAPE.dim) {
  if (!isNums(v, dim)) return null;   // dim is a count of numbers: a vector of that many exists only when it is a whole number, and zero of them has no length
  let s = 0;
  for (let i = 0; i < dim; i++) s += v[i] * v[i];
  const n = Math.sqrt(s);
  if (!(n > 0) || !Number.isFinite(n)) return null;
  const o = new Float32Array(dim);
  for (let i = 0; i !== dim; i++) o[i] = v[i] / n;
  return o;
}

/** the index of the codeword (of k, each d long, in `books` from `at`) nearest to x[xo .. xo+d) by squared distance; the lowest wins a tie */
export function nearest(x, xo, books, at, k, d) {
  let best = 0, bd = Infinity;
  for (let j = 0; j < k; j++) {
    let s = 0;
    const o = at + j * d;
    for (let i = 0; i < d; i++) { const t = x[xo + i] - books[o + i]; s += t * t; }
    if (s < bd) { bd = s; best = j; }
  }
  return best;
}

export function kmeans(points, k, iters, seed) {
  if (!Array.isArray(points) || points.length === 0 || !Number.isInteger(k) || k < 1 || k > 256 || !Number.isInteger(iters) || iters < 0) return null;
  const d = points[0].length;
  if (!(d >= 1) || !points.every((p) => p instanceof Float32Array && p.length === d)) return null;
  const n = points.length, rnd = stream(seed);
  const key = Array.from({ length: n }, () => rnd());   // one number from the seed for every point: the start is the points in the order of these
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => key[a] - key[b]);
  const flat = new Float32Array(n * d);
  points.forEach((p, i) => flat.set(p, i * d));
  const c = new Float32Array(k * d);
  for (let j = 0; j < k; j++) c.set(points[order[j % n]], j * d);   // fewer points than codewords: the points are used again
  for (let it = 0; it < iters; it++) {
    const sum = new Float64Array(k * d), cnt = new Uint32Array(k);
    for (let p = 0; p < n; p++) {
      const j = nearest(flat, p * d, c, 0, k, d);
      cnt[j]++;
      for (let i = 0; i < d; i++) sum[j * d + i] += flat[p * d + i];
    }
    for (let j = 0; j !== k; j++) if (cnt[j] > 0) for (let i = 0; i !== d; i++) c[j * d + i] = sum[j * d + i] / cnt[j];   // a codeword nobody chose stays where it was
  }
  return c;
}

export function train(vectors, shape = SHAPE, iters = 25, seed = 1) {
  if (!isShape(shape) || !Array.isArray(vectors) || vectors.length === 0) return null;
  const unit = vectors.map((v) => normalize(v, shape.dim));
  if (unit.some((u) => u === null)) return null;
  const sub = shape.dim / shape.faces, books = [];
  for (let f = 0; f < shape.faces; f++) {
    const b = kmeans(unit.map((u) => u.subarray(f * sub, (f + 1) * sub)), shape.k, iters, seed + f);
    if (b === null) return null;
    books.push(b);
  }
  return { shape: { dim: shape.dim, faces: shape.faces, k: shape.k }, books };
}

const isModel = (m) => m !== null && typeof m === 'object' && isShape(m.shape) && Array.isArray(m.books) && m.books.length === m.shape.faces
  && m.books.every((b) => b instanceof Float32Array && b.length === m.shape.k * (m.shape.dim / m.shape.faces));
export { isModel };

export function encode(v, model) {
  if (!isModel(model)) return null;
  const u = normalize(v, model.shape.dim);
  if (u === null) return null;
  const { faces, k, dim } = model.shape, sub = dim / faces, code = new Uint8Array(faces);
  for (let f = 0; f < faces; f++) code[f] = nearest(u, f * sub, model.books[f], 0, k, sub);
  return code;
}

export function decode(code, model) {
  if (!isModel(model) || !(code instanceof Uint8Array) || code.length !== model.shape.faces || code.some((c) => c >= model.shape.k)) return null;
  const { faces, dim } = model.shape, sub = dim / faces, out = new Float32Array(dim);
  for (let f = 0; f < faces; f++) out.set(model.books[f].subarray(code[f] * sub, (code[f] + 1) * sub), f * sub);
  return out;
}

export default { SHAPE, stream, normalize, nearest, kmeans, train, isModel, encode, decode };
