// Rebuild the untracked seed bundles from the tracked seed graph (ADR 0174).
//
//   bun scripts/build-seed-bundles.ts
import { buildSeedBundles } from "./lib/seed-bundles";

buildSeedBundles();
