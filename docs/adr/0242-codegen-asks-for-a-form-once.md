# 0242 Codegen asks once which form a node takes

- **Status:** Accepted
- **Date:** 2026-12-22
- **Refs:** follows [ADR 0241](0241-wasm-emitter-is-a-stack-of-passes.md); [ADR 0135](0135-structural-pattern-codegen.md); [ADR 0161](0161-short-circuit-and-operator-resolution.md)

## Context

`codegen/codegen.mochi` had 3462 lines. Two walks over the AST had to agree: the
printer, and the counter that finds which prelude helpers the printed code uses.
Each made its own decisions, and comments asked the reader to keep them equal.
They were not equal:

- `switch r { | Ok(x) | Err(x) => x }` printed `_Result_match(…)`, but the module
  neither defined nor imported it.
- In TypeScript, `1 |> f(2, 3)` with a two-argument `f` that returns a function
  printed `f(2, 3, 1)` against the uncurried `f`.
- A `match()` chain in a labeled default had no `import { match }`.
- `1 -> add(2)` printed `1 + 2`, and still brought in `add` and `_curry`.

## Decision

1. **One module decides the form.** `forms.mochi` returns a variant for a call, a
   pipe, a field access and a match, and the helper of a set or map literal.
   `expr.mochi` prints the variant and `refs.mochi` counts its names. Neither
   decides on its own.
2. **One module per concern, in one direction.** From the bottom: `gen-opts`,
   `gen-ctx`, `lam-params`, `loops`, `forms`, `decls`, `refs`, `helpers`, `expr`,
   `codegen`. A module imports only modules before it in this list, and
   `pattern` and `literals`.
3. **A caller imports from the module that owns the name.** `codegen.mochi` does
   not export the typing hooks or `jsDoc` again.
4. **One function builds the context.** `moduleCtx` serves `codegenWith`, the
   TypeScript import line and the operator collision check.

## Consequences

- The four outputs above are correct now. Any other program emits the same
  bytes, except that a helper nothing calls is no longer defined or imported.
- A new form is a constructor in `forms.mochi`. The checker then reports each
  `switch` that does not handle it, unless that `switch` ends in `_`.
- `expr.mochi` is still long. Its generators call each other, so a split there
  would only add an interface.

## Alternatives rejected

- **Only move the code to more files.** The two walks would still decide twice.
- **Let the printer return the names with the text.** One walk cannot disagree
  with itself, but the printer needs the names before it prints: they choose the
  aliases, the temporaries and which functions keep a curried binding.

**Source:** `packages/compiler/src/codegen/forms.mochi`, `refs.mochi`, `expr.mochi`;
guards in `test/or-pattern.spec.mochi`, `test/pipes.spec.mochi` and
`codegen.spec.mochi`.
