// Differential tier for `build --emit=ts` (ADR 0026): a multi-module graph must
// emit a typed `.ts` per module that type-checks TOGETHER under `tsc --strict`.
// This guards the cross-module wiring — a `switch` in one module on a variant
// defined+exported in another, plus a piped prelude call — which single-file
// `codegenTs` can't exercise. It also guards gap 3 (ADR 0026): cross-module
// `import type` for a type referenced with NO value-import edge, and a `.d.ts`
// emitted for an extern module.
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { CompilerModuleOutput } from "@mochi-lang/compiler/graph";
import { buildModulesTsWith, defaultOptions } from "@mochi-lang/compiler/module";

// These tests start a process, which is slow on a busy machine.
setDefaultTimeout(30_000);

const DIR = new URL("./.tsgen-graph/", import.meta.url).pathname;
// From test/.tsgen-graph/<file>.ts back to src/runtime.
const RUNTIME = "../../packages/compiler/src/prelude/runtime";

// `shapes` exports a variant + its ctors + a transform. `ops` imports the ctors
// and re-exports a value (`unit`) and a transform (`grow`) — both typed `Shape`.
// `main` imports ONLY from `ops`, never from `shapes`, yet its bindings are typed
// `Shape` — so it must emit `import type { Shape } from "./shapes"` with no value
// edge to carry it (gap 3, TS2304). `main` also declares an `extern`, forcing a
// `host.d.ts` (gap 3, TS2307). `canvas` declares an opaque type that both another
// module and its host's `.d.ts` have to import, and a host function with no argument.
const MODULES: Record<string, string> = {
  "shapes.mochi": `
export type Shape =
  | Circle(float)
  | Rect(w: float, h: float)
export let scale = (k, s) => switch s {
  | Circle(r) => Circle(mul(k, r))
  | Rect(w, h) => Rect(mul(k, w), mul(k, h))
}`,
  "ops.mochi": `
import { Circle, Rect, scale } from "./shapes.mochi"
export let unit = Circle(1.0)
export let grow = s => scale(2.0, s)`,
  "canvas.mochi": `
export extern type Canvas
export extern make : () -> Canvas = "./canvas-host.js" "make"
export extern width : Canvas -> number = "./canvas-host.js" "width"`,
  "main.mochi": `
import { unit, grow } from "./ops.mochi"
import { make, width } from "./canvas.mochi"
extern log : string -> string = "./host.js" "log"
extern tag : string -> string -> string = "./host.js" "tag"
extern prefix : string -> string -> string = curried "./host.js" "prefix"
export let twice = s => grow(grow(s))
let base = twice(unit)
extern find : string -> Option<string> = nullable "./host.js" "find"
extern read : string -> Result<Option<number>, HostError> = try nullable "./host.js" "read"
extern here : string = meta "url"
extern later : Task<string -> string -> string, HostError> = lazy "./host.js" "tag"
extern fetchText : string -> Promise<string> = "./host.js" "fetchText"
let noise = log("built")
export let found = find("a") |> Option.unwrapOr(here)
export let size = switch read("a") { | Ok(n) => Option.unwrapOr(0, n) | Err({ name, message }) => Str.length(name ++ message) }
export let text = (url: string) => Task.fromPromise(() => fetchText(url)) |> Task.mapErr(e => e.message)
export let tagged = later |> Task.map(f => f("a", "b"))
let flat = tag("a", "b")
let curried = prefix("a")("b")
export let board = make()
let across = width(board)
let other = make(())`,
  // Types imported by name (ADR 0274). `User` is a type and its constructor, and
  // `shapes` has another `Point`.
  "models.mochi": `
export type Point = { x: number, y: number }
type Style = { fill: string }
export type Mark = { at: Point, style?: Style }
export type Pair<a> = { fst: a, snd: a }
export type User = User(string, Point)`,
  // A generic type in TypeScript wants all the arguments at once, also through a namespace.
  "generic.mochi": `
export let both = (a, b) => (a, b)
export let three = (a, b, c) => (a, b, c)
export type Two<a, b> = | Two(a, b)
export type Named<a> = { name: string, value: a }
export let pair = (a, b) => (a, b)
export let tri = (a, b, c) => (a, b, c)
export let named : string -> a -> Named<a> = (name, value) => { name, value }
export let okay = a => Ok(a)
export let plain = (a: number, b: string) => b
export let ap = (rf: Result<a -> b, string>, r: Result<a, string>) => rf |> Result.flatMap(f => r |> Result.map(f))
export let first = (s: string) => Str.length(s) > 0 ? Ok(1) : Err("empty")
export let six = (a, b, c, d, e, f) => [(a, b), (a, b)] |> map(p => (p, c, d, e, f))
export type Spot = | Dot(number)
export let dot = Dot(1)
export extern keep : a -> Spot -> a = "./generic-host.js" "keep"
export let nested = a => (s: Spot) => (k: number) => (a, s)
export let two = (a, b) => (s: Spot) => (a, b, s)
export let ask = (a: number, s: Spot) => a
export type Box = { value: string, id: number }
export let mark = (s: Spot, v) => { value: v, id: 1 }
export let boxed = (a: number, b: number, c: number, d: number, e: number, v) => { value: v, id: a }`,
  "partials.mochi": `
import * as G from "./generic"
export let half = G.pair(1)
export let both = (half("s"), half(true))
export let used = G.pair(1)("s")
export let steps = G.tri(1)("x")(true)
export let last = [true] |> Array.map(G.tri(1, "a"))
export let ps = ["x"] |> Array.map(G.pair({ a: 1 }))
export let ctors = ["x"] |> Array.map(G.Two(1))
export let gen = x => ["x"] |> Array.map(G.pair(x))
export let named = [Some(2)] |> Array.map(G.named("n"))
export let plain = ["x"] |> Array.map(G.plain(1))
type Spot = | Other(string)
export let kept = [G.dot] |> Array.map(G.keep(1))
export let nested = G.nested("a")(G.dot)(2)
export let two = Array.length([G.two("a", 1)])
export let applied = G.ap(G.okay((a: number, b: string) => a), G.first("1"))
export let marked = G.mark(G.dot)("a")
export let boxed = Array.length([G.boxed(1)(2)])
export let paired = map(x => let k = [x] in y => (k, y))
export let pairs = paired([1]) |> map(g => g("a"))
export let failed = G.okay(1) |> Result.mapErr((e: string) => Str.length(e))`,
  "locals.mochi": `
import * as G from "./generic"
export let hidden = let G = { six: (a: number) => [] } in Array.length(G.six(1))
export let same = let G = { six: (a, b, c, d, e, f) => a } in Array.length([G.six(1)(2)])
let first = (a, b) => a
export let units = [()] |> Array.map(first("v"))`,
  "shadowed.mochi": `
import { ask, dot } from "./generic"
type Spot = | Other(string)
let next = (ask: number) => ask + 1
export let asked = [ask(1)(dot), next(1)]`,
  "generic-partials.mochi": `
import { both, three } from "./generic"
let withOne = both(1)
export let pairs = (withOne("s"), ["x"] |> Array.map(both(1)), three(1)("x")(true))
let next = (both: number) => both + 1
export let more = next(1)`,
  "types.mochi": `
import { Point, Mark, Pair, User } from "./models"
import { Shape } from "./shapes"
import { unit } from "./ops"
import "./main"
import "./partials"
import "./locals"
import "./shadowed"
import "./generic-partials"
export type Scene = { mark: Mark, shape: Shape, users: [User] }
export let shown = (s: Shape) => s
export let x : Point -> number = p => p.x
export let swap : Pair<string> -> Pair<string> = p => { fst: p.snd, snd: p.fst }
export let at = (u: User) => switch u { | User(_, p) => p }
export let mark : Mark = { at: { x: 1, y: 2 } }
export let scene : Scene = { mark: mark, shape: unit, users: [User("ada", { x: 0, y: 0 })] }`,
};

let outputs: CompilerModuleOutput[] = [];

/** Write `modules` to `dir`, and the TypeScript of the graph of `entry` beside them. */
const buildIn = (
  dir: string,
  modules: Record<string, string>,
  entry: string,
  runtime: string,
): CompilerModuleOutput[] => {
  mkdirSync(dir, { recursive: true });
  for (const [name, src] of Object.entries(modules)) writeFileSync(join(dir, name), src);
  const built = buildModulesTsWith(join(dir, entry), runtime, defaultOptions);
  if (built._tag === "Err") throw new Error(`build --emit=ts failed: ${built.error[0]!.message}`);
  for (const { path, js } of built.value)
    writeFileSync(path.endsWith(".ts") ? path : path.replace(/\.mochi$/, ".ts"), js);
  return built.value;
};

beforeAll(() => {
  outputs = buildIn(DIR, MODULES, "types.mochi", RUNTIME);
  writeFileSync(
    join(DIR, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        // The host declaration files are part of what this checks.
        skipLibCheck: false,
        types: [],
        target: "es2020",
        module: "esnext",
        moduleResolution: "bundler",
      },
      include: ["*.ts"],
    }),
  );
});

afterAll(() => rmSync(DIR, { recursive: true, force: true }));

test("a multi-module graph emits .ts that type-checks together under tsc --strict", () => {
  const proc = Bun.spawnSync(["bunx", "tsc", "-p", join(DIR, "tsconfig.json")], { cwd: DIR });
  const out = `${proc.stdout.toString()}${proc.stderr.toString()}`.trim();
  expect(out).toBe("");
});

test("a type referenced with no import edge gets a cross-module `import type` (gap 3)", () => {
  // `main` imports only from `ops`, but its bindings are typed `Shape` (owned by
  // `shapes`). The emitter must resolve `Shape` to its declaring module.
  const mainTs = readFileSync(join(DIR, "main.ts"), "utf8");
  expect(mainTs).toContain('import type { Shape } from "./shapes";');
});

test("a type imported by name is a type import only (ADR 0274)", () => {
  const ts = readFileSync(join(DIR, "types.ts"), "utf8");
  expect(ts).toContain('import type { Mark, Point } from "./models";');
  expect(ts).toContain('import { User } from "./models";');
  expect(ts).toContain('import type { Shape } from "./shapes";');
  expect(ts).not.toContain("import { Shape }");
});

test("an extern module emits a self-contained `.d.ts` (gap 3)", () => {
  const dts = outputs.find((o) => basename(o.path) === "host.d.ts");
  expect(dts).toBeDefined();
  expect(dts?.js).toContain("export declare const log: (a: string) => string;");
});

test("a `curried` host is declared in its own nested shape (ADR 0064)", () => {
  const dts = outputs.find((o) => basename(o.path) === "host.d.ts");
  // `tag` is flat: one call takes all its arguments.
  expect(dts?.js).toContain("export declare const tag: (a: string, b: string) => string;");
  // `prefix` is curried: one argument per call, and the emitted module adapts it.
  expect(dts?.js).toContain("export declare const prefix: (a: string) => (b: string) => string;");
  const mainTs = readFileSync(join(DIR, "main.ts"), "utf8");
  expect(mainTs).toContain("($a0: any, $a1: any) => $prefix($a0)($a1)");
});

test("a host's `.d.ts` has what it returns before `try` and `nullable` (ADR 0278)", () => {
  const dts = outputs.find((o) => basename(o.path) === "host.d.ts");
  expect(dts?.js).toContain("export declare const find: (a: string) => string | null | undefined;");
  expect(dts?.js).toContain("export declare const read: (a: string) => number | null | undefined;");
});

test("an extern module's `.d.ts` imports the opaque types that it names", () => {
  const dts = readFileSync(join(DIR, "canvas-host.d.ts"), "utf8");
  expect(dts).toContain('import type { Canvas } from "./canvas";');
  expect(dts).toContain("export declare const make: (a?: undefined) => Canvas;");
});

// `tsc` refuses some of these groupings, so this graph is not in the check above.
test("a function that makes a function gets the arguments of both (ADR 0200)", async () => {
  const dir = join(DIR, "run");
  const modules = {
    "makers.mochi": `
export let num = (a: number) => let k = a * 2 in (b: number, c: number) => k + b + c
export let pick = (a: number) => a > 1 ? ((b: number, c: number) => b + c) : ((b, c) => b * c)
export let any = a => let n = [a] in (b, c) => (n, b, c)
export let later = () => let n = 3 in (b: number) => n + b`,
    "calls.mochi": `
import * as M from "./makers"
import { any } from "./makers"
export let out = (
  [M.num(1, 2)(3), M.num(1)(2)(3), M.num(1)(2, 3), M.num(1, 2, 3)],
  [M.pick(2, 2)(3), M.pick(1, 2, 3)],
  [any(1, "s")(true), any(1, "s", true)],
  2 |> M.later()
)`,
  };
  buildIn(dir, modules, "calls.mochi", `../${RUNTIME}`);
  const { out } = await import(join(dir, "calls.ts"));
  const made = [[1], "s", true];
  expect(out).toEqual([[7, 7, 7, 7], [5, 6], [made, made], 5]);
});
