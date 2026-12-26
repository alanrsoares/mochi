# 0313 The packages are on npm, for Bun

- **Status:** Accepted
- **Date:** 2026-12-26
- **Supersedes:** point 6 of [ADR 0237](0237-tagged-binary-releases.md)

## Context

A program outside this repository cannot use the Bun loader, the Vite plugin or a binding: the packages
are private. ADR 0237 kept them so because "only a Bun workspace can load" them.

A test on 2026-12-26 packed them and installed the tarballs in an empty folder. A program with typed
queries on SQLite, `bun test` and a Vite build ran there. Two things were wrong:

- the compiler imports its three seed bundles from `bootstrap/seed`, which is outside its package;
- the `mochi` command has no `#!/usr/bin/env bun` line.

Node cannot load them: it does not take TypeScript from `node_modules`.

## Decision

1. **The packages go to npm as they are, as TypeScript and Mochi sources, and need Bun.** Vite runs with
   `bunx --bun vite`. A build to JavaScript for Node can come later, with no change for a program.
2. **The scope is `@mochi-lang`**, in the repository too, so that an import in the manual is the import in a
   program.
3. **The seed bundles are in the tarball of the compiler.**
4. **All packages have one version**, that of the `v*` tag. The release workflow publishes them after the
   binaries pass, with npm's trusted publishing, so the repository has no npm token.
5. **`mochi init <folder>` makes a project** with a program, a test and the settings of Bun.
6. **CI packs the packages, installs them in an empty folder and runs that project**, for each pull
   request. So a file that is missing from a tarball fails before a release.

These stay private: `test-support`, `lsp` (it is in the editor extension and the binaries), `vscode`.
