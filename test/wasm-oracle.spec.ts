// Differential oracle for the wasm backend (ADR 0192, issue #214 Stage 1).
//
// Each runtime case compiles on the JS backend and on the wasm backend, runs on
// both, and the observable results are compared.
//
// What is observed: the corpora observe top-level values, not stdout. A
// conformance `runtime` case pins the values of named top-level bindings
// (ADR 0105), and `test/examples.spec.ts` reads named bindings of its programs
// with `compileAndEval`. So the oracle observes named top-level values too. The
// JS side reads them from the evaluated module. The wasm side cannot export a
// value (ADR 0178 item 5), so the harness appends one nullary export per name,
// `export let __oracle_<name> = () => <name>`, and calls it. The value crosses
// the boundary as the JS backend's value (ADR 0180). The comparison is deep
// equality with `Object.is` on numbers, so `-0` and `NaN` must agree too. A
// top-level `bool` crosses as `0` or `1` (ADR 0162 item 7).
//
// The corpus:
// - every `kind: "runtime"` case in `test/conformance/manifest.json`;
// - the example programs that `test/examples.spec.ts` runs, from `examples/`;
// - the inline programs of `test/examples.spec.ts` that run to a value. A
//   program that the JS test drives with host callbacks or JS-only values
//   (`undefined`, `null`, getters) gets a Mochi driver here instead: the same
//   calls, written as a top-level `out` binding. The oracle compares the two
//   backends, not fixed expectations, so these copies cannot go stale.
//
// Each case ends in exactly one class:
// - agree: wasm compiles, runs, and every observed value equals the JS value;
// - capability: wasm compile returns only `wasm: unsupported …` diagnostics;
// - mismatch or crash: wasm compiles, but a value differs or the run traps.
// A case that agrees must not be in `capability`. A case in `capability` must
// still get a diagnostic that contains its pinned text, so a fix promotes it
// and a regression fails. A mismatch always fails. An entry marked `// gap:`
// is a feature inside the Stage 1 subset that wasm does not compile yet.
//
// An agreeing case also pins its emitted module in the golden snapshot
// (`__snapshots__/wasm-oracle.spec.ts.snap`). After an intended codegen change,
// run `bun test test/wasm-oracle.spec.ts --update-snapshots` and review the sizes.
import { describe, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { compileWasmSyncWith } from "@mochi-lang/compiler/compile/sync";
import { buildModulesWith, buildWasmWith } from "@mochi-lang/compiler/module";
import { newImports, wasmImports, wasmModule } from "@mochi-lang/compiler/wasm/host";
import { compileAndEval, readRepo, repoPath } from "@mochi-lang/test-support";

const opts = { open: false, runtime: true, docs: true, moduleExt: ".js", strictEntry: false };

type SourceCase = { id: string; source: string; names: readonly string[] };
/**
 * A module graph: `dir` is copied, and `entry` gets the oracle exports.
 * `stubs` are packages the graph imports, each written as `index.js`.
 */
type GraphCase = {
  id: string;
  dir: string;
  entry: string;
  names: readonly string[];
  stubs?: Record<string, string>;
};

// `three`'s `Vector3`, as far as examples/interop uses it.
const vector3Stub = `export class Vector3 {
  constructor(x, y, z) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}`;
type Case = SourceCase | GraphCase;

type Outcome =
  | { class: "agree"; golden: string }
  | { class: "capability"; messages: readonly string[] }
  | { class: "mismatch"; detail: string };

const read = (p: string): string => readRepo(import.meta.url, p);

// --- corpus: conformance runtime cases (ADR 0105) ---------------------------

type ManifestCase = { id: string; kind: string; source?: string; expect?: string };
const manifest = JSON.parse(read("test/conformance/manifest.json")) as { cases: ManifestCase[] };
const conformanceCases: Case[] = manifest.cases
  .filter((c) => c.kind === "runtime")
  .map((c) => ({
    id: `conformance/${c.id}`,
    source: read(`test/conformance/${c.source}`),
    names: Object.keys(JSON.parse(read(`test/conformance/${c.expect}`)) as object),
  }));

// --- corpus: programs that test/examples.spec.ts runs -----------------------

const exampleCases: Case[] = [
  {
    id: "examples/example.mochi",
    source: read("examples/example.mochi"),
    names: ["lookedUp", "firstName"],
  },
  {
    id: "examples/pipelines.mochi",
    source: read("examples/pipelines.mochi"),
    names: ["composed", "piped", "happy", "sad"],
  },
  // `sampled` is random and `epoch` is a Date; neither is comparable.
  {
    id: "examples/interop",
    dir: "examples/interop",
    entry: "main.mochi",
    names: ["displayName", "renamed", "pointX"],
    stubs: { three: vector3Stub },
  },
  {
    id: "examples/async",
    dir: "examples/async",
    entry: "main.mochi",
    names: ["result", "found", "recovered", "offline", "everyone", "partial", "fastest"],
  },
  {
    id: "examples/modules",
    dir: "examples/modules",
    entry: "main.mochi",
    names: ["circleArea", "rectArea", "diagonal", "circleSides", "rectSides"],
  },
  {
    id: "examples/qualified-types",
    dir: "examples/qualified-types",
    entry: "main.mochi",
    names: ["circleArea", "rectArea", "unbox", "cornerSum"],
  },
  {
    id: "test/wasm-words",
    dir: "test/wasm-words",
    entry: "main.mochi",
    names: ["news", "globals", "members", "values", "modules", "curried", "converted", "units"],
  },
];

const inline = (id: string, source: string, names: readonly string[] = ["out"]): Case => ({
  id: `examples.spec/${id}`,
  source,
  names,
});

const tailStep = {
  guard: "switch i { | x when x >= 3 => i | _ => recur(i + 1) }",
  shadow: "switch Some(i) { | Some(i) => i >= 3 ? i : recur(i + 1) | None => i }",
  "nested pattern":
    "switch Some(Some(i)) { | Some(Some(x)) => x >= 3 ? x : recur(x + 1) | _ => i }",
  array: "switch [i] { | [x] => x >= 3 ? x : recur(x + 1) | _ => i }",
};

const optionalArms = {
  "Some first": "| Some(v) => v | None => 99",
  "None first": "| None => 99 | Some(v) => v",
  "payload uses synthetic base": "| Some($optional) => $optional | None => 99",
  "discard payload": "| Some(_) => 1 | None => 99",
  "fallback guard": "| Some(v) when v > 3 => v | Some(_) => 1 | None => 0",
  "fallback catch-all binding": "| Some(v) when v > 3 => Some(v) | rest => rest",
  "fallback nested payload": "| Some(0) => 10 | Some(v) => v | None => 0",
};

const examplesSpecCases: Case[] = [
  inline(
    "builtin Result and Option matches",
    `let result = (read: () -> Result<number, string>, log: number -> unit) => switch read() {
  | Ok(n) => let printed = log(n) in n + 1
  | Err(e) => Str.length(e)
}
let option = (read: () -> Option<number>, log: number -> unit) => let fallback = 0 in switch read() {
  | Some(n) => let printed = log(n) in n + 1
  | None => fallback
}
let out = (result(() => Ok(2), n => ()), result(() => Err("oops"), n => ()), option(() => Some(5), n => ()), option(() => None, n => ()))`,
  ),
  inline(
    "function-tail constructor matches",
    `type Shape = | Dot | Box(value: number) | Pair(number, number)
let $match = 10
let run = (read: () -> Shape, log: number -> unit) => let offset = $match in switch read() {
  | Dot => offset
  | Box(offset) => let captured = () => offset in let printed = log(captured()) in switch Some(offset) {
    | Some(n) => let n = n + 1 in n
    | None => 0
  }
  | Pair(a, b) => a + b
}
let catchAll = x => switch x { | Dot => 0 | rest => switch rest { | Box(n) => n | _ => 9 } }
let looping = x => switch x { | Box(n) => loop (i = 0, total = n) { i >= 3 ? total : recur(i + 1, total + i) } | _ => 0 }
let shadowLoop = x => switch x { | Box(n) => loop (n = 0) { n >= 3 ? n : recur(n + 1) } | _ => 0 }
let out = (run(() => Dot, n => ()), run(() => Box(3), n => ()), run(() => Pair(2, 5), n => ()), catchAll(Box(8)), catchAll(Pair(1, 2)), looping(Box(5)), shadowLoop(Box(5)))`,
  ),
  inline(
    "builtin match helpers keep user bindings",
    `let _Option_match = x => 99
let f = x => let matched = switch x { | Some(n) => n | None => 0 } in matched
let g = (_Result_match, x) => let matched = switch x { | Ok(n) => n | Err(_) => 0 } in matched
let out = (f(Some(7)), g(() => 99, Ok(8)))`,
  ),
  inline(
    "compiled sorting compares payloads structurally",
    `type Entry = | Box(number) | Named(value: number)
let rows = Array.sort([{value: 10}, {value: 2}, {value: -2}])
let entries = Array.sort([Named(1), Box(10), Box(2)])
let nested = compare({item: {value: 10}}, {item: {value: 2}})
let same = compare({a: 1, b: 2}, {b: 2, a: 1})
let result = (rows, entries, nested, same)`,
    ["result"],
  ),
  inline(
    "dedupeBy keeps first representatives",
    `let run = project => Array.dedupeBy(project, [{id: 2, name: "first"}, {id: 1, name: "second"}, {id: 2, name: "last"}])
let byId = run(row => row.id)
let result = Array.dedupeBy(x => {key: x % 2}, [1, 2, 3, 4])`,
    ["byId", "result"],
  ),
  inline("fast pipe through a section", "let inc = n => n + 1\nlet x = 5 |> inc |> (+ 3)", ["x"]),
  inline(
    "tail switch evaluates scrutinee and recur once",
    `let run = (choose: number -> bool, mark: number -> number) =>
    loop (i = 0, total = 0) { switch choose(i) {
      | true => total
      | false => recur(mark(i + 1), mark(total + i))
    } }
let out = run(i => i == 2, n => n)`,
  ),
  inline(
    "tail switch scalar assignments rotate",
    `let $loopMatch = 10
let $loopMatch$ = 20
let run = n => loop (i = 0, a = 1, b = 2, c = 3, read = () => 0) {
  switch i >= n { | true => (a, b, c, read(), $loopMatch + $loopMatch$)
    | false => recur(i + 1, b, c, a, () => i) }
}
let out = run(2)`,
  ),
  ...Object.entries(tailStep).map(([label, body]) =>
    inline(`tail switch step fallback: ${label}`, `let out = loop (i = 0) { ${body} }`),
  ),
  inline(
    "nested tail switches",
    `let run = n => loop (i = 0, total = 0) { switch i >= n {
    | true => total
    | false => let next = i + 1 in switch Some(i) {
      | Some(x) when x == 1 => recur(next, total + 10)
      | _ => recur(next, total + i)
    }
  } }
let out = run(3)`,
  ),
  inline(
    "Array.range (ADR 0203)",
    `let out = (Array.range(0, 4), Array.range(2, 2), Array.range(3, 1), Array.range(0.5, 3), Array.range(-2, 0.5), Array.range(0, 0 / 0), Array.range(0, 3) |> map(i => i * i), Array.range(9007199254740992, 9007199254740994))`,
  ),
  inline(
    "Array.findIndex, some, every and mapIndexed (ADR 0276)",
    `let atMost2 = (n: number) => n > 2 ? 1 + atMost2(n) : n
let is2 = n => atMost2(n) == 2
let none : [number] = []
let found = (Array.findIndex(is2, [1, 2, 3]), Array.findIndex(is2, [1]), Array.findIndex(is2, none))
let some = (Array.some(is2, [1, 2, 3]), Array.some(is2, [1]), Array.some(is2, none))
let every = (Array.every(n => !is2(n), [1, 2, 3]), Array.every(is2, [2, 2]), Array.every(is2, none))
let from = n => i => n - i
let mapped = (Array.mapIndexed((s, i) => (i, s), ["a", "b"]), Array.mapIndexed(from, [5, 5]), Array.mapIndexed(add, [1, 1]), Array.mapIndexed(from, none))
let partial = [[1], [2], []] |> map(Array.some(is2))`,
    ["found", "some", "every", "mapped", "partial"],
  ),
  inline(
    "deep self tail calls (ADR 0202)",
    `let count = (n: number, acc: number) => n == 0 ? acc : count(n - 1, acc + 1)
let sum = (k: number) =>
  let go = (i: number, acc: number) => i > k ? acc : go(i + 1, acc + i) in
    go(0, 0)
let walk = (xs: [number], acc: number) => switch Array.head(xs) {
  | Some(x) => walk(Array.drop(1, xs), acc + x)
  | None => acc
}
let out = (count(1000000, 0), sum(1000000), walk([1, 2, 3], 0))`,
  ),
  ...Object.entries(optionalArms).map(([label, arms]) =>
    inline(
      `optional field match: ${label}`,
      `type Row = { value?: number }
let read = (row: Row) => switch row.value { ${arms} }
let out = (read({ value: 0 }), read({ value: 7 }), read({}))`,
    ),
  ),
  inline(
    "optional match fusion evaluates once",
    `type Row = { value?: number }
let read = (get: () -> Row, mark: number -> number) => switch get().value {
  | Some(v) => mark(v)
  | None => mark(99)
}
let some : Row = { value: 7 }
let none : Row = {}
let out = (read(() => some, v => v), read(() => none, v => v))`,
  ),
  inline(
    "optional match fusion keeps nested bindings",
    `type Row = { value?: number }
let $optional = 5
let $optional$ = 2
let read = (row: Row) => switch row.value {
  | Some(v) => let old = v in { value: old + $optional + $optional$, next: () => v }
  | None => { value: $optional, next: () => $optional$ }
}
let present = read({ value: 7 })
let absent = read({})
let out = (present.value, present.next(), absent.value, absent.next())`,
  ),
  inline(
    "optional match fusion in a loop",
    `type Row = { value?: number }
let run = (row: Row) => loop (i = 0) {
  switch row.value {
    | Some(n) => i >= n ? i : recur(i + 1)
    | None => i
  }
}
let out = (run({ value: 7 }), run({}))`,
  ),
  inline(
    "loop/recur rotates across nested loops",
    `let out = loop (i = 0, a = 1, b = 2, c = 3) {
    i >= 4 ? (a, b, c) : recur(
      loop (j = i, k = 0) { k >= 1 ? j : recur(j + 1, k + 1) },
      b, c, a
    )
  }`,
  ),
  ...["a, _, _", "_, a, _", "_, _, a", "_, _, _"].map((names) => {
    const value = names.includes("a") ? "a" : "42";
    return inline(
      `tuple wildcards (${names})`,
      `let pick = ((${names})) => ${value}
let viaLambda = pick((10, 20, 30))
let viaLet = let (${names}) = (10, 20, 30) in ${value}`,
      ["viaLambda", "viaLet"],
    );
  }),
  inline(
    "a let that takes a value apart before recur",
    `let swapped = n => loop (a = n, b = 1, acc = []) { a == 0 ? acc : let (b, a) = (a - 1, b) in recur(b, a + 1, [...acc, a * 10 + b]) }
let typed = n => loop (i = n, acc = "") { i == 0 ? acc : let (a, s) : (number, string) = (i - 1, show(i)) in recur(a, acc ++ s) }
let result = (swapped(3), typed(3))`,
    ["result"],
  ),
  inline(
    "a name after a List pattern",
    `let count = xs => Array.length(toArray(xs))
let first = xs => switch xs { | @{h, ..._} as l => h + count(l) | _ as l => count(l) }
let parts = xs => switch xs { | @{h, ...t} as l => [h, count(t), count(l), count(t)] | @{} as e => [count(e)] }
let all = xs => switch xs { | @{0} => [] | @{...a} as l => [count(a), count(l)] }
let result = [[first(@{4, 5}), first(@{})], parts(@{2, 3, 4}), parts(@{}), all(@{1, 2})]`,
    ["result"],
  ),
  inline(
    "saturated calls and the curried path",
    `let fact = (n, acc) => n == 0 ? acc : fact(n - 1, acc * n)
let sub3 = (a, b, c) => a - b - c
let shadowed = (sub3, x) => sub3(x, x)
let result = [fact(5, 1), fact(5)(1), sub3(10, 3, 2), sub3(10)(3, 2), 1->sub3(1, 1), shadowed((p, q) => p + q, 4)]`,
    ["result"],
  ),
  inline(
    "Map.get with a local Option type",
    `type Option<a> =
  | Some(value: a)
  | None
let hit = Map.get("a", #{"a": 1})
let miss = Map.get("b", #{"a": 1})`,
    ["hit", "miss"],
  ),
  inline(
    "a local Option without labels, its constructors in another order",
    `type Option<a> =
  | None
  | Some(a)
let hit = Map.get("a", #{"a": 1})
let miss = Map.get("b", #{"a": 1})
let own = Option.unwrapOr(0, Some(3))
let seen = switch Array.get(0, [7]) { | Some(x) => x | None => 0 }`,
    ["hit", "miss", "own", "seen"],
  ),
  inline(
    "a local Some of another type",
    `type May<a> =
  | Some(a)
  | Nil
let hit = Option.unwrapOr(0, Map.get("a", #{"a": 1}))
let own = switch Some(3) { | Some(x) => x | Nil => 0 }`,
    ["hit", "own"],
  ),
  inline(
    "Dict is a string-keyed dictionary",
    `let empty : Dict<number> = Dict.empty
let d = empty |> Dict.set("a", 1) |> Dict.set("__proto__", 2)
let gone = Dict.remove("a", d)
let es = Dict.entries(d)
let total = Dict.values(Dict.map(n => n * 10, d)) |> reduce((acc, n) => acc + n, 0)
let out = (
  Dict.get("a", d),
  Dict.get("missing", d),
  Dict.getOr(0, "zzz", d),
  Dict.has("a", gone),
  Dict.size(empty),
  Dict.size(d),
  Dict.fromEntries(es) == d,
  total
)`,
  ),
  inline(
    "let? dispatches Option and Result",
    `let o = let? x = Some(20) in Some(add(x, 1))
let r = let? x = Ok(20) in Ok(add(x, 1))`,
    ["o", "r"],
  ),
  // A Set does not cross the boundary (ADR 0180 item 6), so the driver reads it.
  inline(
    "Set.empty is writable",
    "let s = Set.add(1, Set.empty)\nlet out = (Set.size(s), Set.has(1, s))",
  ),
  inline(
    "an optional record field reads as Option",
    `type Props = { id?: string }
let missing = (p: Props) => p.id
let hit = (p: Props) => p.id
let a = missing({})
let b = hit({ id: "x" })`,
    ["a", "b"],
  ),
  inline(
    "optional fields fit through closures, results, spreads and globals",
    `type Opts = { on?: bool, size?: number, name: string }
type Box = { opts: Opts, n: number }
let sizeOr = (o: Opts) => switch o.size { | Some(s) => s | None => 0 }
let flag = (o: Opts) => switch o.on { | Some(b) => b ? 1 : 2 | None => 3 }
let make = (n: number) => n > 0 ? (let a : Opts = { name: "x", size: n } in a) : (let b : Opts = { name: "y" } in b)
let fresh = (n: number) => { name: "f", size: n }
let viaFlag = (f: Opts -> number) => f({ name: "a", on: false })
let viaSize = (f: Opts -> number) => f({ name: "b" })
let full : Opts = { name: "z", on: true, size: 4 }
let plain = { name: "p", size: 3 }
let spread : Opts = { ...plain, name: "w" }
let box : Box = { opts: make(2), n: 1 }
let out = (sizeOr(make(5)), sizeOr(make(0)), viaFlag(flag), viaSize(sizeOr), sizeOr(spread), flag(full), sizeOr(box.opts), sizeOr(fresh(6)))`,
  ),
  // A member goes to a union parameter of an extern in its JS form.
  inline(
    "arguments of an extern with a union parameter (ADR 0217)",
    `extern json : (number | bool | string | { v: number } | [number]) -> string = global "JSON" "stringify"
extern isArray : [number | string] -> bool = global "Array" "isArray"
extern wrap : Option<number | string> -> string = global "JSON" "stringify"
extern some : { a: number, b?: number } -> string = global "JSON" "stringify"
extern both : (number | string) -> (bool | string) -> [number | bool | string] = global "Array" "of"
let xs = [1, 2]
let r = { a: 1 }
let each = (n: number) => json(n)
let out = (
  [json(1), json(true), json("a"), json({ v: 1 }), json([1, 2]), each(3)],
  isArray(xs),
  [wrap(Some(1)), wrap(None), json(1), json("1")],
  [some(r), some({ a: 1, b: 2 })],
  both(1, true)
)`,
  ),
  inline(
    "a set of a new literal in a field of a wider type",
    `type N = { n: number, w?: number }
type U = { i: { n: number } | string }
extern put : { value: a } -> a -> () = set "value"
extern putN : { value: N } -> N -> () = set "value"
extern putU : U -> ({ n: number } | string) -> () = set "i"
let one = (r: { value: N }, k: number) => { put(r, { n: k }); r.value.n }
let two = (r: { value: [number | string] }) => { put(r, [2]); Array.length(r.value) }
let three = (r: { value: N }) => { putN(r, { n: 7 }); (r.value.n, r.value.w) }
let four = (r: U) => { putU(r, { n: 8 }); switch r.i { | "a" => 0 | _ => 1 } }
let out = (one({ value: { n: 1 } }, 5), two({ value: [] }), three({ value: { n: 1 } }), four({ i: "a" }))`,
  ),
  inline(
    "an argument of an extern that changes the argument before it",
    `type I = { n: number }
extern put : I -> number -> () = set "n"
extern json : (I | string) -> number -> string = global "JSON" "stringify"
extern plain : I -> [number] -> string = global "JSON" "stringify"
extern list : number -> I -> number -> [number | I] = global "Array" "of"
let bump = (i: I) => { put(i, 5); 0 }
let one = () => { let i : I = { n: 1 }; json(i, bump(i)) }
let two = () => { let i : I = { n: 1 }; plain(i, [bump(i)]) }
let three = () => { let i : I = { n: 1 }; list(bump(i), i, i.n) }
let out = (one(), two(), three())`,
  ),
  inline(
    "a switch over every member of a string union",
    `type Size = "small" | "large"
type Shape = | Box(size: Size, count: number) | Dot
let pixels = (size: Size) => switch size { | "small" => 1 | "large" => 2 }
let area = (shape: Shape) => switch shape { | Box("small", n) => n | Box("large", n) => n * 4 | Dot => 1 }
let pair = (a: Size, b: Option<Size>) => switch (a, b) { | (_, None) => 0 | ("small", Some("small")) => 1 | (_, Some("large")) => 2 | ("large", Some("small")) => 3 }
let out = (pixels("small"), pixels("large"), area(Box("large", 2)), area(Dot), pair("large", Some("small")), pair("small", None))`,
  ),
  inline(
    "a value that holds a member of a union (ADR 0318)",
    `type P = { a: string | number }
let texts = (xs: [string | number]) => map((x: string | number) => "\${x}!", xs)
let first = (o: Option<string | number>) => switch o { | None => "none" | Some(v) => "\${v}" }
let ids = (ps: [P]) => map(p => p.a, ps)
let ns = [1, 2]
let ps = [{ a: 1 }, { a: 2 }]
let xs : [string | number] = [3]
let out = (texts(ns), texts(xs), first(Some(4)), ids(ps), Array.length(xs) > 0 ? xs : ns)`,
  ),
  inline(
    "a value that holds a record without its optional field (ADR 0323)",
    `type O = { a?: number, b: number }
type W = { o: O }
let bs = [{ b: 1 }, { b: 2 }]
let sum = (xs: [O]) => Array.reduce((n: number, o: O) => n + o.b + Option.unwrapOr(10, o.a), 0, xs)
let one = (o: Option<O>) => switch o { | None => 0 | Some(v) => v.b + Option.unwrapOr(5, v.a) }
let deep = (w: W) => w.o.b + Option.unwrapOr(7, w.o.a)
let xs : [O] = bs
let nest : [[O]] = [bs, [{ b: 3 }]]
let pair : (O, number) = ({ b: 4 }, 5)
let full = [{ a: 1, b: 1 }]
let call : (O -> number) -> number = f => f({ b: 8 })
let make = (b: number) => { b }
let made : number -> O = make
let twice = (os: [O]) => Array.reduce((acc: [O], x) => acc ++ [{ ...x, b: 1 }, x], [], os)
let read : O -> Option<number> = o => o.a
let reads = (twice(bs) |> map(o => o.a), twice(full) |> filter(o => o.a == Some(1)) |> map(o => o.b), read({ b: 1 }))
let more = (reads, made(2).a, made(2).b, twice(bs), twice([{ a: 1, b: 2 }]))
let some : [O] = [{ a: 1, b: 1 }]
let mixed = (bs == [{ b: 1 }, { b: 2 }], full == some, some == full, bs == xs, some == [{ b: 1 }], compare(some, bs), Some(full) == Some(some))
let joined = (some ++ bs, bs ++ some, true ? some : bs, { ...{ b: 3 }, a: 1 }, xs |> map((o: O) => { ...o, a: 9 }))
let out = (sum(bs), sum(full), sum(xs), one(Some({ b: 1 })), deep({ o: { b: 1 } }), nest, pair, bs |> map((o: O) => o.a), call(o => o.b))`,
    ["out", "more", "mixed", "joined"],
  ),
  inline(
    "a part inside a member of a union (ADR 0341)",
    `type O = { v: number, o?: number }
type Box<a> = | Box(a)
let some = (x: Option<number | string> | bool) => x
let many = (x: [number | string] | bool) => x
let opt = (x: O | bool) => x
let opts = (x: [O] | number) => x
let box = (x: Box<number | string>) => switch x { | Box(1) => "one" | Box(v) => "\${v}" }
let one = Some(1)
let less = { v: 1 }
let out = (some(one), some(Some("a")), some(None), some(true), many([1]), many([1, "a"]))
let recs = (opt(less), opt({ v: 1, o: 2 }), opt(less) == opt({ v: 1 }), opts([less]), opts([{ v: 1 }, { v: 2, o: 3 }]))
let boxes = (box(Box(1)), box(Box(2)), box(Box("a")))`,
    ["out", "recs", "boxes"],
  ),
  // No value here needs a converter, and with converters the branches had the right type.
  inline(
    "branches with and without an optional field (ADR 0323)",
    `type O = { a?: number, b: number }
let size = (o: O) => Option.unwrapOr(7, o.a)
let less = { b: 1 }
let pick = (n: number) => (size(n > 1 ? less : full1), size(n > 1 ? full1 : less), size(switch n { | 2 => less | _ => full1 }), size(n > 1 ? { b: 1 } : full1))
let full1 : O = { a: 3, b: 1 }
let out = (pick(1), pick(2))`,
  ),
  inline(
    "an optional field whose type is an option (ADR 0323)",
    `type O = { a?: number, b: number }
type V = { v?: Option<O> }
let less = { b: 1 }
let none : Option<O> = None
let read = (q: V) => switch q.v { | None => 0 | Some(None) => 1 | Some(Some(o)) => 2 + o.b }
let bare = { v: Some(less) }
let fits : V = bare
let made : [V] = [{ v: Some(less) }]
let out = (read({ v: Some(less) }), read({ v: none }), read({}), read(fits), made |> map(read))`,
  ),
  inline(
    "each part of a literal takes the written type (ADR 0325)",
    `type O = { a?: number, b: number }
let parts : [O] = [{ b: 1 }, { a: 2, b: 1 }]
let branch : number -> O = n => n > 1 ? { b: 1 } : switch n { | 1 => { a: 4, b: 1 } | _ => let m = 5 in { a: m, b: 1 } }
let held : Option<{ os: [O] }> = Some({ os: [{ b: 1 }, { a: 6, b: 1 }] })
let out = (parts, branch(0), branch(1), branch(2), held)`,
  ),
  // One case for each kind of literal: the first compile has no converters, and one case
  // that needs them would hide a fault of the others.
  ...Object.entries({
    elements: "[less, full, less] |> map(o => (read(o), o.b))",
    "made in place": "[{ b: 2 }, full, { b: 4 }] |> map(o => (read(o), o.b))",
    "a spread first": "[...[less, less], ...[full]] |> map(o => (read(o), o.b))",
    "a spread last": "[less, ...[full], ...[less]] |> map(o => (read(o), o.b))",
    "in a call": "((n: number) => [n > 0 ? less : { b: 5 }, full])(1) |> map(o => (read(o), o.b))",
    "map values": `#{ "x": less, "y": full, "z": less } |> Map.values |> map(o => (read(o), o.b))`,
    "map keys": `#{ less: "x", full: "y" } |> Map.keys |> map(o => (read(o), o.b))`,
    "set elements": "#{ less, full } |> Set.toArray |> map(o => (read(o), o.b))",
    "a list": "@{ less, full } |> toArray |> map(o => (read(o), o.b))",
    nested: "[[less], [full, full]] |> Array.flatMap(os => os |> map(o => (read(o), o.b)))",
    options:
      "[Some(less), None, Some(full)] |> map(x => switch x { | Some(o) => read(o) + o.b | None => 0 })",
    tuples: "[(1, less), (2, full)] |> map(p => let (n, o) = p in (n, read(o), o.b))",
    "other uses of the first": "([less, full] |> map(read), less.b, less == { b: 2 })",
    unions: '((u: number | string) => [1, u, 2])("s")',
  }).map(([label, value]) =>
    inline(
      `a literal takes the wider type of a later part: ${label} (ADR 0331)`,
      `type O = { a?: number, b: number }
let full : O = { a: 3, b: 1 }
let less = { b: 2 }
let read = (o: O) => Option.unwrapOr(9, o.a)
let out = ${value}`,
    ),
  ),
  inline(
    "Map.entries, and an alias of a generic type (ADR 0337)",
    `type Entry<a> = Option<(string, a)>
let stock = #{ "a": 1, "b": 2, "c": 3 } |> Map.delete("b") |> Map.set("a", 4)
let first : Entry<number> = Array.head(Map.entries(stock))
let grown = Map.entries(stock) |> Array.append(("d", 5))
let out = (first, grown, Map.entries(stock), Map.fromEntries(grown) |> Map.size)`,
  ),
  inline(
    "a written type goes before the widest part (ADR 0331)",
    `type O = { a?: number, b: number }
type D = { a?: number, c?: number, b: number }
let full : O = { a: 3, b: 1 }
let less = { b: 2 }
let take = (os: [O]) => os |> map(o => o.b)
let wide : Set<D> = #{ less, full }
let f = p => take([less, p, full])
let out = (Set.toArray(wide), f({ a: 1, b: 2 }))`,
  ),
  // One case for each call: a crash or an invalid module would hide the others.
  ...Object.entries({
    "concat of strings": `[concat(w, "x"), ((x: number | string) => concat(x, "!"))("a")]`,
    "two unions": "[eq(w, two), eq(two, two), eq(w, w)]",
    "a union and a number": "[eq(two, 2), eq(two, 3), eq(w, 2), eq(2, two)]",
    "a union and a string": `[eq(w, "w"), eq(two, "w"), eq("w", w)]`,
    "in a lambda": `[w, 1, two] |> map(x => [eq(x, "w"), eq(x, 1), eq(x, two)])`,
    "a field": "((r: { v: number | string }) => [eq(r.v, 2), eq(r.v, w)])({ v: 2 })",
    "bool or string": `((b: bool | string) => [eq(b, "w"), eq(b, true)])(true)`,
  }).map(([label, value]) =>
    inline(
      `a function called on a union (ADR 0218): ${label}`,
      `let w : number | string = "w"
let two : number | string = 2
let out = ${value}`,
    ),
  ),
  // A number or bool literal against a union is the JS value of that literal.
  inline(
    "literal patterns on a union (ADR 0218)",
    `let n = (x: number | string) => switch x { | 1 => "one" | "a" => "A" | 0 => "zero" | 2 | 3 => "few" | _ => "other" }
let b = (x: bool | string) => switch x { | true => "T" | false => "F" | _ => "other" }
let on = (x: bool | string) => switch x { | true => 1 | _ => 0 }
let r = (x: { k: number | string }) => switch x { | { k: 1 } => "one" | { k: "a" } => "A" | _ => "other" }
let o = (x: Option<bool | number>) => switch x { | Some(true) => "T" | Some(1) => "one" | _ => "other" }
let t = (x: (number | string, bool | string)) => switch x { | (1, true) => "both" | (_, "q") => "q" | _ => "other" }
let out = (
  [n(1), n("a"), n("1"), n(-0), n(3), n(0 / 0)],
  [b(true), b("true"), b(false)],
  [on(true), on("on")],
  [r({ k: 1 }), r({ k: "a" }), r({ k: "1" })],
  [o(Some(true)), o(Some(1)), o(Some(false)), o(None)],
  [t((1, true)), t(("z", "q")), t(("1", true))]
)`,
  ),
  // The name for a literal is a plain number or bool.
  inline(
    "a name for a literal pattern on a union (ADR 0218)",
    `let n = (x: number | string) => switch x { | 1 as a => a + 1 | 2 as b | 3 as b => -b | _ => 0 }
let b = (x: bool | string) => switch x { | true as a => !a | _ => true }
let o = (x: Option<number | string>) => switch x { | Some(1 as a) => [a, 7] | _ => [] }
let out = ([n(1), n(2), n(3), n("1")], [b(true), b("true")], [o(Some(1)), o(None)])`,
  ),
  inline(
    "names beside a literal pattern on a union (ADR 0332)",
    `type P a = | P(a, a)
let one = (x: bool | string) => switch x { | true => 1 | _ => 0 }
let el = (xs: [bool | string]) => switch xs { | [true, b, ...r] => [one(b), Array.length(r)] | _ => [] }
let all = (xs: [bool | string]) => switch xs { | [true, ..._] as r => map(one, r) | _ => [] }
let pair = (p: P<bool | string>) => switch p { | P(true, b) => one(b) | _ => 9 }
let no = (x: number | bool | string) => switch x { | 0 | false | "" => "no" | _ => "yes" }
let out = ([el([true, "on", false]), all([true, "on"])], pair(P(true, "on")), [no(0), no(false), no(""), no("0")])`,
  ),
  // The value of a union in a struct is a JS value, not always a string.
  ...Object.entries({
    "a number in an array": "show([nan, inf, one, w])",
    "a number in a record, a tuple and a variant":
      "[show({ v: nan }), show((nan, 1)), show(Some(inf))]",
    "a number as a key": `[show(#{ nan, w }), show(#{ inf: 1, one: 2 })]`,
    "a bool": "((b: bool | string) => show([b]))(true)",
    "a record": `((r: { a: number } | string) => show([r]))({ a: 1 })`,
    "an array": `((r: [number] | string) => show([r]))([0 / 0])`,
  }).map(([label, value]) =>
    inline(
      `show of a union in a struct (ADR 0226): ${label}`,
      `let nan : number | string = 0 / 0
let inf : number | string = 1 / 0
let one : number | string = 1
let w : number | string = "w"
let out = ${value}`,
    ),
  ),
  // `show` is a function of this program, so the order of the fields does not matter.
  inline(
    "a function with the name show and a union (ADR 0218)",
    `let show = (x: { a: string, b?: number } | string) => 7
let v : { a: string, b?: number } = { b: 1, a: "x" }
let u : { a: string, b?: number } | string = v
let out = show(u)`,
  ),
  // A `Set`, a `Map` and a record in a union are the values of the JS backend.
  ...Object.entries({
    "two sets": "[a == b, a == a2, a == a, a == two, compare(a, b) < 0]",
    "two maps": "[m == m2, m == m, n == n2, n == n]",
    "contains and dedupe": `(Array.contains(b, [a, two]), [a, b, a2] |> Array.dedupe |> Array.length)`,
    "show of a set and a map": "[show(a), show([b, two]), show(m), show([n])]",
    "a set in a record": "f({ s: #{ 1 }, n: #{ 1, 2 } })",
    "a hole": `"<\${a}>"`,
    "the version before and after a delete":
      "let s = #{ 1, 2, 3 } in let t = Set.delete(2, s) in (g(s), g(t), g(s) == g(t))",
    "a record in build order": `h({ b: 1, a: "x" })`,
    "a record in a set, passed to map": `[k(#{ { b: 1, a: "x" } })] |> map(show)`,
    "a record with one optional field": "let v : { b?: number } = { b: 1 } in o(v)",
    "a record in the payload of a variant": `(show(Node({ b: 1, a: "x" })), show([Some(Node("s"))]))`,
    "a parameter with the name show":
      "let v : { a: number, b?: number } = { a: 1, b: 2 } in w(x => 3, v)",
    "an optional field in an inner record":
      "let v : { q?: number } = { q: 1 } in p({ b: v, a: 2 })",
    "a number with the label _tag": "show({ _tag: 1 })",
    // Each pipe is walked once: twice for each is 2^40 steps.
    "a show in a long chain of pipes": `show(u)${" |> id".repeat(40)}`,
    "a function with a type that has no converter": `(same(s1, s1), same(s1, s2), same(s1, "a"), task(() => Task.of(3)), task("none"))`,
  }).map(([label, value]) =>
    inline(
      `a collection in a union (ADR 0217): ${label}`,
      `let a : Set<number> | string = #{ 1, 2 }
let a2 : Set<number> | string = #{ 2, 1 }
let b : Set<number> | string = #{ 3 }
let two : Set<number> | string = "two"
let m : Map<string, number> | string = #{ "k": 1 }
let m2 : Map<string, number> | string = #{ "k": 2 }
let n : Map<number, [number]> | string = #{ 1: [1] }
let n2 : Map<number, [number]> | string = #{ 1: [2] }
let f = (x: { s: Set<number>, n: Set<number> } | string) => show(x)
let g = (x: Set<number> | string) => x
let h = (x: { b: number, a: string } | string) => show(x)
let k = (x: Set<{ b: number, a: string }> | string) => x
let o = (x: { b?: number } | string) => show(x)
type T = | Node({ b: number, a: string } | string)
let s1 = (s: Set<number>) => Set.size(s)
let s2 = (s: Set<number>) => 1
let same = (a: (Set<number> -> number) | string, b: (Set<number> -> number) | string) => a == b
let id = x => x
let u : { b: number, a: string } | string = { b: 1, a: "x" }
let task = (x: (() -> Task<number, string>) | "none") => switch x { | "none" => 0 | _ => 1 }
let w = (show, v: { a: number, b?: number } | string) => show(v)
let p = (x: { b: { q?: number }, a: number } | string) => show(x)
let out = ${value}`,
    ),
  ),
  inline(
    "a field of an update takes the type of the base (ADR 0327)",
    `type O = { a?: number, b: number }
type S = { id: number, os: [O], one: O }
let base : S = { id: 1, os: [], one: { b: 0 } }
let many = (s: S) => { ...s, os: [{ b: 1 }, { a: 2, b: 1 }] }
let pick = (s: S, big: bool) => { ...s, one: big ? { a: 3, b: 1 } : { b: 1 } }
let out = (many(base), pick(base, true), pick(base, false), many(base).os |> map(o => Option.unwrapOr(9, o.a)))`,
  ),
  inline(
    "a lambda returns a record with an optional field",
    `type Item = { label: string, detail?: string }
let item : string -> number -> Item = (label, n) => { label, detail: show(n) }
let curried : string -> number -> Item = label => n => { label, detail: show(n) }
let bare : string -> Item = label => { label }
let each : Option<string> -> Item = o => switch o { | Some(d) => { label: "s", detail: d } | None => { label: "n", detail: "none" } }
let local = (k: number) => let f : string -> Item = label => { label, detail: show(k) } in Array.map(f, ["a", "b"]) |> Array.map((i: Item) => i.detail)
let part = item("p")
let out = (item("a", 1).detail, part(2).detail, curried("c", 3).detail, bare("b").detail, each(Some("d")).detail, local(4))`,
  ),
  inline(
    "labeled params with defaults",
    `let f = (~tone: string = "rose", ~size?: number) => (tone, size)
let a = f()
let b = f(~tone="amber")
let c = f(~tone="amber", ~size=3)
let tone = "pun"
let d = f(~tone)`,
    ["a", "b", "c", "d"],
  ),
  inline(
    "labeled params after positionals, required and in closures",
    `let scale = (x: number, ~by: number, ~bias: number = x, ~tag?: string) =>
  x * by + bias + switch tag { | Some(t) => Str.length(t) | None => 0 }
let run = (n: number) =>
  let g = (~k: number = n + 1) => k * 2 in
    (g(), g(~k=10))
let a = scale(2, ~by=3)
let b = scale(2, ~by=3, ~bias=0, ~tag="abc")
let out = (a, b, run(4))`,
  ),
  inline(
    "a labeled default reads the enclosing scope",
    `let a = 10
let x = 5
let label = (~a: number, ~b: number = a) => a * 100 + b
let body = (~b: number = x) => let x = 1 in x + b
let curried = (~a: number) => (~b: number = a) => a + b
let out = (label(~a=1), body(), curried(~a=2)({}))`,
  ),
  inline(
    "labeled record default and a labeled pipe placeholder",
    `type O = { n?: number }
let f = (~o: O = { n: 3 }) => switch o.n { | Some(v) => v | None => 0 }
let g = (x: number, ~n: number) => x + n
let p : O = { n: 5 }
let out = (f(), f(~o=p), 2 |> g(_, ~n=3))`,
  ),
  inline(
    "a record spread adds fields",
    `type P = { m: number, b: string }
let grow = (p: P) => { ...p, z: 3, a: true }
let p : P = { m: 1, b: "x" }
let q : P = { b: "y", m: 2 }
let one = { ...{ k: 1 }, c: 2 }
let twice = { ...grow(q), m: 7, n: p }
let out = (grow(p), grow(q).a, twice.n.b, one.k + one.c, { ...p, m: 9 }, show(grow(p)), show(grow(q)), show(one), show(twice))`,
  ),
  inline(
    "Map and Set keys: records, NaN, -0, literals and empty",
    `type P = { x: number, y: string }
let m = Map.empty |> Map.set({ x: 1, y: "a" }, 1) |> Map.set({ x: 1, y: "a" }, 2) |> Map.set({ x: 2, y: "a" }, 3)
let nan = 0 / 0
let n = #{ 1: "one", 2: "two" } |> Map.set(nan, "nan") |> Map.set(nan, "NaN") |> Map.set(-0, "zero")
let s = Set.empty |> Set.add(Some(1)) |> Set.add(Some(1)) |> Set.add(None) |> Set.delete(Some(1))
let out = (
  Map.size(m),
  Map.get({ x: 1, y: "a" }, m),
  Map.values(m),
  Map.size(n),
  Map.get(nan, n),
  Map.get(0, n),
  Map.keys(#{ "b": 1, "a": 2 }),
  Set.size(s),
  Set.has(None, s),
  Set.size(Set.fromArray([(1, "a"), (1, "a"), (2, "b")]))
)`,
  ),
  inline(
    "Map.fromEntries folds Map.set",
    `let m = Map.fromEntries([((1, 2), "a"), ((3, 4), "c"), ((1, 2), "b")])
let out = (Map.size(m), Map.get((1, 2), m), Map.keys(m))`,
  ),
  inline(
    "Map and Set resolve composite keys",
    `let m = Map.empty |> Map.set((1, 2), "a") |> Map.set((1, 2), "b") |> Map.set((3, 4), "c")
let s = Set.fromArray([[1], [1], [2]]) |> Set.add([2]) |> Set.add([3])
let out = (
  Map.size(m),
  Map.get((1, 2), m),
  Map.getOr("z", (9, 9), m),
  Map.has((3, 4), Map.delete((3, 4), m)),
  Set.size(s),
  Set.has([3], s),
  Set.size(Set.union(s, Set.fromArray([[1], [7]]))),
  Set.size(Set.diff(s, Set.fromArray([[1]])))
)`,
  ),
  inline(
    "a map literal in a closure captures its locals",
    `let run = (n: number) =>
  let f = (k: number) => #{ "a": n + k, "b": n } in
  (Map.get("a", f(1)), Map.get("b", f(2)))
let out = run(3)`,
  ),
  inline(
    "a map literal calls generic and prelude functions",
    `let id = x => x
let m = #{ "a": id(1), "b": Array.length([1, 2]), "c": Array.length(map(x => x + 1, [1, 2])) }
let out = (Map.get("a", m), Map.get("b", m), Map.get("c", m))`,
  ),
  inline(
    "a group call under a let that shadows a capture passes the capture",
    `let run = (x: number) =>
  let f = (y: number) => let x = y in g(y) in
  let g = (k: number) => #{ "a": x, "b": x + k } in
  (Map.get("a", f(9)), Map.get("b", f(9)))
let out = run(7)`,
  ),
  inline(
    "a repeated local lambda name starts a new group",
    `let run = (n: number) =>
  let f = (x: number) => x <= 0 ? 0 : f(x - 1) + 1 in
  let g = (x: number) => f(x) * 2 in
  let f = (x: number) => g(x) + 100 in
  (f(n), g(n))
let out = run(3)`,
  ),
  inline(
    "a program's floor does not change the array helpers",
    `let floor = (x: number) => x + 0.5
let out = (floor(1), Array.sort([3, 1, 2]), Array.take(2.7, [1, 2, 3, 4]), Array.drop(1.5, [1, 2, 3]))`,
  ),
  inline(
    "a program's ceil does not change the array helpers",
    `let ceil = (x: number) => x * 10
let out = (ceil(1), Array.take(-1.5, [1, 2, 3, 4]), Array.drop(-1.5, [1, 2, 3, 4]))`,
  ),
  inline(
    "pipe placeholder",
    `let f3 = (a, b, c) => a * 100 + b * 10 + c
let out = [5 |> f3(1, _, 3), 5 -> f3(1, _, 3), 5 |> f3(_, 2, 3), 5 |> f3(_, _, 3), (2 + 3) |> f3(_, _, 0)]`,
  ),
  inline(
    "record type spread",
    `type A = { id: number, name: string }
type B = { ...A, extra: string }
type C = { ...A, name: bool }
type P<T> = { v: T }
type Q<T> = { ...P<T>, n: number }
let b : B = { id: 1, name: "a", extra: "e" }
let c : C = { id: 1, name: true }
let q : Q<string> = { v: "x", n: 2 }
let out = (b.id, b.extra, c.name, q.v, q.n)`,
  ),
  inline(
    "a nullary inner lambda keeps its call level",
    `let lazyAdd = (a: number) => () => a + 1
let run = (n: number) => lazyAdd(n)()
let out = run(2)`,
  ),
  inline(
    "a record argument fits a constructor's payload",
    `type Opts = { a: number, b?: number }
type W = | Wrap(o: Opts)
let get = (w: W) => switch w { | Wrap(o) => o.a + Option.unwrapOr(7, o.b) }
let out = (get(Wrap({ a: 1 })), get(Wrap({ a: 1, b: 2 })))`,
  ),
  inline(
    "== fits a record to the other operand's type",
    `type Opts = { a: number, b?: number }
let p : Opts = { a: 1 }
let out = (p == { a: 1 }, p == { a: 1, b: 2 }, p != { a: 2 })`,
  ),
  inline(
    "compare fits a record to the other operand's type",
    `type Opts = { a: number, b?: number }
let p : Opts = { a: 1 }
let out = (compare(p, { a: 1 }), compare(p, { a: 1, b: 2 }), compare(p, { a: 0 }))`,
  ),
  inline(
    "compare reads an absent optional field as None",
    `type R = { a?: number, b: number }
let x : R = { b: 5 }
let y : R = { a: 1, b: 5 }
let z : R = { a: 9, b: 1 }
let w : R = { b: 0 }
let out = (compare(x, y), compare(y, x), compare(z, w), Array.sort([y, x, z, w]) |> map(r => r.b))`,
  ),
  inline(
    "an array literal of more than 10,000 elements",
    `let xs = [${Array.from({ length: 10001 }, (_, i) => i).join(", ")}]
let out = (Array.length(xs), Array.get(10000, xs), Array.get(0, xs))`,
  ),
  inline(
    "a function that does not read an optional field fits",
    `type R = { a?: number, b: number }
let x : R = { b: 5 }
let y : R = { a: 1, b: 6 }
let each : (R -> number) -> (number, number) = f => (f(x), f(y))
let out = (each(r => r.b), [(_r: R) => 1, r => r.b] |> map(f => f(y)))`,
  ),
  inline(
    "set literals keep distinct elements in order",
    `let s = #{1, 2, 1}
let t = #{...s, 5, 2}
let f = x => #{x, x}
let out = (Set.size(s), Set.size(t), Set.has(5, t), Set.size(#{"a", "b", "a"}), Set.size(f(3)), Set.size(f("a")))`,
  ),
  inline("a map literal with unit values", `let out = Map.size(#{ 1: (), 2: () })`),
  inline(
    "over-application applies the result",
    `let k = (x: number) => let z = x * 10 in (y: number) => z + y
let pick = (b: bool) => b ? (x: number) => x + 1 : (x: number) => x + 2
let ap = (f: number -> number -> number) => f(1, 2)
let id = x => x
let mk = () => (x: number) => x + 1
let run = (n: number) => let g = (x: number) => let z = x + n in (y: number) => z + y in g(1, 2)
let out = (k(1, 2), pick(true, 5), ap(x => let z = x in y => z + y), id((x: number) => x + 1, 5), mk()(2), mk((), 3), run(3))`,
  ),
  inline(
    "loop inits read the scope outside the loop",
    `let run = (n: number) => loop (n = n + 1, acc = n) { n >= 5 ? acc : recur(n + 1, acc + n) }
let a = 10
let out = (run(1), loop (a = 1, b = a) { a >= 3 ? (a, b) : recur(a + 1, b + a) })`,
  ),
  inline(
    "an as-name on a tuple pattern binds the whole value",
    `let f = (p: (number, number)) => switch p { | (a, b) as t when a > 0 => (a + b, t) | (a, b) as t => (a - b, t) }
let g = (p: Option<(number, number)>) => switch p { | Some((a, b) as t) => (a + b, t) | None => (0, (0, 0)) }
let h = (p: ((number, number), number)) => switch p { | ((a, b) as t, c) => (a + b + c, t) }
let out = (f((1, 2)), f((0, 2)), g(Some((3, 4))), h(((1, 2), 3)), loop (p = (1, 2), n = 0) { switch p { | (a, b) as t => n > 2 ? t : recur((b, a + b), n + 1) } })`,
  ),
  inline(
    "a fractional index reads nothing",
    `let out = (Array.get(1.5, [1, 2, 3]), Str.get(0.5, "abc"), Str.codeAt(1.5, "abc"), Array.get(-0.5, [1]), Array.get(1, [1, 2]), Str.get(2, "abc"))`,
  ),
  inline(
    "sort and a lone spread copy the array",
    `let nan = 0 / 0
let xs = [nan]
let out = (xs == Array.sort(xs), xs == [...xs], Array.sort([]) == [])`,
  ),
  // A Set and a Map have struct types of their own (ADR 0201), so `==`,
  // `sort` and export of `[T]` work next to a `Set<T>` or a `Map`.
  inline(
    "a Set does not block == and sort on its array type",
    `let n = Set.size(Set.fromArray([1]))
let out = [1, 2] == [1, 2]
let out2 = Array.sort([[2], [1]])`,
    ["n", "out", "out2"],
  ),
  inline("Set.toArray is an exported array", "let out = Set.toArray(Set.fromArray([1, 2, 1]))"),
  inline(
    "a Map does not block == and export of its entry array",
    `let m = Map.fromEntries([(1, "a")])
let out = ([(1, "a")] == [(1, "a")], Map.size(m), Map.keys(m))
let out2 = [(1, "a")]`,
    ["out", "out2"],
  ),
  inline(
    "== on a Set or a Map ignores insertion order",
    `let nan = 0 / 0
let s = Set.fromArray(["a", "b"])
let out = (
  Set.fromArray([1, 2, 3]) == Set.fromArray([3, 1, 2]),
  Set.fromArray([1, 2]) == Set.fromArray([1, 3]),
  #{1, 2} == #{2, 1, 2},
  s == Set.add("a", s),
  Set.fromArray([nan, -0]) == Set.fromArray([0, nan]),
  Set.fromArray([{ a: 1, b: "x" }, { a: 2, b: "y" }]) == Set.fromArray([{ a: 2, b: "y" }, { a: 1, b: "x" }]),
  #{ 1: "a", 2: "b" } == #{ 2: "b", 1: "a" },
  Map.fromEntries([(1, "a")]) == Map.fromEntries([(1, "b")]),
  Map.fromEntries([(1, "a")]) == Map.fromEntries([(1, "a"), (2, "b")]),
  Map.fromEntries([(1, nan)]) == Map.fromEntries([(1, nan)]),
  { s: #{1}, n: 2 } == { s: #{1}, n: 2 },
  #{ "x": #{1, 2} } == #{ "x": #{2, 1} }
)`,
  ),
  inline(
    "a Set is a Map key and a dedupe element",
    `let m = Map.empty |> Map.set(#{1, 2}, "a") |> Map.set(#{2, 1}, "b")
let out = (Map.size(m), Map.get(#{2, 1}, m), Array.dedupe([#{1}, #{1}, #{2}]) |> map(Set.size), Set.toArray(#{...#{1, 2}, 3, 1}))`,
  ),
  inline(
    "contains compares records and arrays structurally",
    `let r = { a: 1, b: "x" }
let out = (
  Array.contains(r, [r]),
  Array.contains({ a: 1, b: "x" }, [{ a: 2, b: "x" }]),
  Array.contains([1], [[2], [1]]),
  Array.contains(0 / 0, [0 / 0]),
  Option.contains({ a: 1 }, Some({ a: 1 })),
  Option.contains((1, "a"), Some((1, "b")))
)`,
  ),
  inline(
    "a local lambda in a top-level value sees itself and its group",
    `let local = (n: number) =>
  let id = x => x in
  let pair = x => (x, n) in
  id(n) + Str.length(id("ab")) + Array.length(Array.map(id, ["a"]))
let out = (
  let len = xs => switch xs { | [] => 0 | [_, ...r] => 1 + len(r) } in
  let even = n => n == 0 ? true : odd(n - 1) in
  let odd = n => n == 0 ? false : even(n - 1) in
  (len([1, 2, 3]), len(["a"]), even(10), local(1))
)`,
  ),
  inline(
    "a name arm of a lazy List switch binds the whole list",
    `let f = l => switch l {
  | @{a, b, ...r} => a + b
  | other => Array.length(toArray(other))
}
let out = (f(@{1, 2, 3}), f(@{7}), f(List.empty))`,
  ),
  inline(
    "set literals join records, tuples and spreads structurally",
    `let r = { a: 1 }
let s = #{r, { a: 1 }, { a: 2 }}
let ts = #{(1, "a"), (1, "a")}
let out = (
  Set.size(s),
  Set.has({ a: 2 }, s) ? 1 : 0,
  Set.size(ts),
  Set.size(#{...s, { a: 2 }, { a: 3 }}),
  Set.size(#{"a", "b", "a"})
)`,
  ),
  inline(
    "or-patterns bind variables from the alternative that matched",
    `type Shape = | Circle(number) | Square(number) | Rect(number, number) | Label(string)
type Items = | Row([number]) | Col([number]) | Empty
let size = s => switch s {
  | Circle(n) | Square(n) => n
  | Rect(w, 0) | Rect(w, 1) => w * 100
  | Rect(w, h) => w * h
  | Label(t) => Str.length(t)
}
let rest = xs => switch xs {
  | Row([_, ...r]) | Col([_, ...r]) => r
  | _ => []
}
let guarded = p => switch p {
  | (n, 0) | (n, 1) when n > 5 => n
  | (a, b) => a - b
}
let out = (
  [Circle(2), Square(3), Rect(4, 0), Rect(5, 1), Rect(6, 7), Label("abc")] |> map(size),
  [Row([1, 2]), Col([3, 4, 5]), Row([]), Empty] |> map(rest),
  [(6, 0), (7, 1), (1, 0), (0, 2), (3, 1)] |> map(guarded)
)`,
  ),
  inline(
    "local lambdas that capture work at two types",
    `let f = n => let pair = x => (x, n) in (pair("a"), pair(1), [true, false] |> map(pair))
let sib = (n: number) =>
  let k = n + 1 in
  let pair = x => (x, n) in
  let both = y => (pair(y), pair(k)) in
    (both("a"), both(true))
let rec = (n: number) =>
  let rep = (i, x) => i <= 0 ? [] : [(x, n), ...rep(i - 1, x)] in
    (rep(2, "a"), rep(1, true))
let nest = (n: number) =>
  let outer = x => (let inner = y => (y, x, n) in (inner(1), inner("s"))) in
    (outer("a"), outer(true))
let field = r => let pair = x => (x, r.k, r.sub.k) in (pair("a"), pair(true))
let out = (f(1), f("z"), sib(3), rec(7), nest(2), field({ k: 1, sub: { k: "q" } }))`,
  ),
  inline(
    "a moved local lambda keeps its captures under a binder of the same name",
    `let param = (n: number) =>
  let pair = x => (x, n) in
  let f = (n: number) => pair(true) in
    (pair(1), f(9))
let pattern = (n: number) =>
  let pair = x => (x, n) in
    (pair("a"), switch Some(9) { | Some(n) => pair(n > 1) | None => pair(false) })
let looped = (n: number) =>
  let pair = x => (x, n) in
    (pair("a"), loop (n = 3) { n > 5 ? pair(true) : recur(n + 1) })
let letIn = (n: number) =>
  let pair = x => (x, n) in
    (pair("a"), let n = 9 in (pair(true), n))
let self = (n: number) =>
  let rep = (i, x) => i <= 0 ? [] : [(x, n), ...((n: number) => rep(n, x))(i - 1)] in
    (rep(2, "a"), rep(1, true))
let sibling = (n, m: string) =>
  let pair = x => (x, n, m) in
  let both = (y, n) => (pair(y), n) in
    (both("a", 1), both(true, 2))
let nested = (n: number) =>
  let outer = x => (let inner = y => (y, x, n) in (inner(1), ((x: number) => inner("s"))(5))) in
    ((n: number) => (outer("a"), outer(true), n))(3)
let out = (param(7), pattern(7), looped(7), letIn(7), self(7), (sibling(7, "z"), sibling("k", "y")), nested(7))`,
  ),
  inline(
    "an or-pattern binds a whole array in one alternative and a rest in the other",
    `type R = { rest: [number] }
type V = | A(R) | B([number])
let whole = v => switch v { | A({ rest: r }) | B([_, ...r]) => r | _ => [] }
let rest = v => switch v { | B([_, ...r]) | A({ rest: r }) => r | _ => [] }
let out = [A({ rest: [4, 5] }), B([2, 3]), B([])] |> map(v => (whole(v), rest(v)))`,
  ),
  inline(
    "show prints a record in build order, and present unit reads as absent",
    `type O = { a?: unit }
let p = { b: 1, a: "x" }
let out = (show([p, { a: "y", b: 2 }, { ...p, b: 3 }]), show(Some({ z: p, k: true, c: () })))
let read = (o: O) => switch o.a { | Some(_) => 1 | None => 0 }
let opt = (read({ a: () }), read({}))`,
    ["out", "opt"],
  ),
  inline(
    "unit is one value in arrays, options, records and at the boundary",
    `type Box = Box(value: unit, n: number)
let log = (_: number) => ()
let out = (log(1), [(), log(2)], Some(()), Box((), 1), { u: () })
let shown = (show([()]), show(Some(())), show(Box((), 1)), show({ u: () }))
let same = (() == log(3), compare((), log(4)), [()] == [log(5)], Some(()) == None)`,
    ["out", "shown", "same"],
  ),
  inline(
    "compare and show read Set, Map and own-tag values",
    `@tag("kind") type Ev = | Key(code: number) | Click(x: number, y: number) | Blur
let evs = [Click(2, 1), Blur, Key(3), Click(1, 9), Key(1)]
let m = Map.fromEntries([("b", 2), ("a", 1)])
let out = (
  Array.sort(evs) |> show,
  Array.sort([#{3, 1}, #{2}, #{1}, Set.empty]) |> show,
  compare(m, Map.set("a", 0, m)),
  show(m),
  show([Some(#{(1, true)}), None]),
  show(@{1, 2}),
  show(Set.delete(1, #{1, 2, 3}))
)`,
  ),
  inline(
    "Task combinators run through JSPI (ADR 0215)",
    `type ApiError = | NotFound(number) | Offline(string)
let lookup = (id: number) =>
  id == 7 ? Task.fail(NotFound(id)) : Task.delay(5, { id, name: "u\${show(id)}" })
let names = ids => Task.traverse(id => lookup(id) |> Task.map(u => u.name), ids)
let chained = let! a = lookup(1) in let! b = Task.delay(1, a.id + 1) in Task.of(b * 10)
extern signalAfter : number -> AbortSignal = global "AbortSignal" "timeout"
let everyone = Task.run(names([1, 2, 3]))
let partial = Task.run(names([1, 7]))
let matched = Task.run(lookup(7) |> Task.match(u => u.name, e => "err"))
let recovered = Task.run(lookup(7) |> Task.recover(e => Task.of({ id: 0, name: "none" })))
let fastest = Task.run(Task.race([Task.delay(50, "slow"), Task.delay(1, "quick")]))
let lifted = Task.run(Task.fromResult(Err("bad")) |> Task.mapErr(e => "\${e}!"))
let empty = Task.run(Task.all([]) |> Task.map(xs => Array.length(xs)))
let bound = Task.run(chained)
let signalled = Task.runWith(signalAfter(1000), lookup(2) |> Task.map(u => u.name))`,
    [
      "everyone",
      "partial",
      "matched",
      "recovered",
      "fastest",
      "lifted",
      "empty",
      "bound",
      "signalled",
    ],
  ),
];

const cases: readonly Case[] = [...conformanceCases, ...exampleCases, ...examplesSpecCases];

// --- allowlist: cases that end in a capability diagnostic --------------------
// Each value is a substring of one of the case's wasm diagnostics.

const capability: Record<string, string> = Object.fromEntries(
  // gap: a collection whose parts have a narrower type than the collection
  ["map values", "map keys"].map((label) => [
    `examples.spec/a literal takes the wider type of a later part: ${label} (ADR 0331)`,
    "of a type that only fits the expected one",
  ]),
);

// --- the harness ------------------------------------------------------------

const oracleExports = (names: readonly string[]): string =>
  names.map((n) => `export let __oracle_${n} = () => ${n}`).join("\n");

const sameValue = (wasm: unknown, js: unknown): boolean =>
  typeof js === "boolean" && typeof wasm === "number"
    ? wasm === Number(js)
    : Bun.deepEquals(wasm, js, true);

/**
 * What the golden snapshot pins of an emitted module: its size, its imports and
 * a hash of its bytes. A codegen change shows here as a size change per case.
 */
const golden = (bytes: Uint8Array<ArrayBuffer>): string => {
  const imports = WebAssembly.Module.imports(wasmModule(bytes))
    .filter((i) => i.kind === "function")
    .map((i) => `${i.module}.${i.name}`);
  const hash = new Bun.CryptoHasher("sha256").update(bytes).digest("hex").slice(0, 12);
  return `${bytes.length} bytes, ${hash}, imports: ${imports.join(" ") || "none"}`;
};

type Observed = Record<string, unknown>;

/** Each value, with a promise (a `Task.run`) replaced by what it settles to. */
const settle = async (values: Observed): Promise<Observed> =>
  Object.fromEntries(await Promise.all(Object.entries(values).map(async ([k, v]) => [k, await v])));

/**
 * Instantiate `bytes`, call each oracle export, and compare with `js()`. A
 * graph's own extern modules (`./runtime.mjs`) load from `dir`, and a
 * `new "pkg" "C"` extern's package resolves from `dir` (ADR 0216).
 */
const compare = async (
  bytes: Uint8Array<ArrayBuffer>,
  names: readonly string[],
  js: () => Observed,
  dir?: string,
): Promise<Outcome> => {
  let wasm: Observed;
  try {
    const mod = wasmModule(bytes);
    const hosts: WebAssembly.Imports = {};
    for (const imp of WebAssembly.Module.imports(mod)) {
      // The words before a host are in the module name (ADR 0293).
      const from = imp.module.replace(/^mochi:(?:(?:try|nullable|curried) ?)+:/, "");
      if (dir !== undefined && from.startsWith("."))
        hosts[from] ??= (await import(join(dir, from))) as WebAssembly.ModuleImports;
      else if (dir !== undefined && from.startsWith("mochi:new:") && imp.name !== "")
        hosts[from] ??= newImports(await import(Bun.resolveSync(from.slice(10), dir)));
    }
    const exports = new WebAssembly.Instance(mod, wasmImports(mod, hosts)).exports as Record<
      string,
      () => unknown
    >;
    wasm = await settle(Object.fromEntries(names.map((n) => [n, exports[`__oracle_${n}`]?.()])));
  } catch (e) {
    return { class: "mismatch", detail: `wasm crashed: ${String(e)}` };
  }
  const expected = await settle(js());
  const differs = names.filter((n) => !sameValue(wasm[n], expected[n]));
  return differs.length === 0
    ? { class: "agree", golden: golden(bytes) }
    : {
        class: "mismatch",
        detail: differs
          .map((n) => `${n}: wasm ${show(wasm[n])}, js ${show(expected[n])}`)
          .join("; "),
      };
};

const show = (v: unknown): string =>
  JSON.stringify(v, (_, x) => (x === undefined ? "<undefined>" : x)) ?? String(v);

type Diagnostic = { message: string };
const failed = (errors: readonly Diagnostic[]): Outcome => {
  const messages = errors.map((d) => d.message);
  return messages.every((m) => m.includes("wasm: unsupported"))
    ? { class: "capability", messages }
    : { class: "mismatch", detail: `wasm compile failed: ${messages.join("; ")}` };
};

const runSource = (c: SourceCase): Promise<Outcome> | Outcome => {
  const built = compileWasmSyncWith(`${c.source}\n${oracleExports(c.names)}`, opts);
  if (built._tag === "Err") return failed(built.error);
  return compare(
    built.value,
    c.names,
    () => compileAndEval(c.source, `({ ${c.names.join(", ")} })`) as Observed,
  );
};

// Graph cases build in a copy under node_modules/.cache, so the emitted JS
// resolves the repo's packages. The entry's exports become plain lets: an
// exported value is a diagnostic (ADR 0178 item 5), and the oracle exports read
// the values instead.
const runGraph = async (c: GraphCase): Promise<Outcome> => {
  const cache = repoPath(import.meta.url, "node_modules/.cache");
  mkdirSync(cache, { recursive: true });
  const dir = mkdtempSync(join(cache, "wasm-oracle-"));
  try {
    cpSync(repoPath(import.meta.url, c.dir), dir, { recursive: true });
    for (const [pkg, source] of Object.entries(c.stubs ?? {})) {
      mkdirSync(join(dir, "node_modules", pkg), { recursive: true });
      writeFileSync(join(dir, "node_modules", pkg, "index.js"), source);
    }
    const entry = join(dir, c.entry);
    const plain = readFileSync(entry, "utf8").replace(/^export let /gm, "let ");
    writeFileSync(entry, `${plain}\n${oracleExports(c.names)}`);
    const built = buildWasmWith(entry, opts);
    if (built._tag === "Err") return failed(built.error);
    const js = buildModulesWith(entry, opts);
    if (js._tag === "Err") return { class: "mismatch", detail: "JS graph failed to build" };
    for (const out of js.value) {
      const file = out.path.replace(/\.mochi$/, ".js");
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, out.js);
    }
    const mod = (await import(entry.replace(/\.mochi$/, ".js"))) as Record<string, () => unknown>;
    const values = Object.fromEntries(c.names.map((n) => [n, mod[`__oracle_${n}`]?.()]));
    return await compare(built.value, c.names, () => values, dirname(entry));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const run = (c: Case): Outcome | Promise<Outcome> => ("source" in c ? runSource(c) : runGraph(c));

describe("wasm differential oracle (ADR 0192)", () => {
  test("every allowlist entry names a case", () => {
    const ids = new Set(cases.map((c) => c.id));
    expect(Object.keys(capability).filter((id) => !ids.has(id))).toEqual([]);
  });

  test("case ids are unique", () => {
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
  });

  // 30s: the 10,001-element literal case runs past 5s on loaded CI runners.
  test.each(cases.map((c) => [c.id, c] as const))(
    "%s",
    async (_, c) => {
      const outcome = await run(c);
      const pinned = capability[c.id];
      if (pinned === undefined) {
        expect(outcome).toMatchObject({ class: "agree" });
        if (outcome.class === "agree") expect(outcome.golden).toMatchSnapshot();
        return;
      }
      if (outcome.class !== "capability") {
        // A pinned case that now agrees must leave the allowlist.
        expect(outcome as Outcome).toEqual({ class: "capability", messages: [pinned] });
        return;
      }
      expect(
        outcome.messages.some((m) => m.includes(pinned)),
        `no diagnostic contains ${JSON.stringify(pinned)}: ${outcome.messages.join("; ")}`,
      ).toBe(true);
    },
    30_000,
  );
});
