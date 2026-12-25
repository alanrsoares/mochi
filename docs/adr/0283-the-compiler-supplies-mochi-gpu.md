# 0283 The compiler supplies the module `mochi:gpu`

- **Status:** Accepted
- **Date:** 2026-12-24
- **Extends:** [ADR 0281](0281-operators-on-vectors.md), [ADR 0282](0282-a-subset-of-mochi-gives-a-shader.md)
- **Refs:** #344 (phase 2, shaders in Mochi)

## Context

ADR 0282 decided that `mochi:gpu` has the vector types and the functions of a shader. In GLSL,
`mix` takes numbers or vectors, and `length` takes a vector of any size. A Mochi type cannot say
this. The functions must also run on the CPU, and in wasm, with the same results.

## Decision

**The module is a Mochi file**, `packages/compiler/src/gpu/gpu.mochi`. `resolveImport` gives its
path for the name `mochi:gpu`, so the loader, the editor and wasm read it as any other module.
JS, TypeScript and `.d.ts` output import it as `@mochi/compiler/gpu`. The Vite plugin resolves
that name, so an app does not need the package. A compiled `mochi` binary has the file inside.

**`mochi build` writes the module beside the entry**, as `mochi-gpu.js` or `mochi-gpu.ts`, and the
output imports that file. The compiler's package is private and exports Mochi source, which Node
cannot load ([ADR 0237](0237-tagged-binary-releases.md)). For a sidecar from `mochi dts`, the
package has the types in `gpu.d.mochi.ts`, and a test compares that file with the module.

**The type of the function tells how it takes vectors:**

| Function in `gpu.mochi` | With vectors |
|---|---|
| each argument and the result is a number: `sin`, `mix`, `max` | one call for each field; a number goes to each call |
| each argument is a `Vec4`: `length`, `dot`, `normalize`, `reflect` | the missing fields are 0, and a vector result keeps the fields of the argument |
| all others: `v3`, `withW`, `cross` | no special rule |

A missing field of 0 does not change a sum of products, so one function is correct for the three
sizes.

**An argument of an unknown type is a number** for the first kind, as in ADR 0281. The second
kind needs a known vector and gives an error without one. A call with vectors needs all its
arguments.

**Only a name that comes from `mochi:gpu` has these rules.** The scheme of an imported name holds
this fact, so `Gpu.mix` has them, and a local `mix` does not. `let m = mix` is a function on
numbers.

**Inference marks the call**, and `infer/vectors.mochi` writes it as calls on numbers or on `Vec4`
before a backend reads it. A shader printer can read the mark and print the GLSL call.

## Consequences

- The module has only the functions that the shaders of Flappy Mochi use. A new function on
  numbers needs one line in `gpu.mochi`.
- `withZ(v, z)` and `withW(v, w)` add the last field to a vector, as `vec3(v, z)` and `vec4(v, w)` do
  in GLSL. `v4(v, w)` cannot have this meaning: `v4` is curried, so it would wait for two more numbers.
- `sin` and the others are the `Math` functions of JavaScript. A GPU has less precision, so a
  test on the CPU does not promise equal bits on the GPU.
- A wasm build with `--portable` cannot use the functions that import `Math`.
- The error for two vectors of different sizes no longer names an operator, because a function
  gives it too.
