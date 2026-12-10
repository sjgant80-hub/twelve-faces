**Live: https://sjgant80-hub.github.io/twelve-faces/**

# Twelve Faces

A 768-number meaning becomes 12 bytes, folded into one integer, carried in LIGHT, and searched without decoding.

| | |
| --- | --- |
| **Q1 · exact codes** | 12 bytes → one integer → LIGHT → 12 bytes, byte for byte, with a flipped-bit control |
| **Q2 · search** | recall@10 against full precision on held-out queries, bar 0.90 |
| **Q3 · size** | 3,072 bytes → 12 per vector, bar 250x, with the size of the books next to it |
| **Q4 · speed** | the whole index searched by codes, bar 10x against full precision |

The numbers are on the live page, worked out from `data/run.json` by `src/claims.mjs`. Until the run is made each one says
*sealing now*. A claim that fails stays on the page, failed.

```
node --test test/*.test.mjs                  # the tests, the page build, the house standard
node scripts/seal.mjs --check                # nothing sealed has changed
node scripts/run.mjs --synthetic 600 --shape 64:4:16 --iters 3   # a rehearsal on made-up vectors, no seal needed
node scripts/run.mjs --dir local             # the sealed run, on vectors you embedded yourself (see CLAIMS.md)
```

<details><summary>How it is built</summary>

- `src/pq.mjs` cuts a unit-length vector into 12 faces of 64, learns 256 codewords per face by k-means, and codes a vector as 12 bytes.
- `src/search.mjs` is the asymmetric search: the query stays full precision, a stored vector costs 12 table lookups.
- `src/fold12.mjs` folds the 12 bytes into one integer by the Chinese remainder construction of the estate's primorial fold codec, over the twelve
  primes 257 to 317. On the original seven rings it gives the original's answer (`vendor/geometric-computer/fold.mjs`, held by a test).
  The shield (the integer modulo 127) catches every single flipped bit.
- `src/carry.mjs` carries a set of folds in one LIGHT vault (public dictionary v2) and reads them back.
- `src/split.mjs`, `src/corpus.mjs` decide what may be embedded and which side of the split it is on. The split is sealed.
- `src/claims.mjs` holds the four claims and their bars; `CLAIMS.md` is the same in words. `SEAL.json` freezes them, the split and
  the run script before the run.

Built from [the house standard](https://github.com/sjgant80-hub/house-standard): a crystal hero, receipts, a stack,
a glass that runs on your device, and limits one click away. Every kernel is mutation-gated with nothing excused.
The vectors and texts of the run stay on the machine that made it; only ids, the split and the record are committed.

</details>

MIT licence (holder Simon Gant). Built by Kar. Supplied by [AI Native Solutions](https://www.ai-nativesolutions.com).

Powered by the Konomi architecture, created by Thomas Frumkin. LIGHT, the codec the folds travel in, is his too.
