A vertex shader tells the GPU where a shape is, and a fragment shader tells it the colour of each pixel. In Mochi each one is a function, and the compiler writes it as GLSL for WebGL 2.

## Write a fragment shader

The module `mochi:gpu` comes with the compiler. It has the types `Vec2`, `Vec3` and `Vec4`, and the functions of GLSL.

```mochi:glow.mochi
import { length, mix, sin, v3, v4, Vec2, Vec3 } from "mochi:gpu"

export type Uniforms = { uTime: number, uColours: [Vec3; 2] }
export type Varyings = { vPlace: Vec2 }

let colour = (u: Uniforms, i: number) => switch Array.get(i, u.uColours) {
  | Some(c) => c
  | None => v3(0, 0, 0)
}

/// A disc that grows and shrinks.
export let glow = (u: Uniforms, io: Varyings) =>
  let far = length(io.vPlace) / (0.8 + 0.1 * sin(u.uTime)) in
  let c = mix(colour(u, 0), colour(u, 1), far) in
    far > 1 ? None : Some(v4(c.x, c.y, c.z, 1))
```

- **Uniforms** are the values that the page gives to the shader. Each field is one uniform with the same name. It is a number, a `bool`, a record of them, or an array of them.
- **Varyings** come from the vertex shader. Each one is a number or a vector. A field `fragCoord: Vec4` is different: it is the position of the pixel on the canvas, `gl_FragCoord` in GLSL.
- **The result** is the colour of the pixel, or `None` to draw no pixel.

`[Vec3; 2]` is an array with a size, which GLSL needs. In the rest of the program it is `[Vec3]`.

A shader can call your functions from any module. The same function also runs in JavaScript, so you can test it without a GPU.

## Get the GLSL

`shader` takes the name of the function. The compiler puts the GLSL text in the place of the call.

```mochi:text.mochi
import { shader, Shader } from "mochi:gpu"
import { glow, Uniforms } from "./glow"

export let text : Shader<Uniforms> = shader(glow)
```

`text` is a string when the program runs. For Mochi and TypeScript its type is `Shader<Uniforms>`, so the uniforms stay known. The name must be a function at the top level of a module. A lambda or a parameter is an error.

## Write a vertex shader

`vertexShader` gives the text of a vertex shader. Its function takes the uniforms and the numbers of a vertex:

```mochi:corner.mochi
import { floor, mod, v2, v4, VertexAt, vertexShader } from "mochi:gpu"
import { Uniforms } from "./glow"

/// One of the four corners of the canvas.
let corner = (_u: Uniforms, at: VertexAt) =>
  let place = v2(mod(at.vertex, 2), floor(at.vertex / 2)) * 2 - 1 in
    { position: v4(place.x, place.y, 0, 1), vPlace: place }

export let vertex = vertexShader(corner)
```

`position` is the place of the vertex on the screen. Each other field is a varying, which the fragment shader reads with the same name. `at.instance` is the number of the copy when one call draws many.

## Use it on a page

`shaderProgram` in `@mochi-lang/web/webgl` makes a WebGL program from the two shaders. Both must take the same uniforms:

```mochi:page.mochi
import { drawQuad, shaderProgram } from "@mochi-lang/web/webgl"
import { vertex } from "./corner"
import { text } from "./text"

/// Gives a function that draws the frame at `time`, or the error of the GPU.
export let drawing = gl =>
  shaderProgram(gl, vertex, text)
    |> Result.map(program =>
      time => {
        program.setUniforms({ uTime: time, uColours: [{ x: 1, y: 0.8, z: 0.4 }] });
        drawQuad(gl)
      })
```

`setUniforms` takes only the record type of the shaders. A wrong name or a wrong type does not compile. It sets each uniform, and it fills a short array with zeros.

## What a shader can use

A shader has numbers, vectors, records, `Option`, `switch`, and `loop`. It has no strings, no recursion, and no functions of the prelude for arrays except `Array.get`. If your code uses something else, the error is at that code, also in another file:

```text
the shader 'glow' cannot use 'Str.length'
```

The commands that compile one file, `mochi file.mochi` and `mochi ts file.mochi`, cannot read the other files. Use `mochi build` or [Vite](typescript#with-vite).
