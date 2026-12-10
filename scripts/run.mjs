// run.mjs — THE RUN. Learns the books from the train side only, makes a 12-byte code for every vector, and measures the four claims
// (Q1 exact codes, Q2 recall on the held-out queries, Q3 size, Q4 speed). It refuses to run unless the seal holds, and it writes
// the record the claims rule on: data/run.json. A failure is recorded as it is; nothing here is tuned.
//
//   node scripts/run.mjs --dir local                    the sealed run, on the vectors in <dir>/ids.json and <dir>/vectors.f32
//   node scripts/run.mjs --synthetic 600 --shape 64:4:16 --iters 3 --out rehearsal.json
//                                                       a rehearsal on made-up vectors: no seal needed, never writes data/run.json
// The vectors are the output of a local embedding model (768 numbers each); they stay on this machine. Only the record is committed.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { SHAPE, train, encode, decode, normalize } from '../src/pq.mjs';
import { table, scores, unitMatrix, exactScores, topK, recallAt } from '../src/search.mjs';
import { encodeCodes, decodeCodes, open, carry } from '../src/carry.mjs';
import { foldCode, PRIMES } from '../src/fold12.mjs';
import { splitOf, splitHash } from '../src/split.mjs';
import { packBytes, unpackBytes } from '../vendor/light/light-store.mjs';

const args = process.argv.slice(2), opt = (k, d = null) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const synthetic = opt('--synthetic') !== null, dir = opt('--dir', 'local'), out = opt('--out', synthetic ? null : 'data/run.json');
const [dim, faces, k] = synthetic && opt('--shape') ? opt('--shape').split(':').map(Number) : [SHAPE.dim, SHAPE.faces, SHAPE.k];
const shape = { dim, faces, k }, ITERS = Number(opt('--iters', 25)), SEED = 1, K = 10;
const LIGHT = { packBytes, unpackBytes };
const sha = (b) => createHash('sha256').update(b).digest('hex');
const stop = (why) => { console.error('no run: ' + why); process.exit(1); };
const ms = (t0) => Number(process.hrtime.bigint() - t0) / 1e6;
const log = (...a) => console.error(...a);
// the made-up generator is the harness's own (mulberry32): clusters with noise, so recall means something
const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// ── the seal ─────────────────────────────────────────────────────────────────────────────────────────────────────
let sealHash = null, splitRec = null;
if (!synthetic) {
  if (!existsSync('SEAL.json')) stop('no SEAL.json: the run is made after the seal, never before');
  const seal = JSON.parse(readFileSync('SEAL.json', 'utf8'));
  const bad = Object.entries(seal.files).filter(([f, h]) => !existsSync(f) || sha(readFileSync(f)) !== h).map(([f]) => f);
  if (bad.length) stop('changed after the seal: ' + bad.join(', '));
  if (!('data/split.json' in seal.files) || !('scripts/run.mjs' in seal.files)) stop('the seal does not cover the split and this script');
  sealHash = sha(readFileSync('SEAL.json'));
  splitRec = JSON.parse(readFileSync('data/split.json', 'utf8'));
}

// ── the vectors ──────────────────────────────────────────────────────────────────────────────────────────────────
let ids, vectors, kinds;
if (synthetic) {
  const n = Number(opt('--synthetic')), r = rng(99), centres = Array.from({ length: 12 }, () => Float32Array.from({ length: dim }, () => r() - 0.5));
  ids = Array.from({ length: n }, (_, i) => 'repo:synthetic-' + i);
  vectors = ids.map((_, i) => Float32Array.from(centres[i % 12], (x) => x + (r() - 0.5) * 0.5));
  splitRec = { seed: 'synthetic', testPercent: 30, ...(() => { const s = { train: [], test: [] }; ids.forEach((id) => s[splitOf(id, 'synthetic') === 'test' ? 'test' : 'train'].push(id)); return { train: s.train, test: s.test, hash: splitHash(s) }; })() };
} else {
  ids = JSON.parse(readFileSync(join(dir, 'ids.json'), 'utf8'));
  const raw = readFileSync(join(dir, 'vectors.f32')), flat = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  if (flat.length !== ids.length * dim) stop(`vectors.f32 holds ${flat.length / dim} vectors, ids.json names ${ids.length}`);
  vectors = ids.map((_, i) => flat.subarray(i * dim, (i + 1) * dim));
}
kinds = ids.map((id) => id.split(':')[0]);
const n = ids.length;
if (!synthetic) {   // the split must be the sealed split, rebuilt from the ids and the seed, and every id must be in it
  const mine = { train: [], test: [] };
  for (const id of ids) mine[splitOf(id, splitRec.seed, splitRec.testPercent)].push(id);
  if (splitHash(mine) !== splitRec.hash || splitHash({ train: splitRec.train, test: splitRec.test }) !== splitRec.hash) stop('the ids are not the sealed split');
}
const side = new Map(); splitRec.train.forEach((id) => side.set(id, 'train')); splitRec.test.forEach((id) => side.set(id, 'test'));
const trainIdx = ids.map((id, i) => (side.get(id) === 'train' ? i : -1)).filter((i) => i >= 0), testIdx = ids.map((id, i) => (side.get(id) === 'test' ? i : -1)).filter((i) => i >= 0);
if (trainIdx.length + testIdx.length !== n) stop('an id is in neither side');
log(`${n} vectors · ${trainIdx.length} train · ${testIdx.length} held out · shape ${dim}/${faces}/${k} · ${ITERS} rounds`);

// ── learn the books on the train side only, then a code for every vector ─────────────────────────────────────────
let t0 = process.hrtime.bigint();
const model = train(trainIdx.map((i) => vectors[i]), shape, ITERS, SEED);
if (model === null) stop('the books could not be learned (a vector is not a vector?)');
const trainMs = ms(t0);
log(`books learned in ${(trainMs / 1000).toFixed(1)} s`);
t0 = process.hrtime.bigint();
const codes = new Uint8Array(n * faces);
for (let i = 0; i < n; i++) codes.set(encode(vectors[i], model), i * faces);
const encodeMs = ms(t0);
const flat = unitMatrix(vectors, dim);
const decoded = (i) => decode(codes.subarray(i * faces, (i + 1) * faces), model);
let cosSum = 0;
for (const i of testIdx) { const u = flat.subarray(i * dim, (i + 1) * dim), d = normalize(decoded(i), dim); let s = 0; for (let j = 0; j < dim; j++) s += u[j] * d[j]; cosSum += s; }

// ── Q1: exact codes through the one integer and LIGHT, and the control ────────────────────────────────────────────
const records = ids.map((id, i) => ({ id, code: codes.subarray(i * faces, (i + 1) * faces) }));
let q1;
if (faces !== PRIMES.length) q1 = { skipped: 'the fold is twelve bytes; this rehearsal shape has ' + faces + ' faces' };
else {
  const c = carry(records, LIGHT);
  const vault = c.ok ? packBytes(encodeCodes(records)).bytes : null, r = rng(2026);
  const intFlips = { tried: 0, refused: 0, silent: 0 };
  const te = new TextEncoder();
  for (const rec of records) {
    const f = foldCode(rec.code);
    for (let b = 0; b < 98; b++) {
      const got = decodeCodes(te.encode(`${rec.id}\t${f ^ (1n << BigInt(b))}\t${f % 127n}`));
      intFlips.tried++;
      if (got === null) intFlips.refused++; else intFlips.silent++;
    }
  }
  const vaultFlips = { tried: 0, refused: 0, inert: 0, silent: 0 };
  if (vault) for (let t = 0; t < 300; t++) {
    const bit = Math.floor(r() * vault.length * 8), bad = Uint8Array.from(vault);
    bad[bit >> 3] ^= 1 << (bit & 7);
    const got = open(bad, LIGHT);
    vaultFlips.tried++;
    if (got === null) vaultFlips.refused++;
    else if (got.length === records.length && got.every((x, i) => x.id === records[i].id && x.code.every((b, j) => b === records[i].code[j]))) vaultFlips.inert++;
    else vaultFlips.silent++;
  }
  q1 = { vectors: n, exact: c.ok ? c.records.length : 0, ok: c.ok, why: c.ok ? null : c.why, lightBytes: c.ok ? c.lightBytes : null, plainBytes: c.ok ? c.plainBytes : null, integerFlips: intFlips, vaultFlips };
  if (c.ok && !synthetic) writeFileSync(join(dir, 'codes.lvt'), vault);   // the carried codes stay local
}
log('Q1 done', JSON.stringify(q1).slice(0, 200));

// ── Q2: recall@10 of the held-out queries against full-precision cosine; the database is every vector but the query ─
const recalls = [], byKind = {};
// the control: every code dealt to the wrong vector. A seeded shuffle of the vectors, and each takes the code of the next one in the shuffle: nobody keeps their own
const shuffled = Array.from({ length: n }, (_, i) => i), rs = rng(7);
for (let i = n - 1; i > 0; i--) { const j = Math.floor(rs() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
const dealt = new Uint8Array(codes.length);
for (let j = 0; j < n; j++) dealt.set(codes.subarray(shuffled[(j + 1) % n] * faces, (shuffled[(j + 1) % n] + 1) * faces), shuffled[j] * faces);
const ctl = [];
for (const qi of testIdx) {
  const q = vectors[qi], truth = topK(exactScores(q, flat, dim), K, qi), tab = table(q, model);
  const found = topK(scores(tab, codes, faces), K, qi), rec = recallAt(found, truth);
  recalls.push(rec);
  (byKind[kinds[qi]] ||= []).push(rec);
  ctl.push(recallAt(topK(scores(tab, dealt, faces), K, qi), truth));
}
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const q2 = { k: K, queries: testIdx.length, recall: mean(recalls), control: { recall: mean(ctl), how: 'the same codes dealt to the wrong vectors (a seeded shuffle: each vector takes the code of the next in the shuffle)' },
  byKind: Object.fromEntries(Object.entries(byKind).map(([kd, a]) => [kd, { queries: a.length, recall: mean(a) }])), meanCosineToOriginal: cosSum / testIdx.length };
log('Q2', q2.recall.toFixed(4), 'control', q2.control.recall.toFixed(4));

// ── Q3: the size ─────────────────────────────────────────────────────────────────────────────────────────────────
const rawBytes = n * dim * 4, codeBytes = codes.length, codebookBytes = model.books.reduce((s, b) => s + b.byteLength, 0);
const q3 = { rawBytes, codeBytes, codebookBytes, lightBytes: q1.lightBytes ?? null, plainBytes: q1.plainBytes ?? null, allInBytes: codeBytes + codebookBytes, allInRatio: rawBytes / (codeBytes + codebookBytes), note: 'raw = float32, 768 numbers a vector' };

// ── Q4: the speed, same queries and the same ten answers asked for; best of 5 timed passes after two warm-ups ─────
function race(nIdx, flatM, codesM, Q, mdl) {
  const fullAll = () => { let s = 0; for (const q of Q) s += topK(exactScores(q, flatM, dim), K)[0]; return s; };
  const adcAll = () => { let s = 0; for (const q of Q) s += topK(scores(table(q, mdl), codesM, faces), K)[0]; return s; };
  const best = (f) => { f(); f(); let b = Infinity; for (let r = 0; r < 5; r++) { const t = process.hrtime.bigint(); f(); b = Math.min(b, ms(t)); } return b / Q.length; };
  return { n: nIdx, queries: Q.length, fullMs: best(fullAll), adcMs: best(adcAll) };
}
const Q = testIdx.slice(0, 200).map((i) => vectors[i]);
const real = race(n, flat, codes, Q, model);
const scaling = [real];
if (!synthetic) for (const big of [10000, 100000]) {
  const r = rng(big), f = new Float32Array(big * dim);
  for (let i = 0; i < big; i++) { let s = 0; for (let j = 0; j < dim; j++) { const x = r() - 0.5; f[i * dim + j] = x; s += x * x; } const z = Math.sqrt(s); for (let j = 0; j < dim; j++) f[i * dim + j] /= z; }
  const cd = Uint8Array.from({ length: big * faces }, () => Math.floor(r() * 256));
  scaling.push(race(big, f, cd, Q.slice(0, 20), model));
}
const q4 = { ...real, ratio: real.fullMs / real.adcMs, scaling: scaling.map((s) => ({ ...s, ratio: s.fullMs / s.adcMs })), how: 'per query, ms: a full scan of unit vectors (dot of every row) against the table-and-lookups; queries are held-out vectors; the scaling rows use made-up vectors and random codes (speed does not depend on the values)' };
log('Q4', q4.ratio.toFixed(2) + 'x', JSON.stringify(q4.scaling.map((s) => [s.n, +s.ratio.toFixed(1)])));

// ── one real trace for the page: a held-out PUBLIC repository, its 768 numbers, its 12 bytes, its one integer, and who it finds ──
let trace = null;
{
  const ti = ids.findIndex((id, i) => side.get(id) === 'test' && kinds[i] === 'repo');
  if (ti >= 0 && faces === PRIMES.length) {
    let text = null;
    try { for (const l of readFileSync(join(dir, 'corpus.jsonl'), 'utf8').split('\n')) if (l.startsWith('{"id":' + JSON.stringify(ids[ti]) + ',')) text = JSON.parse(l).text; } catch { /* no local corpus: no text */ }
    const q = vectors[ti], u = normalize(q, dim), code = codes.subarray(ti * faces, (ti + 1) * faces), f = foldCode(code);
    const exact = exactScores(q, flat, dim), adc = scores(table(q, model), codes, faces);
    const show = (list, sc) => list.filter((i) => kinds[i] === 'repo').slice(0, 5).map((i) => ({ id: ids[i], score: Math.round(sc[i] * 1000) / 1000 }));
    trace = { id: ids[ti], text, head: Array.from(u.subarray(0, 6), (x) => Math.round(x * 1000) / 1000), code: Array.from(code), fold: f.toString(), shield: Number(f % 127n),
      lightBytes: packBytes(encodeCodes([{ id: ids[ti], code }])).bytes.length, plainBytes: encodeCodes([{ id: ids[ti], code }]).length,
      byFullPrecision: show(topK(exact, K, ti), exact), byCodes: show(topK(adc, K, ti), adc), note: 'the ten nearest by each method, with the entries that are not public repositories left out of this display' };
  }
}

// ── the record ───────────────────────────────────────────────────────────────────────────────────────────────────
const run = { v: 'twelve-faces-run/1', sealHash, split: { hash: splitRec.hash, train: trainIdx.length, test: testIdx.length, seed: splitRec.seed, testPercent: splitRec.testPercent },
  n, shape, training: { iters: ITERS, seed: SEED, ms: Math.round(trainMs), encodeMs: Math.round(encodeMs) }, machine: { cpu: cpus()[0].model, cores: cpus().length, node: process.version, platform: process.platform },
  corpus: { kinds: Object.fromEntries([...new Set(kinds)].map((kd) => [kd, kinds.filter((x) => x === kd).length])) }, trace, q1, q2, q3, q4 };
if (out) { mkdirSync(join(out, '..'), { recursive: true }); writeFileSync(out, JSON.stringify(run, null, 1) + '\n'); log('wrote ' + out); } else console.log(JSON.stringify(run, null, 1));
if (!synthetic) writeFileSync(join(dir, 'books.f32'), Buffer.concat(model.books.map((b) => Buffer.from(b.buffer, b.byteOffset, b.byteLength))));
