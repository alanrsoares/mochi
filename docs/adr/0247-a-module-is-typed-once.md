# 0247 A module of a graph is typed once

- **Status:** Accepted
- **Date:** 2026-12-23
- **Refs:** follows [ADR 0246](0246-the-checker-has-one-collector-per-rule.md); [ADR 0004](0004-multi-error-diagnostics.md); [ADR 0111](0111-bootstrap-graph-per-module-slices.md); [ADR 0177](0177-wasm-modules-link-into-one-module.md); [ADR 0233](0233-wasm-separate-compilation-route.md)

## Context

`module/module.mochi` had 1794 lines. The steps that type one module (resolve its
imports, check it, infer it, publish its exports) were written four times: for JS,
for editor types, for TypeScript and for `.d.ts`. The copies passed five parallel
maps, all keyed by path.

This also cost work and errors:

- A JS build and a TypeScript build each typed the graph twice. The first pass
  collected the errors, and the second pass typed the graph again to emit it.
- The pass that collected the errors gave a missing export a placeholder and said
  nothing. A second pass found the missing export, but it stopped at the first one.
  The editor ran both passes and joined the results.
- A wasm build with a warm cache inferred the runtime again and discarded it,
  because the default of `Option.mapOr` is evaluated also when it is not used.

## Decision

1. **`typeModule` types one module, and every output uses it.** It takes one map,
   from a path to what that module published. It returns the errors and the typed
   module.
2. **An output is a step over typed modules.** JS, TypeScript, `.d.ts`, wasm and
   editor types do not type a module themselves.
3. **A missing export is an error, and its placeholder keeps the module checked.**
   All missing exports of all modules are reported. A name from a module that did
   not type is not a missing export.
4. **The parts are separate modules**: `load`, `type-module`, `check-graph`,
   `infer-graph`, `ts-graph` and `wasm-graph`. `module.mochi` has one entry point
   for each output. The span shift of the wasm graph is `ast/shift.mochi`.

## Consequences

- `mochi build` and the editor can report more errors than before for one program.
  The new ones are all missing exports.
- The editor checks a graph once. On about 200 graphs that we broke at random, it
  lost no error and took half of the time.
- On the graph of `check.mochi`, a JS build takes 65 ms (it was 111 ms) and a
  TypeScript build takes 88 ms (it was 132 ms). A warm wasm build of
  `examples/modules` takes 10 ms (it was 52 ms).
- A diagnostic check no longer fills the cache of the editor's typed queries. The
  first hover after an edit does that work.
