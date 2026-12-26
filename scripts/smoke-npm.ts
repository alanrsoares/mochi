// Install the npm tarballs in an empty folder and use them as a new project does (ADR 0313).
//
//   bun scripts/smoke-npm.ts
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { REPO_ROOT } from "./lib";

const work = mkdtempSync(join(tmpdir(), "mochi-smoke-"));

const run = (cwd: string, command: readonly string[], wanted = ""): string => {
  const { exitCode, stdout, stderr } = Bun.spawnSync([...command], { cwd });
  const output = `${stdout}${stderr}`;
  if (exitCode !== 0 || !output.includes(wanted))
    throw new Error(`${command.join(" ")} (exit ${exitCode}), wanted "${wanted}":\n${output}`);
  console.log(`ok   ${command.join(" ")}`);
  return output;
};

/** Writes a manifest where each package of the scope comes from its tarball, and installs it. */
const install = (dir: string, manifest: Record<string, unknown>): void => {
  writeFileSync(join(dir, "package.json"), JSON.stringify({ ...manifest, overrides: tarballs }));
  run(dir, ["bun", "install"]);
};

const tarballs: Record<string, string> = {};

try {
  const packed = join(work, "tarballs");
  run(REPO_ROOT, ["bun", "scripts/pack-npm.ts", packed]);
  for (const file of readdirSync(packed)) {
    const name = file.replace(/^mochi-lang-(.*)-\d+\.\d+\.\d+.*\.tgz$/, "@mochi-lang/$1");
    tarballs[name] = `file:${join(packed, file)}`;
  }

  const tool = join(work, "tool");
  mkdirSync(tool);
  install(tool, { dependencies: { "@mochi-lang/cli": tarballs["@mochi-lang/cli"] } });
  run(work, [join(tool, "node_modules/.bin/mochi"), "init", "app"], "bun start");

  const app = join(work, "app");
  const manifest = JSON.parse(readFileSync(join(app, "package.json"), "utf8"));
  // With each package, so that a wrong manifest of any of them fails here.
  install(app, {
    ...manifest,
    dependencies: { ...tarballs },
    devDependencies: { vite: "^8.0.0", "drizzle-orm": "^0.45.4", typescript: "^7.0.0" },
  });
  run(app, ["bun", "start"], "Hello, Ada!\nHello, Alan!");
  run(app, ["bun", "test"], "1 pass");

  writeFileSync(
    join(app, "boxes.mochi"),
    `import { log } from "@mochi-lang/bun/cli"
import { all, change } from "@mochi-lang/bun/query"
import { open, run } from "@mochi-lang/bun/sqlite"
import { column, find, get, insert, number, pick, Table, table, to } from "@mochi-lang/query"
type Boxes = Boxes
let boxes : Table<Boxes> = table("boxes")
let size = boxes->column("size", number)
let made =
  let? db = open(":memory:") in
  let? _ = run(db, "CREATE TABLE boxes (size REAL)", []) in
  let? _ = change(db, boxes->insert([size->to(12)])) in
    all(db, boxes->find(pick(s => s)->get(size)))
let _ = log(show(made))
`,
  );
  run(app, ["bun", "boxes.mochi"], "Ok([12])");

  const mochi = ["node_modules/.bin/mochi"];
  run(app, [...mochi, "fmt", "greeting.mochi"], "greetings");
  run(app, [...mochi, "build", "--emit=wasm", "greeting.mochi"], "greeting.wasm");
  // This function imports the runtime package.
  writeFileSync(join(app, "area.mochi"), "export let area = (w: number, h: number) => w * h\n");
  run(app, [...mochi, "build", "--emit=ts", "area.mochi"], "area.ts");
  run(app, [
    ...["node_modules/.bin/tsc", "--strict", "--noEmit", "--skipLibCheck", "--module", "preserve"],
    ...["--target", "esnext", "--types", "", "area.ts"],
  ]);
  run(app, ["bun", "-e", 'import { area } from "./area.ts"; console.log(area(3, 4))'], "12");

  writeFileSync(
    join(app, "schema.ts"),
    `import { integer, sqliteTable } from "drizzle-orm/sqlite-core";
export const notes = sqliteTable("notes", { id: integer("id").primaryKey() });
`,
  );
  run(app, ["node_modules/.bin/mochi-drizzle", "schema.ts", "schema.mochi"], "schema.mochi");

  writeFileSync(
    join(app, "vite.config.js"),
    `import { mochiPlugin } from "@mochi-lang/vite-plugin";
export default {
  plugins: [mochiPlugin()],
  build: { lib: { entry: "greeting.mochi", formats: ["es"], fileName: "greeting" } },
};
`,
  );
  run(app, ["bunx", "--bun", "vite", "build"], "greeting.js");
  console.log("the packages work outside the repository");
} finally {
  rmSync(work, { recursive: true, force: true });
}
