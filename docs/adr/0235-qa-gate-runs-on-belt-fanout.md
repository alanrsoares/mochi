# 0235 — The QA gate runs on `belt-fanout`

- **Status:** Accepted
- **Date:** 2026-12-22
- **Refs:** [ADR 0214](0214-bun-1-5-and-the-qa-gate.md), PR #287

## Context

`scripts/tui-runner.ts` and three helper modules ran the gate tasks at the same
time: about 960 lines to maintain here. `belt-fanout` does the same work, and
other repos already use it.

## Decision

1. `qa` and `qa:north-star` run `belt-fanout`. `fanout.json` lists the root
   scripts of each target. A workspace package still joins `qa` with its own
   `qa` script.
2. `qa:full` stays a sequence of its three phases. Each phase runs a test suite
   as wide as the core count, and two at once starve short property tests.
3. CI installs a pinned version.
4. The TUI runner and its helpers are deleted.

## Consequences

- `belt-fanout` is a binary outside `package.json`. A contributor installs it
  once; without it, the `pre-commit` and `pre-push` hooks fail.
- `belt-fanout` skips a root script that does not exist. A test in
  `test/scripts-lib.spec.ts` checks the names in `fanout.json`.
- `belt-fanout` 0.11.0 has a pass cache, but only for targets named `check` and
  `check:full`. The names `qa` and `qa:north-star` stay (ADR 0214), so every run
  runs every task.
