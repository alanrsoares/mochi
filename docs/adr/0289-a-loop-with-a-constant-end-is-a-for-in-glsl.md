# 0289 A loop with a constant end is a `for` in GLSL

- **Status:** Accepted
- **Date:** 2026-12-25
- **Extends:** [ADR 0282](0282-a-subset-of-mochi-gives-a-shader.md)
- **Refs:** #344

## Context

The GLSL printer wrote each `loop` as `while (true)` with a `float` counter. The scene of Flappy
Mochi has five loops, and each one ends after 3 to 10 rounds.

ANGLE, which runs WebGL in Chrome, must know that a loop ends before Metal can optimize it. It
accepts only `for (…; i < constant; i++)` with an `int`, also with `<=`, and gives each other loop
a side effect (`EnsureLoopForwardProgress.cpp`). The GPU compiler then cannot unroll that loop.

Time of one draw in Chrome on an Apple M5, 921 600 pixels, median of 25 rounds, three runs. A copy
of the old shader in the same rounds was within 1% on the scene and 3% on the other pieces.

| Scene, by hand | GPU time |
|---|---|
| `while (true)`, no `Option` for an item of an array | -2% to 0% |
| `while (true)` with an `int` counter, no `Option` | -5% to -4% |
| `for` with a `float` counter | -13% to -11% |
| `for` with an `int` counter and the old body | -18% to -17% |
| `for` with an `int` counter and a short body | -23% to -22% |

## Decision

**A loop with a counter is a `for` with an `int`, and its body does not change.**

```glsl
for (int count = 0; count <= 4; count++) {
  float i = float(count);
  if (i == 4.0) {
    result = sum;
    break;
  }
  …
}
```

A parameter is a counter when all of this is true:

- It starts at a whole number that the source names, from 0.
- Each `recur` gives it `i + 1`, and no pattern in the body has its name.
- The loop always ends at one constant value of it. The body is `i == 4 ? … : …`, also with `>=`,
  `>` or `||`, or a `switch` on `Array.get(i, items)`. No `recur` is in the part for the end.
- The end is at most 32766, because an `int` of a fragment shader can have 16 bits.

The end is in the header with `<=`, so the `break` in the body still gives the result. The header
is there for the GPU compiler, and never ends the loop.

## Consequences

- The scene needs 17% to 18% less GPU time. The skewer and the gate need 0% to 9% less, and Mochi
  the same time. At most 6 colour values of a piece differ, by 1/255.
- The driver needs about the same time to build the shaders, and less for the scene.
- A loop with another end, such as `i >= n`, is `while (true)` as before.

## Rejected

- **A short body**, with the end only in the header. It gives 4% more on the scene, but a loop that
  also ends early needs a flag or the result two times.
- **No `Option` for an item of an array.** The GPU compiler removes it already.
