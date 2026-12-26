import { expect, setDefaultTimeout, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { repoRoot } from "@mochi-lang/test-support";

// These tests start a process, which is slow on a busy machine.
setDefaultTimeout(30_000);

test("outline:mochi prints users and call cycles", async () => {
  const dir = mkdtempSync(join(tmpdir(), "outline-"));
  try {
    const file = join(dir, "m.mochi");
    await Bun.write(
      file,
      "let even = n => odd(n)\nlet odd = n => even(n)\nexport let run = even\n",
    );
    const { stdout } = Bun.spawnSync([
      "bun",
      join(repoRoot(import.meta.url), "scripts/outline-mochi.ts"),
      file,
    ]);
    expect(stdout.toString().split("\n").slice(1, 5)).toEqual([
      "1 even 1 <- odd run",
      "2 odd 1 <- even",
      "3*run 2 <- ",
      "cycle (2 lines): even odd",
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
