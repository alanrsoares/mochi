# `@mochi-lang/game`

What Flappy Mochi and Mochi Snake share (ADR 0319). It is for a game that draws every frame with
WebGL 2. It is not on npm.

- `@mochi-lang/game/stage`
  - `openStage(canvas, build)` makes the canvas ready and gives its WebGL 2 to `build`. The page
    loads again after the browser took the GPU away and gave it back.
  - `qualityFrom(least, start)` gives a function. Call it with the time of each frame. It gives the
    part of the pixels that the GPU can draw, from 1 to about `least`.
  - `fitStage(gl, canvas, wide, high)` gives the canvas and the viewport a size in pixels.
- `@mochi-lang/game/shade`, for shaders: `rgb` and `display` change sRGB to light and back; `hash`
  and `noise` give numbers from 0 to 1.

The bindings of the browser are in `@mochi-lang/web`.
