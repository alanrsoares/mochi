# 0308 A re-reduced store without Preact

- **Status:** Accepted
- **Date:** 2026-12-26
- **Extends:** [ADR 0051](0051-rank2-builder-call-sites.md)
- **Refs:** #344

## Context

The binding of re-reduced gave a store only through `useContainer`, which is a hook of
`@re-reduced/preact`. A page that draws with WebGL has no component to call a hook in, and it must not
load Preact. `@re-reduced/core` has `createContainer` for this case.

## Decision

`@mochi/plugin-re-reduced/store` gives `defineContainer`, `createContainer`, `Intent` and
`defaultInterpreters` from `@re-reduced/core`. `reReducedPlugin` types a call of `createContainer` with
the rule of `useContainer`. The type of a store now also has `getState`, which gives the whole state.

`container.mochi` stays the entry for a page with Preact.

## Consequences

- `examples/snake` keeps its state in a store: an action for each thing that the player or the clock can
  do, and a reaction for the page, the sounds and the stored best score.
- A module that defines a container still needs `reReducedPlugin`. The loader of `bun test` takes no
  plugins, so a Mochi spec cannot import such a module. The rules of a game stay in a module of their
  own, and its specs test that one.

## Alternatives rejected

- **`createContainer` in `container.mochi`.** An import of that module also loads
  `@re-reduced/preact`, and with it Preact and its signals.
- **An extern named `useContainer` over `createContainer`.** The plugin would type it with no change, but
  the name says that it is a hook.
