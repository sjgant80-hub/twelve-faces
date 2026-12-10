// fold12.mjs — twelve bytes become ONE integer, and back, exactly. Pure and total: no I/O, never throws.
//
// This is the estate's primorial fold codec (geometric-computer: the Chinese Remainder Theorem over a product of primes, so
// every state has exactly one integer) widened to hold a byte per prime. The original codec has seven rings, the primes 2 to 17,
// and a ring of 17 cannot hold a byte. So the twelve rings here are the first twelve primes above 255 (257 to 317): a byte is
// a legal residue in every one of them, and the whole code is one integer below their product (about 98 bits).
// On the original seven rings this module's crt() gives the original codec's answer (the tests hold it to that).
// The shield is the codec's own corruption guard, the integer modulo 127 (2^7 - 1). A single flipped bit adds or takes away a
// power of two, and no power of two is a multiple of 127 (2^7 = 1 mod 127), so every single flipped bit is caught.
// The fold algebra: Thomas Frumkin (Konomi architecture).
//
//   PRIMES, MODULUS                the twelve rings and their product (BigInt)
//   crt(residues, moduli)          -> BigInt in [0, product): the one integer with those residues, or null
//   foldCode(code)                 -> BigInt: 12 bytes folded, or null
//   unfoldCode(n)                  -> Uint8Array(12): the bytes back, or null when n is not a fold of twelve bytes
//   shield(n)                      -> n modulo 127 (a number), or null
export const PRIMES = Object.freeze([257, 263, 269, 271, 277, 281, 283, 293, 307, 311, 313, 317]);
export const MODULUS = PRIMES.reduce((a, p) => a * BigInt(p), 1n);
export const SHIELD = 127n;

const isBig = (n) => typeof n === 'bigint';

/** modular inverse of a mod m (BigInt, m > 1, a coprime to m) by the extended Euclid; null when there is none */
export function inverse(a, m) {
  if (!isBig(a) || !isBig(m) || m < 2n) return null;
  let [r0, r1, s0, s1] = [m, ((a % m) + m) % m, 0n, 1n];
  while (r1 !== 0n) {
    const q = r0 / r1;
    [r0, r1] = [r1, r0 - q * r1];
    [s0, s1] = [s1, s0 - q * s1];
  }
  return r0 === 1n ? ((s0 % m) + m) % m : null;
}

/** the weights of a set of moduli: w_i is 1 modulo p_i and 0 modulo every other, so that sum(r_i * w_i) is the fold */
function weights(moduli) {
  if (!Array.isArray(moduli) || moduli.length === 0 || !moduli.every((p) => Number.isInteger(p) && p >= 2)) return null;
  const M = moduli.reduce((a, p) => a * BigInt(p), 1n), w = [];
  for (const p of moduli) {
    const big = BigInt(p), rest = M / big, inv = inverse(rest % big, big);
    if (inv === null) return null;   // two moduli that share a factor are not rings of one fold
    w.push(rest * inv);
  }
  return { M, w };
}

export function crt(residues, moduli) {
  const W = weights(moduli);
  if (W === null || !Array.isArray(residues) || residues.length !== moduli.length) return null;
  let n = 0n;
  for (let i = 0; i < moduli.length; i++) {
    const r = residues[i];
    if (!Number.isInteger(r) || r < 0 || r >= moduli[i]) return null;
    n += BigInt(r) * W.w[i];
  }
  return n % W.M;
}

const FOLD = weights([...PRIMES]);

export function foldCode(code) {
  if (!(code instanceof Uint8Array) || code.length !== PRIMES.length) return null;
  let n = 0n;
  for (let i = 0; i < PRIMES.length; i++) n += BigInt(code[i]) * FOLD.w[i];
  return n % MODULUS;
}

export function unfoldCode(n) {
  if (!isBig(n) || n < 0n || n >= MODULUS) return null;
  const out = new Uint8Array(PRIMES.length);
  for (let i = 0; i < PRIMES.length; i++) {
    const r = n % BigInt(PRIMES[i]);
    if (r > 255n) return null;   // a residue a byte cannot be: this integer is not the fold of twelve bytes
    out[i] = Number(r);
  }
  return out;
}

export function shield(n) {
  return isBig(n) && n >= 0n ? Number(n % SHIELD) : null;
}

export default { PRIMES, MODULUS, SHIELD, inverse, crt, foldCode, unfoldCode, shield };
