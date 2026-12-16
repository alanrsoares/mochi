# 0174 — The seed bundles are built at install, not tracked

- **Status:** Accepted
- **Date:** 2026-12-17
- **Amends:** [ADR 0090](0090-bootstrap-chain.md) (what the reviewed seed holds),
  [ADR 0125](0125-bootstrap-compile-targets.md) (the synchronous compile bundle)

## Context

`bootstrap/seed/` held two forms of the same compiler. One is the emitted
TypeScript graph, which is reviewed and hashed in `manifest.json`. The other is
four `bun build` bundles of that graph: `compile.bundle.cjs`,
`compile.bundle.mjs`, `module.bundle.cjs` and `syntax.bundle.mjs`, about 3.5 MB.
The hosts load the bundles, not the graph.

The bundles are a pure function of the tracked graph, and building them takes
well under a second. Nobody reviews them. Each `seed:freeze` added megabytes of
diff and history that GitHub cannot render. They also made JavaScript the
largest language in the repository's statistics. `compile.bundle.cjs` had no
runtime consumer: `compile/sync.ts` imports the ESM twin, and only two one-off
bench scripts read the CommonJS file.

## Decision

1. Git does not track the seed bundles. `.gitignore` excludes
   `bootstrap/seed/*.bundle.{cjs,mjs}`. The graph, the `.d.mts` sidecars and the
   manifest stay tracked.
2. `bun run seed:bundle` (`scripts/build-seed-bundles.ts`) builds the bundles from
   the tracked graph. The root `prepare` script runs it, so `bun install` builds
   them in CI and after a clone. The lefthook `post-checkout`, `post-merge` and
   `post-rewrite` hooks run it when the graph can change. `seed:freeze` runs it
   after writing a new graph.
3. The manifest no longer hashes the bundles. `seed:check` still proves the
   graph matches today's sources, and the bundles derive from that graph.
4. `compile.bundle.cjs` is deleted. The bench scripts that compared against it
   load `compile.bundle.mjs`, which bundles the same entry.

## Consequences

- A fresh clone needs `bun install` before any host can compile. This was
  already true for dependencies.
- `seed:bundle` writes `bootstrap/seed/.bundles.sha`, a hash of the manifest
  and the build recipe, and skips the build while it matches (`--force`
  rebuilds). The `bun test` preload `scripts/check-seed-bundles.ts` fails when
  the stamp is stale or a bundle is missing, so a tree whose graph changed
  without a hook (such as with `LEFTHOOK=0`) cannot test against old bundles.
- Seed refresh PRs only show the graph and manifest diff.
