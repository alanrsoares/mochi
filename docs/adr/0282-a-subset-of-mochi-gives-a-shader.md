# 0282 A subset of Mochi gives a shader

- **Status:** Accepted
- **Date:** 2026-12-24
- **Extends:** [ADR 0281](0281-operators-on-vectors.md), [ADR 0168](0168-wasm-closures-and-monomorphization.md)
- **Extended by:** [ADR 0290](0290-a-texture-is-a-uniform-that-the-build-knows.md) (textures), [ADR 0291](0291-a-vertex-shader-is-a-function-to-a-record.md) (vertex shaders)
- **Refs:** #344 (phase 2, shaders in Mochi)

## Context

The rules, the scene and the page of Flappy Mochi are in Mochi. Its shaders are 895 lines of
GLSL. The name of a uniform is a string in `stage.mochi`, so a wrong name compiles and has no
effect. The sizes of two arrays are in both languages.

A trial (local branch `trial/shader-lantern`) made the GLSL of one piece from typed Mochi. In
14 cases, 10 of about 45,000 covered pixels differ from the original, each by 1/255. The trial
declared 35 externs by hand, because Mochi has no swizzle, no `abs` on a vector and no array
with a size.

## Decision

**The target is GLSL ES 3.00**, for WebGL 2. The printer is one more backend after inference.
It reads the marks of ADR 0281 and prints `a + b`. WGSL can be a second printer.

**What a shader can use**

| Mochi | GLSL |
|---|---|
| `number`, `bool` | `float`, `bool`; an index gets `int()` |
| a record with `x, y`, `x, y, z` or `x, y, z, w` | `vec2`, `vec3`, `vec4` |
| another closed record | `struct` |
| `let`, a ternary, a `switch` on `Option` or on literals | local names and `if` |
| `loop` with `recur` | a loop |
| a function | one function for each set of its function arguments |

**An entry is a function `(uniforms, varyings) => Option<Vec4>`.** `None` discards the pixel.
The uniforms are one closed record, and each field is one uniform with the same name. Each field
of the varyings is one varying, except `fragCoord: Vec4`: this is `gl_FragCoord`, the position of
the pixel. It is an input and not a function, so a test on the CPU can give it.

**A function that takes a function is copied for each argument**, as the wasm backend copies a
generic function for each type. The argument must be known at build time: a top-level function,
a record of them, or a lambda that captures no local name.

**All else is an error at its place in the source:** recursion, strings, `Array` functions, a
variant other than `Option`, an extern, an open record, and a function that is known only when
the program runs. The error names the entry that needs the code. The same code stays legal for
the CPU.

**A number can differ between the CPU and the GPU.** A `float` has 32 bits, and a division by
zero has no fixed result. A test on the CPU must compare with a tolerance.

### Changes to the language

1. **Swizzles.** `q.xz` reads fields of a vector and gives a vector. `{ ...q, xz: v }` writes
   them. The letters are `xyzw`, and a read can repeat one, as in `e.xyy`. It works only where
   the type is known to be a vector; `q => q.xz` still reads a field with the name `xz`. All
   backends have it. The game has 69 reads and 19 writes.
2. **Arrays with a size.** `[Vec3; 10]` is a type, only for a field of the uniforms. For
   inference it is `[Vec3]`. The printer reads the size, and the code that sets the uniforms
   fills missing items with zero. The game has two such arrays.
3. **The module `mochi:gpu`.** It is part of the compiler, because a Mochi type cannot say
   that `mix` takes numbers or vectors. It has `Vec2`, `Vec3`, `Vec4`, `sin`, `mix`, `dot` and
   the others, and its own `abs`, `min` and `max`. The types of the arguments choose, with the
   rule of ADR 0281: an unknown argument is a number. Each function also runs on the CPU, so
   `mochi test` can test a shape. The prelude does not change.
4. **How a page gets the shader.** `shader(Lantern.fragment)` from `mochi:gpu` has the type
   `Shader<Uniforms>`. The compiler replaces the call with the GLSL text. A program made from
   it accepts only a record of that type as its uniforms. It needs no bundler.
5. **`/` on vectors.** ADR 0281 rejected it because `v * (1 / k)` says the same. That is not
   true for a vector divided by a vector, as in `length(p / r)`. The game has 6 divisions by a
   number and 4 by a vector. So `/` takes vectors with the same rule as `*`, in all backends.

Not in the first version: textures, matrices, integers, derivatives (`fwidth`), storage
buffers, compute shaders and generic entries. Vertex shaders come after the sculpted pieces.
[ADR 0290](0290-a-texture-is-a-uniform-that-the-build-knows.md) adds textures, and [ADR 0291](0291-a-vertex-shader-is-a-function-to-a-record.md) adds vertex shaders.

## Consequences

- A wrong name or type of a uniform is a type error.
- One function can serve the rules on the CPU and a shader.
- `mochi:gpu` is the first module that the compiler supplies. The loader, the LSP and the Vite
  plugin must know it.
- A module with `shader(…)` depends on the bodies of the modules that it names, so a change to
  one of them must build it again.
- Copies make the GLSL longer. The trial had one copy of the ray marcher for each piece, as
  the game has today.

## Rejected

- **The size of an array at the entry, `shader(fragment, { uRings: 10 })`.** It needs no new
  syntax, but the size is then away from the type.
- **Functions for swizzles, `xz(q)` and `withXz(v, q)`.** They need no change to the language,
  but each write in a shader becomes a call that hides the mathematics.
- **One name for each size, `abs2` and `abs3`.** The trial used it, and the code read worse than
  the GLSL.
- **`abs` and `min` of the prelude on vectors.** `length` is a function on arrays there, and
  most programs have no vectors.
- **`import glsl from "./lantern.mochi?glsl"`.** It works only in Vite, and an extern would
  claim the type of the uniforms with no check.
- **A separate shader language in a string or in a block.** It would share no types and no
  functions with the program.
