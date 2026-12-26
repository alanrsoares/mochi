# 0317 A store has its tests and its own intents

- **Status:** Accepted
- **Date:** 2026-12-26
- **Extends:** [ADR 0110](0110-plugin-manifest-bootstrap-first.md),
  [ADR 0308](0308-a-re-reduced-store-without-preact.md)
- **Refs:** #414

## Context

The binding of re-reduced had no types for `get`, `select`, `onAction` and `destroy`, and no test
store. A reaction could emit only the intents of the library. The Bun loader compiled each file
without plugins, so `bun test` could not run a store.

## Decision

- The Bun loader takes the plugins from the nearest `mochi.plugins.ts` above the file, as the editor
  does. The code that finds and checks this file is now in `@mochi-lang/compiler/extensions/manifest`.
  The text of the file is a part of the cache key.
- `store.get("name")` and `store.select(…)` have a type for each call. The type of a store cannot show
  them, so the plugin types the call when its target is a store. The name must be a literal.
- In a reaction, the plugin reads `ctx.get("name")` as `ctx.getState().name`, because the type of `ctx`
  is not known while its body is typed.
- An application has one kind of intent of its own, `Intent.custom(value)`. All values in a container
  have one type, which is usually a variant. `interpretersWith(run)` adds `run` to the default
  interpreters, and the checker compares its parameter with that type.
- `readStored` takes a decoder from `Json` to an `Option`, because a stored value can have any shape.

## Consequences

- A `switch` in `run` must have an arm for each intent of the application.
- The payload in `store.onAction` has no known type, because each action has its own.
- The loader runs the manifest. It is code of the project, as the files that it compiles are.
- The loader reads a changed manifest again only in a new process, because Bun keeps a module that it
  has loaded.
- The cache key has the text of the manifest and not the text of the plugins that it imports. After a
  change of your own plugin, set `MOCHI_BUN_CACHE=0` or remove the cache.

## Not chosen

- An open set of intents, each with its own `kind` and its own interpreter. The library works that way,
  but Mochi would need a type for a record whose keys come from the tags of a variant.
- A list of plugins in `bunfig.toml`. The project has one list already.
