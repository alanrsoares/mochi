// loop/recur (ADR 0056) — surface loops that emit idiomatic JS while-loops.
// The parse shape, and the order of effects as a host callback sees it.
// `loop.spec.mochi` covers the diagnostics, the values and the emitted JS.

import { describe, expect, it } from "bun:test";
import { compile } from "@mochi-lang/compiler";
import type { Stmt } from "@mochi-lang/compiler/infer/types";
import { lex, parse } from "@mochi-lang/compiler/syntax";
import { match } from "@onrails/pattern";
import { isErr, unwrapOk } from "@onrails/result";

const js = (src: string): string => unwrapOk(compile(src));
const evalJs = (src: string, ret: string): unknown => {
  const body = js(src).replace(/^import .*$/m, "");
  return new Function("match", `${body}\nreturn ${ret};`)(match);
};
type Lexed = { _tag: "Ok"; value: unknown } | { _tag: "Err"; error: unknown };
type Parsed = { _tag: "Ok"; value: Stmt[] } | { _tag: "Err"; error: unknown };
const parseSrc = (src: string): Parsed => {
  const lexed = lex(src) as Lexed;
  if (lexed._tag === "Err") throw new Error("lex failed");
  return parse(lexed.value) as Parsed;
};
describe("parse", () => {
  it("parses loop params and a first-class recur node", () => {
    const prog = unwrapOk(parseSrc("let f = loop (a = 1, b = 2) { recur(a, b) }"));
    const stmt = prog[0]!;
    if (stmt._tag !== "SLet" || stmt.value._tag !== "ELoop") throw new Error("expected loop");
    expect(stmt.value.params.map((p) => p.name)).toEqual(["a", "b"]);
    expect(stmt.value.body._tag).toBe("ERecur");
  });

  it("rejects a param-less loop head", () => {
    expect(isErr(parseSrc("let f = loop () { 1 }"))).toBe(true);
  });
});

describe("effects run in source order", () => {
  it("evaluates recur arguments left to right before rebinding any parameter", () => {
    const run = evalJs(
      `let run = log => loop (a = 1, b = 2) {
      a > 2 ? (a, b) : recur(log(b), log(a + b))
    }`,
      "run",
    ) as (log: (n: number) => number) => number[];
    const seen: number[] = [];
    expect(
      run((n) => {
        seen.push(n);
        return n;
      }),
    ).toEqual([3, 5]);
    expect(seen).toEqual([2, 3, 3, 5]);
  });

  it("keeps consecutive discarded bindings in distinct loop scopes", () => {
    const src = `
      let run = (log) =>
        loop (i = 0) {
          i >= 1
            ? ()
            : let _ = log(i) in
              let _ = log(i + 1) in
              recur(i + 1)
        }`;
    const seen: number[] = [];
    const run = evalJs(src, "run") as (log: (n: number) => void) => void;
    run((n) => seen.push(n));
    expect(seen).toEqual([0, 1]);
  });

  it("a loop that ends with () is an effect, also in the middle of a block", () => {
    const src = `
      let run = (log) => {
        loop (i = 0) { i < 2 ? do { log(i); recur(i + 1) } : () };
        log(10)
      }`;
    const seen: number[] = [];
    const run = evalJs(src, "run") as (log: (n: number) => void) => void;
    run((n) => seen.push(n));
    expect(seen).toEqual([0, 1, 10]);
  });

  it("runs the effect once per element, in order, and returns unit", () => {
    const src = `
      let out = (log) =>
        let _ = Array.forEach((x) => ignore(log(x)), [1, 2, 3]) in
        ()`;
    const seen: number[] = [];
    const body = js(src).replace(/^import .*$/m, "");
    const run = new Function("match", `${body}\nreturn out;`)(match) as (
      f: (x: number) => void,
    ) => undefined;
    expect(run((x) => seen.push(x))).toBeUndefined();
    expect(seen).toEqual([1, 2, 3]);
  });
});
