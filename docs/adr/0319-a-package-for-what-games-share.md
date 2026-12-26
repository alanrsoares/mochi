# 0319 A package for what games share

- **Status:** Accepted
- **Date:** 2026-12-26
- **Refs:** #428

## Context

Flappy Mochi and Mochi Snake have the same parts, and each game had its own copy. A comparison of the
two gives three groups.

| Part | The two games |
|---|---|
| A WebGL 2 canvas that survives a lost GPU | the same |
| Fewer pixels while the frames are slow | the same, with another least value |
| The size of the canvas and the viewport | the same end; each game picks its size |
| `rgb`, `display`, `hash` and `noise` in shaders | the same |
| The best score in the storage | the same |
| The query for less motion | the same |
| The loop | looks the same: one has a fixed tick, the other a step that gets shorter and a clock for the picture |
| Input | looks the same: one has one key and a tap, the other turns, swipes and a gamepad |
| Sound, letters, the table of objects | only one game has it |

## Decision

- `@mochi-lang/game` has `stage` (`openStage`, `qualityFrom`, `fitStage`) and `shade` (`rgb`,
  `display`, `hash`, `noise`).
- `@mochi-lang/web` gets what a page that is not a game can use: `storedNumber` in `storage` and
  `wantsCalm` in `media`.
- A part goes in the package only when two games use it.
- The package is not on npm. `scripts/pack-npm.ts` does not name it.

## Consequences

- The two games are 130 lines shorter. The GLSL of their 26 shaders did not change.
- The loop, the input and the sound stay in each game until a second game needs the same.
