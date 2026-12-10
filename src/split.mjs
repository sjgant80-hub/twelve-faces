// split.mjs — which items train the books and which are held out, decided by a seeded hash and by nothing else. Pure and total.
// An item's side is fixed by its id and the seed alone: adding or dropping other items never moves it, and nobody can pick.
//
//   splitOf(id, seed, testPercent)   -> 'train' | 'test', or null when id is not a non-empty string
//   splitAll(ids, seed, testPercent) -> { train: [...ids], test: [...ids] } in the order given, or null when an id is repeated or not a string
//   splitHash(split)                 -> SHA-256 (hex) over the sorted "id<TAB>side" lines of a { train, test } split: the number that is sealed
import { createHash } from 'node:crypto';

export const TEST_PERCENT = 30;

const sha = (s) => createHash('sha256').update(s);

export function splitOf(id, seed, testPercent = TEST_PERCENT) {
  if (typeof id !== 'string' || id === '' || !Number.isInteger(testPercent) || testPercent < 0 || testPercent > 100) return null;
  const h = sha(String(seed) + '\n' + id).digest();
  return h.readUInt32BE(0) % 100 < testPercent ? 'test' : 'train';
}

export function splitAll(ids, seed, testPercent = TEST_PERCENT) {
  if (!Array.isArray(ids) || new Set(ids).size !== ids.length) return null;
  const out = { train: [], test: [] };
  for (const id of ids) {
    const s = splitOf(id, seed, testPercent);
    if (s === null) return null;
    out[s].push(id);
  }
  return out;
}

export function splitHash(split) {
  if (split === null || typeof split !== 'object' || !Array.isArray(split.train) || !Array.isArray(split.test)) return null;
  const lines = [...split.train.map((id) => id + '\ttrain'), ...split.test.map((id) => id + '\ttest')].sort();
  return sha(lines.join('\n')).digest('hex');
}

export default { TEST_PERCENT, splitOf, splitAll, splitHash };
