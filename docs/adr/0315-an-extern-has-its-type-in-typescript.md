# 0315 An extern has its type in the TypeScript output

- **Status:** Accepted
- **Date:** 2026-12-26
- **Extends:** [ADR 0026](0026-codegen-ts-strict-clean-backend.md), [ADR 0093](0093-curry-type-not-overloads.md)
- **Refs:** #413

## Context

An extern of a JS convention, such as `send` or `get`, is an inline function. In the TypeScript
output it had no types, so strict `tsc` refused each program with one. The TypeScript of
`packages/web` had 490 errors. The compiler has no such extern, so its own check did not show it.

## Decision

1. **The name has the type of the signature.** A function with two parameters or more takes `_Curry`.
   With type variables it takes an overload for each way to group its arguments, because `_Curry`
   cannot bind a variable.
2. **The host is `any` inside:** each parameter, `globalThis`, `import.meta` and an imported module or
   class. The signature is a promise of the author, as it is in Mochi.
3. **A binder of `let?` and `let!` has its type written.** `tsc` does not always find it. Before, the
   untyped host hid that.
4. **`_Curry` with one argument left is a plain function**, so `tsc` can infer from it as a callback.
5. **`bun run bootstrap:self-tsc` also checks `packages/web`.**

The JavaScript and WebAssembly output do not change.

## Consequences

- An extern with type variables and many parameters makes a long type: `n` parameters have `2^(n-1)`
  overloads. The longest one in the repository is short.
- A module that has a constructor with the name of a type from another module does not import that
  type. The two names cannot be in one TypeScript file.

## Alternatives rejected

- **The types of the browser** (`Navigator`, `Clipboard`). A Mochi signature can name an opaque type,
  an `Option` or a part of a method, so the two do not match.
- **A cast of the whole host.** The parameters still have no type, and that is the error.
