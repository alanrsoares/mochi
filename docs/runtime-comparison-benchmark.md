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
26.15.0, compiler revision `c0337afd`. Microseconds per operation:

| Workload | Bun Mochi | Bun JS | Node Mochi | Node JS |
|---|---:|---:|---:|---:|
| Fold a variant tree | 82.4 | 79.2 | 62.1 | 64.4 |
| Dedupe records by ID | 33.4 | 33.4 | 82.0 | 82.4 |
| Sum in a tail loop | 71.5 | 48.6 | 244.7 | 246.8 |
| Match an optional field | 222.9 | 82.4 | 94.1 | 94.0 |
| Record pipeline | 192.9 | 138.7 | 412.1 | 376.9 |
| Chain Result steps | 654.0 | 334.2 | 470.3 | 273.9 |
| Scan a string | 11.8 | 9.6 | 20.8 | 20.4 |
| Count words in a Map | 54.7 | 53.6 | 73.5 | 43.1 |
| Compare records with == | 26.0 | 23.7 | 26.0 | 23.6 |
| Build an array by append | 2.3 | 2.5 | 4.0 | 4.1 |

Process-median ranges, in microseconds:

| Workload | Bun Mochi | Bun JS | Node Mochi | Node JS |
|---|---:|---:|---:|---:|
| Fold a variant tree | 80.0–86.3 | 79.0–82.5 | 61.9–64.3 | 63.6–69.5 |
| Dedupe records by ID | 33.2–33.9 | 32.4–34.4 | 81.9–84.7 | 81.6–85.5 |
| Sum in a tail loop | 71.0–72.6 | 48.0–49.6 | 236.0–250.2 | 237.2–249.8 |
| Match an optional field | 217.1–225.4 | 82.3–82.8 | 85.1–94.7 | 93.7–94.3 |
| Record pipeline | 180.6–207.9 | 137.8–139.1 | 411.6–414.0 | 373.0–377.9 |
| Chain Result steps | 646.3–660.7 | 326.7–339.4 | 466.3–473.5 | 270.7–277.1 |
| Scan a string | 11.6–11.8 | 8.4–15.2 | 20.7–21.6 | 19.9–21.0 |
| Count words in a Map | 54.2–56.7 | 52.1–55.6 | 72.3–76.4 | 41.4–44.9 |
| Compare records with == | 25.9–26.2 | 23.6–24.2 | 25.9–26.1 | 23.0–23.9 |
| Build an array by append | 2.2–2.4 | 2.4–2.8 | 3.9–4.2 | 3.9–4.1 |

Ratios use unrounded medians. On Node, the Result steps and the word count are at 1.7x the
JS time, and all the others at 1.0x to 1.1x. On Bun, the array append is at 0.9x, the
variant tree, the dedupe and the word count at 1.0x, record `==` at 1.1x, the string scan at
1.2x, the pipeline at 1.4x, the tail sum at 1.5x, the Result steps at 2.0x and the optional
match at 2.7x. The handwritten optional match varies most between runs on Bun: 82 to 117
microseconds.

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
- **Chain Result steps:** a call of a prelude helper with all its arguments skips `_curry`
  ([ADR 0258](adr/0258-a-saturated-helper-call-skips-curry.md)). Before that it took 5.0x and
  8.3x the JS time. The rest is mostly the final `switch`, which is a call with two closures.
- **Record pipeline:** the same change made the emitted code about 6% slower on Bun and 2%
  faster on Node, in a direct comparison of the old and the new output. The cause on Bun is
  not known.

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
