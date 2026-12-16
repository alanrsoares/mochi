// Rebuild the untracked seed bundles from the tracked seed graph (ADR 0174).
// Skips the build when the stamp matches the current inputs.
//
//   bun scripts/build-seed-bundles.ts [--force]
import { buildSeedBundles } from "./lib/seed-bundles";

buildSeedBundles(undefined, process.argv.includes("--force"));
