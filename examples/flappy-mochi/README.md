# Flappy Mochi

A small game written in Mochi and compiled to WebAssembly. Play it in the
[docs](https://alanrsoares.github.io/mochi/docs/examples/), or run it here:

```bash
bun run example:flappy
```

| File | Purpose |
|---|---|
| `src/rules.mochi` | The rules: pure functions from one game state to the next |
| `src/rules.spec.mochi` | Tests; an autopilot flies five courses past the hardest level |
| `src/game.mochi` | Draws a state, and moves each part of Mochi and of the stage; `main.ts` imports it as WebAssembly with `?wasm` |
| `src/stage.ts` | The WebGL functions that `game.mochi` imports: one for each piece |
| `src/main.ts` | Loads the module, sends taps, runs the frame loop |
| `src/shaders/` | The look: each piece is a sculpted distance field, in one light. `world.glsl` holds the camera, the light, the sky and the water |

The browser must support WebAssembly garbage collection and WebGL 2. There are no pictures
and no models: `mochi.glsl` is the sculpt of Mochi, after the sticker sheet in
`apps/docs/public/illustrations/`, and `game.mochi` moves its joints. `apps/docs/manual/examples.ts`
builds the game into the docs site.
