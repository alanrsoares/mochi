# Dango Swarm

A top-down shooter: Mochi against waves of angry dango. It is the second game of
[#344](https://github.com/alanrsoares/mochi/issues/344), and it asks if state that never
changes can keep up with about 1,000 moving objects. The rules and the scene run as
WebAssembly, and the page and the GPU calls as JavaScript. Play it in the
[docs](https://alanrsoares.github.io/mochi/docs/examples/), or run it here:

```bash
bun run example:dango
```

| | Walk | Aim and shoot | Start |
|---|---|---|---|
| Keys and mouse | `W` `A` `S` `D` | Mouse, or the arrow keys; `Space` shoots too | Click, `Space` or `Enter` |
| Touch | Left thumb | Right thumb | Tap |
| Gamepad | Left stick | Right stick; a right trigger shoots too | South button or start |

`M` or the button turns the sound off and on. If a game that starts with a gamepad has no
sound, press a key or click: a browser can wait for that. The best score stays in the storage of the
browser. When the system asks for less motion, nothing shakes or flashes.

| File | Purpose |
|---|---|
| `src/rules.mochi` | `step : State -> Input -> State`, 60 times a second: phases, waves, Mochi, hits, pickups and the events of the tick |
| `src/enemies.mochi` | The four kinds of dango: how each one moves, shoots and comes to the field |
| `src/swarm.mochi` | Finds the enemies near a place, in a row that is in order from left to right |
| `src/motion.mochi` | Directions, distances and chance, with no sine, so each engine gives the same game |
| `src/bot.mochi` | A simple computer player |
| `src/endless.mochi` | A wave that does not end, to measure the game |
| `src/game.mochi` | Keeps the state, and runs a tick or draws a frame; `main.mochi` imports it as WebAssembly with `?wasm` |
| `src/scene.mochi` | Turns a state into sprites and layers, and holds the camera |
| `src/look.mochi` | The numbers of a sprite that the scene and the shaders agree on |
| `src/stage.mochi` | The GPU: all sprites go there in one table, and each layer is one draw call |
| `src/input.mochi` | What the player wants, from keys, a mouse, two thumbs or a gamepad |
| `src/sounds.mochi` | The sounds, each made from tones and noise |
| `src/main.mochi` | Loads the module, runs the frame loop, and shows the sticks and the times |
| `src/words.mochi` | Writes the words around the game, and keeps the best score |
| `src/shaders/*.mochi` | The look, in Mochi: `garden` is the field, and `dango`, `mochi` and `bits` draw the sprites, in the light of `light.mochi` |
| `src/*.spec.mochi` | Tests: limits that hold in each state, each kind of dango, the camera, and full games by the computer player |
| `bench/play.mochi` | A late wave that does not end, for the benchmark |
| `bench/layouts.mochi` | The same objects in three layouts, for the benchmark |

The browser must support WebGL 2. A browser without WebAssembly garbage collection gets the
rules as JavaScript. There are no pictures and no sound files.

## Measure it

These parts of the address change the game. Use them together, for example
`?bot&swarm=8&seed=7&stats`.

| Part | Effect |
|---|---|
| `?seed=7` | The same game each time. Without it, the time picks the seed |
| `?bot` | The computer plays, and starts each new game. Its score is not stored as the best one |
| `?swarm=8` | Starts in wave 8, which does not end, and Mochi cannot lose. With `?bot` the number of objects grows, to about 500 to 1,850 after a minute and 1,900 to 2,200 after five |
| `?engine=js` | The rules and the scene as JavaScript, not as WebAssembly |
| `?stats` | One line each second: engine, objects, pixels, frames a second, the longest frame, and the mean time of a tick and of a draw |

The rules have a limit for enemies, for their shots and for crumbs. So the number of objects
stops to grow, and each one has its place in the table of the GPU.

The time of a draw is the time on the CPU: the scene, the table and the draw calls. It does
not have the time of the GPU. A page that cannot keep 40 frames a second draws fewer pixels,
and the pixels in the line show it.

The benchmark runs the rules in headless Chromium, as JavaScript and as WebAssembly. It needs
the Chromium of Playwright, or the path of another one in `CHROMIUM`:

```bash
bun scripts/bench-swarm.ts           # times, garbage and pauses; less than a minute
bun scripts/bench-swarm.ts layouts   # only the layouts
```

An object is a record with two vectors, `at` and `v`. A flat record with four numbers takes a
little less time and memory, but `shot.at + shot.v` reads better, and both use much less than
1% of a frame. One array for each field takes more time and more memory than records.
