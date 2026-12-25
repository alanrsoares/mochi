# 0296 A function crosses between wasm and JS

- **Status:** Accepted
- **Date:** 2026-12-25
- **Extends:** [ADR 0228](0228-wasm-jsx-and-callbacks.md), [ADR 0206](0206-wasm-externs-convert-at-the-boundary.md), [ADR 0180](0180-wasm-exports-convert-js-values.md)
- **Refs:** [ADR 0215](0215-wasm-task-through-jspi.md), [ADR 0168](0168-wasm-closures-and-monomorphization.md)

## Context

On wasm, a function went to JS at one place only: a type variable of an extern, for JSX. An
extern such as `setTimeout` or `addEventListener` names the type of its function, and an
export such as `onClick(el, run)` takes one from JS. Both were diagnostics. This stopped eight of
the nine modules of `packages/web`.

`removeEventListener` adds a condition: it must get the same JS function as `addEventListener`.

## Decision

1. **A closure type has a converter to JS and one from JS,** as a record or an array has. So a
   function crosses in the signature of an extern or an export, and in a record, a variant or an
   array. The special case at a type variable is gone.
2. **To JS:** the host makes one JS function for each closure and keeps it in a `WeakMap`. JS can
   call it with its arguments together or apart, as a function of the JS backend.
   A name is one closure at each use, because JS compares functions by identity. A top-level function
   has its closure in a constant global. A local function that uses its own name as a value, such as a
   listener that removes itself, reads its closure from an array of one element.
3. **From JS:** a closure that holds the JS function. The host links the two. The function goes
   back to JS as itself, and a JS function that came from a closure becomes that closure again.
4. **A call of a JS function has the form of the JS backend.** `a -> b -> c` is `f(a, b)`: the first
   argument waits for the second. A unit is a call of its own, so `a -> () -> b` is `f(a)()`.
5. **A `Task` does not cross as a function.** On wasm it is a closure `string -> Result`
   ([ADR 0215](0215-wasm-task-through-jspi.md)), but a JS `Task` takes an `AbortSignal` and gives a
   promise. In a program that uses `Task`, no function of such a type crosses. This is a diagnostic.

## Consequences

- `location.mochi` and `storage.mochi` of `packages/web` compile. What stops the others is not a
  function type: a generic `set` on a `Cell<a>`, an extern used as a value, a generic export and an
  export with a `Task`.
- An exported function and the same function given to an extern are two JS functions.
- A module in which a function crosses imports five more functions of `mochi:host`.
- An exception that a JS function throws goes through the module. `try` on an extern holds it.
- `let g = f(1)` on a JS function of two arguments waits on wasm. On JS, `f` must be curried.
- The engine must take a WasmGC struct as the key of a `WeakMap`. Bun and Node do.

## Rejected

- **A new JS function at each crossing.** `removeEventListener` would remove nothing, with no error.
- **Give a `Task` a type of its own on wasm.** This would let a `Task` cross, but the helpers in
  Mochi and the type tables all read it as a closure. It is a change of its own.
