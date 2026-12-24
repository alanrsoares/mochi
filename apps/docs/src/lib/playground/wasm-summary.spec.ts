import { describe, expect, test } from "bun:test";
import { wasmSummary } from "./wasm-summary.mochi";

describe("playground WebAssembly view (#214)", () => {
  test("runs each no-argument export and lists the others with their arity", () => {
    const view = wasmSummary(
      'let sq = x => x * x\nexport let out = () => sq(7)\nexport let add = (a, b) => a + b\nexport let hi = () => "hi"',
    );
    expect(view).toMatch(/^\/\/ app\.wasm: [\d,]+ bytes \(WasmGC\)/);
    expect(view).toContain("out() // => 49");
    expect(view).toContain("add(a0, a1)");
    expect(view).toContain('hi() // => "hi"');
  });
  test("a program outside the subset lists the wasm diagnostics", () => {
    const view = wasmSummary("export let s = () => #{1}");
    expect(view.split("\n")[0]).toBe("// Not yet in the WebAssembly subset:");
    expect(view).toContain("// - wasm: ");
  });
});
