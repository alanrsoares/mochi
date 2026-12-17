# 0191 — Wasm: the cap of generic function instances is 4096

- **Status:** Accepted
- **Date:** 2026-12-17
- **Amends:** [ADR 0168](0168-wasm-closures-and-monomorphization.md) (item 1,
  the cap of 1024 instances)
- **Refs:** [ADR 0188](0188-wasm-unfixed-type-variables-default-to-unit.md),
  [ADR 0190](0190-wasm-local-lets-pinned-to-their-use.md),
  [semantics](../semantics.md)

## Context

The census over the compiler's modules had 84 distinct "unsupported call to
'Ns.fn' (prelude namespaces)" diagnostics (35 normalized). The helpers for
these names exist, and the gates in `resolve` accept almost all of these
uses. A probe in `walk` found only one use that `resolve` refused:
`Array.contains` on `WasmRep`, a variant, which `==` in wasm cannot compare.

The other uses were not renamed because mono stopped making instances. In the
large module graphs (the `compile`, `dts`, `module` and wasm entries), mono
reached the cap of 1024 instances. After the cap, each use that needs a new
instance gets "more than 1024 instances of generic functions", and its
reference stays as it is. Emit then reports the same reference again as a
prelude namespace call, and reports the lib helpers' intrinsics
(`__wasm_at`, `__wasm_set`), constructor patterns and field accesses in code
that it cannot type.

The instances are real. Without the cap, the `module.mochi` graph makes 2,240
instances of 623 generic functions, and the `emit.mochi` graph makes 1,337.
`__wasm_map` alone has 210 instances, one for each pair of element types.
The keys are distinct types; no two keys spell one type.

## Decision

1. **The cap of generic function instances is 4096.** This is about 1.8 times
   the largest graph of the compiler. A deep chain of generic calls that
   doubles its instances at each level still stops with a diagnostic.
2. **The gates in `resolve` do not change.** `Array.contains` on a variant
   stays a diagnostic: `==` on a variant is not a wasm opcode or a builtin
   call (ADR 0176).
3. **The cap of generic variant instances stays at 1024** (ADR 0188 item 4).
   No graph of the compiler reaches it with the new function cap.

## Consequences

- `test/wasm-emit.spec.ts` ("a program past 1024 generic instances agrees
  with the JS backend") compiles a chain of ten levels that needs 2,047
  instances and checks it against the JS backend with fast-check. The
  `mono.spec.mochi` chain test uses twelve levels, which pass the new cap.
- Over the compiler's modules, the total of diagnostics drops from 4,174 to
  655, distinct diagnostics from 475 to 342, and normalized ones from 339 to
  309. The prelude namespace bucket drops from 84 to 23 distinct messages (35
  to 19 normalized). "More than 1024 instances" (25) and "unsupported
  intrinsic" (8) go away.
- Of the 23 prelude namespace messages that are left, 20 are in exported
  generic functions of the census entry, which mono does not walk. These are
  artifacts of the census method. One is the `WasmRep` `contains` above. One
  follows a use with an open type variable, which mono already reports. One
  is `Array.dedupeBy`, which has no helper yet.
- Two new messages appear in code that now gets past mono:
  `Array.dedupeBy`, and `DEFAULT_PLUGINS` as a generic value at a second type
  that reaches an extern (ADR 0187).
- A large graph takes longer to build, because it emits more functions. The
  `dts.mochi` graph took about 31 seconds with the old cap and about 53
  seconds with the new one.

## Alternatives rejected

- **No cap.** Without polymorphic recursion the set of instances is finite,
  but it can grow exponentially with the depth of generic calls. A program
  like that should get a diagnostic, not a build that does not end.
- **A cap that scales with the size of the program.** That is harder to
  explain, and a fixed cap with room for the compiler's own graphs is
  enough for now.
