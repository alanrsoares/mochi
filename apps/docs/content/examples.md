Each example is a complete program. Read its source, then change it.

## Flappy Mochi

Tap, or press `Space`, to fire the jetpack. Fly between the dango.

```example
flappy-mochi
```

The rules and the drawing are Mochi, compiled to a 14 kB [WebAssembly](webassembly) module. The page is Mochi too, compiled to JavaScript: it gives the module the GPU and the taps. The shaders have no pictures and no models: each piece is a formula for a distance, and Mochi, the language, moves its joints.

The rules are functions from one state to the next. This is the flap:

```mochi
type Phase = | Ready | Playing | Over
type Game = { y: number, vy: number, phase: Phase, time: number }

let start : () -> Game = () => { y: 290, vy: 0, phase: Ready, time: 0 }

export let flap : Game -> Game = g => switch g.phase {
  | Over => g.time > 30 ? start() : g
  | _ => { ...g, vy: -6.4, phase: Playing }
}
```

Run it from a clone of the repository:

```bash
bun install
bun run example:flappy
```

## Snake

A snake game on a canvas, with [JSX](jsx) components, a store and a live list of high scores. It has its own server, so it does not run on this page. The [source](https://github.com/alanrsoares/mochi/tree/main/examples/snake) is in the repository.

```bash
bun run example:snake
```

It opens at `http://localhost:3000`.

## Programs for the terminal

- [Game of Life](https://github.com/alanrsoares/mochi/tree/main/examples/life): an animation from pure functions and [tasks](task).
- [Async](https://github.com/alanrsoares/mochi/tree/main/examples/async): asynchronous steps that can fail, in one pipeline.
- [Modules](https://github.com/alanrsoares/mochi/tree/main/examples/modules): a program in two files.
- [Interop](https://github.com/alanrsoares/mochi/tree/main/examples/interop): browser and JavaScript functions with [externs](externs).
