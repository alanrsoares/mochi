# 0284 The compiler puts the text of a shader in the place of the call

- **Status:** Accepted
- **Date:** 2026-12-24
- **Extends:** [ADR 0282](0282-a-subset-of-mochi-gives-a-shader.md), [ADR 0283](0283-the-compiler-supplies-mochi-gpu.md)
- **Refs:** #344 (phase 2, shaders in Mochi)

## Context

ADR 0282 decided that `shader(Lantern.fragment)` from `mochi:gpu` has the type `Shader<Uniforms>`,
and that the compiler replaces the call with the GLSL text. The printer needs the typed code of
each module that the shader uses. Mochi has five outputs and an editor, and each one has a cache.

## Decision

**The text goes in when a module has its types.** `module/shaders.mochi` runs in `typeModule`,
which every graph output and the editor use. So they have the same text and the same errors, and no
backend knows the printer. The modules of a graph come in dependency order, so the code of each
import is ready. Inference marks the call, and after that the call has the mark `glsl` and one
argument, the text. It keeps its type, so the TypeScript output can write
`"…" as unknown as Shader<Uniforms>`.

**`Shader` is an opaque type with a parameter.** `extern type Shader<uniforms>` is now possible,
because `mochi:gpu` is a Mochi file and its type needs a parameter. In TypeScript the brand names
the parameter on both sides of an arrow, so `Shader<A>` is not `Shader<B>`. A value of the type is
a string of the host in all outputs, also in wasm.

**The argument is a name:** a top-level function of the module, an imported one, or
`Alias.name`. All else is an error at the argument, and so is a local name that hides a top-level
one. `shader` without a call is an error too. An error of the printer stays at the code that
causes it, in its own module, and names the shader. A shader that is in two places gives each
error once.

**A command that compiles one file gives an error for `shader`.** It does not read the other
modules. This is for `mochi <file>` and `mochi ts <file>`.

**A cache must see the bodies of the modules.** Most caches already did:

| Cache | What makes the text new |
|---|---|
| The Bun plugin | its key has the source of each module of the graph |
| wasm builds, `--watch` | a changed module makes each module that imports it new |
| The graph of the editor | the key of a module has the keys of its imports |
| Vite | the plugin tells Vite each file of the graph, and drops the module when one changes |

Vite keeps the code of a server module when only its import changed. For a module with the word
`shader`, that code can hold an old text.

**`shaderProgram` in `@mochi/web/webgl` makes a program from a `Shader<uniforms>`.** Its
`setUniforms` takes a record of that type. It asks WebGL for the uniforms of the program, with
their types and sizes, and reads each value at its name in the record. So the compiler gives no
table to the page. A missing item of an array is zero. `setUniforms` also puts the program in use,
because WebGL sets the uniforms of the program in use.

**A uniform cannot be an `Option`.** The rule for a record with a sized array now holds for every
record of uniforms. The GLSL struct of an `Option` has other fields than the value in Mochi, so a
page cannot set them by their names.

## Consequences

- A page with a wrong name or a wrong type of a uniform does not compile.
- A module with a shader that cannot compile has an error in the editor, at the import that
  reaches the wrong code.
- `shader(fragment)` has a type that the source did not name. So a `.d.ts` also imports the
  variants and the opaque types of the modules that the source imports by name.
- `setUniforms` sets every uniform. To set only some of them, use `setUniform` with the name.
- The JS output has the text once for each call. Bind it to a name to use it twice.

## Rejected

- **A pass in each backend.** Each one would need the graph and its own errors.
- **A table of the uniforms next to the text.** WebGL has the same facts, and also knows which
  uniforms the GLSL compiler removed.
- **A type for `Shader` that the compiler builds in.** One more parameter list in the parser is
  smaller, and a package can use it for its own host types.
