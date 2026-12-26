# Flappy Mochi

A small game written in Mochi. The rules and the scene run as WebAssembly, and the page and
the GPU calls as JavaScript. Play it in the
[docs](https://alanrsoares.github.io/mochi/docs/examples/), or run it here:

```bash
bun run example:flappy
```

A change to the rules, the scene or a shader shows in the game that runs, and the game keeps its
state (ADR 0320). Another type of the state starts it from the beginning.

| File | Purpose |
|---|---|
| `src/rules.mochi` | The rules: pure functions from one game state to the next |
| `src/rules.spec.mochi` | Tests; an autopilot flies five courses past the hardest level |
| `src/game.mochi` | Draws a state, and moves each part of Mochi and of the stage; `main.mochi` imports it as WebAssembly with `?wasm` |
| `src/stage.mochi` | The WebGL functions that `game.mochi` imports: one for each piece |
| `src/letters.mochi` | Draws a text as distances, for the label shader |
| `src/main.mochi` | Loads the module, sends taps, runs the frame loop |
| `src/shaders/*.mochi` | The look, in Mochi: each piece is a sculpted distance field, in one light. `world.mochi` holds the camera, the light, the sky and the water, `quad.mochi` puts a piece on the screen, and `solid.mochi` walks the ray. The compiler gives their GLSL |

The browser must support WebAssembly garbage collection and WebGL 2. There are no pictures
and no models: `shaders/mochi.mochi` is the sculpt of Mochi, after the sticker sheet in
`apps/docs/public/illustrations/`, and `game.mochi` moves its joints. `apps/docs/manual/examples.ts`
builds the game into the docs site.
