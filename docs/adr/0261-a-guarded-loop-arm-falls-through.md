# 0261 A guarded loop arm falls through

- **Status:** Accepted
- **Date:** 2026-12-23
- **Amends:** [ADR 0140](0140-scalar-tail-switch-recur.md) (a guard no longer needs the step protocol), [ADR 0255](0255-a-loop-scans-a-string-by-raw-characters.md) and [ADR 0260](0260-a-loop-scans-an-array-by-raw-elements.md) (a scan may have guards)
- **Refs:** [ADR 0202](0202-js-self-tail-calls-are-loops.md)

## Context

A guard in a loop's tail `switch` put the whole loop on the step protocol, which makes an
object, an argument array and closures for each iteration. It also kept the `Option` of a
scan. The usual shape is a scanner: `| Some(c) when isDigit(c) => recur(…) | _ => i`.

## Decision

A guard is an `if` inside its arm. The body of an arm always leaves it, by `return` or
`continue`, so a guard that fails falls through to the next arm:

```js
if ($loopMatch > 3) …
{ const x = $loopMatch; if (x > 3) { …; continue; } }
…next arm…
```

This applies to each tail `switch` whose patterns are flat (ADR 0140), not only to scans.
A pattern that needs the step protocol without a guard still needs it with one.

Scans of a string or an array may now have guards on `Some` arms. A `_` that takes both
`None` and an item needs care, because a guard must not see the absent value:

- **String:** the guard first tests that the raw value is a character.
- **Array:** the arms go inside the bounds test, and the body of `_` goes after it. An
  index out of bounds and a failed arm both reach it, so it prints once. This also covers
  a `_` that ADR 0260 left out. Inside a step the switch is an expression, so it keeps the
  `Option`.

The TypeScript backend narrows a raw element from the payload type of the `Option` that
inference recorded. Since ADR 0260 it narrowed from the `Option` itself, so the cast for a
deep pattern inside a step was `never`. The JavaScript was correct.

## Consequences

Microseconds for 5,000 items, on an Apple M5:

| Scan | Bun before | Bun after | Bun JS | Node before | Node after | Node JS |
|---|---:|---:|---:|---:|---:|---:|
| Count the letters of a string | 119 | 6.1 | 4.6 | 139 | 17.2 | 13.6 |
| Sum the numbers above 3 | 115 | 4.8 | 3.2 | 103 | 3.9 | 3.3 |
| Skip while a guard holds, else `_` | 81 | 4.8 | 2.4 | 71 | 2.8 | 2.8 |

- A self tail call with a guard is now a loop, so it does not grow the stack.
- `test/scan.spec.mochi` checks the values and the forms, and the strict TypeScript corpus
  has the same programs.

## Rejected

- Reading the element before the bounds test, with the test in each guard: 8x slower on
  Node, because each scan ends with a read out of bounds.
