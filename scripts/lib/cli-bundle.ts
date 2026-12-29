// Compile the CLI, which is Mochi, into the module that `cli.ts` starts (ADR 0336). The
// bundle is untracked, as the seed bundles are (ADR 0174). The loader of `.mochi` files is
// too slow for each start of a command, and it keeps a cache in the folder of the user.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BOOTSTRAP_SEED, REPO_ROOT, sha256 } from "./repo";

const CLI = join(REPO_ROOT, "packages/cli");
export const CLI_BUNDLE = join(CLI, "src/cli.bundle.mjs");
const STAMP = join(CLI, "src/.cli.bundle.sha");
// Host code that stays outside: it finds its own files from the place where it is.
const EXTERNAL = [
  "@biomejs/*",
  "@mochi-lang/codemod",
  "@mochi-lang/compiler",
  "@mochi-lang/dx",
  "@onrails/*",
];

const inputsHash = (): string =>
  sha256(
    [
      ...readdirSync(join(CLI, "src"))
        .filter((file) => file.endsWith(".mochi") && !file.endsWith(".spec.mochi"))
        .sort()
        .map((file) => join(CLI, "src", file)),
      join(CLI, "package.json"),
      join(REPO_ROOT, "packages/bun/cli.mochi"),
      join(REPO_ROOT, "packages/bun/src/runtime.ts"),
      join(REPO_ROOT, "packages/bun/src/plugin.ts"),
      join(REPO_ROOT, "packages/compiler/src/prelude/runtime.ts"),
      join(BOOTSTRAP_SEED, "manifest.json"),
      import.meta.path,
    ]
      .map((path) => readFileSync(path, "utf8"))
      .join("\0"),
  );

/** True when the bundle is made from the current sources. */
export const cliBundleFresh = (): boolean =>
  existsSync(CLI_BUNDLE) && existsSync(STAMP) && readFileSync(STAMP, "utf8") === inputsHash();

export const buildCliBundle = async (force = false): Promise<void> => {
  if (!force && cliBundleFresh()) return;
  // Read before the build, so an edit during the build leaves the bundle stale.
  const stamp = inputsHash();
  // Not a static import: the loader needs the seed bundles.
  const { mochiPlugin } = await import("@mochi-lang/bun/plugin");
  const built = await Bun.build({
    entrypoints: [join(CLI, "src/cli.mochi")],
    target: "bun",
    external: EXTERNAL,
    plugins: [mochiPlugin],
  });
  writeFileSync(CLI_BUNDLE, await built.outputs[0]!.text());
  writeFileSync(STAMP, stamp);
};
