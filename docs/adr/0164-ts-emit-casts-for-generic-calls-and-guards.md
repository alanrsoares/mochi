# 0164 — TS emit casts generic calls and guard bases it can name

- **Status:** Accepted
- **Date:** 2026-12-16
- **Source:** wasm emitter work ([ADR 0163](0163-minimum-wasm-emit-slice.md)); `bootstrap:self-tsc` errors TS2322 and TS2339 in `packages/compiler/src/wasm/emit.ts`
- **Amends:** [ADR 0043](0043-applied-ctor-phantom-param-widening.md) (the cast applies to more than constructor calls)
- **Refs:** [0035](0035-empty-collection-seed-typing.md), [0039](0039-nullary-ctor-empty-seed-annotation.md), [0042](0042-enclosing-letters-scope.md), [0090](0090-bootstrap-chain.md)

## Context

The TS backend must emit strict-clean TypeScript for the compiler itself
(`bootstrap:self-tsc`, ADR 0090). Two Mochi shapes are valid under HM inference
but emit TypeScript that `tsc --strict` rejects. Today the source must work
around them by hand.

**1. A generic function result with a phantom type variable.** Take this helper:

```mochi
let unsupported = (what, sp) => Err([{ message: what, start: sp.start, end: sp.end }])
```

Its scheme is `string -> Span -> Result<a, [Diag]>`. Nothing in the arguments
fixes `a`. The emitted const is generic (`<A>(…) => Result<A, PErr[]>`). At a
call site with no contextual type, `tsc` infers `A` as `unknown`. One such site
is the value in a `loop` arm, which the emitter wraps as `_done(…)`. HM has
already solved the call site's type (`Result<WasmFn[], PErr[]>`), but the
emitter drops it:

```ts
_done(unsupported(stmtKind(other), Ast.stmtSpan(other)))
// TS2322: Result<unknown, PErr[]> is not assignable to Result<WasmFn[], PErr[]>
```

ADR 0043 fixed this for applied constructors (`Ok(x)`, `Err(e)`). The cast in
`codegen.mochi` (`annotateCall`) only fires when the callee name starts with an
uppercase letter (`isCtorRef`). A lowercase function that returns a constructor
has the same phantom variable and gets no cast.

**2. A tuple match in a generic function.** Take this match:

```mochi
let both = (ra, rb, build) => switch (ra, rb) {
  | (Ok(a), Ok(b)) => Ok(build(a, b))
  | _ => Err(errsOf(ra) ++ errsOf(rb))
}
```

It lowers to an `@onrails/pattern` chain. The arm's guard is a plain boolean
predicate, so it does not narrow:

```ts
match(_tuple(ra, rb))
  .with((_v) => _v[0]._tag === "Ok" && _v[1]._tag === "Ok",
        ([{ value: a }, { value: b }]) => Ok(build(a, b)))
// TS2339: Property 'value' does not exist on type 'Result<A, B[]>'
```

`guardParamTs` gives a guard arm a typed base to narrow from only when the
scrutinee type is fully concrete. In a generic binding, the type has the
binding's own letters (`Result<A, B[]>`), so the arm gets no narrowing. But
those letters are in scope in that subtree (ADR 0042), so the emitter could
name the type.

Both gaps have the same cause. The emitter has the type it needs, but either a
gate is too narrow (uppercase callee only) or the type must be concrete when
"every free variable is an in-scope letter" is enough.

Workarounds now in `emit.mochi`: a literal `Err(…)` instead of the helper in
the `loop` arm, and nested `switch` instead of a tuple match. Each has a
comment. Each one is a rule that authors of compiler source must know and that
only `check:full` enforces.

## Decision

1. **Cast a call whose callee has a phantom result variable.** The TS backend
   casts a call `f(args)` to its inferred type if all three hold:
   - `f` is a reference to a binding whose scheme's result type has a
     quantified variable that does not occur in its parameter types (a
     phantom variable). Constructors already meet this rule, so ADR 0043
     becomes a special case of it.
   - The call is saturated.
   - The call site's inferred type is nameable: it is concrete, or every free
     variable in it is an in-scope letter (ADR 0042).

   Otherwise the call emits as now. A call whose result variables all come
   from its arguments gets no cast, because `tsc` infers it correctly. Most
   calls stay unchanged, so the seed diff stays small.

2. **Name generic guard bases.** `guardParamTs` (and the arm-binding cast
   `(_v as T)` built from it) accepts a scrutinee type whose free variables
   are all in-scope letters, not only concrete types. A tuple match in a
   generic function then narrows each element the same way it does in a
   monomorphic one.

3. **Remove the workarounds.** `both` in `emit.mochi` returns to a tuple match
   and is the regression guard for item 2, through `bootstrap:self-tsc`. The
   `loop`-arm workaround left `emit.mochi` before this ADR was implemented
   (`collectFns` became a `reduce`), so a `typescript.spec.mochi` case guards
   item 1 instead.

## Implementation notes

- Codegen calls `annotateCall` for every call whose callee is a bare ref. The
  TS hook decides: an uppercase callee (a constructor) as before, or a callee
  whose module-env scheme has a phantom result var after the call's arg count.
  A result that is still a function is not saturated and gets no cast.
- Both hooks render through the ADR 0042 letter map at the node. Call and
  scrutinee spans now join that map.
- Constructor calls inside generic bindings also get a cast now, to the
  binding's letters (`Ok(x) as Result<A, B>`). Matches in generic bindings
  whose scrutinee is nameable now lower to the narrowing ternary (ADR 0113)
  instead of the `match()` chain. That is why the seed diff is wider than the
  Consequences below predicted: 19 emitted files change.
- Imported callees are not checked for phantom results unless their scheme is
  in the module env. No failure needs that yet.

## Consequences

- Compiler and user code can use small generic `Err`/`None`-returning helpers
  and tuple matches in generic functions without strict-TS failures.
- The phantom-variable test needs the callee's scheme at codegen. The TS
  backend already has the module env (`r.env`) for `letParams`. Imported
  callees need the importer's view of the dependency's schemes, which the graph
  build already threads for inference.
- More `as T` casts appear in emitted TS. They come only at phantom-variable
  call sites, and those had a type error or a widened `unknown` before.
- JS output does not change: `annotateCall` and `guardBaseType` are `None` in
  the JS backend, so `fixpoint` byte-identity is unaffected.
- Tests: a `typescript.spec.mochi` case for each shape (lowercase phantom
  helper in a `loop` arm; tuple match in a generic function), plus the two
  `emit.mochi` sites through `bootstrap:self-tsc`.

## Alternatives rejected

- **Cast every call to its inferred type.** This is simple and always correct
  when the type is nameable. But it adds a cast to almost every call in emitted
  TS, which makes the output hard to read, and it rewrites most of the seed for
  no gain.
- **Keep the source-level workarounds.** These are rules that only fail late,
  in `check:full`, and that every author must learn. They also limit how Mochi
  code may be written because of a TS-dialect detail.
- **Emit `as unknown as T` or `any` at the failing sites.** This hides the
  error instead of passing on the type HM already solved. It weakens the
  0-error guarantee that ADR 0090 depends on.
- **Explicit type arguments at the call (`f<WasmFn[]>(…)`).** This is
  equivalent for direct calls. But curried helpers go through `_curry`, whose
  overloads do not carry the inner type parameters, so a cast is the form that
  works in all cases.
