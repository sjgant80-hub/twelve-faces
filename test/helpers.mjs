// helpers.mjs — test data made by a generator that is not the kernel's (mulberry32), so a test never checks the kernel against itself.
import { createHash } from 'node:crypto';
export const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const vec = (r, n, spread = 1) => Float32Array.from({ length: n }, () => (r() - 0.5) * 2 * spread);
export const sha = (x) => createHash('sha256').update(typeof x === 'string' ? x : JSON.stringify(x)).digest('hex');
export const fl = (a) => Array.from(a);
