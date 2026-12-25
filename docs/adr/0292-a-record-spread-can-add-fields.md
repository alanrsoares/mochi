# 0292 A record spread can add fields

- **Status:** Accepted (the owner approved it on 2026-12-25)
- **Date:** 2026-12-25
- **Changes:** [ADR 0021](0021-record-update-spread.md) (a spread only replaces fields)
- **Refs:** #344 (improvements from the shaders of Flappy Mochi)

## Context

`{ ...p, z: 3 }` is an error when `p` has no field `z`: "record missing field 'z'". ADR 0021 chose
this, so that a spread is an update and not a merge. The type of a record can already grow, with
`type B = { ...A, extra: string }` ([ADR 0154](0154-record-type-spread.md)). A value cannot, so a
program lists all the fields again. In Flappy Mochi, the stage listed the time, the rings and the
posts for each piece in the water, and a vertex shader cannot add a varying to the result of `quad`.

## Decision

**A spread adds a field when the compiler knows all the fields of the base.** The type of the base
must be a closed record at that place. The result is a closed record with the fields of the base
and the new ones.

```
type P = { x: number, y: number }
let q = (p: P) => { ...p, z: 3 }        // { x: number, y: number, z: number }
let r = p => { ...p, z: 3 }             // as before: `p` must have `z`
```

- **A field that the base has keeps its type.** `{ ...p, x: "a" }` stays an error.
- **An unknown base stays an update.** The compiler does not guess, so each program that compiles
  today keeps its types.
- **The syntax stays the same:** one spread, in the first place.

## Consequences

- JavaScript and TypeScript need no change, because their spread already adds fields. WebAssembly
  copies the fields to a new struct, and the GLSL printer does this for a struct. `show` prints the
  new fields last, as in JavaScript. For this, WebAssembly computes the order of the fields
  ([ADR 0239](0239-wasm-show-records-in-build-order.md)) when the program runs.
- A wrong name in a spread is no longer an error at that place. `{ ...state, socre: 1 }` gives a
  record with one more field. The error comes where the result must have a known type, such as a
  parameter, a return type or the other branch of a ternary. If there is no such place, there is
  no error.
- The order of inference matters, as it does for operators on vectors
  ([ADR 0281](0281-operators-on-vectors.md)): an annotation can change an error into a new field.

## Rejected

- **A mark for a new field, such as `{ ...p, +z: 3 }`.** A wrong name stays an error at its place.
  But it is syntax that no reader knows from JavaScript.
- **A spread of an unknown base that adds fields.** Row types then need a rule that a field is
  absent, and each type that the editor shows gets longer.
- **No change.** Programs continue to list the fields again.
