import { describe, expect, test } from "bun:test";
import { compileWasmSyncWith } from "@mochi/compiler/compile/sync";
import { portableGaps, portableLiterals, portableStrings } from "@mochi/compiler/wasm/portable";
import { compileAndEval } from "@mochi/test-support";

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

  test("a module that shows a number names its gap", () => {
    const built = compileWasmSyncWith(`export let f = (n: number) => Str.length(show(n))`, opts);
    if (built._tag === "Err") throw new Error(JSON.stringify(built.error));
    expect(portableGaps(new WebAssembly.Module(built.value))).toContain("mochi:host.showNumber");
  });
});
