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
26.15.0, compiler revision `e5337eb8`. Microseconds per operation:

| Workload | Bun Mochi | Bun JS | Node Mochi | Node JS |
|---|---:|---:|---:|---:|
| Fold a variant tree | 82.1 | 79.6 | 63.0 | 64.3 |
| Dedupe records by ID | 33.7 | 34.1 | 84.5 | 85.5 |
| Sum in a tail loop | 83.9 | 49.1 | 251.9 | 248.1 |
| Match an optional field | 226.6 | 94.1 | 95.0 | 106.0 |
| Record pipeline | 184.4 | 147.8 | 434.5 | 385.0 |
| Chain Result steps | 1686.9 | 347.1 | 2318.2 | 274.8 |
| Scan a string | 200.9 | 11.1 | 202.2 | 20.6 |
| Count words in a Map | 1334.0 | 55.3 | 3420.3 | 43.4 |
| Compare records with == | 26.5 | 23.9 | 26.9 | 23.8 |
| Build an array by append | 2016.2 | 2.5 | 1587.6 | 4.3 |

Process-median ranges, in microseconds:

| Workload | Bun Mochi | Bun JS | Node Mochi | Node JS |
|---|---:|---:|---:|---:|
| Fold a variant tree | 81.2–82.8 | 79.3–82.5 | 62.3–63.5 | 63.8–65.1 |
| Dedupe records by ID | 32.7–36.2 | 32.8–34.4 | 82.6–87.4 | 83.1–87.7 |
| Sum in a tail loop | 71.7–117.6 | 47.8–49.9 | 246.6–323.1 | 242.0–251.5 |
| Match an optional field | 216.0–236.0 | 83.6–119.4 | 93.8–100.3 | 93.8–149.9 |
| Record pipeline | 176.2–187.7 | 142.9–151.4 | 420.2–442.6 | 378.1–393.3 |
| Chain Result steps | 1646.4–2020.8 | 339.0–431.0 | 2225.9–2333.5 | 272.7–279.3 |
| Scan a string | 196.0–201.8 | 10.4–13.6 | 194.9–208.8 | 18.9–20.8 |
| Count words in a Map | 1275.3–1750.9 | 53.5–57.8 | 3266.2–3873.8 | 42.6–44.3 |
| Compare records with == | 26.3–34.7 | 23.5–29.6 | 25.9–34.1 | 23.5–31.6 |
| Build an array by append | 1876.0–3726.0 | 2.5–7.9 | 1523.8–2402.3 | 4.1–7.5 |

Ratios use unrounded medians. The first five workloads and record `==` take 0.9x to 1.1x the
JS time on Node. On Bun, the variant tree and the dedupe are at 1.0x, record `==` at 1.1x, the
pipeline at 1.2x, the tail sum at 1.7x and the optional match at 2.4x.

The other four are much slower on both engines (Bun, Node): Result steps 4.9x and 8.4x, the
string scan 18x and 9.8x, the word count 24x and 79x, and the array append 799x and 370x.

## Where the time goes

Read the emitted code of each workload in the recorded JSON.

- **Build an array by append:** `Array.append` copies the array, so the loop is
  quadratic and its ratio grows with the length. The handwritten code pushes to its own array.
- **Count words in a Map:** below 512 entries `Map.set` copies the map. A larger map is a
  persistent trie ([ADR 0159](adr/0159-persistent-map-set.md)).
- **Compare records with ==:** `==` on two values of one closed record type compares the
  fields ([ADR 0252](adr/0252-typed-equality-compares-record-fields.md)). Before that it
  called the structural `eq`, which walks the keys at run time, and took 21x and 26x the JS
  time.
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
