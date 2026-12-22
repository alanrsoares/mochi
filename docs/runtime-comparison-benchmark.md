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
26.15.0, compiler revision `7c585e7e`. Microseconds per operation:

| Workload | Bun Mochi | Bun JS | Node Mochi | Node JS |
|---|---:|---:|---:|---:|
| Fold a variant tree | 81.8 | 78.1 | 61.9 | 63.5 |
| Dedupe records by ID | 33.1 | 32.6 | 83.0 | 82.1 |
| Sum in a tail loop | 72.2 | 48.9 | 244.3 | 246.5 |
| Match an optional field | 219.9 | 95.4 | 89.4 | 93.7 |
| Record pipeline | 174.5 | 136.1 | 411.9 | 371.8 |
| Chain Result steps | 1618.8 | 334.3 | 2281.5 | 270.9 |
| Scan a string | 194.7 | 11.7 | 204.5 | 22.1 |
| Count words in a Map | 1276.0 | 54.7 | 3336.8 | 41.2 |
| Compare records with == | 25.9 | 23.7 | 25.8 | 23.0 |
| Build an array by append | 2.3 | 2.5 | 4.0 | 4.1 |

Process-median ranges, in microseconds:

| Workload | Bun Mochi | Bun JS | Node Mochi | Node JS |
|---|---:|---:|---:|---:|
| Fold a variant tree | 80.5–82.3 | 77.2–78.2 | 61.5–62.4 | 63.3–64.0 |
| Dedupe records by ID | 32.1–46.9 | 32.3–37.9 | 82.7–90.8 | 81.2–90.0 |
| Sum in a tail loop | 72.0–80.6 | 48.8–49.7 | 242.4–246.1 | 245.4–247.6 |
| Match an optional field | 217.3–221.6 | 81.7–106.5 | 84.9–93.8 | 85.7–93.9 |
| Record pipeline | 173.0–175.6 | 134.4–137.5 | 408.8–415.3 | 369.1–372.8 |
| Chain Result steps | 1616.5–1627.6 | 333.3–337.4 | 2257.6–2326.8 | 267.2–273.6 |
| Scan a string | 194.1–199.4 | 8.6–13.6 | 193.0–206.9 | 20.5–24.0 |
| Count words in a Map | 1251.2–2148.6 | 52.9–55.9 | 3169.8–3759.1 | 39.3–43.0 |
| Compare records with == | 25.8–38.6 | 23.5–32.3 | 25.8–70.5 | 23.0–39.8 |
| Build an array by append | 2.3–3.1 | 2.4–2.5 | 4.0–4.4 | 4.0–4.1 |

Ratios use unrounded medians. The first five workloads, record `==` and the array append take
0.9x to 1.1x the JS time on Node. On Bun, the array append is at 0.9x, the dedupe at 1.0x, the
variant tree and record `==` at 1.1x, the pipeline at 1.3x, the tail sum at 1.5x and the
optional match at 2.3x.

The other three are much slower on both engines (Bun, Node): Result steps 4.8x and 8.4x, the
string scan 17x and 9.2x, and the word count 23x and 81x.

## Where the time goes

Read the emitted code of each workload in the recorded JSON.

- **Build an array by append:** the loop owns its array, so the append is a `push`
  ([ADR 0253](adr/0253-a-loop-grows-its-own-array-in-place.md)). Before that it copied the
  array on each iteration, and took 799x and 370x the JS time. An append to an array that
  other code may hold still copies it.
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
