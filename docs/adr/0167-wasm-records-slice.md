# 0167 — Wasm records slice

- **Status:** Accepted
- **Date:** 2026-12-16
- **Amends:** [ADR 0162](0162-wasmgc-stage-1-design.md) (items 2 and 4 and the Stage 2 deferral, for closed records)
- **Refs:** [0165](0165-wasm-general-purpose-on-bun-sliced-growth.md), [0166](0166-wasm-variants-and-switch-slice.md), [semantics](../semantics.md#records), umbrella [#214](https://github.com/alanrsoares/mochi/issues/214)

## Context

Records come second in ADR 0165's slice order. Mochi records are structural
and row-polymorphic. A record type has no declaration that the emitter can
read, as a variant has: `type P = { … }` is an alias that inference expands,
and a literal's type is whatever its fields infer to.

Up to the variants slice, the emitter saw only the top-level schemes. A local
record that never reaches a signature, such as
`let p = { a: 1 } in p.a`, has no type there.

## Decision

1. **Scope.** Closed records whose fields are `number`, `bool`, a variant of
   the module, or another such record. Literals, punning, spread
   (`{ ...r, a: e }`), field access, and record patterns in `switch`. Open
   rows (a generic `r => r.x`), optional fields and `?.` are diagnostics until
   the open-rows slice. Structural `==` on records and records in the
   signature of an `export` are diagnostics, as for variants (ADR 0166).
2. **Shapes come from inference.** `compileWasm` passes the inferred type of
   every node (`inferProgramTypes`'s span table, the one the TS backend
   annotates from) to the emitter. Every closed record that any of those
   types mentions, at any depth, gets a struct type before code generation
   starts.
3. **One unboxed struct type per record type.** A record's key is its fields
   sorted by label, each with its type's key, so every spelling of one type
   shares one struct. The struct is final, with immutable fields in sorted
   label order, each at its own value type (`f64`, `i32` or a typed
   reference), not `anyref` (ADR 0162 item 2). Field access is one
   `struct.get` at a constant index, with no label ids (item 4). This is the
   unboxed per-shape layout that ADR 0162 deferred to Stage 2, for closed
   records. It is in the same rec group as the variants, after them, so records
   and variants can refer to each other in any order. Mochi rows have no
   width subtyping, so the struct needs no supertype.
4. **Source order, then sorted order.** Fields evaluate in source order. When
   that is not the sorted order, or the literal has a spread, the values go to
   fresh locals and the struct takes them in sorted order. A literal already
   in sorted order is built directly.
5. **Constructor payloads come from the constructor's scheme**, not from its
   declared type expressions. Inference has already expanded `int`, `float`
   (ADR 0085) and record aliases there.

## Consequences

- `bench/wasm/records.mochi` adds span records to the AST kernel. On Bun,
  wasm is 1.7x to 2.7x faster than the TS backend
  ([`wasm-ast-benchmark.md`](../benchmarks/wasm-ast-benchmark.md)). ADR 0162's Stage 0
  spike measured record allocation 2.2x to 5.6x slower than JS, with boxed
  `anyref` fields. Its consequence "records are slower than JS until unboxed
  layouts land" no longer holds for closed records. Open rows and optional
  fields still need ADR 0162 item 4's scheme.
- The emitter now takes the span table, which costs nothing extra: inference
  already builds it.
- A row-polymorphic function needs an annotation to compile to wasm. Without
  one, its scheme has a row variable, which the slice rejects.

## Alternatives rejected

- **Shapes only from declared aliases.** Simple, but it rejects any literal
  whose type has no name, and Mochi code rarely names a record type.
- **Discovering shapes during code generation.** It needs a second pass or
  patched type indices, because the type section comes first in the module.
