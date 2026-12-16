import { expect, test } from "bun:test";
import { appendFileSync, cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BOOTSTRAP_SEED } from "../scripts/lib/repo";
import { seedBundlesFresh } from "../scripts/lib/seed-bundles";

test("a seed bundle stamp goes stale when the manifest changes", () => {
  const dir = mkdtempSync(join(tmpdir(), "mochi-stamp-"));
  try {
    for (const name of [
      "manifest.json",
      ".bundles.sha",
      "compile.bundle.mjs",
      "module.bundle.cjs",
      "syntax.bundle.mjs",
    ])
      cpSync(join(BOOTSTRAP_SEED, name), join(dir, name));
    expect(seedBundlesFresh(dir)).toBe(true);
    appendFileSync(join(dir, "manifest.json"), " ");
    expect(seedBundlesFresh(dir)).toBe(false);
    rmSync(join(dir, ".bundles.sha"));
    expect(seedBundlesFresh(dir)).toBe(false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
