# 0250 The README chart shows current output against handwritten JS

- **Status:** Accepted
- **Date:** 2026-12-23
- **Refs:** supersedes the README card of [ADR 0142](0142-runtime-benchmark-comparisons.md)

## Context

ADR 0142 kept a card in the README with gains over earlier Mochi implementations.
Its numbers cannot be refreshed, because the baselines are old compilers. It showed
"186×" for an algorithm fix from October, above a table that answers what a reader
asks: how fast is the output now?

## Decision

The README chart shows the time of current Mochi output relative to handwritten
JavaScript, with a line at 1×. `scripts/gen-benchmark-widget.ts` reads
`docs/benchmarks/runtime-comparison.json`, the same raw runs as the report and the
README table. `runtime-snapshots.json` is deleted.

The rest of ADR 0142 stays: the method, the raw samples, and unfavorable results
published next to favorable ones.

## Consequences

- A new recorded run updates the chart, and a test rejects a stale chart.
- The chart shows where Mochi is slower, for example 2.2× for optional matches on Bun.
- The gains of single optimizations stay in their own reports, which the README links.

## Rejected

- Measure the old card again: the result still compares Mochi with itself.
- Only the table: the overhead on Bun is harder to see in milliseconds.
