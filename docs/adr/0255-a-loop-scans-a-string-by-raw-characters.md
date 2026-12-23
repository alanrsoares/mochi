# 0255 A loop scans a string by raw characters

- **Status:** Accepted
- **Date:** 2026-12-23
- **Amends:** [ADR 0140](0140-scalar-tail-switch-recur.md) (a constructor payload may be a literal)
- **Amended by:** [ADR 0260](0260-a-loop-scans-an-array-by-raw-elements.md) (`Array.get`, by a bounds test)
- **Amended by:** [ADR 0261](0261-a-guarded-loop-arm-falls-through.md) (a scan may have guards)
- **Refs:** [ADR 0202](0202-js-self-tail-calls-are-loops.md), [ADR 0251](0251-benchmarks-compare-with-handwritten-js.md)

## Context

A loop over the characters of a string switches on `Str.codeAt(i, s)` and matches
`None`, some literal codes and the rest. It was 20x slower than handwritten
JavaScript on Bun and 9.2x slower on Node, for two reasons:

- the pattern `Some(32)` put the loop on the step protocol, which makes an object
  and an argument array for each iteration;
- `Str.codeAt` makes an `Option` for each character.

## Decision

A number, string or bool literal in a constructor payload no longer needs the step
protocol. The switch becomes `if` statements, as with a name or `_`.

In a loop tail with a `recur`, a `switch` on `Str.codeAt(i, s)` or `Str.get(i, s)`
matches the raw value. A character code is never negative and a character is never
empty, so `-1` and `""` stand for `None`:

```js
const $loopMatch = (Number.isInteger(i) && i >= 0 && i < s.length ? s.charCodeAt(i) : -1);
if ($loopMatch === -1) { return n; }
if ($loopMatch === 32) { … }
```

This applies when:

- the index and the string are names, because the output reads each one more than
  once and a field of a host object can be a getter;
- no arm has a guard;
- each arm is `None`, `_`, `Some(x)`, `Some(_)` or `Some` of a literal that is not
  negative or empty. An arm that names the whole `Option` needs the `Option`.

`rewriteLoops` in `loops.mochi` puts the arm for `None` first and rewrites the
`switch` to one on the raw value. The rest of codegen sees an ordinary match, so the
reference count drops `_Str_codeAt` when nothing else uses it. A self tail call is a
loop here too. Both backends do this. The wasm backend does not change.

## Consequences

- The scan takes about the same time as handwritten JavaScript on both engines.
- A self tail call with a literal payload pattern is now a loop, so it does not grow
  the stack. `skipLineCommentTo` in the lexer is one.
- These switches keep the `Option`: a guard, as in `Some(c) when isDigit(c)`, and an
  index such as `i + 1`. Bind the index with `let` first.
- When the module binds `Number`, the test reads `globalThis.Number`
  ([ADR 0256](0256-emitted-code-does-not-read-a-name-the-module-hides.md)).
- `test/scan.spec.mochi` checks the values and the forms that must not change.

## Rejected

- `undefined` for `None`: about 2x slower than `-1` on Bun, because the variable then
  holds two kinds of value.
- `Array.get` in the same way: an element can be any value, so no value can stand for
  `None`.
- The same rewrite outside loops: the output is longer, and one read is cheap.
