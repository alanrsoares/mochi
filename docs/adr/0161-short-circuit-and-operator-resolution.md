# 0161 — `&&` / `||` short-circuit; operators resolve to the prelude

- **Status:** Accepted
- **Date:** 2026-12-08
- **Source:** WasmGC Stage 0 spike ([#216](https://github.com/alanrsoares/mochi/pull/216)); issues #217, #218
- **Amends:** [ADR 0115](0115-curry-fast-paths-and-exact-comparisons.md) (`and` / `or` stay calls; a rebound name stays a call), [ADR 0000](0000-operator-sections.md) (shadowing an operator's prelude name)

## Context

Every infix operator desugars to a call of a prelude function by name: `a + b` is
`add(a, b)`, `a && b` is `and(a, b)`. Two consequences were never decided, only
inherited from that desugaring.

1. **`&&` and `||` were eager.** `and` / `or` are ordinary curried functions, so
   both operands were evaluated. `let g = n => n == 0 || g(n - 1)` never stops, and
   a guard such as `i < len && arr[i] == x` read past the end. ADR 0115 kept them
   as calls because skipping the right side "would change what runs", and called
   that a language decision. This is that decision.
2. **A user binding captured the operator.** The desugared callee was an ordinary
   name, so `let add = (x: number) => (y: number) => x + y` made the `+` in its
   own body a call of itself (`const add = (x, y) => add(x, y)`), and inference
   saw a recursive, polymorphic binding. ADR 0000 noted it ("prefer prelude
   arithmetic in examples"); ADR 0115 made the TS backend leave the call alone.
   The same capture hit a parameter or `let … in` named `sub`, `eq`, `not`, ….

## Decision

1. **`&&` and `||` short-circuit.** `a && b` evaluates `b` only when `a` is true;
   `a || b` evaluates `b` only when `a` is false. Both backends lower the operator
   to JavaScript's own `&&` / `||`. They keep their existing precedence (one level,
   left to right). This changes program meaning: a right operand that diverges,
   throws, or has an effect no longer runs when the left decides.
   The named functions are unchanged: `and` / `or` remain eager curried prelude
   helpers, usable as values (`reduce(or, false)`, `and(true)(false)`). Operator
   sections `(a ||)` / `(|| b)` are lambdas over the operator, so they short-circuit
   in the same way.
2. **Operators resolve to the prelude, whatever the module binds.** The parser marks
   every call it desugars from an operator (binary, unary `!` / `-`, `!=`, sections)
   with `origin: Some("op")`, the provenance channel of ADR 0011 §5. For such a call:
   - inference looks the callee up in the prelude schemes, not in the scope, and the
     SCC pass does not count it as a reference to a same-named binding;
   - the IDE symbol walk does not link it to a user binding;
   - codegen names the prelude helper. When the module binds that name anywhere,
     the call uses a generated alias, `_op_<name>` (`_op_<name>_2`, ... if a
     source binding or a prelude helper already has that name; never a `$`
     suffix, which belongs to raw twins, and never a name the source reads, so
     a free host global in an open module keeps its meaning). The alias map is
     computed once per module, so every use agrees, and a source binding
     spelled like an alias is simply a source binding. The JS backend defines each alias as a closure
     that contains the helper and every runtime helper it reaches, so neither
     a user binding nor a runtime name the preamble leaves out (`_curry`, a
     `_keyOf` that calls `eq`) can change what it does. The TS backend imports
     the runtime helper under the alias (`import { mod as _op_mod }`). With
     `runtime: false` the helper is the caller's, and the alias reads it once at
     the top of the module. A top-level binding of the same name hides the
     caller's helper from the whole module, so no alias can reach it: when an
     operator calls that helper, the JS drivers reject the program with a type
     diagnostic at the binding (before this ADR, inference rejected the call
     against the binding's type). A binding the operators never use, or one
     below the top level, is accepted. With the TS backend's exact
     re-folds (`+`, `===`, `!`, ADR 0100 / 0115) the operator is emitted
     directly and no alias is needed.
   - the IDE links the operator token to the prelude definition, never to a
     user binding.
   A written `add(1, 2)` is not an operator call; it still resolves to the
   binding in scope, user or prelude.

Rejecting the shadowing with a diagnostic was considered and not chosen: `add`,
`sub`, `mod`, `eq`, `not`, `and`, `or`, `concat` are plausible local names, existing
code (and ADR 0115's tests) binds them, and a diagnostic would turn working
programs into errors for a problem the compiler can solve.

## Consequences

- Programs relying on both sides of `&&` / `||` running (a side effect in the right
  operand) change behavior. The self-hosted compiler regenerates itself under the
  new lowering (`check:north-star` fixpoint).
- Emitted JS for `&&` / `||` is `(a && b)` / `(a || b)`; the `and` / `or` runtime
  helpers are no longer pulled in by operator use alone.
- Rebinding an operator's name no longer changes what the operator means, and the
  rebound binding is inferred on its own terms (monomorphic here, not recursive).
- The formatter still prints a written `add(a, b)` as `a + b` (operator sugar,
  ADR 0065); that is unchanged and orthogonal to resolution.

## Alternatives rejected

- **A diagnostic on shadowing** — see above.
- **Rename the desugared callee to a name no source can write** (e.g. `+`) — would
  touch the formatter, hover, the prelude tables, and every AST golden test, for
  the same effect the provenance flag gives.
- **Lazy `and` / `or` as functions** — would need thunks for the second argument and
  a different signature for the first-class value.
