// The rules of examples/dango-swarm give the same game as JavaScript and as WebAssembly.
import { expect, test } from "bun:test";
import { defaultOptions } from "@mochi/compiler/extensions";
import { buildWasmWith } from "@mochi/compiler/module";
import { wasmImports, wasmModule } from "@mochi/compiler/wasm/host";
import { repoPath } from "@mochi/test-support";
import { unwrapOk } from "@onrails/result";

type Play = {
  readonly playStart: (wave: number) => void;
  readonly playStep: () => void;
  readonly playCount: () => number;
  readonly playSum: () => number;
};

const ENTRY = repoPath(import.meta.url, "examples/dango-swarm/bench/play.mochi");

test("a late wave is the same on both backends", async () => {
  const module = wasmModule(unwrapOk(buildWasmWith(ENTRY, defaultOptions)));
  const wasm = new WebAssembly.Instance(module, wasmImports(module)).exports as Play;
  const js = (await import(ENTRY)) as Play;
  for (const play of [js, wasm]) {
    play.playStart(9);
    for (let i = 0; i < 1200; i++) play.playStep();
  }
  expect(js.playCount()).toBeGreaterThan(300);
  expect(wasm.playCount()).toBe(js.playCount());
  expect(wasm.playSum()).toBe(js.playSum());
});
