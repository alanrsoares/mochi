// Make the npm tarballs of the public packages (ADR 0313).
//
//   bun scripts/pack-npm.ts [outdir]      (default: out/npm)
//
// The packages are `private` in the repository, so this script is the only way to publish them.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { $ } from "bun";
import { REPO_ROOT } from "./lib";
import { buildCliBundle, CLI_BUNDLE } from "./lib/cli-bundle";

const PUBLIC = [
  "bun",
  "cli",
  "codemod",
  "compiler",
  "drizzle",
  "dx",
  "json",
  "node",
  "plugin-preact",
  "plugin-re-reduced",
  "plugin-styled-cva",
  "query",
  "runtime-components",
  "test",
  "vite-plugin",
  "web",
] as const;

const SCOPE = "@mochi-lang/";
const REPOSITORY = "https://github.com/alanrsoares/mochi";
// The compiler reads these at run time. The rest of the seed is the source of the bundles.
const SEED =
  /^(manifest\.json|(compile|syntax)\.bundle\.(mjs|d\.mts)|module\.bundle\.cjs|.*types\.d\.ts)$/;

type Manifest = Record<string, unknown> & {
  readonly name: string;
  readonly version: string;
  readonly description?: string;
  readonly dependencies?: Readonly<Record<string, string>>;
};

const isTest = (path: string): boolean =>
  /\.spec\.|\/mochi\.plugins\.|\.bench\.|\/fixtures\//.test(path);

const readManifest = (name: string): Manifest =>
  JSON.parse(readFileSync(join(REPO_ROOT, "packages", name, "package.json"), "utf8"));

const { version } = readManifest("cli");

const publicManifest = (source: Manifest, directory: string): Manifest => {
  const { private: _, devDependencies: __, ...kept } = source;
  if (!kept.description) throw new Error(`${kept.name} has no description`);
  const dependencies = Object.entries(source.dependencies ?? {}).map(([name, range]) => {
    if (!range.startsWith("workspace:")) return [name, range];
    if (!PUBLIC.some((known) => SCOPE + known === name))
      throw new Error(`${source.name} needs ${name}, which is not public`);
    return [name, version];
  });
  return {
    ...kept,
    version,
    dependencies: Object.fromEntries(dependencies),
    license: "MIT",
    repository: { type: "git", url: `git+${REPOSITORY}.git`, directory },
    engines: { bun: ">=1.5.0" },
  };
};

const writePackage = (dir: string, manifest: Manifest): void => {
  writeFileSync(join(dir, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(
    join(dir, "README.md"),
    `# ${manifest.name}\n\n${manifest.description}\n\nIt is a part of [Mochi](${REPOSITORY}) and needs [Bun](https://bun.sh).\n`,
  );
  cpSync(join(REPO_ROOT, "LICENSE"), join(dir, "LICENSE"));
};

const copy = (from: string, to: string): void => {
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to);
};

const stage = async (name: string, dir: string): Promise<void> => {
  const root = join(REPO_ROOT, "packages", name);
  // New files too, so that a local run packs what is on disk.
  const files = await $`git ls-files --cached --others --exclude-standard`.cwd(root).text();
  for (const file of files.trim().split("\n"))
    if (file !== "package.json" && !isTest(`/${file}`)) copy(join(root, file), join(dir, file));
  writePackage(dir, publicManifest(readManifest(name), `packages/${name}`));
};

/** Puts the seed into the compiler's package. In the repository it is beside `packages`. */
const addSeed = async (dir: string): Promise<void> => {
  const seed = join(REPO_ROOT, "bootstrap/seed");
  for (const file of new Bun.Glob("*").scanSync(seed))
    if (SEED.test(file)) copy(join(seed, file), join(dir, "bootstrap/seed", file));
  for (const file of new Bun.Glob("src/**/*.ts").scanSync(dir)) {
    const path = join(dir, file);
    const source = readFileSync(path, "utf8");
    const moved = source.replaceAll('"../../../../bootstrap/seed/', '"../../bootstrap/seed/');
    if (moved !== source) writeFileSync(path, moved);
  }
};

/** `mochi ts` and `mochi build --emit=ts` print imports of this package. */
const stageRuntime = (dir: string): void => {
  copy(join(REPO_ROOT, "packages/compiler/src/prelude/runtime.ts"), join(dir, "runtime.ts"));
  writePackage(
    dir,
    publicManifest(
      {
        name: `${SCOPE}runtime`,
        version,
        description: "The functions that TypeScript made from Mochi imports.",
        type: "module",
        exports: { ".": "./runtime.ts" },
      },
      "packages/compiler",
    ),
  );
};

await buildCliBundle();
const outdir = resolve(process.argv[2] ?? join(REPO_ROOT, "out/npm"));
mkdirSync(outdir, { recursive: true });
const work = mkdtempSync(join(tmpdir(), "mochi-pack-"));
try {
  await Promise.all(
    [...PUBLIC, "runtime"].map(async (name) => {
      const dir = join(work, name);
      mkdirSync(dir);
      if (name === "runtime") stageRuntime(dir);
      else await stage(name, dir);
      if (name === "compiler") await addSeed(dir);
      if (name === "cli") copy(CLI_BUNDLE, join(dir, "src/cli.bundle.mjs"));
      await $`bun pm pack --destination ${outdir} --quiet`.cwd(dir).quiet();
    }),
  );
} finally {
  rmSync(work, { recursive: true });
}
console.log(`${PUBLIC.length + 1} packages, version ${version}, in ${outdir}`);
