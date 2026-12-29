// `bun test` preload: fail fast when the untracked seed bundles do not match
// the tracked seed graph (ADR 0174), e.g. after a checkout with LEFTHOOK=0, or
// the bundle of the CLI does not match its Mochi sources (ADR 0336).
import { cliBundleFresh } from "./lib/cli-bundle";
import { seedBundlesFresh } from "./lib/seed-bundles";

if (!seedBundlesFresh() || !cliBundleFresh()) {
  console.error(
    "the bundles of the seed or the CLI are stale or missing: run `bun run seed:bundle`",
  );
  process.exit(1);
}
