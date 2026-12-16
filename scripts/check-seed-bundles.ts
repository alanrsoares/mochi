// `bun test` preload: fail fast when the untracked seed bundles do not match
// the tracked seed graph (ADR 0174), e.g. after a checkout with LEFTHOOK=0.
import { seedBundlesFresh } from "./lib/seed-bundles";

if (!seedBundlesFresh()) {
  console.error("bootstrap/seed bundles are stale or missing: run `bun run seed:bundle`");
  process.exit(1);
}
