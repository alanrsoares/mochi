# 0323 An optional field can be absent inside a type

- **Status:** Accepted
- **Date:** 2026-12-26
- **Extends:** [ADR 0098](0098-optional-record-fields-and-labeled-props.md),
  [ADR 0316](0316-a-member-fits-its-union.md),
  [ADR 0318](0318-wasm-a-value-that-holds-a-member-converts.md)

## Context

A record that leaves out an optional field could be used only as a whole value. The same record in
an array, an `Option`, a tuple or a field was an error, though the program is correct:

```mochi
type Opts = { size?: number, name: string }
let one : Opts = { name: "a" }                  // was accepted
let many : [Opts] = [{ name: "a" }]             // was "record missing field 'size'"
let names = [{ name: "a" }] |> map((o: Opts) => o.name)   // the same error
```

A program had to write a type on each value, or a function that only returns its argument.

ADR 0316 has a rule for the parts of a type whose values do not change. It used that rule only for
a union with a member that is not a string.

## Decision

- The rule of ADR 0316 also holds for optional fields. A record that leaves out an optional field, or
  that has the field as a required one, fits inside `Array`, `List`, `Set`, `Map`, `Dict`, `Option`,
  `Result`, `Task`, tuples, the fields of a record and what a constructor takes. The argument of a
  variant of the program, as in `Box<Opts>`, must still be the same type on both sides.
- For the parameter of a function it is reversed. `Opts -> number` can be used where
  `{ name: string } -> number` is expected, and not the other way round. Its result follows the rule
  itself, so `let make : string -> Opts = f` takes an `f` that returns `{ name: string }`. ADR 0270
  refused that, because wasm could not convert a function.
- A record whose type is not known yet gets such a field as an optional one (ADR 0322).
- The reverse stays an error: a value with an optional field does not fit where the field is required.
  A field that the expected type does not name stays an error too.
- On wasm such a value goes to its JS value and back, as ADR 0318 does for a union. An absent field
  sets no key, and a key that is absent, `undefined` or `null` reads as `None`, as on JS.
- A pattern still reads a field as it is, so it cannot name an optional field.
- A wasm module gets these converters only when one of its values needs one. It is made without them
  first, and a value that does not fit then is a diagnostic; only after such a diagnostic is it
  made again with them. So a program that does not need the JS host still builds with `--portable`.
- With that conversion, a wasm export or extern can take and return a record with an optional field.

## Consequences

- Each program that was correct before is still correct.
- On JS the values do not change, so nothing is copied.
- On wasm the conversion copies the value, so its cost grows with the size of the value. A value that
  is a record alone still fits without it (ADR 0194).
- On wasm a `Set`, `Map` or `List` of such a record is a diagnostic, as in ADR 0318.
- A wasm program that needs a conversion grows by the converters, and its code is generated twice. A
  program that does not need one keeps its size.

## Not covered

- `let xs : [Opts] = [{ name: "a" }, { name: "b", size: 1 }]` is an error, because the elements of a
  literal get one type before the written type is known. The first element decides that type.
  ([ADR 0325](0325-a-literal-takes-the-type-of-its-place.md) permits it.)
- `opts |> map(o => o.size)` needs a type for `o`: a read of a field from an unknown record takes the
  field as a required one. ([ADR 0324](0324-a-lambda-learns-its-parameter-from-its-place.md)
  permits it.)

## Alternatives rejected

- **Fields that are missing are always permitted inside a type.** A record then loses the check for a
  field that it must have.
- **One wasm layout for a record with and without the field.** Each `{ name: string }` would hold the
  fields of every type that it can stand for.
