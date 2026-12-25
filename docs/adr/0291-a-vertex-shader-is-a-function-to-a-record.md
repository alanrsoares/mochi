# 0291 A vertex shader is a function to a record

- **Status:** Accepted (the owner chose the form on 2026-12-25)
- **Date:** 2026-12-25
- **Extends:** [ADR 0282](0282-a-subset-of-mochi-gives-a-shader.md), [ADR 0284](0284-the-compiler-puts-the-text-of-a-shader-in-place-of-the-call.md)
- **Refs:** #344 (phase 2, shaders in Mochi)

## Context

The vertex shaders of Flappy Mochi were in GLSL, with a second copy of the camera and the colors.
The compiler did not compare their uniforms with the record that the page gives. A program without
meshes needs only the number of the vertex and the number of the instance.

## Decision

`mochi:gpu` gets `vertexShader`, `VertexShader<uniforms>` and
`VertexAt = { vertex: number, instance: number }`:

```
let corner = (u: Uniforms, at: VertexAt) => { position: v4(...), vLocal: ..., vPlane: ... }
export let vertex = vertexShader(corner)
```

- **The result is a record.** `position` is a `Vec4` and goes to `gl_Position`. Each other field is
  a varying, a number or a vector, with the same name in GLSL.
- **The rules of `shader` hold.** The argument is the name of a top-level function, `vertexShader`
  is not a value, and the build puts the text in the place of the call.
- **Both shaders of a program take one record of uniforms.** `shaderProgram` takes a
  `VertexShader<uniforms>` and a `Shader<uniforms>`, so `setUniforms` sets all of them.

**A shader gets no `fwidth`**, because a test on the CPU has no correct value for it. The vertex
shader of the flakes knows the size of a flake on the screen, so it gives the width of a pixel as a
varying.

## Consequences

- Flappy Mochi has no GLSL source. The quad has the same pixels as before in six cases. The edges of
  the flakes differ a little, because the width of a pixel is now one number for each corner.
- The compiler does not compare the varyings of the two shaders. A field that is missing in the
  result is an error of the GPU when it links the program.
- There are no attributes, so a mesh needs a later decision.

## Rejected

- **Only the uniforms that the vertex shader reads.** Each piece would not need its own vertex
  function. But `setUniforms` would need a type with the fields of both records.
- **A tuple of the position and a record.** It has the same meaning with one more level.
