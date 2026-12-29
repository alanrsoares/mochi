# 0336 The CLI is Mochi, compiled into a bundle

- **Status:** Accepted
- **Date:** 2026-12-29
- **Extends:** [ADR 0174](0174-untracked-seed-bundles.md), [ADR 0335](0335-each-command-reads-the-project-of-its-file.md)

## Context

The `mochi` command was the last program of the project that a user starts and that was
TypeScript. It reads files, calls the compiler and prints, which Mochi can do with externs.

Bun can load `.mochi` files, but the loader is not a good way to start a command. A start took
110 ms with a warm cache and 630 ms without one, and the loader writes its cache in the folder
of the user. The TypeScript command started in 70 ms.

## Decision

- The commands are in `packages/cli/src/cli.mochi`. `host.mochi` has the externs, `biome.mochi`
  the layout of the output, `init.mochi` the files of a new project, and `wasm.mochi` the
  WebAssembly build and its watch mode.
- A command gives a `Result` or a `Task`. One place prints the error and sets the exit code.
- `scripts/lib/cli-bundle.ts` compiles them into `packages/cli/src/cli.bundle.mjs`, and
  `cli.ts` only imports that file. The compiler, the formatter and the codemods stay outside the
  bundle, because they find their own files on disk.
- Git does not track the bundle. `bun run seed:bundle` makes it after the bundles of the seed, so
  `bun install` and the Git hooks make it too. A stamp skips the build when no source changed, and
  `bun test` stops when the bundle is old.
- `seed:refresh` makes the bundle after the last freeze, so the CLI can use a feature that the
  same change adds to the language.
- `driver.mochi` stays. It is the entry of the fixpoint, and it has no plugins and no Biome.

## Consequences

- The command starts as fast as before, and its messages and files are the same, but for four
  texts. An error in the module of a codemod starts with the name of the file. `mochi ""` also
  says `unknown command`. A WebAssembly file that cannot be written gives its own name and not
  the entry. `mochi init` makes one hyphen from several in the name of the package.
- After an edit to the CLI, run `bun run seed:bundle` before you start the command.
- An error in the CLI's sources also stops `bun install` in the repository.
