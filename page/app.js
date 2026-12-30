// app.js — the page. The kernels above it are this build's gated code, inlined byte for byte; the house kit draws.
// Every number it writes is worked out here from data/run.json by src/claims.mjs. With no run, it says "sealing now".
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const getJSON = async (p) => { try { const r = await fetch(p); return r.ok ? await r.json() : null; } catch { return null; } };
const SEALING = '<span class="tag gd">sealing now</span>';
const S = { run: null, gates: null, verdicts: [], crystal: null };
const ROLE = {
  'src/pq.mjs': 'cut, learn the codewords, code and decode', 'src/search.mjs': 'the table, the lookups, the top ten, recall', 'src/fold12.mjs': 'twelve bytes to one integer and back, and the shield',
  'src/carry.mjs': 'the integers through one LIGHT vault and back', 'src/split.mjs': 'which texts train and which are held out', 'src/corpus.mjs': 'what may be embedded, and nothing else', 'src/claims.mjs': 'the four claims and their bars',
};
const n3 = (x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 1000) / 1000) : '?');
const ms = (x) => (typeof x === 'number' && Number.isFinite(x) ? (x >= 1 ? x.toFixed(2) : x.toFixed(3)) + ' ms' : '?');
const row = (d, name, body, tag) => `<div class="srow"><div class="d">${esc(d)}</div><div class="nm"><b>${esc(name)}</b><span>${body}</span>${tag || ''}</div></div>`;

function renderRun() {
  const t = S.run && S.run.trace;
  $('trace').innerHTML = t ? [
    row('1', 'The text', t.text ? esc(t.text) + ' <span class="mono">(' + esc(t.id) + ')</span>' : '<span class="mono">' + esc(t.id) + '</span>'),
    row('2', '768 numbers', 'its meaning as a local embedding model gives it; the first six, made unit length: <span class="mono">' + t.head.map(n3).join(', ') + ', …</span>'),
    row('3', '12 bytes', 'the nearest codeword in each of the 12 faces: <span class="mono">' + t.code.join(' ') + '</span>'),
    row('4', 'One integer', 'the twelve bytes folded: <span class="mono" style="word-break:break-all">' + esc(t.fold) + '</span> · shield ' + t.shield),
    row('5', 'In LIGHT', 'alone, this record is ' + t.lightBytes + ' bytes in a vault (a fixed header and a SHA-256) and ' + t.plainBytes + ' as text; all ' + S.run.n + ' records together are ' + S.run.q1.lightBytes + ' bytes in LIGHT, ' + S.run.q1.plainBytes + ' as text'),
    row('6', 'Who it finds', 'by full precision: <span class="mono">' + t.byFullPrecision.map((x) => esc(x.id.replace('repo:', '')) + ' ' + x.score).join(' · ') + '</span><br>by the 12 bytes: <span class="mono">' + t.byCodes.map((x) => esc(x.id.replace('repo:', '')) + ' ' + x.score).join(' · ') + '</span>'),
  ].join('') : 'Sealing now.';
  const sc = S.run && S.run.q4 && S.run.q4.scaling;
  $('scaling').innerHTML = sc ? sc.map((s, i) => row(i === 0 ? 'real' : 'made up', String(s.n) + ' vectors', 'a full scan ' + ms(s.fullMs) + ' · the codes ' + ms(s.adcMs) + ' a query', '<span class="tag ' + (s.ratio >= 10 ? 'cy' : 'gd') + '">' + (Math.round(s.ratio * 10) / 10) + 'x</span>')).join('') : 'Sealing now.';
}
function renderLinks() {
  const L = [['CLAIMS.md', 'The claims, as sealed'], ['SEAL.json', 'The seal'], ['data/split.json', 'The split'], ...(S.run ? [['data/run.json', 'The recorded run']] : []), ['https://github.com/sjgant80-hub/twelve-faces', 'The repository']];
  $('links').innerHTML = L.map(([h, n]) => `<a class="plink" href="${h}">${n}</a>`).join(' · ');
}
function renderGates() {
  const g = S.gates;
  $('blueprintStack').innerHTML = g && g.files ? Object.entries(g.files).filter(([f]) => ROLE[f]).map(([f, r]) => row(f.replace('src/', ''), ROLE[f], '<span class="mono">' + r.killed + ' of ' + r.total + ' mutants killed</span>', r.clean ? '<span class="tag cy">gate clean</span>' : '<span class="tag rd">not clean</span>')).join('')
    : Object.keys(ROLE).map((f) => row(f.replace('src/', ''), ROLE[f], '', SEALING)).join('');
}
function render() {
  S.verdicts = CLAIMS.verdicts(S.run);
  const rc = CLAIMS.receipts(S.run);
  // the sealed receipts() puts the TOTAL of the code bytes under "a vector takes"; the page shows it per vector (total over the number of vectors). The verdicts are untouched.
  if (S.run && rc[0] && S.run.q3 && S.run.n > 0) rc[0] = { ...rc[0], now: String(S.run.q3.codeBytes / S.run.n) };
  $('receipts').innerHTML = rc.length ? rc.map((r) => `<div class="stat reveal"><div class="n"><span class="was">${esc(r.was)}</span><span class="arrow">→</span><span class="now">${esc(r.now)}</span></div><div class="lab">${esc(r.label)}</div><a class="src" href="data/run.json">receipt: the recorded run ↗</a></div>`).join('') : `<div class="stat reveal"><div class="n"><span class="wait">—</span></div><div class="lab">The first sealed run. ${SEALING}</div></div>`;
  $('claimStack').innerHTML = S.verdicts.map((v) => `<div class="srow ${v.pass === false ? 'red' : v.pass === null ? 'gold' : ''}"><div class="d">${v.id}</div><div class="nm"><b>${esc(v.name)}</b><span>${esc(v.result)}</span>${v.pass === true ? '<span class="tag cy">pass</span>' : v.pass === false ? '<span class="tag rd">fail · kept</span>' : SEALING}</div></div>`).join('');
  const n = (p) => S.verdicts.filter((v) => v.pass === p).length;
  $('facet').innerHTML = S.run ? 'Each lit face is a tested claim · point at one' : 'Sealing now · the gold faces are its claims';
  if (S.crystal) S.crystal.setFaces(Array.from({ length: 32 }, (_, i) => (S.verdicts[i] ? (S.verdicts[i].pass === true ? 1 : S.verdicts[i].pass === false ? 3 : 2) : 0)));
  renderRun(); renderGates(); renderLinks();
}
function rejudge() {
  const again = CLAIMS.verdicts(S.run);
  $('rejudgeOut').innerHTML = S.run ? `<span class="pass">Judged again here.</span> ${again.map((v) => `${v.id} ${v.pass === true ? 'pass' : v.pass === false ? 'FAIL' : 'pending'}`).join(', ')}` : 'There is no recorded run yet: every claim says sealing now.';
}
// the glass: the same fold kernel that made the run, on twelve bytes of your own
const bytesIn = () => { const a = $('bytes').value.split(/[^0-9]+/).filter(Boolean).map(Number); return a.length === 12 && a.every((x) => x >= 0 && x <= 255) ? Uint8Array.from(a) : null; };
let folded = null;
function fold() {
  const b = bytesIn();
  if (!b) { folded = null; $('foldOut').textContent = 'Twelve numbers from 0 to 255, please.'; return; }
  const n = FOLD12.foldCode(b), back = FOLD12.unfoldCode(n);
  folded = n;
  $('foldOut').innerHTML = `<span class="pass">One integer:</span> <span class="mono" style="word-break:break-all">${n}</span><br>below the product of the twelve primes (${FOLD12.MODULUS.toString().length} digits) · shield ${FOLD12.shield(n)} · unfolded again: <span class="mono">${[...back].join(' ')}</span> · ${[...back].join() === [...b].join() ? 'the same twelve bytes' : 'NOT THE SAME'}`;
}
function flip() {
  if (folded === null) fold();
  if (folded === null) return;
  const bit = Math.floor(Math.random() * 98), bad = folded ^ (1n << BigInt(bit)), s0 = FOLD12.shield(folded), s1 = FOLD12.shield(bad), got = FOLD12.unfoldCode(bad);
  $('foldOut').innerHTML = `Bit ${bit} flipped: <span class="mono" style="word-break:break-all">${bad}</span><br>shield ${s1}, the record says ${s0}: <span class="${s0 !== s1 ? 'pass' : ''}">${s0 !== s1 ? 'caught, the code is refused' : 'NOT CAUGHT'}</span>${got === null ? ' · and it is not even twelve bytes' : ' · it would unfold to ' + [...got].join(' ') + ', but its shield is wrong'}`;
}
const ready = (async () => {
  const published = await getJSON('data/published.json');
  S.run = published && published.run ? await getJSON('data/run.json') : null;   // asked for only when it is on file
  S.gates = await getJSON('data/gates.json');
  render();
  $('saveResult').addEventListener('click', saveResult);
  $('rejudge').addEventListener('click', rejudge);
  $('fold').addEventListener('click', fold);
  $('flip').addEventListener('click', flip);
  S.crystal = CRYSTAL.mount($('crystal'), { energy: 0.9 });
  if (S.crystal) { render(); S.crystal.onHover((i) => { const v = S.verdicts[i]; if (v) $('facet').innerHTML = `<b>${v.id} ${esc(v.name)}</b> · ${v.pass === true ? 'pass' : v.pass === false ? 'FAIL, kept' : 'sealing now'} · ${esc(v.result)}`; });HOUSE.bindScroll(S.crystal, 0.9); }
  HOUSE.reveal(document); HOUSE.light(document);
})();
window.__build = { ready, S, render, rejudge };

// save what is on the glass, as it stands: every answer, and what the visitor typed
function saveResult() {
  const lines = [document.title, location.href.split('#')[0], new Date().toISOString(), ''];
  for (const g of document.querySelectorAll('.glass')) {
    lines.push(g.innerText.trim());
    for (const el of g.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=password]),select,textarea')) if (el.value) lines.push((el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].innerText.split('\n')[0].trim()) || el.id) + ': ' + el.value);
    lines.push('', '---', '');
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain' }));
  a.download = 'twelve-faces-result.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
