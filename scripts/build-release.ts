import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import type { BunPlugin } from "bun";
import { REPO_ROOT } from "./lib";
import { buildCliBundle } from "./lib/cli-bundle";

type BinarySpec = {
  readonly name: string;
  readonly entry: string;
};

const BINARIES: readonly BinarySpec[] = [
  { name: "mochi", entry: join(REPO_ROOT, "packages/cli/src/cli.ts") },
  { name: "mochi-lsp", entry: join(REPO_ROOT, "packages/lsp/src/server.ts") },
];

const SEED_LOADER_PATH = resolve(REPO_ROOT, "packages/compiler/src/seed/loader.ts");
const MODULE_SEED_PATH = resolve(REPO_ROOT, "bootstrap/seed/module.bundle.cjs");
const MANIFEST_PATH = resolve(REPO_ROOT, "bootstrap/seed/manifest.json");
const GPU_PATH = resolve(REPO_ROOT, "packages/compiler/src/gpu/gpu.mochi");

const PORTABLE_SOURCE_PATH = resolve(REPO_ROOT, "packages/compiler/src/wasm/portable-source.ts");
const PORTABLE_HOST_PATH = resolve(REPO_ROOT, "packages/compiler/src/wasm/portable-host.mochi");

/** Embeds the portable wasm host's source, which the module reads from disk (ADR 0234). */
const embedPortableHostPlugin: BunPlugin = {
  name: "embed-mochi-portable-host",
  setup(build) {
    build.onLoad({ filter: /portable-source\.ts$/ }, (args) => {
      if (resolve(args.path) !== PORTABLE_SOURCE_PATH) return;
      return {
        loader: "ts",
        contents: `
import source from ${JSON.stringify(PORTABLE_HOST_PATH)} with { type: "text" };

export const portableHostSource = (): string => source;
`,
      };
    });
  },
};

/**
 * Replaces the filesystem-walking seed loader with static imports so
 * `bun build --compile` embeds the frozen compiler seed into the binary.
 */
const embedSeedPlugin: BunPlugin = {
  name: "embed-mochi-seed",
  setup(build) {
    build.onLoad({ filter: /seed[\\/]loader\.ts$/ }, (args) => {
      if (resolve(args.path) !== SEED_LOADER_PATH) return;
      return {
        loader: "ts",
        contents: `
import * as moduleSeed from ${JSON.stringify(MODULE_SEED_PATH)};
import manifestPath from ${JSON.stringify(MANIFEST_PATH)} with { type: "file" };
// \`host.mjs\` finds this file beside the entry (ADR 0283).
import gpuPath from ${JSON.stringify(GPU_PATH)} with { type: "file" };

export const seedPath = (name: string): string => {
  if (name === "manifest.json") return manifestPath;
  if (name === "gpu.mochi") return gpuPath;
  throw new Error(\`embedded mochi seed path not bundled: \${name}\`);
};

export const loadSeed = <T>(name: string): T => {
  if (name === "module.bundle.cjs") return ((moduleSeed as { default?: unknown }).default ?? moduleSeed) as T;
  throw new Error(\`embedded mochi seed not bundled: \${name}\`);
};
`,
      };
    });
  },
};

const parseFlag = (args: readonly string[], flag: string): string | undefined => {
  const prefix = `${flag}=`;
  const hit = args.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
};

const main = async (): Promise<void> => {
  const args = process.argv.slice(2);
  const outDir = resolve(parseFlag(args, "--outdir") ?? join(REPO_ROOT, "dist"));
  const only = parseFlag(args, "--bin");
  const target = parseFlag(args, "--target") as Bun.Build.CompileTarget | undefined;
  const ext =
    target?.includes("windows") || (!target && process.platform === "win32") ? ".exe" : "";

  // AOT: faster start and far less memory than the JIT (ADR 0231). `--jit` is the escape hatch.
  const aot = !args.includes("--jit");

  mkdirSync(outDir, { recursive: true });

  const selected = only ? BINARIES.filter((b) => b.name === only) : BINARIES;
  if (selected.length === 0) {
    console.error(`unknown binary: ${only}`);
    process.exit(1);
  }

  await buildCliBundle();
  for (const bin of selected) {
    const outfile = join(outDir, `${bin.name}${ext}`);
    const result = await Bun.build({
      entrypoints: [bin.entry],
      compile: {
        outfile,
        ...(target ? { target } : {}),
        // Never read the user project's bunfig.toml (e.g. `@mochi-lang/bun/preload` in `--jit`, #491).
        autoloadBunfig: false,
        aot,
        // `mochi` and `mochi-lsp` dynamically import `mochi.plugins.ts` from disk (#491).
        ...(aot ? { aotAllowCodeFromDisk: true } : {}),
      },
      plugins: [embedSeedPlugin, embedPortableHostPlugin],
      // `host.mjs` looks for `gpu.mochi` by its name, so the name has no hash.
      naming: { asset: "[name].[ext]" },
      minify: false,
      sourcemap: "none",
    });
    if (!result.success) {
      for (const log of result.logs) console.error(log);
      process.exit(1);
    }
    process.stdout.write(`built ${outfile}\n`);
  }
};

if (import.meta.main) await main();
