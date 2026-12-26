# 0237 — Releases are tagged binaries

- **Status:** Accepted. [ADR 0313](0313-packages-on-npm-for-bun.md) replaces point 6.
- **Date:** 2026-12-22
- **Refs:** [ADR 0231](0231-aot-release-binaries.md), `.github/workflows/release.yml`

## Context

`scripts/build-release.ts` builds standalone `mochi` and `mochi-lsp` binaries,
but nothing published them. The only way to use Mochi was to clone the repo and
install Bun. The repo also had no license, so nobody could legally reuse it.

## Decision

1. **The license is MIT.**
2. **A `v*` tag is a release.** The tag must match the version of
   `@mochi/cli`. One archive per platform holds both binaries and the license,
   with a SHA256 file next to it.
3. **Each platform builds on its own runner,** because Bun's AOT compiler
   builds only for the platform it runs on. Intel macOS is the exception: the
   arm64 runner cross-builds it with `--jit`, so it starts slower and is about
   twice the size. The workflow does not run that binary.
4. **The release build pins Bun.** AOT is experimental, so a Bun upgrade is a
   deliberate change here.
5. **Each native binary is smoke-tested outside the repo** before it is
   packaged. A pull request that changes the release files runs the same builds
   and publishes nothing.
6. **The npm packages stay private.** They export TypeScript and Mochi
   sources, which only a Bun workspace can load.

## Consequences

- TypeScript output that uses the prelude imports `@mochi/runtime`, which is
  not on npm. Users of a binary can use the JavaScript and wasm output.
- The macOS and Windows binaries are not notarized or signed with a developer
  certificate, so a browser download can show a warning.
