// claims.test.mjs — the four claims rule on a recorded run and on nothing else; each bar flips at its edge; no run, no verdict.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BARS, CLAIMS, verdicts, receipts } from '../src/claims.mjs';

const H = 'a'.repeat(64);
const good = () => ({
  sealHash: H, split: { hash: 'b'.repeat(64), train: 1750, test: 750 }, n: 2500,
  q1: { vectors: 2500, exact: 2500, integerFlips: { tried: 500, refused: 500, silent: 0 }, vaultFlips: { tried: 100, refused: 90, inert: 10, silent: 0 } },
  q2: { k: 10, queries: 750, recall: 0.93, control: { recall: 0.004 } },
  q3: { rawBytes: 7680000, codeBytes: 30000, codebookBytes: 786432 },
  q4: { n: 2500, fullMs: 1.5, adcMs: 0.1 },
});
const verdict = (run, id) => verdicts(run).find((v) => v.id === id);
const mut = (f) => { const r = good(); f(r); return r; };

test('the bars are the numbers the claims read, frozen', () => {
  assert.deepEqual({ ...BARS }, { minVectors: 2000, minQueries: 300, recall: 0.9, chance: 0.05, ratio: 250, speed: 10, k: 10 });
  assert.equal(Object.isFrozen(BARS), true);
  assert.deepEqual(CLAIMS.map((c) => c.id), ['Q1', 'Q2', 'Q3', 'Q4']);
  assert.ok(CLAIMS.every((c) => c.name && c.bar.length > 40 && typeof c.test === 'function'));
});

test('with no run, or a run that is not whole, every claim is PENDING: never passed, never failed', () => {
  for (const run of [undefined, null, {}, 'x', 5, [], mut((r) => { r.sealHash = 'xyz'; }), mut((r) => { r.sealHash = 'A'.repeat(64); }), mut((r) => { r.split.hash = 'b'.repeat(63); }), mut((r) => { r.split = null; }),
    mut((r) => { r.n = 0; }), mut((r) => { r.n = -5; }), mut((r) => { r.n = 2.5; }), mut((r) => { delete r.q1; }), mut((r) => { delete r.q2; }), mut((r) => { delete r.q3; }), mut((r) => { delete r.q4; }), mut((r) => { r.q4 = null; })]) {
    const v = verdicts(run);
    assert.equal(v.length, 4);
    assert.ok(v.every((x) => x.pass === null && x.result === 'the run has not been made'), JSON.stringify(run));
    assert.deepEqual(receipts(run), []);
  }
  const trap = { get n() { throw new Error('boom'); } };
  assert.ok(verdicts(trap).every((x) => x.pass === null));
  assert.deepEqual(receipts(trap), []);
});

test('a good run passes all four, each with its numbers in words', () => {
  const v = verdicts(good());
  assert.deepEqual(v.map((x) => x.pass), [true, true, true, true]);
  assert.match(v[0].result, /2500 of 2500 vectors exact/);
  assert.match(v[1].result, /recall@10 0\.93 over 750 held-out queries · control 0\.004/);
  assert.match(v[2].result, /256x smaller per vector \(7680000 -> 30000 bytes for 2500 vectors\) · books 786432 bytes/);
  assert.match(v[3].result, /15x faster \(1\.5 ms against 0\.1 ms a query, over 2500 vectors\)/);
  assert.ok(v.every((x, i) => x.name === CLAIMS[i].name && x.bar === CLAIMS[i].bar));
});

test('Q1 fails when anything is not exact, too few, or a flip got through', () => {
  const fail = (f) => assert.equal(verdict(mut(f), 'Q1').pass, false);
  fail((r) => { r.q1.exact = 2499; });
  fail((r) => { r.q1.vectors = 2499; });
  fail((r) => { r.n = 1999; r.q1.vectors = 1999; r.q1.exact = 1999; });
  fail((r) => { r.q1.integerFlips.refused = 499; });
  fail((r) => { r.q1.integerFlips.silent = 1; });
  fail((r) => { r.q1.integerFlips.tried = 0; r.q1.integerFlips.refused = 0; });
  fail((r) => { r.q1.vaultFlips.silent = 1; });
  fail((r) => { r.q1.vaultFlips.tried = 0; r.q1.vaultFlips.refused = 0; r.q1.vaultFlips.inert = 0; });
  fail((r) => { r.q1.vaultFlips.refused = 0; r.q1.vaultFlips.inert = 100; });
  fail((r) => { r.q1.vaultFlips.inert = 11; });
  fail((r) => { r.q1.vaultFlips.refused = 89; });
  fail((r) => { r.q1.vaultFlips = null; });
  fail((r) => { r.q1.integerFlips = null; });
  fail((r) => { r.q1.exact = '2500'; });
  assert.equal(verdict(mut((r) => { r.n = 2000; r.q1.vectors = 2000; r.q1.exact = 2000; }), 'Q1').pass, true, '2,000 is enough');
  assert.equal(verdict(mut((r) => { r.q1.vaultFlips.refused = 100; r.q1.vaultFlips.inert = 0; }), 'Q1').pass, true);
  assert.equal(verdict(mut((r) => { r.q1.vaultFlips.refused = 1; r.q1.vaultFlips.inert = 99; }), 'Q1').pass, true);
});

test('Q2 fails below 0.90, with too few queries, a chance control that is not low, or another k', () => {
  const v2 = (f) => verdict(mut(f), 'Q2').pass;
  assert.equal(v2((r) => { r.q2.recall = 0.9; }), true, 'the bar is at least 0.90');
  assert.equal(v2((r) => { r.q2.recall = 0.8999; }), false);
  assert.equal(v2((r) => { r.q2.recall = 1; }), true);
  assert.equal(v2((r) => { r.q2.queries = 300; }), true);
  assert.equal(v2((r) => { r.q2.queries = 299; }), false);
  assert.equal(v2((r) => { r.q2.control.recall = 0.0499; }), true);
  assert.equal(v2((r) => { r.q2.control.recall = 0.05; }), false, 'the control must be below 0.05');
  assert.equal(v2((r) => { r.q2.control.recall = 0.5; }), false);
  assert.equal(v2((r) => { r.q2.control = null; }), false);
  assert.equal(v2((r) => { r.q2.k = 5; }), false);
  assert.equal(v2((r) => { r.q2.recall = NaN; }), false);
  assert.equal(v2((r) => { r.q2.recall = '0.95'; }), false);
  assert.equal(v2((r) => { r.q2.queries = 750.5; }), false);
  assert.match(verdict(mut((r) => { r.q2.recall = 0.5123456; }), 'Q2').result, /recall@10 0\.512 over/);
  assert.match(verdict(mut((r) => { r.q2.recall = 'x'; }), 'Q2').result, /recall@10 \? over/);
  assert.match(verdict(mut((r) => { r.q2.recall = NaN; }), 'Q2').result, /recall@10 \? over/);
  assert.match(verdict(mut((r) => { r.q2.recall = Infinity; }), 'Q2').result, /recall@10 \? over/);
});

test('Q3 fails below 250 times, with no books reported, or no code size', () => {
  const v3 = (f) => verdict(mut(f), 'Q3').pass;
  assert.equal(v3((r) => { r.q3.rawBytes = 250 * 30000; }), true, 'at least 250');
  assert.equal(v3((r) => { r.q3.rawBytes = 250 * 30000 - 1; }), false);
  assert.equal(v3((r) => { r.q3.codebookBytes = 0; }), false);
  assert.equal(v3((r) => { delete r.q3.codebookBytes; }), false);
  assert.equal(v3((r) => { r.q3.codeBytes = 0; }), false);
  assert.equal(v3((r) => { r.q3.codeBytes = 30000.5; }), false);
  assert.equal(v3((r) => { r.q3.rawBytes = 'x'; }), false);
  assert.equal(v3((r) => { r.q3.rawBytes = Infinity; }), false);
  assert.match(verdict(mut((r) => { r.q3.rawBytes = 7680001; }), 'Q3').result, /^256x smaller/);
  assert.match(verdict(mut((r) => { r.q3.codeBytes = 0; }), 'Q3').result, /^\?x smaller/);
});

test('Q4 fails below 10 times, on another index than the real one, or with no time', () => {
  const v4 = (f) => verdict(mut(f), 'Q4').pass;
  assert.equal(v4((r) => { r.q4.fullMs = 1; r.q4.adcMs = 0.1; }), true, 'at least 10');
  assert.equal(v4((r) => { r.q4.fullMs = 0.99; r.q4.adcMs = 0.1; }), false);
  assert.equal(v4((r) => { r.q4.n = 2499; }), false, 'the whole real index, not a smaller one');
  assert.equal(v4((r) => { r.q4.n = 100000; }), false);
  assert.equal(v4((r) => { r.q4.adcMs = 0; }), false);
  assert.equal(v4((r) => { r.q4.adcMs = -1; }), false);
  assert.equal(v4((r) => { r.q4.adcMs = -1; r.q4.fullMs = -20; }), false, 'two negative times are not a speed');
  assert.equal(v4((r) => { r.q4.fullMs = 0; }), false);
  assert.equal(v4((r) => { r.q4.fullMs = Infinity; }), false);
  assert.equal(v4((r) => { r.q4.adcMs = NaN; }), false);
  assert.equal(v4((r) => { r.q4.fullMs = 'x'; }), false);
  assert.equal(v4((r) => { delete r.q4.fullMs; }), false);
  assert.match(verdict(mut((r) => { r.q4.adcMs = 0; }), 'Q4').result, /^\?x faster/);
});

test('receipts: the four loud numbers, each with what it was', () => {
  const r = receipts(good());
  assert.equal(r.length, 4);
  assert.deepEqual(r.map((x) => [x.was, x.now]), [['3,072', '30000'], ['1.00', '0.93'], ['1x', '15x'], ['2500', '2500']]);
  assert.match(r[0].label, /bytes a vector takes/);
  assert.match(r[1].label, /recall@10 on 750 held-out queries/);
  assert.match(r[2].label, /over 2500 vectors/);
  assert.match(r[3].label, /byte for byte/);
  assert.equal(receipts(mut((x) => { x.q4.adcMs = 0; }))[2].now, '?x');
});
