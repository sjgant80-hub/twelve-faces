// carry.mjs — a set of 12-byte codes travels as folds in one LIGHT vault and comes back byte for byte. Pure and total:
// no I/O, never throws. LIGHT is injected as { packBytes, unpackBytes } (the store shim's own pair, with the public dictionary
// v2), so this file carries no copy of it. Same pattern as the estate's unison chain (sididy-wisp unison.mjs: fold -> LIGHT),
// with the wide fold from fold12.mjs, because a code is a 98-bit integer and the chain's seven rings hold 19 bits.
// Konomi architecture and LIGHT: Thomas Frumkin.
//
//   encodeCodes(records)        -> bytes of "id<TAB>fold<TAB>shield" lines, or null; a record is { id, code: Uint8Array(12) }
//   decodeCodes(bytes)          -> the records, or null if any line is not an id, a fold of twelve bytes and its own shield
//   open(vault, light)          -> the records out of a LIGHT vault with no copy of the sender's to compare with, or null
//   carry(records, light)       -> { ok, records, lightBytes, plainBytes } | { ok: false, why }: records -> LIGHT -> records, and
//                                  what comes back must equal what went in
import { foldCode, unfoldCode, shield } from './fold12.mjs';

const te = new TextEncoder(), td = new TextDecoder('utf-8', { fatal: true });
const ID = /^[A-Za-z0-9._:\/-]{1,200}$/;
const isObj = (x) => typeof x === 'object' && x !== null;
const call = (f, ...a) => { try { return f(...a); } catch { return null; } };   // LIGHT is outside this file: a throw there is a refusal here

function lineOf(r) {
  if (!isObj(r) || typeof r.id !== 'string' || !ID.test(r.id)) return null;
  const n = foldCode(r.code);
  return n === null ? null : r.id + '\t' + n + '\t' + shield(n);
}

export function encodeCodes(records) {
  if (!Array.isArray(records)) return null;
  const lines = records.map(lineOf);
  return lines.every((l) => l !== null) ? te.encode(lines.join('\n')) : null;
}

export function decodeCodes(bytes) {
  if (!(bytes instanceof Uint8Array)) return null;
  const text = call((b) => td.decode(b), bytes);
  if (text === null) return null;
  if (text === '') return [];
  const out = [];
  for (const line of text.split('\n')) {
    const m = /^([^\t]+)\t(\d+)\t(\d+)$/.exec(line);
    if (m === null || !ID.test(m[1])) return null;
    const n = BigInt(m[2]);
    if (String(n) !== m[2] || String(shield(n)) !== m[3]) return null;   // not written the one way, or its shield is wrong
    const code = unfoldCode(n);
    if (code === null) return null;
    out.push({ id: m[1], code });
  }
  return out;
}

export function open(vault, light) {
  if (!isObj(light) || !(vault instanceof Uint8Array)) return null;   // a light with no unpackBytes throws inside call(), and that is a refusal
  const u = call(light.unpackBytes, vault);
  if (!isObj(u) || u.ok !== true || u.format !== 'light' || !(u.bytes instanceof Uint8Array)) return null;   // plain bytes are not a LIGHT vault
  return decodeCodes(u.bytes);
}

export function carry(records, light) {
  if (!isObj(light) || typeof light.packBytes !== 'function' || typeof light.unpackBytes !== 'function') return { ok: false, why: 'no LIGHT given' };
  const bytes = encodeCodes(records);
  if (bytes === null) return { ok: false, why: 'a record is not an id with twelve bytes' };
  const v = call(light.packBytes, bytes);
  if (!isObj(v) || v.ok !== true || !(v.bytes instanceof Uint8Array)) return { ok: false, why: 'LIGHT would not pack it' };
  const back = open(v.bytes, light);
  if (back === null) return { ok: false, why: 'what LIGHT gave back is not a set of folds' };
  const same = back.length === records.length && back.every((r, i) => r.id === records[i].id && r.code.every((b, j) => b === records[i].code[j]));
  return same ? { ok: true, records: back, lightBytes: v.bytes.length, plainBytes: bytes.length } : { ok: false, why: 'the records did not come back the same' };
}

export default { encodeCodes, decodeCodes, open, carry };
