# 0169 — Wasm arrays, with their helpers in Mochi

- **Status:** Accepted
- **Date:** 2026-12-16
- **Amends:** [ADR 0168](0168-wasm-closures-and-monomorphization.md) (item 6)
- **Refs:** [0162](0162-wasmgc-stage-1-design.md), [0165](0165-wasm-general-purpose-on-bun-sliced-growth.md), [semantics](../semantics.md#arrays), umbrella [#214](https://github.com/alanrsoares/mochi/issues/214)

## Context

ADR 0168 item 6 puts arrays on top of monomorphization, one `(array T)` per
element type. A Mochi array is immutable, but the JS backend's helpers
(`map`, `filter`, `Array.take`, …) are JS functions, so the wasm backend
needs its own copy of each. Writing them as wasm byte sequences in the
emitter means a hand-written loop per helper. Most of them return a new
array whose length is known only at run time, so they must fill an array
after they make it.

## Decision

1. **Representation.** `[T]` is a WasmGC `(array (mut T))`, one type per
   element type, in the same rec group as the struct types. A ref element is
   stored as `(ref null $t)`, so `array.new_default` makes an array of any
   element type. A load adds `ref.as_non_null`; no null is ever read, because
   a helper writes every slot before it returns the array.
2. **Helpers are Mochi.** `packages/compiler/src/wasm/arrays.mochi` holds the
   helpers as Mochi source, typed on its own like the runtime helpers.
   `mono.mochi` compiles each helper once per type instance that the program
   uses, and only those. A program's unqualified `map`, `filter`, `reduce` and
   `length`, and `Array.x` for each helper in `members`, resolve to helper
   `__wasm_x`, unless the program binds that name itself. A helper's span
   table comes from its own program, so its spans never meet the program's.
3. **Intrinsics.** The helpers reach wasm through five `extern`s with module
   `"wasm"`: `__wasm_len`, `__wasm_get`, `__wasm_new`, `__wasm_set` and
   `__wasm_copy`. The emitter writes each inline. `set` and `copy` write into
   their first argument and return it. Only helpers call them, on an array
   they made and have not returned yet, so no program sees a change. The
   `__wasm_` prefix is reserved: a program that binds or names it gets a
   diagnostic, even with `open`.
4. **Inline forms.** An array literal is `array.new_fixed`. A literal with
   spreads concatenates its parts left to right. `a ++ b` on arrays makes one
   array and copies both into it. An array pattern tests the length first,
   then each element; a rest `...xs` is a copy of the elements after the
   listed ones. A rest that is not a name or `_` is a diagnostic.
5. **Numbers.** `floor`, `ceil` and `abs` called on a number are the f64
   instructions. The helpers need `floor` and `ceil` to cut like JS `slice`.
6. **Still diagnostics.** A helper that returns an `Option` (`Array.get`,
   `head`, `find`, `min`, …) waits for generic variants. Helpers that need
   structural equality or order (`contains`, `sort`, `dedupe`) wait for it.
   An array whose element type no use fixes, such as `length([])`, stays the
   open-type diagnostic of ADR 0168 item 1. Arrays do not cross the export
   boundary.

## Consequences

- Each new array helper is a few lines of Mochi, checked by the same
  differential test as the rest of the slice.
- A program pays only for the helpers and element types it uses.
- Mutable array types are an implementation detail. Making them immutable
  would need a builder that wasm does not have, or an extra copy per helper.
- `map(f, xs)` calls `f` through a closure, one `call_ref` per element.

## Alternatives rejected

- **Helpers as emitted wasm.** Each would be a hand-written loop of bytes,
  with its own closure calls and locals, and no type checking.
- **Helpers in the program's own source.** Appending them to the program
  shares one span table, but their names could clash with the program's, and
  a diagnostic in a helper would point past the end of the user's file.
- **Immutable `(array T)` with non-null refs.** `array.new_default` cannot
  make such an array, so every helper would need a seed element first, and
  `map` over an empty array would have none.
