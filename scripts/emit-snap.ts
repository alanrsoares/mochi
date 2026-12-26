// Compare what the seed emits before and after a refactor of the compiler.
// `save` copies the programs and their output; `diff` compiles the same copies
// with the current seed, so an edit to a source is not a difference.
//
//   bun run emit:snap save
//   bun run emit:snap diff      # after `bun run seed:refresh`; exits 1 on a difference
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { compileSyncWith, compileTsSyncWith } from "../packages/compiler/src/compile/sync";
import { defaultOptions } from "../packages/compiler/src/extensions/options";
import { REPO_ROOT, repoPath } from "./lib";

const SNAP = repoPath(".cache", "emit-snap");
const SOURCES = [
  "packages/*/src/**/*.mochi",
  "apps/*/src/**/*.mochi",
  "examples/**/*.mochi",
  "test/**/*.mochi",
];
const SHOWN = 20;

const keyOf = (path: string): string => path.replace(/[^\w.-]/g, "_");
const show = (result: unknown): string => JSON.stringify(result, null, 1);

const emitted = (src: string): string => {
  const open = { ...defaultOptions, open: true };
  return [
    show(compileSyncWith(src, defaultOptions)),
    show(compileSyncWith(src, { ...open, runtime: false })),
    show(compileTsSyncWith(src, "@mochi-lang/runtime", open)),
  ]
    .join("\n")
    .replaceAll("\\n", "\n");
};

/** Each source, and each program written as a string inside a spec. */
const programs = async (): Promise<ReadonlyMap<string, string>> => {
  const found = new Map<string, string>();
  for (const glob of SOURCES) {
    for await (const path of new Bun.Glob(glob).scan(REPO_ROOT)) {
      if (path.includes("node_modules")) continue;
      const text = await Bun.file(join(REPO_ROOT, path)).text();
      found.set(keyOf(path), text);
      if (!path.endsWith(".spec.mochi")) continue;
      [...text.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)]
        .map((m) => (m[1] ?? "").replaceAll("\\n", "\n").replaceAll('\\"', '"'))
        .filter((src) => /\b(let|type) /.test(src))
        .forEach((src, i) => {
          found.set(`${keyOf(path)}.${i}`, src);
        });
    }
  }
  return found;
};

const write = (dir: string, key: string, text: string): void => {
  const path = join(SNAP, dir, key);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
const read = (dir: string, key: string): string => readFileSync(join(SNAP, dir, key), "utf8");

const mode = process.argv[2];
if (mode === "save") {
  rmSync(SNAP, { recursive: true, force: true });
  const all = await programs();
  for (const [key, src] of all) {
    write("src", key, src);
    write("before", key, emitted(src));
  }
  console.log(`saved ${all.size} programs`);
} else if (mode === "diff") {
  const keys = readdirSync(join(SNAP, "src"));
  rmSync(join(SNAP, "after"), { recursive: true, force: true });
  const changed = keys.filter((key) => {
    const now = emitted(read("src", key));
    if (now === read("before", key)) return false;
    write("after", key, now);
    return true;
  });
  console.log(`${changed.length} of ${keys.length} programs differ`);
  for (const key of changed.slice(0, SHOWN)) {
    console.log(`  diff .cache/emit-snap/{before,after}/${key}`);
  }
  if (changed.length > 0) process.exitCode = 1;
} else {
  console.error("usage: bun run emit:snap save|diff");
  process.exitCode = 2;
}
