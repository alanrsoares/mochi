// Exported `.mochi` values that no other file uses. The editor and `lint:mochi`
// warn about unused names that are not exported; this covers the rest.
//
//   bun run unused:mochi                 # packages/compiler and packages/cli
//   bun run unused:mochi packages/web    # other path prefixes
//
//   dead       nothing uses it
//   private    only its own module uses it: drop the `export`
//   test only  only specs and scripts use it
//
// shortcut: a host file uses a name when it has that word anywhere, so a common
// name can hide a finding. Read the imports if that hides too much.
import { readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { REPO_ROOT } from "./lib/repo";

export type UnusedExport = {
  file: string;
  line: number;
  name: string;
  kind: "dead" | "private" | "test only";
};

const isTest = (file: string): boolean =>
  /\.spec\.|^(test|scripts|bench)\/|^packages\/test-support\//.test(file);

/** Source without its `//` comments; a `//` inside a string stays. */
const stripComments = (src: string): string =>
  src.replace(/"(?:\\.|[^"\\])*"|\/\/.*/g, (m) => (m.startsWith("//") ? "" : m));

/** `target#name` for each name `src` imports from another module. */
const importedNames = (file: string, src: string): readonly string[] => {
  const target = (spec: string) =>
    `${normalize(join(dirname(file), spec)).replace(/\.mochi$/, "")}.mochi`;
  const named = [...src.matchAll(/^import \{([^}]*)\}\s+from\s+"([^"]+)"/gm)].flatMap((m) =>
    (m[1]!.match(/\w+/g) ?? []).map((name) => `${target(m[2]!)}#${name}`),
  );
  const members = [...src.matchAll(/^import \* as (\w+)\s+from\s+"([^"]+)"/gm)].flatMap((m) =>
    [...src.matchAll(new RegExp(`\\b${m[1]}\\.(\\w+)`, "g"))].map(
      (use) => `${target(m[2]!)}#${use[1]}`,
    ),
  );
  return [...named, ...members];
};

/** Unused exports of the files under `prefixes`, given every source in the repo. */
export const unusedExports = (
  sources: ReadonlyMap<string, string>,
  prefixes: readonly string[],
): readonly UnusedExport[] => {
  const files = [...sources].map(([file, src]) => ({ file, src: stripComments(src) }));
  const users = new Map<string, readonly string[]>();
  const use = (key: string, file: string) => users.set(key, [...(users.get(key) ?? []), file]);
  for (const { file, src } of files) {
    if (file.endsWith(".mochi")) for (const key of importedNames(file, src)) use(key, file);
    else for (const word of new Set(src.match(/\w+/g))) use(word, file);
  }
  return files
    .filter(({ file }) => file.endsWith(".mochi") && !isTest(file) && !file.includes(".gen."))
    .filter(({ file }) => prefixes.some((prefix) => file.startsWith(prefix)))
    .flatMap(({ file, src }) =>
      [...src.matchAll(/^export (?:let|extern) (\w+)/gm)].flatMap((m): UnusedExport[] => {
        const name = m[1]!;
        const by = [...(users.get(`${file}#${name}`) ?? []), ...(users.get(name) ?? [])];
        if (by.some((user) => !isTest(user))) return [];
        const inside = src.match(new RegExp(`\\b${name}\\b`, "g"))!.length > 1;
        const kind = by.length > 0 ? "test only" : inside ? "private" : "dead";
        return [{ file, line: src.slice(0, m.index).split("\n").length, name, kind }];
      }),
    );
};

if (import.meta.main) {
  const listed = Bun.spawnSync(["git", "ls-files", "-co", "--exclude-standard"], {
    cwd: REPO_ROOT,
  }).stdout.toString();
  const files = listed
    .split("\n")
    .filter((f) => /\.(mochi|tsx?|m[jt]s)$/.test(f))
    .filter((f) => !f.startsWith("bootstrap/seed/") && !/\.gen\.(ts|mjs)$/.test(f))
    .filter((f) => Bun.file(join(REPO_ROOT, f)).size > 0);
  const sources = new Map(files.map((f) => [f, readFileSync(join(REPO_ROOT, f), "utf8")]));
  const args = process.argv.slice(2);
  const found = unusedExports(
    sources,
    args.length > 0 ? args : ["packages/compiler", "packages/cli"],
  );
  for (const { file, line, name, kind } of found) console.log(`${file}:${line} ${name} (${kind})`);
  console.log(`${found.length} unused exports`);
}
