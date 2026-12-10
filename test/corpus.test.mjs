// corpus.test.mjs — only what may be embedded: public descriptions, safe texts, nothing that looks like a key, an address, a
// local path or the name of a private repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { MIN_CHARS, MAX_CHARS, textKey, safeText, itemsFromIndex, itemsOf, assemble } from '../src/corpus.mjs';

const plain = 'A small tool that checks a build against its own claims and says so.';
const sha = (s) => createHash('sha256').update(s).digest('hex');

test('textKey: SHA-256 of the text, lower-cased, white space made one space; a non-string is the key of nothing', () => {
  assert.equal(textKey('Hello   World\n'), sha('hello world'));
  assert.equal(textKey('  HELLO world '), textKey('hello world'));
  assert.notEqual(textKey('hello world'), textKey('hello worlds'));
  assert.equal(textKey(7), sha(''));
  assert.equal(textKey(null), sha(''));
});

test('safeText: a plain text of 20 to 2000 characters passes', () => {
  assert.equal(MIN_CHARS, 20);
  assert.equal(MAX_CHARS, 2000);
  assert.equal(safeText(plain), true);
  assert.equal(safeText('x'.repeat(19)), false);
  assert.equal(safeText('x'.repeat(20)), true);
  assert.equal(safeText('x'.repeat(2000)), true);
  assert.equal(safeText('x'.repeat(2001)), false);
  assert.equal(safeText('   ' + 'x'.repeat(19) + '   '), false, 'it is the trimmed text that is counted');
  assert.equal(safeText(' ' + 'x'.repeat(2000) + ' '), true);
  for (const bad of [null, undefined, 5, {}, ['abc'], '']) assert.equal(safeText(bad), false);
});

test('safeText: anything that looks like a key, a token, an address or a local path is out', () => {
  const secrets = ['sk-abcdefghijklmnopqrstuvwx', 'pk_live_abcdefghijklmnop', 'ghp_abcdefghijklmnopqrstuv', 'gho_abcdefghijklmnopqrstuv', 'github_pat_abcdefghijklmnop', 'xoxb-1234567890-abcdef',
    'AKIAABCDEFGHIJKLMNOP', ['-----BEGIN', 'RSA PRIVATE', 'KEY-----'].join(' '), 'eyJhbGciOiJIUzI1NiIsInR5cCI6', 'a'.repeat(32).replace(/a/g, 'f'), 'Bearer abcdefghijklmnop1234',
    'write to someone@example.com for access', 'C:\\Users\\someone\\notes', 'C:/Users/someone/notes', 'see /Users/someone/notes', 'in /home/someone/notes', 'password: hunter2', 'api_key=abc123', 'my token = abc', 'secret: x', 'api-key: abc'];
  for (const s of secrets) assert.equal(safeText('A text about a build and ' + s + ' and more words after it'), false, s);
  for (const ok of ['A build that reads a token stream and a secret santa list with words after', 'the path /usr/lib is a path but not ours, and the text goes on', 'a git sha is 40 hex but a word like deadbeef is short, and this goes on'])
    assert.equal(safeText(ok), true, ok);
  assert.equal(safeText('A text about a build ' + 'f'.repeat(31) + ' and more words after it here'), true, '31 hex characters is not yet a key');
});

test('safeText: the name of a private repository, as a whole name, in any case, is out', () => {
  const priv = ['pq-migrate', 'a.b', 'secret-repo'];
  assert.equal(safeText('We use pq-migrate for the move and then a second step', priv), false);
  assert.equal(safeText('PQ-MIGRATE is in the first words of this one, too long enough', priv), false);
  assert.equal(safeText('and it ends with the name pq-migrate', priv), false);
  assert.equal(safeText('and it ends with the name pq-migrate.', priv), false);
  assert.equal(safeText('(pq-migrate) is inside brackets in this text of words', priv), false);
  assert.equal(safeText('pq-migrated is another word altogether, as is pq-migrates', priv), true);
  assert.equal(safeText('the xpq-migrate and pq-migrate-x are other names, not that one', priv), true);
  assert.equal(safeText('pq_migrate is the same text with an underscore, a different name', priv), true);
  assert.equal(safeText('the dot is not a wildcard: axb and a-b are not the name, and the text goes on', priv), true);
  assert.equal(safeText('but a.b itself is, as a whole name, here in this text of words', priv), false);
  assert.equal(safeText('words with 1pq-migrate and pq-migrate1 do not name it either', priv), true);
  assert.equal(safeText(plain, [5, null, '', undefined, {}]), true);
  assert.equal(safeText(plain, null), true);
  assert.equal(safeText(plain, 'pq-migrate'), true);
  assert.equal(safeText(plain, ['build']), false, 'any word that is a name');
});

test('itemsFromIndex: a node is in only when it says private is false; the id is the repo\'s own name', () => {
  const nodes = [
    { name: 'witness', private: false, desc: plain },
    { name: 'hidden', private: true, desc: plain + ' A' },
    { name: 'unknown', desc: plain + ' B' },
    { name: 'nulled', private: null, desc: plain + ' C' },
    { name: 'str', private: 'false', desc: plain + ' D' },
    { name: 'nodesc', private: false },
    { name: 'short', private: false, desc: 'tiny' },
    { name: 'bad name', private: false, desc: plain + ' E' },
    { name: '', private: false, desc: plain + ' F' },
    { name: 'a'.repeat(101), private: false, desc: plain + ' G' },
    { name: 7, private: false, desc: plain + ' H' },
    { name: 'mail', private: false, desc: 'write to someone@example.com about this build, thanks' },
    { name: 'names-one', private: false, desc: 'built on top of hidden-thing for the moment, nothing more' },
    null, 'x', 5,
    { name: 'Dots.and_under-9', private: false, desc: '  ' + plain + ' I  ' },
  ];
  const out = itemsFromIndex(nodes, ['hidden-thing']);
  assert.deepEqual(out.map((x) => x.id), ['repo:witness', 'repo:Dots.and_under-9']);
  assert.deepEqual(out[0], { id: 'repo:witness', kind: 'repo', text: plain });
  assert.equal(out[1].text, plain + ' I', 'trimmed');
  assert.deepEqual(itemsFromIndex(null), []);
  assert.deepEqual(itemsFromIndex('x'), []);
  assert.equal(itemsFromIndex([{ name: 'x', private: false, desc: plain }]).length, 1);
  assert.equal(itemsFromIndex([{ name: 'x', private: false, desc: 'names pq-migrate here, in the words of it all' }]).length, 1, 'no private names given');
});

test('itemsOf: safe texts only, the id is the kind and 16 hex characters of the text\'s key', () => {
  const out = itemsOf('cur', [plain, 'tiny', ' ' + plain + ' more ', 7, 'write to someone@example.com about this, thanks', 'names pq-migrate here, in the words of it all'], ['pq-migrate']);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0], { id: 'cur:' + textKey(plain).slice(0, 16), kind: 'cur', text: plain });
  assert.equal(out[1].text, plain + ' more');
  assert.match(out[0].id, /^cur:[0-9a-f]{16}$/);
  for (const k of ['', 'Cur', 'cur1', 'toolongkindname', 7, null]) assert.deepEqual(itemsOf(k, [plain]), []);
  assert.deepEqual(itemsOf('part', 'x'), []);
  assert.deepEqual(itemsOf('part', null), []);
  assert.equal(itemsOf('part', [plain]).length, 1);
  assert.equal(itemsOf('a', [plain]).length, 1);
  assert.equal(itemsOf('abcdefghijkl', [plain]).length, 1);
  assert.deepEqual(itemsOf('part', [plain, plain]).length, 2, 'itemsOf does not dedupe; assemble does');
});

test('assemble: each text once (the first wins, case and spacing aside), sorted by id, junk dropped', () => {
  const a = { id: 'repo:b', kind: 'repo', text: plain }, b = { id: 'repo:a', kind: 'repo', text: plain.toUpperCase() }, c = { id: 'cur:z', kind: 'cur', text: plain + ' other' }, d = { id: 'part:m', kind: 'part', text: 'a third text of its own' };
  const out = assemble([[a, c], [b, d]]);
  assert.deepEqual(out.map((x) => x.id), ['cur:z', 'part:m', 'repo:b']);
  assert.deepEqual(assemble([[d, c, a]]).map((x) => x.id), ['cur:z', 'part:m', 'repo:b'], 'sorted');
  assert.deepEqual(assemble([[a], [{ ...a, id: 'repo:c' }]]).map((x) => x.id), ['repo:b']);
  assert.deepEqual(assemble([[c, d]]).map((x) => x.id), ['cur:z', 'part:m']);
  assert.deepEqual(assemble([[{ id: 'b', text: 'x one' }, { id: 'a', text: 'x two' }, { id: 'c', text: 'x three' }]]).map((x) => x.id), ['a', 'b', 'c']);
  assert.deepEqual(assemble([[{ id: 'a', text: 'x one' }, { id: 'a', text: 'x two' }]]).map((x) => x.text), ['x one'], 'an id is used once: the first wins');
  assert.deepEqual(assemble([[null, 5, 'x', { id: 7, text: 'a' }, { id: 'q' }, { text: 'r' }, { id: 'ok', text: 'fine' }]]).map((x) => x.id), ['ok']);
  assert.deepEqual(assemble(null), []);
  assert.deepEqual(assemble('x'), []);
  assert.deepEqual(assemble([]), []);
});
