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

## Mochi Snake

Turn with the arrow keys or with `W`, `A`, `S` and `D`. On a phone, swipe. A gamepad works too.

```example
snake
```

The snake is a corgi. Each dango makes it one cell longer, and it must not run into itself or into a stone. When it goes away from a dango that is not on the screen, a soft wind blows to the dango through the trees and shows the way back. The gate of an Inari shrine makes the corgi a fox spirit for a short time: nothing stops it, and each dango counts double. The garden has no end, and the trees are not in the way: a tree becomes clear when the corgi goes below it.

All of it is Mochi: the rules, the page and the shaders. The rules know only cells and directions, and each step makes a new state:

```mochi
type Direction = | Up | Down | Left | Right

export let nextHead = ((x, y), dir) => switch dir {
  | Up => (x, y - 1)
  | Down => (x, y + 1)
  | Left => (x - 1, y)
  | Right => (x + 1, y)
}
```

A [re-reduced](https://github.com/alanrsoares/re-reduced) store holds the state. Its actions call the rules, and its effects show the score, play the sounds and keep the best score.

The scene turns that state into a smooth line through the cells, and the body of the corgi is one band along the line. The [source](https://github.com/alanrsoares/mochi/tree/main/examples/snake) is in the repository. Run it from a clone:

```bash
bun run example:snake
```
