# Mochi output versus handwritten JavaScript

This comparison measures warmed execution of the JavaScript that Mochi generates and of
equivalent handwritten JavaScript, on ten small workloads. It answers two questions: how
close the output is to handwritten code, and where work on codegen and the runtime pays off.

Run `bun scripts/bench-runtime-comparison.ts` to measure the current checkout. It takes
about a minute. The workloads are in `scripts/lib/bench-js.ts`. The recorded run includes
the source, the emitted code, engine versions, compiler revision and all timing samples in
[runtime-comparison.json](benchmarks/runtime-comparison.json).

## Method

Ten workloads, two implementations, two engines and four independent rounds produce 160
fresh-process results. Alternating rounds reverse both implementation order and engine
order. Each process warms up for 120 ms or more, and sizes a batch of operations that lasts about
10 ms. It then measures nine batches. Timings are microseconds per operation. Input
construction, compilation, process startup and output checks are excluded. Each warmup
result and each batch's last result is compared with an expected value that is computed
without the timed code.

Each process reports the middle of nine samples. The table reports the median of four
process medians (the average of the middle two), giving each process equal weight. The
ranges below are the minimum and maximum process medians; they are not confidence
intervals.

## Results

Measured December 23, 2026 (local time), Apple M5, macOS arm64, Bun 1.5.0 and Node
26.15.0, compiler revision `a1bbcca7`. Microseconds per operation:

| Workload | Bun Mochi | Bun JS | Node Mochi | Node JS |
|---|---:|---:|---:|---:|
| Fold a variant tree | 81.7 | 78.3 | 61.7 | 63.7 |
| Dedupe records by ID | 33.0 | 32.9 | 83.0 | 82.6 |
| Sum in a tail loop | 77.8 | 49.0 | 248.1 | 249.2 |
| Match an optional field | 222.6 | 106.0 | 94.0 | 94.7 |
| Record pipeline | 178.2 | 141.8 | 420.1 | 376.1 |
| Chain Result steps | 1633.2 | 337.4 | 2295.5 | 276.1 |
| Scan a string | 195.4 | 9.0 | 200.7 | 20.7 |
| Count words in a Map | 1268.5 | 55.8 | 3426.8 | 43.2 |
| Compare records with == | 503.6 | 23.7 | 603.6 | 23.0 |
| Build an array by append | 1922.9 | 2.6 | 1555.7 | 4.2 |

Process-median ranges, in microseconds:

| Workload | Bun Mochi | Bun JS | Node Mochi | Node JS |
|---|---:|---:|---:|---:|
| Fold a variant tree | 80.2–87.2 | 75.9–79.7 | 61.1–64.2 | 63.4–63.8 |
| Dedupe records by ID | 32.2–33.6 | 32.4–33.8 | 81.0–102.0 | 81.7–83.4 |
| Sum in a tail loop | 71.7–95.2 | 48.9–49.3 | 245.8–249.0 | 249.1–250.5 |
| Match an optional field | 219.6–257.3 | 94.6–109.7 | 88.1–94.9 | 93.9–105.6 |
| Record pipeline | 171.6–190.7 | 136.7–145.0 | 412.8–564.2 | 372.6–390.4 |
| Chain Result steps | 1596.9–2642.1 | 331.7–341.3 | 2193.4–2341.3 | 270.5–353.4 |
| Scan a string | 192.7–196.8 | 8.5–11.0 | 194.4–203.2 | 18.8–25.6 |
| Count words in a Map | 1265.3–1271.9 | 54.9–63.8 | 3303.8–3506.0 | 42.3–46.6 |
| Compare records with == | 499.6–521.1 | 23.5–24.6 | 601.3–646.8 | 22.9–23.7 |
| Build an array by append | 1873.0–2311.7 | 2.4–2.8 | 1476.9–1627.3 | 3.9–4.4 |

Ratios use unrounded medians. The first five workloads take 1.0x to 1.1x the JS time on
Node. On Bun, the variant tree and the dedupe are at 1.0x, the pipeline at 1.3x, the tail sum
at 1.6x and the optional match at 2.1x.

The other five are much slower on both engines (Bun, Node): Result steps 4.8x and 8.3x, the
string scan 22x and 9.7x, record `==` 21x and 26x, the word count 23x and 79x, and the array
append 751x and 373x.

## Where the time goes

Read the emitted code of each workload in the recorded JSON.

- **Build an array by append:** `Array.append` copies the array, so the loop is
  quadratic and its ratio grows with the length. The handwritten code pushes to its own array.
- **Count words in a Map:** below 512 entries `Map.set` copies the map. A larger map is a
  persistent trie ([ADR 0159](adr/0159-persistent-map-set.md)).
- **Compare records with ==:** `==` on two records calls the structural `eq`, which walks
  the keys at run time, also when both types are known. ADR 0171 made `==` native for
  numbers, strings and bools only
  ([ADR 0171](adr/0171-native-operators-in-both-backends.md)).
- **Scan a string:** `Str.codeAt` allocates an `Option` for each character, and the
  `Some(32)` pattern puts the loop on the slower step transport
  ([ADR 0140](adr/0140-scalar-tail-switch-recur.md)).
- **Chain Result steps:** calls to runtime helpers go through `_curry`. Only functions of
  the module itself have a direct twin
  ([ADR 0149](adr/0149-saturated-direct-calls.md)).

## What is being compared

- **Fold a variant tree:** build an expression tree, fold its constants and count its nodes:
  the shape of a compiler pass.
- **Dedupe records by ID:** `Array.dedupeBy` against a filter with a `Set`. Both keep the
  first record of each ID, in order.
- **Sum in a tail loop:** a `loop` with a tail switch against a `for` loop.
- **Match an optional field** and **Compare records with ==:** a shared host loop calls one
  small function, so the function is measured and not the loop.
- **Record pipeline:** filter, dedupe, normalize a missing amount and sum. Both sides use
  the same stages and make the intermediate arrays.
- **Chain Result steps:** two steps that can fail, then a map. The handwritten code returns
  tagged objects and checks them.
- **Scan a string**, **Count words in a Map** and **Build an array by append:** the
  handwritten code is idiomatic, so it mutates its own counter, `Map` and array. The Mochi
  values are immutable, and the ratio includes that price.

The workloads are synthetic. IO, compiler latency, cold execution, allocation counts and
other engines or hardware are outside this experiment. An engine can also remove work from
a small handwritten function that it would keep in a larger program. The results support
conclusions about these workloads, not about whole programs.

## Earlier runs

The set of workloads changed on December 23, 2026
([ADR 0251](adr/0251-benchmarks-compare-with-handwritten-js.md)). The previous page and its
raw data are in the repository history at `a1bbcca7`. They showed that native operators
(ADR 0171) and later emitter changes made the tail sum 8.6x faster on Bun and 2.7x faster on
Node than the output of October 2026.
