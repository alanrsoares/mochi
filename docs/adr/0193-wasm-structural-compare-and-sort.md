# 0193 — Wasm: structural `compare` and sort

- **Status:** Accepted
- **Date:** 2026-12-18
- **Refs:** [ADR 0179](0179-wasm-structural-equality.md),
  [ADR 0180](0180-wasm-exports-convert-js-values.md),
  [ADR 0182](0182-wasm-tuples-are-records-of-positions.md),
  [ADR 0189](0189-wasm-compare-sort-and-contains.md) (amends items 1 and 2),
  [ADR 0192](0192-wasm-differential-oracle.md),
  [semantics](../semantics.md)

## Context

ADR 0189 compiled `compare`, `Array.sort` and `Array.sortBy` on numbers and
strings only. Other types were a diagnostic. The differential oracle found
that this is a gap: the JS backend orders records, tuples, variants and
arrays, and the case `compiled sorting compares payloads structurally` uses
them.

The JS order is the runtime's `_compare`. Its rules for the values that wasm
has are these:

- Numbers, strings and bools order by `<` and `>`. So `NaN` compares as 0,
  and strings order by UTF-16 code units.
- Arrays order element by element, then by length. A tuple is a JS array.
- `_compareRecords` orders a plain record by its fields, with the labels
  sorted by code units.
- `_compareRecords` reads an object with a string `_tag` as a variant. Two
  variant values order by their tags as strings, not by declaration order.
  Then the payload orders by its keys: positional keys (`_0`, `_1`) by index
  first, then named keys by code units.

## Decision

1. **One compare function per struct type.** Each record, variant and array
   type that `compare` or a sort orders gets a function
   `(ref $t) (ref $t) -> i32`, named `__cmp@<key>`, which returns -1, 0 or 1.
   The functions follow the eq functions (ADR 0179). A recursive type calls
   its own function.
2. **The order of `_compare`.** A number field is `(a > b) - (a < b)`, so
   `NaN` is 0 and `0` equals `-0`. A string field calls the `compare` import.
   A bool or unit field uses the same rule in i32. A struct field calls the
   function of its type. Values compare in sequence, and the first result
   that is not 0 is the result.
3. **The field order of the JS value.** A record compares its fields by
   label in code-unit order. A tuple compares its positions by index, so
   position 10 comes after position 9. A variant compares the ranks of its
   tags first: a constructor's rank is its index when the constructors are
   sorted by their JS tags. Then it compares the payload of its constructor,
   with positional fields by index and then named fields by code units. An
   array compares its elements in a loop, then its lengths.
4. **`compare` and `__wasm_lt` dispatch on reps.** A user call of `compare`
   on two values of one struct type calls the function, and converts the
   result to a number. `__wasm_lt`, which the sort helpers use, calls it and
   tests for a result below 0. Both now take bools too.
5. **Roots come from call sites and from signatures.** The emitter reads the
   types of `compare`'s operands from the span table. For a sort helper
   instance, it reads every struct type in the instance's signature, because
   a helper's span table can be lost in a graph.
6. **What stays a diagnostic.** `mono.mochi` resolves `Array.sort` and
   `sortBy` when the element or key type holds no function, `Set` or `Map`.
   A struct type that reaches a closure, a set or a map gets no compare
   function. A variant with a custom tag key (ADR 0156) gets none either:
   `_compareRecords` reads it as a plain record, with the tag as a field.

## Consequences

- `test/wasm-emit.spec.ts` ("structural compare, Array.sort and sortBy agree
  with the JS backend") checks records, a variant whose declaration order is
  not its tag order, named and positional payloads, `Option`, `Result`,
  tuples wider than ten positions, arrays of other lengths, nested records,
  bools and a record that holds `NaN` against the JS backend.
- The oracle case `compiled sorting compares payloads structurally` now
  agrees.
- A variant's rank costs one i32 multiply and add per constructor when the
  declaration order is not the tag order. Otherwise the tag is the rank.
- A deep recursive value compares with recursion, as `_compare` does. A very
  deep value can exhaust the wasm stack.

## Alternatives rejected

- **Order variants by declaration index.** That is cheaper, but the JS
  backend orders by tag name, and a miscompile is worse than a diagnostic.
- **Compare in a generic helper over a tagged value.** Wasm GC has no
  reflection over struct fields, so each type needs its own code.
