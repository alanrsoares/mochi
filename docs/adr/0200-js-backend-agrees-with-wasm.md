# 0200 — The JS backend agrees with wasm

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0056](0056-language-loops.md),
  [ADR 0065](0065-canonical-flat-calls.md),
  [ADR 0149](0149-saturated-direct-calls.md),
  [ADR 0176](0176-wasm-set-option-and-array-get.md),
  [ADR 0178](0178-wasm-top-level-values-are-globals.md),
  [ADR 0180](0180-wasm-exports-convert-js-values.md),
  [ADR 0192](0192-wasm-differential-oracle.md),
  [semantics](../semantics.md)

## Context

The differential oracle (ADR 0192) compares the JS backend with wasm. A
review of the wasm work (#214, Stage 2) found programs where the two
disagree because the JS backend is wrong, or because the rule is not
written down. The oracle is only a reference when JS follows
`docs/semantics.md`.

- **Over-application.** A function with one JS parameter whose result is a
  function, such as `x => let z = x in y => z + y`, was a plain arrow. A
  call with two arguments dropped the second one and returned a function.
  This also happened through a parameter (`f(1, 2)`), and for a nullary
  function: `() => x => e` collapsed into `(x) => e`, so `mk()(2)` gave
  `NaN`.
- **Loop inits.** `loop (n = n + 1)` became `let n = (n + 1);`, which
  throws in the TDZ. `loop (a = 1, b = a)` read the new `a`, not the outer
  one.
- **As-patterns.** `(a, b) as t` in a catch-all arm bound `t` to
  `undefined`. `Some((a, b) as t)` bound `t` to the payload's `t` key.
- **Fractional index.** `Array.get(1.5, xs)` was `Some(undefined)` on JS and
  `Some(xs[1])` on wasm. `Str.codeAt` truncated the index.
- **A value that calls a later function.** `let a = f(1)` before
  `let f = …` throws on JS. Wasm ran it.
- **NaN identity, tail calls, export key order, optional unit fields.**
  These differ between the backends, and no rule said which is right.

## Decision

1. **Over-application applies the result.** A call to a top-level function
   with more arguments than its JS arity calls it with its own arguments,
   then applies the result to each argument left, one at a time:
   `k(1)(2)`. A nullary function takes one argument, the unit. A lambda
   with one JS parameter (or none) whose inferred type returns a function
   is wrapped in `_curry(1, …)`, so a call through an unknown callee works
   too. The `fnResult` hook reads this from the types. (At first only the JS
   backend set it. The TypeScript backend does too since 2026-12-28, because an
   imported function is an unknown callee there.) A nullary lambda is a call
   level of its own: codegen does not merge `() => x => e` into one arrow.
2. **Loop inits read the outer scope.** When an init names a loop
   parameter, the loop becomes an arrow whose parameters are the loop
   state, called with the inits: `return ((n) => { while (true) … })(n + 1);`.
3. **An alias binds the whole value.** A whole-value alias `p as t` binds
   `t` first and destructures it in a default: `(t, [a, b] = t) => …` or
   `const t = v, [a, b] = t;`. Inside a constructor or record pattern, the
   key is read twice: `{ value: [a, b], value: t }`. A tuple with such an
   element becomes an object pattern on its indexes:
   `{ 0: [a, b], 0: t, 1: c }`.
4. **A fractional index reads nothing.** `Array.get`, `Str.get` and
   `Str.codeAt` give `None` when the index is not an integer, on both
   backends.
5. **Wasm rejects a value that reaches a later function.** `earlyReads`
   also reports a top-level function that the value reaches and that comes
   later in the program. An instance `f#k` and a lifted `f#lamN` take the
   place of `f`. This is conservative: a reference in a lambda that the
   value does not call is also rejected, as for later values.
6. **NaN identity is not specified.** `==` first tests identity, so
   `x == f(x)` for an `x` that holds `NaN` depends on whether `f` copies.
   `docs/semantics.md` says this is not specified. Wasm copies in
   `Array.sort` of fewer than two elements and in `[...xs]`, as JS does,
   because it is cheap.
7. **Tail calls are stack-safe only on wasm.** `loop`/`recur` is
   stack-safe on every backend.
8. **An export's record has its keys in label order.** Deep equality does
   not see key order.
9. **An optional unit field is a known JS difference.** JS stores `()` as
   `undefined`, so the field reads as `None`. It is rare, so it stays.

## Consequences

- Oracle cases cover over-application, loop inits, as-patterns, the
  fractional index, and the copies. `test/examples.spec.ts` has the first
  three. `test/wasm-emit.spec.ts` checks the later-function diagnostic,
  also through a function and a generic function.
- A call to a known top-level function splits on the JS and the TypeScript
  backend.
- An alias over a destructure inside an array pattern with a rest binds the
  alias only. An object pattern cannot hold an array rest.
- A program whose value holds a lambda that names a later function, and
  never calls it while it loads, now fails on wasm. It runs on JS.
