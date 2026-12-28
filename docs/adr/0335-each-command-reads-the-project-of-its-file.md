# 0335 Each command reads the project of its file

- **Status:** Accepted
- **Date:** 2026-12-29
- **Extends:** [ADR 0317](0317-a-store-has-its-tests-and-its-own-intents.md)
- **Refs:** #471, #472, #473

## Context

`mochi app.mochi` and `mochi ts app.mochi` compiled the text of one file. They reported each
imported name as unbound, which is false. No command of the CLI read `mochi.plugins.ts`, so a
program that `bun test` could run did not compile with `mochi build`. No command checked a program
without output. The Bun loader and the Vite plugin printed the message of an error without its
place, below the source of the loader.

## Decision

- `mochi FILE` and `mochi ts FILE` compile the graph of the file, and print only that file. A
  pipe has no folder, so it still compiles as one text.
- `mochi check [file|dir …]` compiles the graph of each file, writes nothing, and prints each error
  once. With no argument it takes the current folder. It skips `node_modules` and
  hidden folders, which often hold copies of the program. It is silent on
  success.
- `mochi FILE`, `ts`, `dts`, `build` and `check` take the plugins from the nearest
  `mochi.plugins.ts` above the file, as the editor and the Bun loader do.
- One function, `reportErrors` of `@mochi-lang/compiler/module`, writes an error for the CLI, the
  Bun loader and the Vite plugin: `path:line:col: message`, the source line and the help. A path
  below the current folder is relative to it.
- The `SyntaxError` of the Bun loader has no stack. With a stack, Bun prints the source of the
  loader above the message.

## Consequences

- The commands run the manifest, which is code of the project.
- An error in an imported file stops `mochi FILE`.
- `mochi FILE` omits an imported name that is only a type. The old output imported it, and the
  JavaScript could not run.
