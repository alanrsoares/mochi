# 0280 A cell keeps state between browser events

- **Status:** Accepted
- **Date:** 2026-12-24
- **Extends:** [ADR 0061](0061-web-standard-library.md), [ADR 0277](0277-vite-imports-a-module-as-wasm.md)
- **Refs:** #344

## Context

The rules and the scene of Flappy Mochi were Mochi, but its page and its GPU calls were 410
lines of TypeScript. The page keeps a state: a tap changes it, and the next frame reads it.
A value in Mochi does not change, and a listener and a frame are two functions that the
browser calls, so no recursion can give the state from one to the other. `canvas.mochi` had
a private record with a `set` extern for this, and Preact apps use a ref.

There were also no bindings for WebGL.

## Decision

**`@mochi/web/cell` has one place for a value that changes.**

```mochi
let at = cell({ taps: 0, time: 0 })
onEvent(canvas, "pointerdown", _ => change(at, now => { ...now, taps: now.taps + 1 }))
everyFrame(time => change(at, now => { ...now, time }))
```

A `Cell<A>` is a record with a `value`, and `write` is a `set` extern on it. The language gets
no new form: a program could write this extern before. The state in the cell is still a value,
and each change is a function from one state to the next.

**`everyFrame` in `@mochi/web/time` runs a function at each frame** until its cleanup.
`startCanvasLoop` uses it.

**`@mochi/web/webgl` has WebGL 2 for quads.**

- `compileProgram` gives a `Result` with the text of the GLSL compiler. It reads the names of
  the uniforms once, so `setUniform` asks the GPU nothing.
- `Uniform` is a variant: `Float`, `Vec2`, `Vec3`, `Floats` and `Vec3s`. The host call comes
  from the constructor. Before, it came from the length of an array and from one name.
- A uniform that the shaders do not use has no effect, as in WebGL.

**A module that runs as WebAssembly names its host without a file.** `game.mochi` has
`extern scene : number -> () = "stage" "scene"`, and the page gives `{ stage }`. The functions
come from a canvas, so no file exports them.

## Consequences

- The example has no TypeScript but `vite.config.ts`. 18 frames of the old and the new build,
  with the same clock and taps, have the same pixels. The time that the page uses for a frame
  is also the same.
- The JavaScript of the page is 123 kB, and 106 kB before. Most of it is the host code of the
  WebAssembly module and the text of the shaders.
- A cell that starts empty needs its type: `let at : Cell<Option<Frame>> = cell(None)`. The
  compiler gives `let at = cell(None)` a type for each use, so one place can write a number and
  another can read a string. Each `set` extern has this fault, also before this decision. #324
  has the item for the compiler.
- A cell can hide a change from the reader of a program, as a ref does. So it is in the web
  package and not in the prelude.
- The name of a uniform is still text, and a wrong name has no error. The uniforms of a
  shader get a record type when the shader is Mochi (#344, phase 2).

## Rejected

- **One function, `run({ init, update, draw })`.** The page would send a message for each event
  to one `update`, and `stage.mochi` needs a state of its own that is not the state of the page.
  A cell and `everyFrame` cover both, and a program can write `run` with them.
- **Mutable variables in the language.** Only code that the browser calls needs one.
