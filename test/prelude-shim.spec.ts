// Ticket 0004 — the generated prelude shim `packages/compiler/src/prelude/prelude.gen.mjs` gives the
// shipped self-hosted compiler its five prelude tables with no `src/` import.
//
// Two guards:
//  1. PARITY — regenerating from src/prelude.ts (+ infer.mochi's Ty shape) must
//     reproduce the checked-in shim byte-for-byte. Edit prelude.ts without
//     running `bun run gen:prelude` and this fails (PATH §6: never fork the
//     prelude).
//  2. SHAPE — the shim's tables actually drive the compiled bootstrap inferrer
//     and code generator: a tiny program infers a principal type and emits JS.

import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { repoRoot } from "@mochi/test-support";
import { BOOTSTRAP_BUILD_HOOK_MS, bootstrapModuleJs } from "@mochi/test-support/bootstrap";
import { match } from "@onrails/pattern";
import { unwrapOk } from "@onrails/result";
import {
  buildMochiShimSource,
  buildShimSource,
  MOCHI_SHIM_PATH,
  SHIM_PATH,
} from "../scripts/gen-prelude";

const root = repoRoot(import.meta.url);

test("prelude shim is up to date (regenerate matches checked-in file)", () => {
  const onDisk = readFileSync(join(root, SHIM_PATH), "utf8");
  expect(buildShimSource()).toEqual(onDisk);
});

test("Mochi prelude tables are up to date (ADR 0205)", () => {
  const onDisk = readFileSync(join(root, MOCHI_SHIM_PATH), "utf8");
  expect(buildMochiShimSource()).toEqual(onDisk);
});

// --- compile + eval a bootstrap module, wiring in the shim by name ---
type AlResult = { _tag: "Ok"; value: unknown } | { _tag: "Err"; error: { message: string } };

const compileAl = bootstrapModuleJs;

const evalNames = <T extends Record<string, unknown>>(
  js: string,
  names: string[],
  extra: Record<string, unknown> = {},
): T => {
  const keys = ["match", ...Object.keys(extra)];
  const vals = [match, ...Object.values(extra)];
  return new Function(...keys, `"use strict";\n${js}\nreturn { ${names.join(", ")} };`)(
    ...vals,
  ) as T;
};

test(
  "shim tables drive the compiled inferrer and codegen",
  async () => {
    const shim = await import(join(root, SHIM_PATH));

    const { lex } = evalNames<{ lex: (s: string) => AlResult }>(
      compileAl("packages/compiler/src/lexer/lexer.mochi"),
      ["lex"],
    );
    const { parse } = evalNames<{ parse: (t: unknown) => AlResult }>(
      compileAl("packages/compiler/src/parser/parser.mochi"),
      ["parse"],
    );
    const { inferProgram, exprSpan, mapKids } = evalNames<{
      inferProgram: (
        stmts: unknown,
        builtins: Map<string, unknown>,
        namespaces: Map<string, Map<string, unknown>>,
        openMode: boolean,
      ) => AlResult;
      exprSpan: unknown;
      mapKids: unknown;
    }>(compileAl("packages/compiler/src/infer/infer.mochi"), [
      "inferProgram",
      "exprSpan",
      "mapKids",
    ]);
    const { codegen } = evalNames<{
      codegen: (
        stmts: unknown,
        imported: Map<string, string[]>,
        useRuntime: boolean,
        ns: Map<string, Map<string, string>>,
        jsDefs: Map<string, string>,
        deps: Map<string, string[]>,
      ) => string;
    }>(compileAl("packages/compiler/src/codegen/codegen.mochi"), ["codegen"], {
      exprSpan,
      mapKids,
    });

    const lr = lex("let twice = n => mul(n, 2)\n");
    const pr = parse(unwrapOk(lr as never));
    const stmts = unwrapOk(pr as never);

    // Inference: builtins + namespaces from the shim yield an Ok scheme.
    const ir = inferProgram(stmts, shim.builtins, shim.namespaces, true);
    expect(ir._tag).toBe("Ok");

    // Codegen: the three runtime tables from the shim emit runnable JS.
    const js = codegen(
      stmts,
      new Map(),
      true,
      shim.namespaceRuntime,
      shim.preludeJsDefs,
      shim.runtimeDeps,
    );
    expect(js).toContain("twice");
    expect(js).toContain("(n * 2)");
    // `compileAl` waits on the shared graph build when the cache is cold.
  },
  BOOTSTRAP_BUILD_HOOK_MS,
);
