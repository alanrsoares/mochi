# 0214 — Bun 1.5: the gate is `qa`, and `bun check` type-checks

- **Status:** Accepted
- **Date:** 2026-12-21
- **Refs:** PR #258

## Context

Bun 1.5 adds the built-in commands `bun check` (a type checker that ports
typescript-go), `bun lint`, `bun fmt` and `bun compile`. Each one defers to a
`package.json` script with the same name. Our gate was the script `check`, so
`bun check` ran the whole gate and not the type checker. A workspace package
whose `check` script called `bun check` would call itself.

On this repo `bun check` reports the same errors as `tsc --noEmit` and runs in
0.2 s, not 0.8 s.

## Decision

1. The gate scripts are `qa`, `qa:full` and `qa:north-star`. A workspace
   package joins the `qa` gate with its own `qa` script.
2. `typecheck` and the workspace `qa` scripts run `bun check`, not
   `tsc --noEmit`.
3. The repo needs Bun 1.5.0 or later. CodSpeed pins Bun 1.5.0. The
   `typescript` catalog is `^7.1.2`, the version `bun check` follows.
4. `typescript` stays a dependency. `bootstrap:self-tsc` and the conformance
   oracle count `tsc --strict` errors, and the north-star is stated against
   `tsc`.

## Consequences

- `bun check` and `tsc` must stay on the same TypeScript minor. Bump the
  catalog when Bun moves `bun check` to a new minor.
- `bun lint` and `bun fmt` run our `lint` script and Biome. We keep Biome
  because the `.grit` plugins have no `bun lint` equivalent.
- The CodSpeed instruction counts make one step change at the pin bump.
