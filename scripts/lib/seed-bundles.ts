// Bundle the tracked seed TypeScript graph into the runnable seed bundles
// (ADR 0174). The bundles are derived, untracked artifacts: `prepare`, the
// lefthook checkout/merge/rewrite hooks and `seed:freeze` rebuild them.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BOOTSTRAP_SEED, REPO_ROOT, sha256 } from "./repo";

const EXTERNALS = ["--external", "@onrails/pattern"];
const RUNTIME = join(REPO_ROOT, "packages/compiler/src/prelude/runtime.ts");

// The maps of the compiler do not reach other programs, so they are persistent from
// 64 entries, not from 512 (ADR 0329). Each bundle has its own runtime for that.
const withSmallTries = (text: string, out: string): string => {
  const limit = /^var _P_MIN = 512;$/gm;
  if (text.match(limit)?.length !== 1) throw new Error(`${out}: no single _P_MIN = 512`);
  return text.replace(limit, "var _P_MIN = 64;");
};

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
      'export { portableLiterals, portableStrings } from "./packages/compiler/src/wasm/portable-strings.ts";',
    ],
    flags: ["--target", "browser", "--format", "esm"],
  },
  {
    out: "module.bundle.cjs",
    entry: ["module", "load", "check-graph", "infer-graph", "wasm-graph"].map(
      (name) => `export * from "./packages/compiler/src/module/${name}.ts";`,
    ),
    flags: ["--target", "bun"],
  },
  {
    out: "syntax.bundle.mjs",
    entry: [
      'export { lex } from "./packages/compiler/src/lexer/lexer.ts";',
      'export { parse, parseRecovering, parseWith } from "./packages/compiler/src/parser/parser.ts";',
      'export { formatProgram, formatProgramWith } from "./packages/compiler/src/format/format.ts";',
      'export { formatHooksFor } from "./packages/compiler/src/extensions/extensions.ts";',
      'export { mapChildren } from "./packages/compiler/src/ast/walk.ts";',
      'export { inferPreactCall } from "./packages/compiler/src/extensions/plugins/preact.ts";',
      'export { inferReReducedCall, reReducedDts } from "./packages/compiler/src/extensions/plugins/re-reduced.ts";',
      'export { inferStyledCvaCall, reflowClassStrings, styledCvaDts } from "./packages/compiler/src/extensions/plugins/styled-cva.ts";',
      'export { freshRowVar, freshVar, rExtend, tArrow, tCon, tLit, tPrim, showType, tRecord, tTuple, tUnion, UNIT, zonk } from "./packages/compiler/src/infer/types.ts";',
      'export { foldAliases, tBool, tNumber, tString, widenLits } from "./packages/compiler/src/infer/schemes.ts";',
      'export { unusedBindings } from "./packages/compiler/src/query/unused.ts";',
      'export { documentSymbols } from "./packages/compiler/src/query/outline.ts";',
      'export { importHoverAt, syntaxHoverAt, tokenHoverAt, typeHoverAt } from "./packages/compiler/src/query/hover.ts";',
      'export { bindingNamed, bindingsAt, canRename, isRenameable, occurrenceAt, occurrencesOf } from "./packages/compiler/src/query/scope.ts";',
      'export { moduleSpecifiers } from "./packages/compiler/src/query/specifier.ts";',
      'export { componentItems, fieldItems, intrinsicItems, memberItems, preludeMemberItems, valueItems } from "./packages/compiler/src/query/completion.ts";',
      'export { attrTriggerAt, identPrefixAt, memberTriggerAt } from "./packages/compiler/src/query/trigger.ts";',
    ],
    flags: ["--target", "browser", "--format", "esm"],
  },
];

const STAMP = ".bundles.sha";

// The bundles derive from the manifest's graph, the runtime and this file's build
// recipe, so a change to one of them makes them stale.
const bundleInputsHash = (seedDir: string): string =>
  sha256(
    [join(seedDir, "manifest.json"), RUNTIME, import.meta.path]
      .map((path) => readFileSync(path, "utf8"))
      .join(""),
  );

/** True when every bundle exists and was built from the current inputs. */
export const seedBundlesFresh = (seedDir: string = BOOTSTRAP_SEED): boolean => {
  const stamp = join(seedDir, STAMP);
  return (
    existsSync(stamp) &&
    BUNDLES.every(({ out }) => existsSync(join(seedDir, out))) &&
    readFileSync(stamp, "utf8") === bundleInputsHash(seedDir)
  );
};

/** Bundle `<seedDir>/**\/*.ts` into `<seedDir>/*.bundle.{mjs,cjs}`. */
export const buildSeedBundles = (seedDir: string = BOOTSTRAP_SEED, force = true): void => {
  if (!force && seedBundlesFresh(seedDir)) return;
  // A Windows path in an import string would read its backslashes as escapes.
  const importDir = seedDir.replaceAll("\\", "/");
  // Entries live outside the seed dir so a failed build leaves no stray file.
  const tmp = mkdtempSync(join(tmpdir(), "mochi-seed-entry-"));
  try {
    for (const { out, entry, flags } of BUNDLES) {
      const file = join(tmp, out.replace(/\.bundle\.[cm]js$/, "-entry.ts"));
      writeFileSync(
        file,
        `${entry.map((line) => line.replace('"./', `"${importDir}/`)).join("\n")}\n`,
      );
      execFileSync(
        "bun",
        ["build", file, "--outfile", join(seedDir, out), ...flags, ...EXTERNALS],
        { cwd: REPO_ROOT, stdio: ["ignore", "ignore", "inherit"] },
      );
      const bundle = join(seedDir, out);
      writeFileSync(bundle, withSmallTries(readFileSync(bundle, "utf8"), out));
    }
    writeFileSync(join(seedDir, STAMP), bundleInputsHash(seedDir));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
};
