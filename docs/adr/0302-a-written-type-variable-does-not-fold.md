# 0302 A written type variable does not fold into a record alias

- **Status:** Accepted
- **Date:** 2026-12-25
- **Refines:** [ADR 0106](0106-pin-record-alias-vars.md)
- **Refs:** [ADR 0035](0035-empty-collection-seed-typing.md), [ADR 0301](0301-a-parameter-pattern-can-have-a-type.md)

## Context

[ADR 0106](0106-pin-record-alias-vars.md) prints a type variable as a concrete type when exactly one
record alias explains it. This keeps names such as `LocTok` in the TypeScript output for a function
that does not read each field.

The rule also changed a type that the author wrote:

```mochi
type P = { p: number, n: number }
export let first = (at: { p: a, n: b }) => at.p
```

`first` came out as `(at: P) => number`. A call with a string is good Mochi, and `tsc` refused it.

## Decision

- If a binding writes a type variable, in its own type or in the type of a parameter, no variable of
  that binding becomes a concrete type. It keeps its letters: `<A, B>(at: { p: A; n: B }) => A`.
- An extern is a binding with a written type, so the rule includes it.
- An inferred variable still follows ADR 0106.
- A local `let` with a written type keeps that type in the output, also when it has letters of the
  function around it. Before, only a concrete type was printed, and
  `let at: { x: a, q?: string } = o in at.q` lost the field `q`.

## Consequences

- An inferred function can still be narrower in TypeScript than in Mochi. With `P` in scope,
  `x => { p: x, n: x }` takes a `number`. A written type, `(x: a) => …`, prevents that.
- No program in the repository gets other output.

## Alternatives rejected

- **No pins at all.** The self-hosted compiler got about 1,200 more lines of TypeScript and 4 errors
  from `tsc --strict`.
- **A pin only when each call agrees with it.** A module does not know the calls in the modules that
  import it.
