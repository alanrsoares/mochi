# 0251 Runtime benchmarks compare with handwritten JS, on one workload list

- **Status:** Accepted
- **Date:** 2026-12-23
- **Refs:** follows [ADR 0142](0142-runtime-benchmark-comparisons.md) and [ADR 0250](0250-the-readme-chart-shows-current-output.md); [ADR 0159](0159-persistent-map-set.md)

## Context

Ten standalone scripts and the `loop` suite each compared one optimization with the
compiler before it. The optimizations have shipped. Two of the scripts failed, and
nothing noticed. Four others replaced committed results each time they ran.

The five workloads of the README chart were close to handwritten JavaScript, so they
hid the slow parts of the output: `==` on records, arrays and maps built in a loop,
string scans and `Result` chains. No CodSpeed case ran emitted JavaScript.

## Decision

- `scripts/lib/bench-js.ts` has one list of ten workloads, each with its Mochi source
  and handwritten JavaScript. The recorded comparison, `bun run bench js` and the
  CodSpeed Node job all read it.
- The list keeps workloads where Mochi is much slower. They show where work on codegen
  and the runtime pays off.
- The handwritten side is idiomatic, so it mutates its own arrays and maps. The ratio
  includes the price of immutable values.
- The chart has a log axis, because the ratios span two orders of magnitude.
- The ten scripts and the `loop` suite are deleted. Their reports and recorded data
  stay as history.

## Consequences

- A pull request that slows down emitted JavaScript shows in CodSpeed.
- A new optimization adds or uses a workload on the list, not a new script.
- The README shows ratios above 100x until those costs are fixed.

## Rejected

- Repair the old scripts: they answer whether a shipped change was worth it.
- Keep only the workloads close to 1x: the chart would mislead readers.
