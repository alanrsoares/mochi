# 0170 — Wasm generic variants, one layout per instance

- **Status:** Accepted; the cap of 256 instances raised to 1024, and a variant that holds itself at other arguments rejected at once, by [ADR 0188](0188-wasm-unfixed-type-variables-default-to-unit.md)
- **Date:** 2026-12-16
- **Amends:** [ADR 0168](0168-wasm-closures-and-monomorphization.md) (item 1)
- **Refs:** [0166](0166-wasm-variants-and-switch-slice.md), [0169](0169-wasm-arrays.md), [semantics](../semantics.md#variants-and-switch), umbrella [#214](https://github.com/alanrsoares/mochi/issues/214)

## Context

ADR 0168 left generic variant types as a diagnostic. Errors are values in
Mochi, so almost every real function returns an `Option` or a `Result`, and
the wasm backend rejected all of them. `mono.mochi` already compiles a generic
function once per type instance, so each span table that the emitter reads
has concrete types only.

## Decision

1. **One variant per instance.** A generic variant, the module's own or the
   builtin `Option` and `Result` (`builtinDeclsFor`), gets one base struct and
   one final subtype per constructor for each instance that the program's
   types mention, such as `Option<number>`. The instance's key is the variant's
   name with its arguments' keys, `Option<number>` or `Box<{x:number}>`, and
   it names the base struct like a plain variant's name.
2. **Instances by fixpoint.** `collectTypes` finds the instances in every
   span type, then in their constructors' payload types, until a round finds
   none. A payload type is the constructor's scheme with the variant's
   parameters bound to the instance's arguments (`matchTy` and `applyTy` from
   `mono.mochi`). A variant whose payload nests its own parameter deeper, such
   as `N(T<[a]>)`, has no last instance, so more than 256 instances is one
   diagnostic, and the instances are dropped. A payload such as
   `N(T<a -> a>)` doubles its type at each instance, so a payload type of
   more than 4096 nodes is the same diagnostic, checked before its key is
   made. Past either limit, function bodies are not emitted, so the
   diagnostic is the only one. A builtin variant's payload types come from
   the builtin schemes, since a user constructor may shadow `Some` or `None`.
3. **Constructors by value type.** An instance's constructors are keyed
   `Some@Option<number>`. A construction finds its instance from the type at
   its span. A pattern finds it from the scrutinee's value type. The instance
   key wins over a bare constructor name, and a bare name is used only when
   it belongs to that value type. A type that
   leaves a variable open, such as a bare `None` that no use fixes, has no
   instance and stays a diagnostic.
4. **Option helpers.** `Array.head` and `Array.find` join the Mochi array
   helpers (ADR 0169). `Array.get` does not: on a fractional index the JS
   backend returns `Some(undefined)`, which wasm cannot copy.

## Consequences

- `Option` and `Result` cost nothing until a program uses them, and then one
  struct per constructor per instance.
- Two instances never share a struct type, so no value is boxed or cast
  between them.
- `Option.map` and the other `Option` and `Result` namespace functions are
  still diagnostics. They need helpers like `arrays.mochi` under their own
  names.

## Alternatives rejected

- **One layout per generic variant, with boxed payloads.** It needs a boxed
  number and a cast on every payload read, which monomorphization exists to
  avoid (ADR 0168).
- **Rewrite generic variants as plain ones in `mono.mochi`.** It would need a
  new declaration per instance and new constructor names in the AST, and the
  span tables would still name the generic type.
