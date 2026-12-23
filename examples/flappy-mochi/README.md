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
| `src/game.mochi` | Draws a state, and moves each part of Mochi and of the stage; the entry of the WebAssembly module |
| `src/stage.ts` | The canvas functions that `game.mochi` imports |
| `src/main.ts` | Loads the module, sends taps, runs the frame loop |
| `src/art/` | Pixel art, drawn for this game after the sticker sheet in `apps/docs/public/illustrations/` |

The browser must support WebAssembly garbage collection. `apps/docs/manual/examples.ts`
builds the game into the docs site.
