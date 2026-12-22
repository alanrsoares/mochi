# 0240 Pure editor queries are Mochi, in the compiler core

- **Status:** Accepted
- **Date:** 2026-12-22
- **Refs:** amends [ADR 0048](0048-core-dx-package-boundary.md); [ADR 0114](0114-bootstrap-formatter-ships.md), [ADR 0131](0131-delete-hand-authored-typescript-core.md)

## Context

ADR 0048 keeps editor queries in `@mochi/dx`, in TypeScript. Some of them only
read the source text, the AST or a type: unused bindings, the document outline,
hover text, scope and occurrence lookups, and what a cursor is completing. As
TypeScript they needed a second copy of core knowledge, such as a `Doc` layout
engine that only hover used.

## Decision

1. **A query that is a pure function of source, AST or types is Mochi**, in
   `packages/compiler/src/query/`. The seed freezes it like the formatter.
2. **Hosts import `@mochi/compiler/query`.** It reads the syntax bundle, which
   has no Node dependency, because the playground calls hover in the browser.
3. **`@mochi/dx` keeps what needs a host**: file reads, module graphs, caches
   and the shapes that editors expect. Dependencies still point from DX to
   core.

## Consequences

- The fixpoint, strict-TypeScript and seed checks cover these queries.
- The TypeScript `Doc` engine and its `@mochi/compiler/doc` export are gone.
- A change to a query needs `bun run seed:freeze`.
- A `kind` or `space` field is an open `string` in the seed's types, so the host
  narrows it. A result with distinct shapes is a variant instead: the attribute
  trigger is `AttrName` or `AttrValue`.
- Hover renders only the declaration under the cursor. The TypeScript version
  rendered every declaration in the file for each request.
- The outline now lists a constructor that has no leading `|` or has an `@as`
  tag. The TypeScript version looked for the `|` token and missed both.

## Alternatives rejected

- **Mochi files in `packages/dx` with checked-in output.** It keeps the ADR 0048
  boundary, but needs a second generate step and a second staleness check.
