// ADR 0090 north star: the self-hosted compiler emits its entire graph as
// TypeScript with zero `tsc --strict` errors. This is the sole TS-emission
// ratchet after retiring the hand-authored TS oracle (ADR 0130).
//
//   bun scripts/bootstrap-self-tsc.ts            # human summary (by code, by file, total)
//   bun scripts/bootstrap-self-tsc.ts --json     # machine-readable report
//   bun scripts/bootstrap-self-tsc.ts --list     # every raw `error TS…` line
//   bun scripts/bootstrap-self-tsc.ts --keep     # leave the scratch dir for inspection

import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { buildModulesTs } from "@mochi-lang/compiler/module";
import {
  type EmittedTsModule,
  loadCachedTsEmit,
  printTscReport,
  RUNTIME_SRC,
  repoPath,
  runTsc,
  type TscReport,
  writeBootstrapTsFiles,
} from "./lib";

export type { TscReport };

// Emit the graph with bootstrap's own driver, run tsc over it, parse diagnostics.
export const bootstrapSelfTsc = async (keep = false): Promise<TscReport> => {
  const built = loadCachedTsEmit(RUNTIME_SRC);
  if (built._tag === "Err")
    throw new Error(`bootstrap self-emit failed: ${JSON.stringify(built.error)}`);

  return checkTs(built.value, keep);
};

// The compiler has no extern of a JS convention such as `send`. `packages/web` is made of them, so
// its TypeScript is checked too (ADR 0315).
export const webTsc = async (keep = false): Promise<TscReport> => {
  const folder = repoPath("packages", "web");
  const files = (await readdir(folder)).filter((file) => file.endsWith(".mochi"));
  const modules = files.flatMap((file) => {
    const built = buildModulesTs(join(folder, file), RUNTIME_SRC);
    if (built._tag === "Err") throw new Error(`${file}: ${JSON.stringify(built.error)}`);
    return built.value;
  });
  return checkTs([...new Map(modules.map((m) => [m.path, m])).values()], keep);
};

const checkTs = async (modules: readonly EmittedTsModule[], keep: boolean): Promise<TscReport> => {
  // Keep generated TS inside the repository so its bare imports resolve through
  // this workspace's node_modules. OS temp directories sit outside that tree.
  const cache = repoPath(".cache");
  await mkdir(cache, { recursive: true });
  const dir = await mkdtemp(join(cache, "mochi-self-bts-"));
  try {
    await writeBootstrapTsFiles(dir, modules);
    const report = await runTsc(dir);
    if (keep) console.error(`scratch dir: ${dir}`);
    return report;
  } finally {
    if (!keep) await rm(dir, { recursive: true, force: true });
  }
};

if (import.meta.main) {
  const args = new Set(Bun.argv.slice(2));
  const keep = args.has("--keep");
  const [self, web] = await Promise.all([bootstrapSelfTsc(keep), webTsc(keep)]);
  printTscReport(self, args, "(self-hosted emit)");
  printTscReport(web, args, "(packages/web)");
  process.exitCode = self.total + web.total === 0 ? 0 : 1;
}
