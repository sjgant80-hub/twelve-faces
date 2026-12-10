// corpus.mjs — what may be embedded, and nothing else. Pure and total: no I/O, never throws.
// The corpus is made of three kinds of text and only these: the description of every PUBLIC repository, the claims the curiosity
// organ read from public sources, and the texts of the parts library. A text that holds anything that looks like a key, a
// token, an address, a local path, or the name of a private repository is left out, never cleaned and kept.
//
//   textKey(text)                    -> SHA-256 (hex) of the text, lower-cased with white space made one space
//   safeText(text, privateNames)     -> true only for a text of 20 to 2000 characters with nothing in it that must not be embedded
//   itemsFromIndex(nodes, private)   -> [{ id: 'repo:<name>', kind: 'repo', text }] for the nodes that are public, and only those
//   itemsOf(kind, texts, private)    -> [{ id: '<kind>:<16 hex of the text key>', kind, text }] for the safe texts
//   assemble(lists)                  -> one list: each text once and each id once (the first wins), sorted by id
import { createHash } from 'node:crypto';

export const MIN_CHARS = 20, MAX_CHARS = 2000;

const SECRETS = [
  /\b(?:sk|pk|rk)[-_][A-Za-z0-9_-]{16,}/, /\bgh[pousr]_[A-Za-z0-9]{16,}/, /\bgithub_pat_[A-Za-z0-9_]{16,}/, /\bxox[abprs]-[A-Za-z0-9-]{8,}/,
  /\bAKIA[0-9A-Z]{16}\b/, /-----BEGIN [A-Z ]*-----/, /\beyJ[A-Za-z0-9_-]{20,}/, /\b[0-9a-fA-F]{32,}\b/, /\bbearer\s+[A-Za-z0-9._~+\/-]{16,}/i,
  /[\w.+-]+@[\w-]+\.[\w.-]+/, /[A-Za-z]:[\\/](?:Users|Windows|Program)/i, /(?:^|[\s"'(])\/(?:Users|home|etc|var)\//, /\b(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*\S/i,
];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function textKey(text) {
  return createHash('sha256').update(typeof text === 'string' ? text.toLowerCase().replace(/\s+/g, ' ').trim() : '').digest('hex');
}

export function safeText(text, privateNames = []) {
  if (typeof text !== 'string') return false;
  const t = text.trim();
  if (t.length < MIN_CHARS || t.length > MAX_CHARS) return false;
  if (SECRETS.some((re) => re.test(t))) return false;
  const names = Array.isArray(privateNames) ? privateNames : [];
  return !names.some((n) => typeof n === 'string' && n !== '' && new RegExp('(?:^|[^A-Za-z0-9_-])' + esc(n) + '(?:$|[^A-Za-z0-9_-])', 'i').test(t));
}

export function itemsFromIndex(nodes, privateNames = []) {
  if (!Array.isArray(nodes)) return [];
  const out = [];
  for (const n of nodes) {
    if (n === null || typeof n !== 'object' || n.private !== false || typeof n.name !== 'string' || !/^[A-Za-z0-9._-]{1,100}$/.test(n.name)) continue;
    if (typeof n.desc !== 'string' || !safeText(n.desc, privateNames)) continue;
    out.push({ id: 'repo:' + n.name, kind: 'repo', text: n.desc.trim() });
  }
  return out;
}

export function itemsOf(kind, texts, privateNames = []) {
  if (typeof kind !== 'string' || !/^[a-z]{1,12}$/.test(kind) || !Array.isArray(texts)) return [];
  return texts.filter((t) => safeText(t, privateNames)).map((t) => ({ id: kind + ':' + textKey(t.trim()).slice(0, 16), kind, text: t.trim() }));
}

export function assemble(lists) {
  if (!Array.isArray(lists)) return [];
  const seen = new Set(), byId = new Map();
  for (const it of lists.flat()) {
    if (it === null || typeof it !== 'object' || typeof it.id !== 'string' || typeof it.text !== 'string') continue;
    const k = textKey(it.text);
    if (seen.has(k) || byId.has(it.id)) continue;   // each text once, each id once: the first wins
    seen.add(k);
    byId.set(it.id, it);
  }
  return [...byId.keys()].sort().map((id) => byId.get(id));
}

export default { MIN_CHARS, MAX_CHARS, textKey, safeText, itemsFromIndex, itemsOf, assemble };
