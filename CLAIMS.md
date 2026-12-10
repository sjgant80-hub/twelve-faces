# Twelve Faces: the claims, registered before the sealed run

This file is committed, with the seal (`SEAL.json`), before any run is made. The verdicts are worked out by
`src/claims.mjs` from the recorded run (`data/run.json`), and the bars in that file are the bars below. A claim that
fails stays on the page, failed, in red. No bar, no setting and no corpus is changed after the run.

## What is being built

A meaning is a vector of 768 numbers (from a local embedding model), 3,072 bytes as 32-bit floats. This build keeps it as
**12 bytes**:

- Cut the 768 numbers into **12 faces of 64**. Make every vector unit length first: it is the direction that is kept.
- For each face, learn **256 codewords** with k-means from the TRAIN side only: 25 rounds, seed 1 (face *f* uses seed 1 + *f*),
  start from a seeded pick of the training points, no restarts, nothing tuned.
- A vector is stored as the number (0 to 255) of the nearest codeword in each face: 12 bytes.
- The 12 bytes are **folded into one integer** by the Chinese Remainder construction of the estate's primorial fold codec,
  over the twelve primes 257, 263, 269, 271, 277, 281, 283, 293, 307, 311, 313, 317 (the seven rings of the original codec,
  2 to 17, cannot hold a byte; on those seven rings this build's fold is the original's, and a test holds it to that).
  The integer is below the product of the twelve primes, about 2^98.
- A set of folds travels in one **LIGHT** vault (the public dictionary, version 2) and comes back byte for byte.
- Search is **asymmetric**: the query stays full precision, the stored vectors are codes. For one query, a table of
  12 x 256 dot products (the query's slice against every codeword); a stored vector's score is then 12 lookups added up.

## The corpus and the split (fixed before the run)

Only text that may be embedded, and nothing else: the descriptions of every PUBLIC repository (private = false, a real
description of 20 or more characters), the claims the curiosity organ read from public sources, the texts of the parts
library (not its model-call kind), and, because those come to fewer than 2,000, paragraphs of public-domain books to reach
the floor. A text with anything that looks like a key, a token, an address, a local path, or the name of a private repository
in it is left out, never cleaned and kept. Each text once. Memory files are never embedded.

Each text's side is fixed by its id and a seed and nothing else: the first four bytes of SHA-256(`twelve-faces/1`, newline,
id), modulo 100, under 30 is HELD OUT (test), the rest TRAIN. `data/split.json` lists every id with its side, and its
SHA-256 over the sorted "id, side" lines is sealed with this file. The run refuses to start if its ids are not that split.

**The corpus as built, before any embedding:** 2,084 texts: 1,389 descriptions of public repositories (1,784 are public;
167 had no usable description or held a secret-looking string or a private name, and 228 more repeated another's text),
15 curiosity claims, 30 parts-library texts, and 650 paragraphs of public-domain books (Project Gutenberg) added to pass the
2,000 floor. 1,500 train, 584 held out. The split's SHA-256 is
`20f6099354572b4f1ec1d8fbaa16fd45cafefcaf01e8a5701b076a2e83b98f72`. The public-domain paragraphs are a different register from
the rest, and the run reports recall for each kind of query separately, beside the headline number.

## The claims

**Q1 · Exact codes.** For EVERY vector in the corpus (at least 2,000 of them), 12 bytes → one fold integer → LIGHT → 12 bytes
is byte-identical. *Control:* flip every one of the 98 bits of every fold integer, one at a time: every flip must be refused
(the shield, the integer modulo 127, catches every single flipped bit; none may be read as a good code). Flip 300 random bits
of the vault itself: each must be refused or harmless (the same codes come back); none may come back as a different good set.

**Q2 · Search holds up.** On the HELD-OUT queries (every test-side vector, at least 300), recall@10 against the
full-precision cosine top 10 is **at least 0.90**. The database is every vector in the corpus except the query itself; the
books were learned from the train side only. *Control:* the same codes dealt to the wrong vectors (a seeded shuffle, nobody keeps their own)
must score below 0.05, or the measurement is not measuring anything. The real number is reported even if it is red.

**Q3 · The size.** Per vector, as stored (3,072 bytes) against as a code (12 bytes): **at least 250 times smaller**, ignoring
the books. The size of the books (12 x 256 x 64 x 4 = 786,432 bytes) is reported next to it, with the all-in ratio
(codes plus books) and the bytes the folds take inside LIGHT. At about two thousand vectors the books are larger than the
codes, and the all-in ratio says so.

**Q4 · The speed.** Searching the whole REAL index by codes is **at least 10 times faster** than searching it at full
precision, measured on this laptop: the same held-out queries, the same ten answers asked for, best of five timed passes after
two warm-ups, one process. Written down before the run, as a risk: the table costs 196,608 multiply-adds a query whatever the
size of the index, and a full scan costs 768 per stored vector, so at about 2,300 vectors the ideal gain is near 8 times and
10 times is not reached until about 3,000. If the real index lands under the bar, Q4 fails and stays failed. Rows for 10,000
and 100,000 made-up vectors are measured next to it (speed does not depend on the values) and are not part of the bar.

## What is not claimed

One sealed run on one corpus is one sealed run. Recall on a corpus of this size says nothing about a library of millions.
The speed is this laptop's. The books are learned from a small corpus of mixed registers and are not claimed for any other.
