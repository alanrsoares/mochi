# Mochi output versus handwritten JavaScript

This comparison measures warmed execution of the JavaScript that Mochi generated at
revision `58ddb11f` (December 2026) and equivalent handwritten JavaScript on synthetic
workloads. Historical optimization speedups are a separate experiment; they do not
measure competitiveness with JS.

Run `bun scripts/bench-runtime-comparison.ts` to measure the output of the current
checkout. To reproduce the results on this page, check out `58ddb11f` first.
Compilation and input
construction happen before timing. Standalone JS fixtures and raw samples are
written to `.cache/bench/runtime-comparison/`. The recorded run includes generated
code, source fixtures, engine versions, compiler revision and all timing samples
in [runtime-comparison.json](benchmarks/runtime-comparison.json).

## Method

Five workloads, two implementations, two engines and four independent rounds
produce 80 fresh-process results. Alternating rounds reverse both implementation
order and engine order. Each process warms 20 batches and measures nine batches;
batch sizes are 32 operations for dedupe, four for sum and optional matches, and
16 for the pipeline. Timings are milliseconds per operation, including result
consumption. Input construction, compilation, process startup and output checks
are excluded. Every warmup result and each measured batch's last result is
checked outside timing. Edge checks cover first representative identity, empty
inputs, filter order, small sums, optional nullish/falsy values and a single getter
evaluation.

Each process reports the middle of nine samples. The table reports the median of
four process medians (the average of the middle two), giving each process equal
weight. The ranges below are the minimum and maximum process medians; they are
not confidence intervals. QA did not run concurrently with the recorded timings.

## Results

Measured December 23, 2026 (local time), Apple M5, macOS arm64, Bun 1.5.0 and Node
26.15.0, compiler revision `58ddb11f`. Milliseconds per operation:

| Workload | Bun Mochi | Bun JS | Node Mochi | Node JS |
|---|---:|---:|---:|---:|
| 4,000 unique IDs | 0.043 | 0.041 | 0.099 | 0.100 |
| 4,000 records / 64 IDs | 0.009 | 0.008 | 0.025 | 0.025 |
| Tail sum / 2 million iterations | 0.841 | 0.493 | 2.492 | 2.469 |
| Immediate optional match / 1 million reads | 2.224 | 1.033 | 1.020 | 0.969 |
| Record pipeline / 20,000 rows | 0.182 | 0.139 | 0.419 | 0.374 |

Process-median ranges, in milliseconds:

| Workload | Bun Mochi | Bun JS | Node Mochi | Node JS |
|---|---:|---:|---:|---:|
| Unique IDs | 0.040–0.045 | 0.040–0.041 | 0.098–0.101 | 0.097–0.101 |
| Repeated IDs | 0.009–0.010 | 0.008–0.008 | 0.025–0.026 | 0.024–0.025 |
| Tail sum | 0.730–1.070 | 0.483–0.497 | 2.467–2.520 | 2.458–2.522 |
| Optional match | 2.206–2.440 | 0.825–1.167 | 1.009–1.029 | 0.930–1.062 |
| Record pipeline | 0.170–0.184 | 0.136–0.159 | 0.412–0.428 | 0.372–0.377 |

On Node, only the pipeline differs clearly, at about 1.12x the JS time; the ranges
of the other four workloads overlap or almost touch. On Bun, the optional match takes
about 2.2x the JS time, the tail sum 1.7x, the pipeline 1.3x and the dedupes 1.1x or
less. Ratios use unrounded medians; smaller is better in this table. A second full run
gave the same picture, with one visible difference: the tail sum on Bun was 0.728 ms.

### Compared with October 2026

The run of October 3, 2026 used revision `bd42ab4`, Bun 1.4.2 and Node 22.22.3. The
handwritten JS is also faster now, so most of the difference does not come from
Mochi. To separate the two, the JavaScript that `bd42ab4` emitted ran again on the
engines of this page, next to the current output:

| Workload | Bun, October output | Bun, current output | Node, October output | Node, current output |
|---|---:|---:|---:|---:|
| Tail sum | 6.826 | 0.795 | 6.673 | 2.473 |
| Record pipeline | 0.203 | 0.177 | 0.431 | 0.417 |

The tail sum gains 8.6x on Bun and 2.7x on Node from native operators
([ADR 0171](adr/0171-native-operators-in-both-backends.md)) and later emitter changes.
The other three workloads differ by less than 5%.

The optional-read timings are not a remeasurement of the
[October investigation](optional-read-benchmark.md): batch
warming, edge probes and the shared host driver differ from that original
experiment. Preserve the two experiments' context rather than combining their
timings into a new before/after ratio. The old investigation scripts retain their
original fixed-order protocols. These new repeated rounds measure current Mochi
versus JS only; no confidence interval or universal speed ranking is implied.

## What is being compared

- **Unique IDs:** 4,000 records with distinct finite numeric IDs. Both retain the
  original records using a filter and Set membership. Mochi's general primitive
  projection runtime also retains its type dispatch and fallback machinery.
- **Repeated IDs:** the same count, cycling through 64 IDs. Both keep the first
  representative in source order. These two fixtures do not compare structural
  equality, NaN policy or arbitrary host effects against native Set semantics.
- **Tail sum:** sum integers from zero to two million minus one. Mochi uses a
  tail-switch loop; JS uses a direct `for` loop and native arithmetic. This tests
  remaining emitted loop/arithmetic overhead against an idiomatic implementation.
- **Optional match:** a shared host loop calls either the compiled Mochi read or
  a handwritten nullish branch one million times, cycling through 256 records.
  It isolates the immediate-read function, rather than Mochi collection indexing.
- **Record pipeline:** 20,000 records with 5,000 IDs. Filter inactive records,
  keep the first active row per ID, normalize missing amounts to zero, then sum.
  Both implementations use filter/filter/map/reduce stages and materialize
  intermediate arrays. JS uses a numeric-ID Set; Mochi uses its general dedupeBy
  runtime. An independent imperative oracle checks the final checksum.

The pipeline combines common collection operations, but remains synthetic. A
fused JS loop, IO, JSON decoding, compiler latency, cold execution, allocation
counts and other engines/hardware are outside this experiment. Input shapes are
reused after warming. These results support conclusions about these fixtures,
not whole-language or application throughput rankings.
