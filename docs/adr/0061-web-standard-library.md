# 0061 — Web standard-library bindings

- **Status:** Accepted
- **Source:** `examples/snake/src/host/*.ts`, `packages/web/*.mochi`

## Context

Snake's game and UI are Mochi, but browser APIs are isolated in handwritten TypeScript
host seams. The compiler already supports typed externs and opaque foreign types, but
the browser returns `null` and relies on mutable handles and callback cleanups.

## Decision

Ship browser APIs as `@mochi/web` modules, not compiler syntax. Public Mochi functions
are typed `extern`s over opaque DOM/Canvas types. The small runtime adapter converts
nullish browser results to Mochi's existing `Option`, and exposes mutation only through
named, typed operations such as `setFillStyle` and `storageSet`.

The initial modules are `@mochi/web/dom` and `@mochi/web/canvas`. They cover document
lookup, keyboard subscriptions, animation frames, storage, canvas lookup/context, and
basic 2D drawing. A later `@mochi/web/network` can add fetch/WebSocket after its task and
JSON contracts are designed.

## Consequences

Application Mochi code no longer needs null sentinels or untyped DOM host seams for this
surface. Browser-specific runtime code remains in a package, so the language and its
other targets stay platform-neutral. The adapter is intentionally narrow; it does not
ingest host `.d.ts` files or expose arbitrary property mutation.

## Alternatives rejected

- Browser primitives in the compiler or prelude: couples a general language to the web.
- Treating nullable APIs as non-null opaque values: unsound and the source of Snake's
  `nullEl` workaround.
- A generic `any` DOM bridge: loses the typed FFI boundary.

## Amended 2026-12-24: one module for each capability, and no TypeScript

`@mochi/web/dom` had grown to hold storage, media queries, the address and timers. The
package stays one, because all of it needs a browser. Its modules are now `dom`, `canvas`,
`storage`, `media`, `location`, `clipboard` and `time`.

The runtime adapter is gone. The extern words of ADR 0278 say what it did: `nullable` makes an
`Option`, and `try` makes a `Result`. The listeners, the timers and the frame loop are Mochi
functions that return `() -> ()` as their cleanup.

Each module reads the browser through `globalThis` at the call, not when it loads. A plain
`global` extern reads its function at the load, so an import outside a browser could fail.

A host gets a package of its own when a program needs it. `@mochi/node`, on the `node:`
modules that Bun also has, waits for the first program that reads files or starts a process.

`@mochi/node` has its first user now: the generator of the manual reads and writes files. Its
one module is `files`, with `readText`, `writeText` and `removeFolder`. Each returns a `Task`,
so a file that is not there is an error value.

## Amended 2026-12-26: sound and gamepads

Two modules join the package for a game that has effects and a pad. Both have only what a small
shooter uses.

- **`audio`** plays synthesized effects. An `Effect` is a record: a tone or a noise, the times of
  its envelope and its volume. So the rules of a game can choose a sound without the browser.
  `play` takes a delay and returns the cleanup that stops the sound. There are no audio files, no
  filters and no music.
- **`gamepad`** gives the connected pads as data: two sticks, and the names of the buttons that are
  down. The caller reads them in each frame, because a browser has no events for them. The dead
  zone is round, and the stick starts from 0 at its edge.

The names of the buttons are those of the standard layout. For a pad with another layout they can be
wrong, but the pad stays in the list, because its left stick is most often in the usual place.

Three modules grow for the same game. `dom` has `pointerOf`, which gives a mouse, a finger or a pen as
data. `canvas` has `shownWidth`. `webgl` has `Table`, a texture of numbers that a page fills again in
each frame. A vertex shader in Mochi has no attributes, so it reads the numbers of an object from the
table with `VertexAt.instance`, and one call draws a whole layer.
