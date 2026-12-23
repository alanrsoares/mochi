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
26.15.0, compiler revision `e5f83109`. Microseconds per operation:

| Workload | Bun Mochi | Bun JS | Node Mochi | Node JS |
|---|---:|---:|---:|---:|
| Fold a variant tree | 80.2 | 77.7 | 61.0 | 62.9 |
| Dedupe records by ID | 32.1 | 32.5 | 81.8 | 81.8 |
| Sum in a tail loop | 77.0 | 47.6 | 235.1 | 234.8 |
| Match an optional field | 214.4 | 95.7 | 93.3 | 93.1 |
| Record pipeline | 167.3 | 134.9 | 407.0 | 365.7 |
| Chain Result steps | 1592.1 | 319.5 | 2251.0 | 270.5 |
| Scan a string | 11.2 | 10.3 | 21.6 | 20.3 |
| Count words in a Map | 54.6 | 54.6 | 71.8 | 42.3 |
| Compare records with == | 25.7 | 23.3 | 25.6 | 22.9 |
| Build an array by append | 2.2 | 2.4 | 3.7 | 3.8 |

Process-median ranges, in microseconds:

| Workload | Bun Mochi | Bun JS | Node Mochi | Node JS |
|---|---:|---:|---:|---:|
| Fold a variant tree | 79.6–81.0 | 77.1–78.4 | 60.5–61.4 | 62.5–64.1 |
| Dedupe records by ID | 31.7–32.3 | 32.2–32.7 | 81.0–83.7 | 79.4–82.4 |
| Sum in a tail loop | 71.2–79.1 | 46.5–48.3 | 232.5–236.9 | 232.0–239.5 |
| Match an optional field | 211.6–216.2 | 82.0–110.5 | 92.9–94.2 | 85.3–93.4 |
| Record pipeline | 164.8–169.5 | 133.8–149.4 | 405.6–422.2 | 362.5–369.5 |
| Chain Result steps | 1575.4–1601.0 | 317.5–328.5 | 2247.6–2261.5 | 268.2–272.9 |
| Scan a string | 10.9–11.6 | 9.8–10.5 | 21.1–22.3 | 20.0–20.4 |
| Count words in a Map | 54.3–57.1 | 52.1–59.0 | 69.6–74.5 | 41.4–43.1 |
| Compare records with == | 25.7–25.9 | 23.2–23.4 | 25.6–25.6 | 22.8–23.3 |
| Build an array by append | 2.2–2.7 | 2.4–2.5 | 3.7–4.0 | 3.7–3.8 |

Ratios use unrounded medians. On Node, the word count is at 1.7x the JS time, and all the
others except the Result steps are at 1.0x to 1.1x. On Bun, the array append is at 0.9x, the
variant tree, the dedupe and the word count at 1.0x, the string scan and record `==` at 1.1x,
the pipeline at 1.2x, the tail sum at 1.6x and the optional match at 2.2x.

The Result steps are much slower on both engines: 5.0x on Bun and 8.3x on Node.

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
- **Scan a string:** a loop that switches on `Str.codeAt` matches the raw character code
  ([ADR 0255](adr/0255-a-loop-scans-a-string-by-raw-characters.md)). Before that it made an
  `Option` and a step object for each character, and took 20x and 9.2x the JS time. An arm
  with a guard still needs both.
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
