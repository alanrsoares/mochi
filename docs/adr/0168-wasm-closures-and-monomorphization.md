# 0168 — Wasm closures, and monomorphization for generic code

- **Status:** Accepted; the open-use rule in item 1 amended by [ADR 0188](0188-wasm-unfixed-type-variables-default-to-unit.md), and the cap of 1024 instances raised to 4096 by [ADR 0191](0191-wasm-instance-cap-4096.md)
- **Date:** 2026-12-16
- **Amends:** [ADR 0162](0162-wasmgc-stage-1-design.md) (items 1, 2 and 6)
- **Refs:** [0165](0165-wasm-general-purpose-on-bun-sliced-growth.md), [0166](0166-wasm-variants-and-switch-slice.md), [0167](0167-wasm-records-slice.md), [semantics](../semantics.md#functions-and-closures), umbrella [#214](https://github.com/alanrsoares/mochi/issues/214)

## Context

Closures, `$__applyN` and arrays come third in ADR 0165's slice order. Mochi
functions are curried at the surface: `f(a, b)`, `f(a)(b)` and a partial
`f(a)` are all legal, and the JS backend uncurries them with `_curry`. A
function value can be a top-level function, a lambda that captures locals,
or a partial application.

ADR 0162 item 2 gave every value that is not a number, bool or string one
uniform rep, `anyref`, boxed where typed code meets generic code. Item 6
called through closures of that rep with a generic `$__applyN`. The records
slice (ADR 0167) moved away from that: closed records are unboxed structs with
typed fields, and wasm became 1.7x to 2.7x faster than the TS backend on the
records kernel. Generic helpers such as `Array.map` are the next thing a real
program needs, and a uniform rep would box every value that crosses them.

## Decision

1. **Monomorphize.** The backend already compiles the whole program (ADR 0162
   item 4). Each generic function compiles once per type instance that the
   program uses, so every value keeps a static, unboxed type. HM without
   polymorphic recursion makes the set of instances finite. This replaces
   ADR 0162 item 2's uniform `anyref` rep and item 6's `$__applyN`.
   Monomorphization runs before lambda lifting. A reference to a generic
   top-level function takes the concrete type that inference recorded at its
   span, and is renamed to the instance of that type. An instance is a copy
   of the generic function. Its span types are under the substitution from
   the generic type to the instance type, which also binds row variables, so
   lifting and emission see concrete types only. Instance bodies make further
   instances until none are new. Types that differ only in record field order
   name one instance. Finite is not small: each level of generic calls can
   double the instances, so a program that needs more than 1024 is a
   diagnostic at the use that would make the next one. A use that leaves a
   type variable open, an exported generic function and a generic local
   lambda stay diagnostics. Generic variant types compile since
   [ADR 0170](0170-wasm-generic-variants.md).
2. **Closure conversion is lambda lifting.** Before code generation, each
   inner lambda becomes a new top-level function whose first parameters are
   its captured locals, in order of first use. The lambda becomes a partial
   application of that function to the captures. Captures are by value, which
   is exact because Mochi bindings are immutable. The capture types and the
   lambda's own type come from the inferred span table (ADR 0167 item 2).
   Adjacent local lambdas can call each other (ADR 0067), so they lift as
   one group. Each member takes the captures of the whole group, and a
   member's call to another member calls the lifted function directly.
   Lifted names contain `#`, which no source name can contain.
3. **Every function value is a partial application.** A top-level function
   used as a value is a partial application to no arguments. One rule covers
   function references, partial calls and lifted lambdas.
4. **Typed curried closures.** An arrow type `A -> B` gets two types in the
   rec group: `$Code = (func (param (ref $Clo) A) (result B))` and an open
   struct `$Clo` whose only field is `(ref $Code)`. A partial application of
   `f` to `k` of its `n` arguments is a final subtype of the `$Clo` of `f`'s
   remaining arrow. It adds the `k` arguments as typed fields. Its code is a
   stub that takes one more argument. The stub calls `f` directly when that
   argument is the last one, and otherwise returns the next partial
   application. Stubs are made only for functions used as values.
5. **Calls.** A saturated call to a known function stays a direct `call` or
   `return_call`. An over-application runs every argument, calls the
   function, then applies the rest. A call through a closure applies one argument at a time with
   `call_ref`, as `return_call_ref` in tail position. A direct multi-argument
   entry on the closure, to skip the intermediate partial applications, is
   deferred until a benchmark asks for it.
6. **Arrays** come in a later PR of this slice, on top of monomorphization:
   one `(array T)` type per element type ([ADR 0169](0169-wasm-arrays.md)).

## Consequences

- Module size grows with the number of type instances and of functions used
  as values. Stubs and their struct types are emitted only for functions used
  as values.
- Calling an unknown closure with `n` arguments allocates `n - 1` partial
  applications, which the JS backend's `_curry` avoids when arity matches.
- Exports still take only numbers and bools.
- A function value is never equal to another; `==` on closures stays a
  diagnostic.

## Alternatives rejected

- **Uniform `anyref` with `$__applyN`** (ADR 0162 items 2 and 6). One copy
  per function, but every generic call boxes, and it undoes the records
  slice's typed layout wherever records meet generic code.
- **Monomorphic code only.** The smallest slice, but arrays are of little use
  without `map` and `fold`.
- **Closure conversion during code generation.** The type section comes
  first in the module, so every closure struct type must be known before any
  code is generated. A pass before code generation gives them all up front.
