# 0290 A texture is a uniform that the build knows

- **Status:** Accepted
- **Date:** 2026-12-25
- **Extends:** [ADR 0282](0282-a-subset-of-mochi-gives-a-shader.md), [ADR 0283](0283-the-compiler-supplies-mochi-gpu.md)
- **Refs:** #344 (phase 2, shaders in Mochi)

## Context

The label of Flappy Mochi reads the distance to the edge of a letter from a texture. Mochi had no
texture, so that shader stayed in GLSL. GLSL ES 3.00 does not let a shader keep a `sampler2D` in a
local variable, in a record or in a choice between two. A shader in Mochi must also run on the CPU,
so that a test can check it.

## Decision

`mochi:gpu` gets three names:

| Name | Meaning |
|---|---|
| `Texture` | the type of an image. It is opaque |
| `texture(image, at)` | the color at a point, a `Vec4`. `0, 0` and `1, 1` are two corners |
| `textureOf(at => color)` | a texture for a test on the CPU |

**A texture is a field of the uniforms.** It prints as `uniform highp sampler2D uText;`, because
the default precision of a sampler is low.

**The build knows each texture**, as it knows an array of the uniforms. A function that takes a
texture is copied for each one. A `let` can give a texture another name. A choice between two
textures, or a texture in an array or a record of the shader, is an error at its place.

**The page gives its WebGL texture with the same type.** `redTexture` in `@mochi/web/webgl` makes a
`Texture`, and `setUniforms` binds each one to its own unit.

## Consequences

- The label is in Mochi. In four cases, no pixel differs from the GLSL on an Apple M5.
- On the CPU, `texture` with a texture of WebGL fails when it runs, because only the GPU can read it.
- Only 2D textures are there, and only `texture` reads them.

## Rejected

- **A function `Vec2 -> Vec4` as the uniform.** A test is simpler. But a page cannot give a WebGL
  texture for that type, so `setUniforms` would need a type of its own.
