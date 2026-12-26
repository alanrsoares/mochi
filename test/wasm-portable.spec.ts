import { describe, expect, test } from "bun:test";
import { compileWasmSyncWith } from "@mochi-lang/compiler/compile/sync";
import {
  portableGaps,
  portableHost,
  portableImports,
  portableLiterals,
  portableStrings,
} from "@mochi-lang/compiler/wasm/portable";
import { compileAndEval } from "@mochi-lang/test-support";
import fc from "fast-check";

// A portable string as a JS string.
const rd = (x: unknown): string => {
  const S = new WebAssembly.Instance(new WebAssembly.Module(portableStrings())).exports as Record<
    string,
    (...xs: unknown[]) => unknown
  >;
  return String.fromCharCode(
    ...[...Array(Number(S.length?.(x))).keys()].map((i) => Number(S.charCodeAt?.(x, i))),
  );
};

const opts = { open: false, runtime: true, docs: true, moduleExt: ".js", strictEntry: false };

// The module compiles with no JS String Builtins: every string import comes
// from the portable modules (ADR 0224).
const portable = (src: string): Record<string, (n: number) => unknown> => {
  const built = compileWasmSyncWith(src, opts);
  if (built._tag === "Err") throw new Error(JSON.stringify(built.error));
  const mod = new WebAssembly.Module(built.value);
  expect(portableGaps(mod)).toEqual([]);
  const strings = new WebAssembly.Instance(new WebAssembly.Module(portableStrings())).exports;
  const lits = new WebAssembly.Instance(new WebAssembly.Module(portableLiterals(mod))).exports;
  return new WebAssembly.Instance(mod, { "wasm:js-string": strings, "'": lits }).exports as Record<
    string,
    (n: number) => unknown
  >;
};

describe("portable strings agree with the JS backend (ADR 0224)", () => {
  const src = `export let len = (n: number) => Str.length("héllo" ++ "wörld")
export let cmp = (n: number) => compare("abc", "abd") + compare("b", "a") * 10 + compare("ab", "abc") * 100 + compare("x", "x") * 1000
export let eqs = (n: number) => ("ab" ++ "c") == "abc" && "a" != "b"
export let slice = (n: number) => Str.slice(1, 3, "hello") == "el" && Str.slice(3, 1, "hello") == "el" && Str.slice(-2, 99, "hey") == "hey"
export let pat = (n: number) => switch "zz" ++ "z" { | "zzz" => 1 | _ => 2 }
export let interp = (n: number) => Str.length("\${"ab"}-\${"cd"}😀")
export let keys = (n: number) => let m = Map.set("k", 1, Map.set("j", 2, Map.empty)) in Map.get("k", m) |> Option.unwrapOr(0)
export let code = (n: number) => Str.codeAt(1, "a😀") |> Option.unwrapOr(-1)`;
  const ex = portable(src);
  const names = ["len", "cmp", "eqs", "slice", "pat", "interp", "keys", "code"];
  const js = compileAndEval(
    src.replaceAll("export let", "let"),
    `({ ${names.join(", ")} })`,
  ) as Record<string, (n: number) => unknown>;
  test.each(names)("%s", (name) => {
    const want = js[name]?.(0);
    expect(ex[name]?.(0)).toEqual(typeof want === "boolean" ? Number(want) : want);
  });

  test("show of a compound value needs no JS (ADR 0226)", () => {
    const src = `type Shape = | Dot | Box(number, string) | Pair((number, bool), [Shape])
export let f = (n: number) => show([Pair((n, true), [Dot, Box(n / 3, "a\\"b")]), Dot]) ++ show({ k: [n, -0] }) ++ show(Some((n, "x")))`;
    const built = compileWasmSyncWith(src, opts);
    if (built._tag === "Err") throw new Error(JSON.stringify(built.error));
    const mod = new WebAssembly.Module(built.value);
    expect(portableGaps(mod)).toEqual([]);
    const imports = portableImports(mod);
    if (imports._tag === "Err") throw new Error(JSON.stringify(imports.error));
    const f = new WebAssembly.Instance(mod, imports.value).exports.f as (n: number) => unknown;
    const js = compileAndEval(src.replace("export let", "let"), "f") as (n: number) => string;
    expect(rd(f(4))).toBe(js(4));
  });
});

describe("the portable mochi:host agrees with host.ts (ADR 0225)", () => {
  const built = portableHost();
  if (built._tag === "Err") throw new Error(JSON.stringify(built.error));
  const hostModule = new WebAssembly.Module(built.value);
  const S = new WebAssembly.Instance(new WebAssembly.Module(portableStrings())).exports as Record<
    string,
    (...xs: unknown[]) => unknown
  >;
  const lits = new WebAssembly.Instance(new WebAssembly.Module(portableLiterals(hostModule)))
    .exports;
  const H = new WebAssembly.Instance(hostModule, { "wasm:js-string": S, "'": lits })
    .exports as Record<string, (...xs: unknown[]) => unknown>;
  const call = (name: string, ...xs: unknown[]) => H[name]?.(...xs);
  // A JS string as a portable one, and back.
  const mk = (s: string) =>
    [...Array(s.length).keys()].reduce(
      (acc, i) => S.concat?.(acc, S.fromCharCode?.(s.charCodeAt(i))),
      S.substring?.(S.fromCharCode?.(0), 0, 0),
    );

  const edges = [
    0,
    -0,
    0.1,
    1 / 3,
    1e21,
    1e-7,
    1.5e-7,
    5e-324,
    1.7976931348623157e308,
    2 ** 53 + 2,
  ];
  test.each(edges.concat([Number.NaN, Infinity, -Infinity, -123.456]))("showNumber %p", (x) => {
    expect(rd(call("showNumber", x))).toBe(String(x));
  });
  test("showNumber gives the shortest round-trip digits", () => {
    fc.assert(
      fc.property(fc.double(), (x) => rd(call("showNumber", x)) === String(x)),
      { numRuns: 300 },
    );
  });

  const texts = [
    "",
    " 12 ",
    "0x1F",
    "0b101",
    "0o17",
    "-1.5e-3",
    ".5",
    "5.",
    "+Infinity",
    "1_0",
    "-0",
    "9007199254740993",
    "2.4703282292062328e-324",
    "1.7976931348623159e308",
    "1e-400",
    `0.${"0".repeat(300)}1`,
    "123456789012345678901234567890",
    "\u00a07\u2028",
  ];
  test.each(texts)("toNumber %p", (s) => {
    expect(Object.is(call("toNumber", mk(s)), Number(s))).toBe(true);
  });
  test("toNumber rounds to the nearest", () => {
    fc.assert(
      fc.property(fc.double({ noNaN: true }), fc.integer({ min: 1, max: 21 }), (x, p) =>
        Object.is(call("toNumber", mk(x.toPrecision(p))), Number(x.toPrecision(p))),
      ),
      { numRuns: 300 },
    );
  });

  const unit = fc.constantFrom(
    "a",
    "B",
    "$",
    "&",
    "'",
    "`",
    " ",
    "\n",
    '"',
    "\\",
    "é",
    "ß",
    "Σ",
    "ж",
    "\u00a0",
    "\ud800",
    "\udc00",
    "😀",
    "\u0001",
  );
  const str = fc.string({ unit, maxLength: 10 });
  test("the string helpers agree", () => {
    fc.assert(
      fc.property(str, str, str, fc.integer({ min: -3, max: 12 }), (a, b, c, i) => {
        expect(rd(call("showString", mk(a)))).toBe(JSON.stringify(a));
        expect(rd(call("trim", mk(a)))).toBe(a.trim());
        expect(rd(call("toUpper", mk(a)))).toBe(a.toUpperCase());
        expect(rd(call("toLower", mk(a)))).toBe(a.toLowerCase());
        expect(call("indexOf", mk(a), mk(b), i)).toBe(a.indexOf(b, i));
        expect(rd(call("replaceAll", mk(a), mk(b), mk(c)))).toBe(a.replaceAll(b, () => c));
      }),
      { numRuns: 300 },
    );
  });

  test("a program that shows numbers runs on the portable modules alone", () => {
    const src = `export let f = (n: number) => show(n / 3) ++ Str.toUpper(Str.trim(" ok "))`;
    const out = compileWasmSyncWith(src, opts);
    if (out._tag === "Err") throw new Error(JSON.stringify(out.error));
    const mod = new WebAssembly.Module(out.value);
    expect(portableGaps(mod)).toEqual([]);
    const imports = portableImports(mod);
    if (imports._tag === "Err") throw new Error(JSON.stringify(imports.error));
    const f = new WebAssembly.Instance(mod, imports.value).exports.f as (n: number) => unknown;
    expect(rd(f(4))).toBe(`${4 / 3}OK`);
  });
});
