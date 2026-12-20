# 0216 — Wasm: user FFI externs and `extern type`

- **Status:** Accepted
- **Date:** 2026-12-21
- **Refs:** [ADR 0059](0059-js-extern-conventions.md),
  [ADR 0175](0175-wasm-show-str-and-externs-as-imports.md),
  [ADR 0180](0180-wasm-exports-convert-js-values.md),
  [ADR 0188](0188-wasm-unfixed-type-variables-default-to-unit.md),
  [ADR 0206](0206-wasm-externs-convert-at-the-boundary.md),
  [ADR 0215](0215-wasm-task-through-jspi.md), issue #214

## Context

The JS backend has small calling conventions for externs (ADR 0059):
`global`, `get`, `set`, `send`, `new`, `variadic`, `get_index` and
`set_index`. The wasm backend imported only plain module functions
(ADR 0175). A `get`, `set` or `new` extern, an `extern type`, a unit in a
signature, a type variable in a signature and an extern that is a value
(`extern pi : number`) were each a diagnostic. So `examples/interop` and
`examples/modules` were capability cases in the oracle.

On JS, `set "name"` on a Mochi record writes the record object itself. On
wasm a record is a struct, and an extern argument crosses to JS as a
converted copy (ADR 0206). A write to the copy is lost.

## Decision

1. **Each convention is an import from `mochi:<kind>:<target>`.** The
   emitter keeps the module name that the parser gives. `wasmImports` makes
   the function from that name, as `genExtern` makes the JS: `get` reads the
   key, `set` writes it and gives the value, `send` calls the method on the
   receiver, `new` with no package constructs a global class, `variadic`
   spreads its array, and `get_index` and `set_index` take the key. A `new`
   from a package (`new "three" "Vector3"`) imports `Vector3` from
   `mochi:new:three`. The host loads the package and gives
   `newImports(namespace)`, which constructs each class.
2. **A `get` or `set` on a record is a struct op in place.** When the
   receiver is a closed record that has the field at the declared rep, the
   call is `struct.get` or `struct.set`, with no import and no conversion.
   Each record field that a `set` extern writes is a mutable struct field;
   every other field stays immutable. A `set` on a host value is the import.
3. **An `extern type` is an `externref`.** The emitter rewrites each type
   with no constructors and no alias to `string` before mono, as `aliasTys`
   does for an `AbortSignal` (ADR 0215).
4. **A signature position is a rep, a unit or a type variable.** A unit
   parameter is dropped, so JS gets no argument, and a unit result ignores
   the JS value and gives unit. A type variable is an `externref` in the
   import. Each call converts it by the rep it has there: a number and a
   bool box and unbox, a string passes, and a struct is a diagnostic. A
   unit at a result type variable ignores the JS value. A unit inside
   another type is still a diagnostic.
5. **A value extern is an imported immutable global.** A number is an `f64`
   global, so the host gives a plain JS number. A bool, a string and a struct
   are an `externref` global, and each read converts it as an extern result
   converts. The globals come after the string literals, before the
   program's own globals.

## Consequences

- `examples/interop` and `examples/modules` agree with the JS backend in
  the oracle. The oracle writes a `three` stub into the graph's copy for
  both backends.
- `==`, `compare` and `show` on a value of an `extern type` call the string
  builtins, which trap on a value that is not a string. An `externref` rep of
  its own, whose `==` calls the runtime's `eq`, would lift this.
- A type variable at a struct type has no converter, because the converters
  are made before codegen from the types that the externs name.
- A record that a `set` extern writes can change after it is built, as on
  JS. The optimizer cannot assume that such a field stays the same.
