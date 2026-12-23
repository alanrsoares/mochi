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
26.15.0, compiler revision `effe3220`. Microseconds per operation:

| Workload | Bun Mochi | Bun JS | Node Mochi | Node JS |
|---|---:|---:|---:|---:|
| Fold a variant tree | 81.6 | 78.6 | 61.7 | 63.1 |
| Dedupe records by ID | 32.8 | 32.5 | 83.2 | 82.8 |
| Sum in a tail loop | 82.0 | 47.9 | 236.0 | 237.3 |
| Match an optional field | 217.0 | 87.8 | 93.5 | 93.5 |
| Record pipeline | 190.1 | 136.0 | 405.6 | 373.7 |
| Chain Result steps | 541.9 | 327.1 | 435.3 | 273.0 |
| Scan a string | 11.0 | 9.7 | 21.2 | 21.3 |
| Count words in a Map | 54.7 | 53.1 | 73.3 | 42.8 |
| Compare records with == | 26.0 | 23.4 | 25.8 | 23.0 |
| Build an array by append | 2.3 | 2.5 | 3.9 | 3.9 |

Process-median ranges, in microseconds:

| Workload | Bun Mochi | Bun JS | Node Mochi | Node JS |
|---|---:|---:|---:|---:|
| Fold a variant tree | 80.0–82.0 | 77.5–79.4 | 61.2–62.4 | 63.0–63.2 |
| Dedupe records by ID | 32.1–33.1 | 32.3–32.6 | 82.6–85.7 | 81.4–83.9 |
| Sum in a tail loop | 71.8–90.3 | 46.7–47.9 | 233.7–240.1 | 234.6–240.8 |
| Match an optional field | 212.5–233.4 | 82.1–114.0 | 84.5–95.3 | 84.0–94.5 |
| Record pipeline | 183.7–200.7 | 134.2–137.5 | 399.0–419.6 | 367.5–374.3 |
| Chain Result steps | 470.0–612.0 | 321.3–333.2 | 433.3–438.1 | 269.6–274.9 |
| Scan a string | 11.0–11.7 | 8.6–10.8 | 20.6–21.5 | 19.9–23.3 |
| Count words in a Map | 53.8–55.4 | 52.5–53.5 | 71.1–76.2 | 42.5–43.1 |
| Compare records with == | 25.9–26.0 | 23.4–23.6 | 25.7–25.9 | 22.9–23.0 |
| Build an array by append | 2.3–2.4 | 2.3–2.5 | 3.9–3.9 | 3.8–4.1 |

Ratios use unrounded medians. On Node, the word count is at 1.7x the JS time, the Result
steps at 1.6x, and all the others at 1.0x to 1.1x. On Bun, the array append is at 0.9x, the
variant tree, the dedupe and the word count at 1.0x, the string scan and record `==` at 1.1x,
the pipeline at 1.4x, the Result steps and the tail sum at 1.7x and the optional match at
2.5x. The handwritten optional match varies most between runs on Bun: 82 to 114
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
  8.3x the JS time. The final `switch` prints as a `switch`, not as a call with two closures
  ([ADR 0259](adr/0259-a-tail-match-on-result-or-option-is-a-switch.md)).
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
