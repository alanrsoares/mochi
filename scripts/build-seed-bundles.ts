// Rebuild the untracked seed bundles from the tracked seed graph (ADR 0174), and then the
// bundle of the CLI (ADR 0336). Skips a build when its stamp matches the current inputs.
//
//   bun scripts/build-seed-bundles.ts [--force] [--seed-only]
import { buildCliBundle } from "./lib/cli-bundle";
import { buildSeedBundles } from "./lib/seed-bundles";

const force = process.argv.includes("--force");
buildSeedBundles(undefined, force);
if (!process.argv.includes("--seed-only")) await buildCliBundle(force);
