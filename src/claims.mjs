// claims.mjs — this build's four claims, each a verdict worked out from the recorded run and nothing else. A claim with no
// run behind it is PENDING (pass: null): never passed, never failed, by default. The bars are written here BEFORE the run and
// then sealed (node scripts/seal.mjs): the seal freezes this file. No bar is moved after the run.
//
//   CLAIMS           the claims, each with its bar in words and the test that rules on a run
//   verdicts(run)    -> [{ id, name, bar, pass, result }]
//   receipts(run)    -> the page's receipts: [{ was, now, label }], or [] while nothing is measured
// Pure and total.
const get = (o, k) => { try { return o == null ? undefined : o[k]; } catch { return undefined; } };
const num = (x) => typeof x === 'number' && Number.isFinite(x);
const int = Number.isInteger;
const pos = (x) => num(x) && x > 0;
const hex64 = (x) => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x);
const fmt = (x, d = 3) => (num(x) ? String(Number(x.toFixed(d))) : '?');

// the bars, as numbers: one place, read by the tests and by the page
export const BARS = Object.freeze({ minVectors: 2000, minQueries: 300, recall: 0.9, chance: 0.05, ratio: 250, speed: 10, k: 10 });

// the gain of searching by codes: the time of a full scan over the time of the lookups, only when both are real times
const speedOf = (q) => (pos(get(q, 'adcMs')) && pos(get(q, 'fullMs')) ? q.fullMs / q.adcMs : null);

export const CLAIMS = [
  { id: 'Q1', name: 'Exact codes', bar: 'for every vector, 12 bytes -> one fold integer -> LIGHT -> 12 bytes is byte-identical; at least 2,000 vectors; a flipped bit is never read as good (every flip of the integer refused, every flip of the vault refused or harmless, none silent)',
    test: (run) => {
      const q = get(run, 'q1'), n = get(run, 'n');
      const f = get(q, 'integerFlips'), v = get(q, 'vaultFlips');
      const ok = int(n) && n >= BARS.minVectors && get(q, 'vectors') === n && get(q, 'exact') === n
        && int(get(f, 'tried')) && f.tried > 0 && f.refused === f.tried && f.silent === 0
        && int(get(v, 'tried')) && int(v.refused) && v.refused > 0 && v.silent === 0 && v.refused + get(v, 'inert') === v.tried;
      return { pass: ok, result: `${get(q, 'exact')} of ${get(q, 'vectors')} vectors exact · integer flips ${get(f, 'refused')}/${get(f, 'tried')} refused, ${get(f, 'silent')} silent · vault flips ${get(v, 'refused')} refused, ${get(v, 'inert')} harmless, ${get(v, 'silent')} silent of ${get(v, 'tried')}` };
    } },
  { id: 'Q2', name: 'Search holds up', bar: 'on the held-out queries (at least 300), recall@10 against the full-precision cosine top 10 is at least 0.90; books trained on the train split only; the control (the same codes dealt to the wrong vectors) is below 0.05',
    test: (run) => {
      const q = get(run, 'q2'), r = get(q, 'recall'), c = get(get(q, 'control'), 'recall');
      const ok = int(get(q, 'queries')) && q.queries >= BARS.minQueries && get(q, 'k') === BARS.k && num(r) && r >= BARS.recall && num(c) && c < BARS.chance;
      return { pass: ok, result: `recall@${get(q, 'k')} ${fmt(r)} over ${get(q, 'queries')} held-out queries · control ${fmt(c)}` };
    } },
  { id: 'Q3', name: 'The size', bar: 'each vector is at least 250 times smaller as a code than as stored (3,072 bytes -> 12), ignoring the books; the size of the books is reported next to it',
    test: (run) => {
      const q = get(run, 'q3'), ratio = int(get(q, 'rawBytes')) && int(get(q, 'codeBytes')) && q.codeBytes > 0 ? q.rawBytes / q.codeBytes : null;
      const ok = ratio !== null && ratio >= BARS.ratio && int(get(q, 'codebookBytes')) && q.codebookBytes > 0;
      return { pass: ok, result: `${fmt(ratio, 1)}x smaller per vector (${get(q, 'rawBytes')} -> ${get(q, 'codeBytes')} bytes for ${get(run, 'n')} vectors) · books ${get(q, 'codebookBytes')} bytes` };
    } },
  { id: 'Q4', name: 'The speed', bar: 'searching the whole real index by codes is at least 10 times faster than searching it at full precision, measured on this laptop, same queries, same answers asked for',
    test: (run) => {
      const q = get(run, 'q4'), ratio = speedOf(q);
      const ok = ratio !== null && ratio >= BARS.speed && get(q, 'n') === get(run, 'n');
      return { pass: ok, result: `${fmt(ratio, 2)}x faster (${fmt(get(q, 'fullMs'), 4)} ms against ${fmt(get(q, 'adcMs'), 4)} ms a query, over ${get(q, 'n')} vectors)` };
    } },
];

const whole = (run) => hex64(get(run, 'sealHash')) && hex64(get(get(run, 'split'), 'hash')) && int(get(run, 'n')) && run.n > 0 && ['q1', 'q2', 'q3', 'q4'].every((k) => get(run, k) !== null && typeof get(run, k) === 'object');

export function verdicts(run) {
  return CLAIMS.map((c) => {
    const r = whole(run) ? c.test(run) : { pass: null, result: 'the run has not been made' };
    return { id: c.id, name: c.name, bar: c.bar, pass: r.pass, result: r.result };
  });
}

export function receipts(run) {
  if (!whole(run)) return [];
  const q2 = get(run, 'q2'), q3 = get(run, 'q3'), q4 = get(run, 'q4');
  const speed = speedOf(q4);
  return [
    { was: '3,072', now: String(get(q3, 'codeBytes')), label: 'bytes a vector takes: as stored, then as a code' },
    { was: '1.00', now: fmt(get(q2, 'recall'), 3), label: `recall@10 on ${get(q2, 'queries')} held-out queries, against full precision` },
    { was: '1x', now: fmt(speed, 1) + 'x', label: `search speed over ${get(q4, 'n')} vectors, codes against full precision` },
    { was: String(get(run, 'n')), now: String(get(get(run, 'q1'), 'exact')), label: 'vectors that came back byte for byte from their one integer and LIGHT' },
  ];
}

export default { BARS, CLAIMS, verdicts, receipts };
