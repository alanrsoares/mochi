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
26.15.0, compiler revision `6dab5813`. Microseconds per operation:

| Workload | Bun Mochi | Bun JS | Node Mochi | Node JS |
|---|---:|---:|---:|---:|
| Fold a variant tree | 84.9 | 83.9 | 65.5 | 66.9 |
| Dedupe records by ID | 35.6 | 35.4 | 93.0 | 86.7 |
| Sum in a tail loop | 82.2 | 49.1 | 245.9 | 254.5 |
| Match an optional field | 221.1 | 90.1 | 94.4 | 94.3 |
| Record pipeline | 194.8 | 158.8 | 436.8 | 387.3 |
| Chain Result steps | 1781.2 | 388.4 | 2328.2 | 280.8 |
| Scan a string | 203.5 | 10.4 | 197.8 | 21.5 |
| Count words in a Map | 56.6 | 54.3 | 75.1 | 44.7 |
| Compare records with == | 26.3 | 23.7 | 26.1 | 23.2 |
| Build an array by append | 2.5 | 2.7 | 4.2 | 4.1 |

Process-median ranges, in microseconds:

| Workload | Bun Mochi | Bun JS | Node Mochi | Node JS |
|---|---:|---:|---:|---:|
| Fold a variant tree | 81.5–93.8 | 78.9–91.7 | 62.7–67.1 | 64.4–73.7 |
| Dedupe records by ID | 33.0–37.4 | 32.4–77.5 | 84.0–188.5 | 84.3–88.8 |
| Sum in a tail loop | 72.5–93.7 | 47.4–49.7 | 238.0–256.6 | 233.4–271.9 |
| Match an optional field | 216.9–343.5 | 85.8–106.5 | 89.7–122.5 | 86.5–97.9 |
| Record pipeline | 173.8–575.6 | 139.1–412.6 | 433.4–446.5 | 380.9–630.3 |
| Chain Result steps | 1644.8–2069.0 | 337.2–1374.9 | 2284.5–2903.3 | 274.3–293.4 |
| Scan a string | 195.1–479.6 | 8.5–15.9 | 195.8–213.2 | 20.5–23.5 |
| Count words in a Map | 55.7–116.3 | 52.5–70.4 | 73.7–79.8 | 41.0–45.6 |
| Compare records with == | 26.0–44.6 | 23.6–26.0 | 25.9–28.4 | 23.1–24.5 |
| Build an array by append | 2.3–2.7 | 2.5–2.9 | 4.1–4.5 | 4.1–4.4 |

Ratios use unrounded medians. On Node, the word count is at 1.7x the JS time, and the first
five workloads, record `==` and the array append are at 1.0x to 1.1x. On Bun, the array append
is at 0.9x, the variant tree, the dedupe and the word count at 1.0x, record `==` at 1.1x, the
pipeline at 1.2x, the tail sum at 1.7x and the optional match at 2.5x.

The other two are much slower on both engines (Bun, Node): Result steps 4.6x and 8.3x, and the
string scan 20x and 9.2x.

## Where the time goes

Read the emitted code of each workload in the recorded JSON.

- **Build an array by append:** the loop owns its array, so the append is a `push`
  ([ADR 0253](adr/0253-a-loop-grows-its-own-array-in-place.md)). Before that it copied the
  array on each iteration, and took 799x and 370x the JS time. An append to an array that
  other code may hold still copies it.
- **Count words in a Map:** the fold owns its map, so `Map.set` is a native write
  ([ADR 0254](adr/0254-a-fold-writes-to-its-own-map-in-place.md)). Before that it copied the
  map for each word, and took 23x and 81x the JS time. A write to a map that other code may
  hold still copies it below 512 entries. A larger map is a persistent trie
  ([ADR 0159](adr/0159-persistent-map-set.md)).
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
  values are immutable: the compiler writes in place only where no other code can see it.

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
