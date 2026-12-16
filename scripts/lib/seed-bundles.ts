// Bundle the tracked seed TypeScript graph into the runnable seed bundles
// (ADR 0174). The bundles are derived, untracked artifacts: `prepare`, the
// lefthook checkout/merge/rewrite hooks and `seed:freeze` rebuild them.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BOOTSTRAP_SEED, REPO_ROOT } from "./repo";

const EXTERNALS = ["--external", "@mochi/compiler/runtime", "--external", "@onrails/pattern"];

type BundleSpec = {
  readonly out: string;
  readonly entry: readonly string[];
  readonly flags: readonly string[];
};

// `module.bundle.cjs` keeps its name: Bun's `require` loads it synchronously
// (`seed/loader.ts`). The `.mjs` bundles are static ESM imports that also run
// in the browser (the docs playground).
const BUNDLES: readonly BundleSpec[] = [
  {
    out: "compile.bundle.mjs",
    entry: [
      'export * from "./packages/compiler/src/compile/compile.ts";',
      'export { compileTargetsWith, emitDtsTextWith } from "./packages/compiler/src/dts/dts.ts";',
    ],
    flags: ["--target", "browser", "--format", "esm"],
  },
  {
    out: "module.bundle.cjs",
    entry: ['export * from "./packages/compiler/src/module/module.ts";'],
    flags: ["--target", "bun"],
  },
  {
    out: "syntax.bundle.mjs",
    entry: [
      'export { lex } from "./packages/compiler/src/lexer/lexer.ts";',
      'export { parse, parseRecovering, parseWith } from "./packages/compiler/src/parser/parser.ts";',
      'export { formatProgram, formatProgramWith } from "./packages/compiler/src/format/format.ts";',
      'export { formatHooksFor } from "./packages/compiler/src/extensions/extensions.ts";',
      'export { freshRowVar, freshVar, rExtend, tArrow, tCon, tLit, tPrim, showType, tRecord, tTuple, tUnion, UNIT, zonk } from "./packages/compiler/src/infer/types.ts";',
      'export { foldAliases, tBool, tNumber, tString, widenLits } from "./packages/compiler/src/infer/schemes.ts";',
    ],
    flags: ["--target", "browser", "--format", "esm"],
  },
];

/** Bundle `<seedDir>/**\/*.ts` into `<seedDir>/*.bundle.{mjs,cjs}`. */
export const buildSeedBundles = (seedDir: string = BOOTSTRAP_SEED): void => {
  // Entries live outside the seed dir so a failed build leaves no stray file.
  const tmp = mkdtempSync(join(tmpdir(), "mochi-seed-entry-"));
  try {
    for (const { out, entry, flags } of BUNDLES) {
      const file = join(tmp, out.replace(/\.bundle\.[cm]js$/, "-entry.ts"));
      writeFileSync(
        file,
        `${entry.map((line) => line.replace('"./', `"${seedDir}/`)).join("\n")}\n`,
      );
      execFileSync(
        "bun",
        ["build", file, "--outfile", join(seedDir, out), ...flags, ...EXTERNALS],
        { cwd: REPO_ROOT, stdio: ["ignore", "ignore", "inherit"] },
      );
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
};
