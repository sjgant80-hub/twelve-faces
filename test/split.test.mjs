// split.test.mjs — which side an item is on is a function of its id and the seed alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { TEST_PERCENT, splitOf, splitAll, splitHash } from '../src/split.mjs';
import { rng } from './helpers.mjs';

const sha = (s) => createHash('sha256').update(s).digest('hex');

test('an item\'s side is the first four bytes of SHA-256(seed, newline, id) modulo 100, under the test percent', () => {
  assert.equal(TEST_PERCENT, 30);
  for (const id of ['repo:a', 'repo:witness', 'cur:0123456789abcdef', 'part:ffffffffffffffff', 'x']) {
    const h = Buffer.from(sha('twelve-faces/1\n' + id), 'hex').readUInt32BE(0) % 100;
    assert.equal(splitOf(id, 'twelve-faces/1'), h < 30 ? 'test' : 'train', id);
    assert.equal(splitOf(id, 'twelve-faces/1', 50), h < 50 ? 'test' : 'train', id);
    assert.equal(splitOf(id, 'twelve-faces/1', 0), 'train');
    assert.equal(splitOf(id, 'twelve-faces/1', 100), 'test');
  }
  assert.equal(splitOf('repo:a', 7), splitOf('repo:a', '7'));
  // the edge: an item whose number is exactly the percent is NOT held out at that percent, and is at one more
  let edge = null;
  for (let i = 0; edge === null && i < 5000; i++) if (Buffer.from(sha('edge\nid' + i), 'hex').readUInt32BE(0) % 100 === 30) edge = 'id' + i;
  assert.notEqual(edge, null);
  assert.equal(splitOf(edge, 'edge', 30), 'train');
  assert.equal(splitOf(edge, 'edge', 31), 'test');
});

test('about three in ten are held out; the seed changes who, and who is chosen does not depend on the others', () => {
  const ids = Array.from({ length: 10000 }, (_, i) => 'repo:r' + i);
  const s = splitAll(ids, 's1'), t = splitAll(ids, 's2');
  assert.ok(s.test.length > 2800 && s.test.length < 3200, 'held out: ' + s.test.length);
  assert.equal(s.train.length + s.test.length, 10000);
  assert.notDeepEqual(s.test, t.test);
  const sub = splitAll(ids.filter((_, i) => i % 3 === 0), 's1');
  const inFull = new Set(s.test);
  assert.ok(sub.test.every((id) => inFull.has(id)) && sub.train.every((id) => !inFull.has(id)), 'dropping other items moves nobody');
  assert.deepEqual(splitAll(ids, 's1'), s);
});

test('splitAll keeps the order given and refuses a repeated or non-string id', () => {
  const s = splitAll(['b', 'a', 'c', 'd', 'e', 'f'], 'k', 50);
  assert.deepEqual([...s.train, ...s.test].sort(), ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.deepEqual(s.train, ['b', 'a', 'c', 'd', 'e', 'f'].filter((x) => splitOf(x, 'k', 50) === 'train'));
  assert.deepEqual(s.test, ['b', 'a', 'c', 'd', 'e', 'f'].filter((x) => splitOf(x, 'k', 50) === 'test'));
  assert.deepEqual(splitAll([], 'k'), { train: [], test: [] });
  assert.equal(splitAll(['a', 'a'], 'k'), null);
  assert.equal(splitAll(['a', 7], 'k'), null);
  assert.equal(splitAll(['a', ''], 'k'), null);
  assert.equal(splitAll('ab', 'k'), null);
  assert.equal(splitAll(null, 'k'), null);
  assert.equal(splitAll(['a'], 'k', 101), null);
});

test('splitOf refuses what is not an id or not a percent', () => {
  for (const id of ['', null, undefined, 5, {}, ['a']]) assert.equal(splitOf(id, 's'), null);
  for (const p of [-1, 101, 1.5, '30', NaN, null]) assert.equal(splitOf('a', 's', p), null, String(p));
  assert.notEqual(splitOf('a', 's', 0), null);
  assert.notEqual(splitOf('a', 's', 100), null);
  assert.notEqual(splitOf('a', 's', undefined), null);
});

test('splitHash: SHA-256 over the sorted "id, side" lines; the order of the lists does not matter, a moved id does', () => {
  const a = { train: ['a', 'c'], test: ['b'] };
  assert.equal(splitHash(a), sha('a\ttrain\nb\ttest\nc\ttrain'));
  assert.equal(splitHash({ train: ['c', 'a'], test: ['b'] }), splitHash(a));
  assert.notEqual(splitHash({ train: ['a'], test: ['b', 'c'] }), splitHash(a));
  assert.notEqual(splitHash({ train: ['a', 'c', 'b'], test: [] }), splitHash(a));
  assert.equal(splitHash({ train: [], test: [] }), sha(''));
  assert.match(splitHash(a), /^[0-9a-f]{64}$/);
  for (const bad of [null, undefined, 'x', {}, { train: [] }, { test: [] }, { train: 'a', test: [] }, { train: [], test: 'b' }]) assert.equal(splitHash(bad), null);
  const r = rng(1), ids = Array.from({ length: 50 }, (_, i) => 'i' + i), x = splitAll(ids, 'q'), shuf = { train: [...x.train].reverse(), test: [...x.test].reverse() };
  assert.equal(splitHash(shuf), splitHash(x));
  assert.ok(r() >= 0);
});
