// Ticket 0007 — the permanent self-hosting guard, driven through the shipped
// mochic (packages/cli/src/driver.mochi) over real disk IO rather than the in-memory
// harness. See scripts/fixpoint.ts for the ceremony. Every bootstrap module —
// including compile.mochi and cli.mochi themselves — must satisfy:
//   stage2 ≡ stage3   (the binary reproduces its own emitted source), and
// Behaviour is guarded separately by the reviewed bootstrap conformance corpus
// (ADR 0105), so this test stays focused on binary reproducibility.
//
// This is the sole self-hosting fixpoint guard: the closed-world `mochic build`
// runs the full pipeline (check + infer + codegen), so it subsumes the old
// in-process lex→parse→codegen spec, which the ast.mochi/types.mochi split retired
// (modules now import ctors and can't be eval'd pass-by-pass in isolation).
import { expect, test } from "bun:test";
import { runFixpoint } from "../scripts/fixpoint";

const { stage2, stage3 } = runFixpoint();
const modules = Object.keys(stage2);

test("every bootstrap module reaches a binary fixpoint (stage2 ≡ stage3)", () => {
  for (const m of modules) expect(stage3[m]).toBe(stage2[m]);
});

test("all bootstrap modules in the fixpoint graph are covered", () => {
  expect(
    modules
      .map((path) =>
        path.replace(/^packages\/compiler\/src\/[^/]+\//, "").replace(/^packages\/cli\/src\//, ""),
      )
      .sort(),
  ).toEqual(
    [
      "ast",
      "spans",
      "walk",
      "names",
      "pipe",
      "operators",
      "externs",
      "check",
      "driver",
      "gen-opts",
      "gen-ctx",
      "lam-params",
      "loops",
      "forms",
      "decls",
      "refs",
      "helpers",
      "expr",
      "codegen",
      "literals",
      "pattern",
      "ts-aliases",
      "ts-names",
      "ts-decls",
      "ts-bindings",
      "ts-externs",
      "ts-hooks",
      "typescript",
      "compile",
      "dts",
      "doc",
      "show-type-expr",
      "format",
      "format-api",
      "text",
      "comments",
      "arity",
      "surface",
      "print-expr",
      "print-stmt",
      "ctors",
      "extensions",
      "infer-err",
      "plugin",
      "infer-ctx",
      "infer-params",
      "infer-pat",
      "marks",
      "vectors",
      "type-scope",
      "initial-env",
      "let-groups",
      "infer-expr",
      "literal-switches",
      "sized-arrays",
      "infer",
      "lexer",
      "module",
      "shift",
      "load",
      "type-module",
      "check-graph",
      "infer-graph",
      "ts-graph",
      "wasm-graph",
      "cursor",
      "parse-type",
      "parse-pat",
      "parse-expr",
      "parse-stmt",
      "parser",
      "prelude.gen",
      "ts-types",
      "plugins/jsx",
      "plugins/jsx-schema.gen",
      "plugins/preact",
      "plugins/re-reduced",
      "plugins/styled-cva",
      "scc",
      "schemes",
      "specifier",
      "str-scan",
      "suggest",
      "symbols",
      "types",
      "usefulness",
      "loop-rules",
      "match-rules",
      "name-rules",
      "type-rules",
      "hover-type",
      "scope",
      "hover",
      "outline",
      "trigger",
      "completion",
      "unused",
      "code",
      "keys",
      "layout",
      "context",
      "match",
      "compare",
      "imports",
      "boundary",
      "show",
      "extern",
      "lower",
      "closures",
      "gen",
      "binary",
      "portable-strings",
      "emit",
      "arrays",
      "unpattern",
      "collections",
      "lift",
      "mono",
      "eta",
      "link",
      "runtime",
      "strings",
    ].sort(),
  );
});
