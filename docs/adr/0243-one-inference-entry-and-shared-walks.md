# 0243 Inference has one entry, and the passes share one set of AST walks

- **Status:** Accepted
- **Date:** 2026-12-22
- **Refs:** follows [ADR 0242](0242-codegen-asks-for-a-form-once.md); [ADR 0067](0067-local-recursion.md); [ADR 0098](0098-optional-record-fields-and-labeled-props.md); [ADR 0204](0204-inference-returns-marked-ast.md)

## Context

`infer/infer.mochi` had 2861 lines and three problems.

**The passes did not agree on scope.** The span of an expression had six copies,
and the names a pattern binds had four. Inference and the wasm closure conversion
each had a walk for the free references of an expression, and the one in inference
was wrong in two places. It read a later local sibling, and a positional parameter
in a labeled default, as a top-level name:

```mochi
let id = x => let a = y => b(y) in let b = y => y in a(x)
let b = (id(1), id("s"))
```

The local `b` made an edge from `id` to the top-level `b`. The two became one
recursive group, `id` lost its polymorphism, and the checker rejected the program.

**Five functions were entries.** They differed in which of nine positional
arguments they fixed, and in whether they returned the whole result or only `env`.

**One file held every part**, so nothing showed which parts use each other.

## Decision

1. **Shared knowledge of the AST lives in `ast/`.** `spans.mochi` has the span of
   each node, `walk.mochi` its subexpressions, `names.mochi` what binds and what
   refers, and `pipe.mochi` the call that a pipe stands for. A pass does not write
   its own.
2. **One entry.** `inferProgram(stmts, builtins, namespaces, open, imports,
   plugins)` returns the full result. `ModuleImports` names what a module gets
   from others, and `noImports` is the empty one.
3. **A module for each part with a small interface.** From the bottom:
   `infer-err`, `infer-ctx`, `infer-params`, `infer-pat`, `marks`, `type-scope`,
   `initial-env`, `let-groups`, `infer-expr`, `infer`. A module imports only
   modules before it in this list, and `types`, `schemes` and `scc`.
4. **The plugin type has its own module**, `extensions/plugin.mochi`, at the
   lexer's token type. The version with a type parameter had no other user, and
   only a type without parameters keeps its name in the emitted TypeScript.

## Consequences

- The program above, and one with a labeled default, now compile.
- A new AST node is a compile error in `spans.mochi` and `walk.mochi`. A pass
  that uses only their walks needs no change.
- `infer-expr.mochi` is still about 890 lines. Its functions call each other, so a
  split there would only add an interface.
- The emitter now imports `Option` and `Result` when only a `type` declaration
  names them. `plugin.mochi` was the first such module in the compiler.

## Alternatives rejected

- **Correct the walk in inference and keep both.** Two walks over the same scope
  rules is how the error came in.
- **Keep an entry that returns only `env`.** It saves a test one field access.

**Source:** `packages/compiler/src/infer/`, `packages/compiler/src/ast/names.mochi`;
guards in `test/letin.spec.mochi` and `codegen/typescript.spec.mochi`.
