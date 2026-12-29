# 0338 A failed assertion shows its place

- **Status:** Accepted
- **Date:** 2026-12-29
- **Extends:** [ADR 0086](0086-bun-test-bindings.md)
- **Refs:** #480

## Context

A failed `assertEq` in a `.spec.mochi` file printed the source of `runtime.ts` in
`@mochi-lang/test`, not the line of the spec. Two facts stop the usual repairs:

- Bun 1.5.0 ignores an inline source map from a loader plugin, so a frame in the spec has the
  position of the emitted JavaScript.
- JavaScriptCore drops the frame of a call in tail position. In `() => assertEq(1, 2)` the
  stack has no frame of the spec at all.

## Decision

- The compile option `sites` names functions of one module that must know where a program
  names them. A graph prints each such name as `$placed(f, path, offset)`. A local with the
  same name does not count.
- The Bun loader sets it for `assertEq`, `ok` and `throws` of `@mochi-lang/test`, also through
  `import * as`. The compiler imports `$placed` from the module that the option names.
- `$placed` is a file of `@mochi-lang/bun`, so it always fits the loader. In `@mochi-lang/test`,
  a new loader with an old test package would stop every spec.
- `$placed` calls the assertion. On a failure it finds the line and the column from the offset,
  and gives the error one frame, that place. Bun then prints the lines of the spec. If the
  source file is not there, for example in a bundle on another computer, the error stays as it is.
- It throws the error through a generator. A `throw` in the runtime adds a frame of the
  runtime below the report.

## Consequences

- A name can be called, piped, or applied to one argument first. Each form shows its place.
- An assertion in a helper function shows the line in the helper, not the call of the helper.
- When the assertion is not the last expression of the function, Bun also prints
  `thrown from:` with a position in the emitted JavaScript.
- Each use of an assertion is a new function, so `ok == ok` is `false`.
- A failed `check` still shows the counterexample and the frames of `fast-check`.
- The CLI and the Vite plugin do not set the option, so their output does not change.
