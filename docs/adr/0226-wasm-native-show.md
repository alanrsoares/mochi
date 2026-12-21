# 0226 — Wasm: `show` of a struct type is a wasm function

- **Status:** Accepted
- **Date:** 2026-12-21
- **Supersedes:** [ADR 0209](0209-wasm-show-through-the-runtime.md) for `show`
- **Refs:** [ADR 0225](0225-wasm-portable-host.md), issue #214

## Context

Under ADR 0209, `show` of an array, tuple, variant or one-field record
converted the value to its JS form (`objNew`, `objSet`, `arrPush`, `boxNum`,
and so on), then called the runtime's `show`. That is a host round trip per
`show`, and it kept compound `show` out of portable builds (ADR 0224, 0225).

## Decision

1. Each struct type that a `show` reaches gets a show function,
   `(ref $T) -> externref`, laid out after the compare functions.
2. The function joins literal text with `concat`. It calls `showNumber` and
   `showString` (`mochi:host`, which the portable host gives) for its leaves,
   and the show function of a nested struct type for those.
3. The text is what the runtime's `show` prints for the JS form: a tuple and
   an array as `[a, b]`, a one-field record as `{ k: v }`, a variant value as
   `Tag` or `Tag(a, b)`, and a variant with its own tag key as
   `{ kind: "Tag", k: v }`.
4. The ADR 0209 limits stay. A record with two or more fields, a type that
   holds unit, a `Set` and a `Map` are diagnostics, because the JS backend's
   text for them depends on build order or on a boxed unit.

## Consequences

- `show` of a compound value needs no `show` import and no converters. A
  portable build of it runs with no JS (`test/wasm-portable.spec.ts`).
- The `show` import stays for a mixed union (ADR 0217).
