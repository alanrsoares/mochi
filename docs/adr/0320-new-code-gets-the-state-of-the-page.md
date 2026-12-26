# 0320 New code gets the state of the page

- **Status:** Accepted
- **Date:** 2026-12-26
- **Extends:** [ADR 0277](0277-vite-imports-a-module-as-wasm.md), [ADR 0280](0280-a-cell-keeps-state-between-browser-events.md)
- **Refs:** #429

## Context

A change to a file of a game loaded the page again, and the game started from the beginning. To see
a new colour of the shrine, the author had to play until a shrine came. The state of Mochi Snake is a
re-reduced store, and the state of Flappy Mochi is in a cell.

In both games the state is data. A value from a WebAssembly export is also data: a record comes to
the page as a plain object. So new code can use it if its type is the same.

## Decision

**`live` in `@mochi-lang/web/live` starts a page.**

```mochi
live(before =>
  createStage(canvas) |> Result.map(stage => run(canvas, stage, before)))
```

`before` is `None` at the first start. `run` gives `{ state, stops }`: a function that reads all
that the next code must keep, and the cleanups of the listeners and the frames.

**The Vite plugin runs the module with the `live` import again** when its code or an import of it
changes. Other pages load again, as before. The new code asks for the state, starts, and only then
do the cleanups of the old code run. So the old code goes on in each of these cases:

- The code has a type error. Vite shows it over the page.
- The GPU refuses a shader. `start` gives an `Err`, and the console has it.

**Another type of the state loads the page again, and the game starts from the beginning.** The
plugin compares the type before and after each change. The text that it compares has:

- the type at the call of `live`;
- the types of the exports of each module that the page imports with `?wasm`, because the page
  sees only an `extern type`;
- the declaration of each type with a name in this text.

The declaration of a type that the state does not name changes nothing, so a new uniform of a
shader keeps the state.

## Consequences

- Rules, scene and shaders change in both games while they run. A build has no code for it but
  `live` itself.
- The state must have only data. A function in it is old code, and no check finds it. The snake
  keeps its open sound, so the music goes on, but new code for the music starts with the next load.
- A new start value has no effect on a game that runs, because the state is older than it.
- All shaders of a page compile again at each change, and the old programs stay in the GPU until the
  page loads again.
- A document has one live page.
- The page with `live` must be JavaScript. A `?wasm` module can have its rules.
- With the option `open` of the plugin, a page loads again as before, because the plugin does not
  know its types.

## Rejected

- **`import.meta.hot.dispose` for the cleanups.** Vite calls it before it gets the new code, so a
  type error would stop the game.
- **Compare the values and not the types.** An empty array and `None` do not tell their types.
- **Convert an old state to the new type.** Each game would need code for it, only for its author.
