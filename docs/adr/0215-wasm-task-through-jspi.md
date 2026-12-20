# 0215 — Wasm: a `Task` is a closure that suspends through JSPI

- **Status:** Accepted
- **Date:** 2026-12-21
- **Refs:** [ADR 0005](0005-prelude-task.md),
  [ADR 0006](0006-task-result-async.md),
  [ADR 0074](0074-task-fan-out.md),
  [ADR 0155](0155-task-cooperative-cancellation.md),
  [ADR 0162](0162-wasmgc-stage-1-design.md),
  [ADR 0206](0206-wasm-externs-convert-at-the-boundary.md),
  [ADR 0212](0212-wasm-lazy-list-as-a-variant-of-thunks.md), issue #214

## Context

On JS a `Task<A, E>` is a thunk `(signal) => Promise<Result<A, E>>`. A wasm
function cannot return a promise and continue when it settles, unless the
whole program is rewritten in continuation-passing style. JSPI
(`WebAssembly.Suspending`, `WebAssembly.promising`) lets a wasm stack
suspend on a JS promise and resume when the promise settles. Bun 1.5.0 and
Node 26 have JSPI without a flag. A probe on both suspended a wasm call on an
async import and resumed it with the value.

## Decision

1. **A `Task<a, e>` is a closure `string -> Result<a, e>`.** It takes the JS
   `AbortSignal` and gives the settled `Result`. A `Promise` and an
   `AbortSignal` are a `string` (an `externref`). `aliasTys` makes these
   changes before mono, as it makes a `List` a variant (ADR 0212).
2. **The combinators are Mochi helpers.** `Task.x` resolves to
   `__wasm_Task_x` in `arrays.mochi`. `of`, `fail`, `map`, `mapErr`,
   `andThen`, `recover`, `fromResult` and `match` are plain closures.
   `let! p = v in b` lowers to `Task.andThen(p => b, v)`.
3. **The host suspends.** `delay`, `all`, `race` and an extern's thunk await
   a JS thunk through `taskAwait`, a `WebAssembly.Suspending` import. `all`
   and `race` run the JS backend's `_Task_all` and `_Task_race` over the
   children, so fail-fast, input order and the abort of the other children
   are the JS backend's code.
4. **A wasm task becomes a JS thunk through one intrinsic.** `__wasm_jsTask`
   passes the closure's code, a `funcref`, and the closure to the host's
   `task`. The host wraps the code with `WebAssembly.promising`. A value
   that reaches JS as a `funcref` is a callable function, so no export is
   needed, and a top-level `Task.run` works while the module starts.
5. **A result crosses as its JS value.** The thunk converts its `Result` to
   the JS value, and an await converts it back, with the converters that
   exports and externs use (ADR 0206). A `Result` that does not convert is a
   diagnostic.
6. **An extern that returns a `Task` imports a thunk.** A call with all its
   arguments lowers to `Task.fromJs(raw(args))`, where `raw` is the import
   and returns the host's thunk. Any other reference to such an extern is a
   diagnostic.

## Consequences

- `examples/async` agrees with the JS backend in the oracle. The oracle
  awaits a value that is a promise, and loads a graph's own extern modules.
- Between two host promises, the steps of a task run at once on one wasm
  stack. On JS each step waits for a microtask. So the order of host effects
  can differ: across concurrent tasks, and against the synchronous code
  around a `run`. On wasm a step can run a host effect before `run` returns;
  on JS the code after `run` runs first.
- A result goes through JS and back at each `run`, `all`, `race` and extern
  await. A result that crosses there and holds a closure, a `Set` or a `Map`
  is a diagnostic. A result between two steps of one task does not cross.
- A unit in a result that crosses to JS converts as `false`, where the JS
  backend has `undefined`. A type variable that nothing fixes defaults to
  unit (ADR 0188), so a diagnostic would reject `Task.of(1) |> Task.run`.
- A host without JSPI can load the module, but a task that waits on the host
  throws when it runs.
- The CPS alternative stays open for a host without JSPI. It would change
  every function that a task's closure calls.
