// Refresh `bootstrap/seed` after a change to the compiler, and print one line.
// The committed seed emits a seed, and that seed emits the final one: a codegen
// change needs both steps. Uncommitted changes in `bootstrap/` are replaced.
//
//   bun run seed:refresh
// Not "./lib": that loads the bundles, which a failed freeze removes.
import { REPO_ROOT } from "./lib/repo";

const steps: readonly (readonly string[])[] = [
  ["git", "checkout", "HEAD", "--", "bootstrap"],
  // Git ignores the bundles, and a failed freeze leaves none to compile with.
  ["bun", "scripts/build-seed-bundles.ts", "--seed-only"],
  ["bun", "scripts/freeze-seed.ts"],
  ["bun", "scripts/freeze-seed.ts"],
  // The CLI can use what the new compiler adds, so it comes after the last freeze (ADR 0336).
  ["bun", "scripts/build-seed-bundles.ts"],
  ["bun", "scripts/freeze-seed.ts", "--check"],
];

let last = "";
for (const cmd of steps) {
  const run = Bun.spawnSync([...cmd], { cwd: REPO_ROOT, stdout: "pipe", stderr: "pipe" });
  const output = `${run.stdout}${run.stderr}`.trim();
  if (run.exitCode !== 0) {
    console.error(`${cmd.join(" ")} failed\n${output}`);
    process.exit(1);
  }
  last = output.split("\n").at(-1) ?? "";
}
console.log(last);
