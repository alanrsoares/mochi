# 0166 — Wasm variants and `switch` slice

- **Status:** Accepted
- **Date:** 2026-12-16
- **Amends:** [ADR 0162](0162-wasmgc-stage-1-design.md) (items 1 and 5, for this slice), [ADR 0165](0165-wasm-general-purpose-on-bun-sliced-growth.md) (item 4: decision trees)
- **Refs:** [0163](0163-minimum-wasm-emit-slice.md), [semantics](../semantics.md#variants-and-switch), umbrella [#214](https://github.com/alanrsoares/mochi/issues/214)

## Context

ADR 0165 puts variants and `switch` first in the slice order, and says decision
trees come with variants. This is the first slice with GC types. The emitter
still writes bytes directly, with no binaryen (ADR 0165 item 5).

## Decision

1. **Scope.** A module's own non-generic variants, whose payload fields are
   `number`, `bool` or another of the module's variants, recursive ones
   included. Saturated constructors, nullary constructors as values, and
   `switch` with constructor, `_`, variable, `as`, number literal, `true` and
   `false` patterns, or-patterns without variables, and guards. A function
   whose parameters or result use these variants compiles. An `export`ed one
   is a diagnostic, because a host boundary takes only `externref`, `i32` and
   `f64` (ADR 0162 item 7).
2. **Layout.** Each variant has a base struct, `(sub (struct (field i32)))`,
   that holds the tag. Each constructor is a final subtype of it that adds the
   payload, all fields immutable. The tag is the constructor's index in its
   declaration. Every struct type is in one rec group (ADR 0162 item 3). A
   variant value is a non-null `(ref $base)`.
3. **No descriptor index yet.** ADR 0162 item 5 adds a descriptor index for
   `show`, `eq`, `compare` and hashing. None of these is in the slice, so
   structural `==` and ordering on variants are diagnostics. The field comes
   with the first slice that needs it.
4. **`switch` is a backtracking automaton, not a decision tree.** The
   scrutinee goes to a local. The arms are nested blocks, so arm k starts where
   block k ends. A `br_table` on the tag enters the first arm whose head can
   match that constructor. Each arm tests its pattern in order (tag first,
   then `ref.cast` into the payload). A failed test or guard branches to the
   next arm. This is OCaml's scheme. It is linear in the number of arms and
   never copies an arm's code, while a decision tree can copy arm code
   exponentially. A decision tree can come later if a measured workload needs
   it.
5. **Still no Core IR.** Patterns compile from the typed surface AST. Core
   (ADR 0162 item 1) comes with closures, where closure conversion needs it.

## Consequences

- `docs/semantics.md` exists, with numbers, evaluation order, and variants
  and `switch`. The differential tests in `test/wasm-emit.spec.ts` and
  `test/wasm-workerd.spec.ts` back it on Bun and workerd.
- A nested pattern re-reads its path from the scrutinee local and casts at
  each step. This is correct but repeats work for deep patterns.
- Generic variants (`Option`, `Result` and user ones) wait for boxing at
  polymorphic reps (ADR 0162 item 2).

## Alternatives rejected

- **A Maranget decision tree now.** It tests each sub-value at most once, but
  it needs Core-style occurrences and can copy arm code. The backtracking
  automaton needs neither.
- **`ref.test` per constructor instead of a tag.** A test per arm is linear in
  the constructors. A tag gives one `br_table` dispatch.
