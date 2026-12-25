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

type Input = readonly [number, number, number, number, boolean, boolean, boolean];
type Game = {
  readonly begin: (seed: number, swarm: number, isBot: boolean) => void;
  readonly tick: (page: object, ...input: Input) => void;
  readonly draw: (
    stage: object,
    page: object,
    width: number,
    height: number,
    part: number,
    calm: boolean,
  ) => void;
};

/** The exports of a module of the example, as JavaScript and as WebAssembly. */
const both = async <T>(file: string): Promise<readonly [T, T]> => {
  const entry = repoPath(import.meta.url, `examples/dango-swarm/${file}`);
  const module = wasmModule(unwrapOk(buildWasmWith(entry, defaultOptions)));
  return [
    (await import(entry)) as T,
    new WebAssembly.Instance(module, wasmImports(module)).exports as T,
  ];
};

test("a late wave is the same on both backends", async () => {
  const [js, wasm] = await both<Play>("bench/play.mochi");
  for (const play of [js, wasm]) {
    play.playStart(9);
    for (let i = 0; i < 1200; i++) play.playStep();
  }
  expect(js.playCount()).toBeGreaterThan(300);
  expect(wasm.playCount()).toBe(js.playCount());
  expect(wasm.playSum()).toBe(js.playSum());
});

/** What the page gets from a game: each call of the stage and of the page, in order. */
const callsOf = (game: Game, swarm: number, input: Input, ticks: number): unknown[][] => {
  const calls: unknown[][] = [];
  const note =
    (name: string) =>
    (...args: unknown[]) =>
      // WebAssembly gives a boolean as a number.
      void calls.push([name, ...args.map((arg) => (typeof arg === "boolean" ? Number(arg) : arg))]);
  const stage = { put: note("put"), layer: note("layer"), show: note("show") };
  const page = { hear: note("hear"), tell: note("tell") };
  game.begin(7, swarm, swarm > 0);
  for (let i = 0; i < ticks; i++) game.tick(page, ...input);
  game.draw(stage, page, 1280, 720, 0.5, false);
  return calls;
};

test("the page gets the same sprites, sounds and words from both backends", async () => {
  const [js, wasm] = await both<Game>("src/game.mochi");
  // Mochi walks to the right, and shoots at the top left corner of the screen.
  const input: Input = [1, 0, -1, -1, true, true, true];
  for (const swarm of [0, 6]) {
    const calls = callsOf(js, swarm, input, 400);
    expect(callsOf(wasm, swarm, input, 400)).toEqual(calls);
    expect(calls).toContainEqual(["hear", "shot"]);
    expect(calls.filter(([name]) => name === "layer").map(([, piece]) => piece)).toEqual([
      "bits",
      "dango",
      "bits",
      "mochi",
      "bits",
    ]);
  }
});

test("a picture shows Mochi at its place in the field, and the words of the game", async () => {
  const [js] = await both<Game>("src/game.mochi");
  const calls = callsOf(js, 0, [0, 0, 0, 0, false, false, false], 3);
  const mochi = calls.findIndex(([, piece]) => piece === "mochi") - 1;
  expect(calls[mochi]?.slice(0, 5)).toEqual(["put", 640, 360, 1, 0]);
  expect(calls.at(-1)).toEqual(["tell", "ready", 0, 0, 6, 1, 0]);
});
