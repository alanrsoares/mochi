# Mochi output versus handwritten JavaScript

This comparison measures warmed execution of the JavaScript that Mochi generates and of
equivalent handwritten JavaScript, on eleven small workloads. It answers two questions: how
close the output is to handwritten code, and where work on codegen and the runtime pays off.

Run `bun scripts/bench-runtime-comparison.ts` to measure the current checkout. It takes
about a minute. The workloads are in `scripts/lib/bench-js.ts`. The recorded run includes
the source, the emitted code, engine versions, compiler revision and all timing samples in
[runtime-comparison.json](runtime-comparison.json).

## Method

Eleven workloads, two implementations, two engines and four independent rounds produce 176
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
26.15.0, compiler revision `a0e10b3f`. Microseconds per operation:

| Workload | Bun Mochi | Bun JS | Node Mochi | Node JS |
|---|---:|---:|---:|---:|
| Fold a variant tree | 80.9 | 78.7 | 61.2 | 63.1 |
| Dedupe records by ID | 32.5 | 32.4 | 82.4 | 80.9 |
| Sum in a tail loop | 79.4 | 48.5 | 240.3 | 238.2 |
| Match an optional field | 216.0 | 84.4 | 93.2 | 93.4 |
| Record pipeline | 179.7 | 135.2 | 405.2 | 368.9 |
| Chain Result steps | 596.9 | 329.4 | 435.2 | 271.7 |
| Scan a string | 11.3 | 9.6 | 21.6 | 20.5 |
| Scan an array | 8.4 | 5.3 | 6.2 | 6.2 |
| Count words in a Map | 56.0 | 53.0 | 74.6 | 44.3 |
| Compare records with == | 26.0 | 23.6 | 25.8 | 23.1 |
| Build an array by append | 2.3 | 2.5 | 3.8 | 4.0 |

Process-median ranges, in microseconds:

| Workload | Bun Mochi | Bun JS | Node Mochi | Node JS |
|---|---:|---:|---:|---:|
| Fold a variant tree | 79.9–84.9 | 77.4–79.6 | 60.6–61.7 | 62.7–64.0 |
| Dedupe records by ID | 32.2–35.7 | 31.9–33.6 | 80.9–86.7 | 80.1–83.8 |
| Sum in a tail loop | 70.6–88.2 | 47.0–49.4 | 232.0–251.0 | 231.2–255.5 |
| Match an optional field | 209.4–222.3 | 83.1–104.5 | 92.7–94.3 | 84.0–94.9 |
| Record pipeline | 175.0–194.2 | 134.5–136.5 | 394.3–409.1 | 358.3–377.9 |
| Chain Result steps | 465.8–609.1 | 322.5–332.5 | 428.2–444.8 | 266.9–282.2 |
| Scan a string | 10.9–11.9 | 8.4–12.2 | 21.2–22.0 | 18.2–21.3 |
| Scan an array | 8.3–8.6 | 4.9–5.9 | 6.1–6.4 | 6.1–6.2 |
| Count words in a Map | 53.1–57.7 | 51.9–55.8 | 72.9–77.2 | 42.8–45.6 |
| Compare records with == | 25.7–27.3 | 23.3–29.3 | 25.6–26.5 | 22.9–24.1 |
| Build an array by append | 2.3–2.4 | 2.4–2.6 | 3.7–4.1 | 3.7–4.9 |

Ratios use unrounded medians. On Node, the word count is at 1.7x the JS time, the Result
steps at 1.6x, and all the others at 1.0x to 1.1x. On Bun, the array append is at 0.9x, the
variant tree and the dedupe at 1.0x, the word count and record `==` at 1.1x, the string scan
at 1.2x, the pipeline at 1.3x, the array scan and the tail sum at 1.6x, the Result steps at
1.8x and the optional match at 2.6x. On Bun, two workloads vary most between runs: the
Result steps, 466 to 609 microseconds, and the handwritten optional match, 83 to 105.

## Where the time goes

Read the emitted code of each workload in the recorded JSON.

- **Build an array by append:** the loop owns its array, so the append is a `push`
  ([ADR 0253](../adr/0253-a-loop-grows-its-own-array-in-place.md)). Before that it copied the
  array on each iteration, and took 799x and 370x the JS time. An append to an array that
  other code may hold still copies it.
- **Count words in a Map:** the fold owns its map, so `Map.set` is a native write
  ([ADR 0254](../adr/0254-a-fold-writes-to-its-own-map-in-place.md)). Before that it copied the
  map for each word, and took 23x and 81x the JS time. A write to a map that other code may
  hold still copies it below 512 entries. A larger map is a persistent trie
  ([ADR 0159](../adr/0159-persistent-map-set.md)).
- **Compare records with ==:** `==` on two values of one closed record type compares the
  fields ([ADR 0252](../adr/0252-typed-equality-compares-record-fields.md)). Before that it
  called the structural `eq`, which walks the keys at run time, and took 21x and 26x the JS
  time.
- **Match an optional field:** in the recorded run, the match is a call of a closure. A match
  at the end of a function is now statements
  ([ADR 0285](../adr/0285-a-tail-match-prints-as-statements.md)). In a direct comparison of the
  old and the new output, the time on Bun fell from 218 to 90.5, and on Node from 84.0 to 81.6.
- **Scan a string:** a loop that switches on `Str.codeAt` matches the raw character code
  ([ADR 0255](../adr/0255-a-loop-scans-a-string-by-raw-characters.md)). Before that it made an
  `Option` and a step object for each character, and took 20x and 9.2x the JS time.
- **Scan an array:** a loop that switches on `Array.get` tests the bounds and reads the raw
  element ([ADR 0260](../adr/0260-a-loop-scans-an-array-by-raw-elements.md)). Before that it made
  an `Option` for each element, and took about 9x and 8x the JS time.
- **Chain Result steps:** a call of a prelude helper with all its arguments skips `_curry`
  ([ADR 0258](../adr/0258-a-saturated-helper-call-skips-curry.md)). Before that it took 5.0x and
  8.3x the JS time. The final `switch` prints as a `switch`, not as a call with two closures
  ([ADR 0259](../adr/0259-a-tail-match-on-result-or-option-is-a-switch.md)).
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
- **Match with a guard** and **Match nested patterns:** the arms are tested in order
  ([ADR 0285](../adr/0285-a-tail-match-prints-as-statements.md)). They are newer than the
  recorded run, so the tables do not have them.
- **Record pipeline:** filter, dedupe, normalize a missing amount and sum. Both sides use
  the same stages and make the intermediate arrays.
- **Chain Result steps:** two steps that can fail, then a map. The handwritten code returns
  tagged objects and checks them.
- **Scan a string**, **Scan an array**, **Count words in a Map** and **Build an array by append:** the
  handwritten code is idiomatic, so it mutates its own counter, `Map` and array. The Mochi
  values are immutable: the compiler writes in place only where no other code can see it.

The workloads are synthetic. IO, compiler latency, cold execution, allocation counts and
other engines or hardware are outside this experiment. An engine can also remove work from
a small handwritten function that it would keep in a larger program. The results support
conclusions about these workloads, not about whole programs.

## Earlier runs

The set of workloads changed on December 23, 2026
([ADR 0251](../adr/0251-benchmarks-compare-with-handwritten-js.md)). The previous page and its
raw data are in the repository history at `a1bbcca7`. They showed that native operators
(ADR 0171) and later emitter changes made the tail sum 8.6x faster on Bun and 2.7x faster on
Node than the output of October 2026.
