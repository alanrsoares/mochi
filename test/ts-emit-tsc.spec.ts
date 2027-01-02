// Differential tier for the TypeScript backend (ADR 0026): emit `.ts` for a
// corpus of closed-world programs and assert it type-checks under `tsc --strict`.
// This is what makes "strict-clean" a guarantee rather than a claim — if codegen
// or the typed runtime (src/runtime.ts) regresses, tsc catches it here.
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { codegenTs, emitDts } from "@mochi-lang/compiler";
import { unwrapOk } from "@onrails/result";

// These tests start a process, which is slow on a busy machine.
setDefaultTimeout(30_000);

const DIR = new URL("./.tsgen/", import.meta.url).pathname;
// From test/.tsgen/<file>.ts back to src/runtime.
const RUNTIME_IMPORT = "../../packages/compiler/src/prelude/runtime";

// Each program is closed-world: it references only prelude builtins and its own
// bindings (no open-world globals that would emit as dangling TS names).
const PROGRAMS: Record<string, string> = {
  // ADR 0340: a union keeps its literal tags, and a List pattern tests the member.
  sharedMembers: `
export let tagged = (x: { t: "a", v: number } | { t: "b", v: string }) => switch x { | { t: "a", v } => v + 1 | { t: "b", v } => Str.length(v) }
export let nested = (x: { t: "a", v: Option<number> } | { t: "b", v: Option<string> }) => switch x { | { t: "a", v: Some(n) } => n + 1 | { t: "b", v: Some(s) } => Str.length(s) | _ => 0 }
export let wide = (x: { t: "a", v: Option<number> } | { t: string, v: Option<number> }) => switch x { | { t: "a", v: Some(n) } => n | _ => 0 }
export let shared = (x: Option<number> | Option<string>) => switch x { | Some(5) => "five" | Some(v) => "\${v}" | None => "" }
let sameTag = (x: { t: "a", v: number } | { t: "a", v: string }) => switch x { | { t, v } => t }
export let tag = sameTag({ t: "a", v: 1 })
let oneTag = (x: Option<{ t: "a" } | number>) => 1
let sameParts = (x: { t: "a", v: number } | { t: "b", v: number }) => switch x { | { t: "a", v } => v | { v } => 0 - v }
let item = { t: "b", v: 1 }
export let given = [oneTag(Some({ t: "a" })), sameParts(item)]
export let rest = (xs: [number] | [string]) => switch xs { | [_, ...r] => r |> map(v => "\${v}") | [] => [] }
export let listOr = (x: List<number> | [number] | number) => switch x { | @{h, ..._} => h | @{} => 0 | _ => 9 }
export let total = (xs: List<number>) => switch xs { | @{} => 0 | @{a, b, ..._} => a + b | @{a, ..._} => a }
export let first = xs => switch xs { | @{} => None | @{a, ..._} => Some(a) }
`,
  // The tests of a List element narrow its first level only, so a nested pattern needs a cast.
  nestedListElements: `
export let deep = (xs: List<Option<Option<number>>>) => switch xs { | @{Some(Some(n)), ..._} => n | _ => 0 }
export let inUnion = (xs: List<Option<Option<number>>> | string) => switch xs { | @{Some(Some(n)), ..._} => n | _ => 0 }
export let named = (xs: List<Option<Option<number>>>) => switch xs { | @{Some(Some(n)) as a, Some(Some(m))} => (a, n + m) | _ => (None, 0) }
export let fields = (xs: List<{ v: Option<number> }>) => switch xs { | @{{ v: Some(n) }, ..._} => n | _ => 0 }
export let pairs = (xs: List<(Option<number>, string)>) => switch xs { | @{(Some(n), s), ..._} => n + Str.length(s) | _ => 0 }
export let aliasAgain = (xs: List<Option<Option<number>>>) => switch xs { | @{Some(Some(1)) as a, ..._} => switch a { | Some(None) => 0 | _ => 1 } | _ => 2 }
export let aliasEqual = (xs: List<Option<Option<number>>>) => switch xs { | @{Some(Some(_)) as a, ..._} => a == Some(None) ? 0 : 1 | _ => 2 }
export let aliasRecord = (xs: List<{ v: Option<number> }>) => switch xs { | @{{ v: Some(_) } as a, ..._} => switch a { | { v: None } => 0 | _ => 1 } | _ => 2 }
export let aliasTuple = (xs: List<(Option<number>, number)>) => switch xs { | @{(Some(_), _) as a, ..._} => switch a { | (None, n) => n | _ => 1 } | _ => 2 }
export let generic = xs => switch xs { | @{Some(Some(x)), ..._} => Some(x) | _ => None }
`,
  // A tag keeps its escapes, and two aliases that differ only in nested tags keep their names.
  literalTags: `
export let escaped = (x: { t: "a\\"b", v: number } | { t: "c\\\\", v: string }) => switch x { | { t: "a\\"b", v } => v | { t: "c\\\\", v } => Str.length(v) }
export type A = { u: { t: "a", v: number } | { t: "b", v: string } }
export type B = { u: { t: "c", v: number } | { t: "d", v: string } }
export let ofA = (x: A) => switch x.u { | { t: "a", v } => v | { t: "b", v } => Str.length(v) }
export let ofB = (x: B) => switch x.u { | { t: "c", v } => v | { t: "d", v } => Str.length(v) }
`,
  // The declaration of A prints its tag as string, so a switch casts to the type with the tags.
  aliasTags: `
export type A = { t: "a", v: number }
export type C = { t: "c", v: number }
export type B = { t: "b", v: string }
export type Box = { u: A | B }
let mk : number -> A = v => { t: "a", v }
export let f = (x: A | B) => switch x { | { t: "a", v } => v | { t: "b", v } => Str.length(v) }
export let g = (x: C | B) => 1 + (switch x { | { t: "c", v } => v | { t: "b", v } => Str.length(v) })
export let inOption = (x: Option<A | B>) => switch x { | Some({ t: "a", v }) => v | Some({ t: "b", v }) => Str.length(v) | None => 0 }
export let inRecord = (x: Box) => switch x { | { u: { t: "a", v } } => v | { u: { t: "b", v } } => Str.length(v) }
export let inArray = (xs: [A | B]) => switch xs { | [{ t: "a", v }, ..._] => v | [{ t: "b", v }, ..._] => Str.length(v) | [] => 0 }
export let inList = (xs: List<A | B>) => switch xs { | @{{ t: "a", v }, ..._} => v | @{{ t: "b", v }, ..._} => Str.length(v) | _ => 0 }
export let whole = (x: A | B) => switch x { | { t: "a", v } as a when v > 0 => f(a) | other => f(other) }
export let twoLists = (xs: List<A> | List<B>) => switch xs { | @{h, ..._} => Some(h) | _ => None }
export let tagInLists = (xs: List<A> | List<B>) => switch xs { | @{{ t: "a", v }, ..._} => v | @{{ t: "b", v }, ..._} => Str.length(v) | _ => 0 }
let one = { t: "a", v: 1 }
export let out = (f(mk(1)), f(one), g({ t: "c", v: 2 }), inRecord({ u: mk(3) }))
`,
  // A local with the name of a top-level function is in another scope.
  sameNameLocal: `
let ap = (f, x) => f(x)
let id = x => x
let mk = (a: number) => let k = a in (b: number) => k + b
export let param = (ap: number) => ap + 1
export let steps = (ap: number -> number -> number) => ap(1)(2)
export let out = id(ap)(mk, 1)(2)
`,
  // A test of a bool must not narrow it: an arm can test the same bool again.
  boolTestedTwice: `
type R = { on: bool, x: number }
export let pair = (on: bool, x: number) => switch on { | false => 0 | true => switch (on, x) { | (false, _) => 1 | (true, n) => n } }
export let guarded = (b: bool, n: number) => switch b { | false => n | _ => n + (switch b { | false when n > 1 => 1 | _ => 2 }) }
export let field = (r: R) => switch r.on { | false => 0 | true => r.on == false ? 1 : r.on == true ? 2 : 3 }
export let literal = (x: "a" | "b") => switch x == "a" { | true => x == "b" ? 1 : 2 | false => 3 }
export let both = (b: bool, c: bool) => switch !b && c { | true => b == true ? 1 : 2 | false => 3 }
export let ternary = (b: bool) => b ? 1 : b == true ? 3 : 4
export let chain = (b: bool) => b && false == b
export let not = (b: bool) => b ? 1 : !b == false ? 3 : 4
`,
  // ADR 0331: a later part of a literal can have the wider type.
  widerLater: `
type O = { a?: number, b: number }
let full: O = { a: 3, b: 1 }
let less = { b: 2 }
let word: number | string = "s"
export let elements = [less, full, less]
export let spread = [...[less], ...[full]]
export let values = #{ "x": less, "y": full }
export let keys = #{ less: 1, full: 2 }
export let set = #{ less, full }
export let list = @{ less, full }
export let nested = [[less], [full]]
export let options = [Some(less), None, Some(full)]
export let tuples = [(1, less), (2, full)]
export let unions = [1, word, 2]
export let read = [less, full] |> Array.map(o => o.a)
`,
  // A generic type in TypeScript wants all the arguments at once.
  partialGeneric: `
type T<a, b> = | Two(a, b)
let pair = (a, b) => (a, b)
let tri = (a, b, c) => (a, b, c)
export let ps = Array.map(pair(1), ["x"])
export let ts = Array.map(Two(1), ["x"])
export let half = pair(1)
export let used = half("s")
export let steps = tri(1)("x")(true)
export let gen = (x) => Array.map(pair(x), ["x"])
export let last = [true] |> Array.map(tri(1, "a"))
export let rec = Array.map(pair({ a: 1 }), [Some(2)])
export let open = pair(1)
export let both = (open("s"), open(true))
let later = (a, b) => () => (a, b)
export let now = later(1)("x")()
let many = (a, b, c, d, e, f, g, h, i, j, k, l, m, n, o, p, q, r, s, t, u, v) => v
let most = many(1)
export let end = most(2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, "v")
`,
  // A name that hides a top-level `let` is not a use of it.
  hiddenLet: `
export let r = (1, 2)
export let q = Array.map(r => "\${r}!", ["a"])
export let t = #{ "k": [(1, 2)] }
export let v = Array.map(t => t + 1, [1])
export let p = (1, "a")
export let u = switch Some(3) { | Some(p) => p | None => 0 }
export let w = (1, "b")
export let x = loop (w = 0) { w > 3 ? w : recur(w + 1) }
`,
  // A value named `Set` or `Map` hides the global of JavaScript.
  ownSet: `
type C = | Set(number) | Map(string)
export let s = #{1, 2}
export let m = #{"a": 1}
export let c = [Set(3), Map("a")]
export let f = (Set: number, Map: string) => (#{Set, 2}, #{Map: 1})
`,
  // ADR 0325: the parts of a value can have different types, and `tsc` takes the type of the
  // first part for all of them.
  partsWithTypes: `
type O = { a?: number, b: number }
type Box<x> = | Box(x) | Two(x, x)
type Tri<x, y> = | Tri(y, x, y)
let short = { b: 3 }
let full = { a: 2, b: 3 }
export let two: Box<O> = Two({ b: 7 }, full)
export let deep: Box<Box<number | string>> = Two(Two(1, "a"), Two("b", 2))
export let tri: Tri<O, number | string> = Tri(1, short, "a")
export let map: Map<string, number | string> = #{ "a": 1, "b": "c" }
export let keys: Map<number | string, number> = #{ 1: 1, "b": 2 }
export let nested: Map<string, Map<string, O>> = #{ "a": #{ "x": short, "y": full } }
export let records: Map<O, number> = #{ short: 1, full: 2 }
export let set: Set<O> = #{ short, full }
export let more = Set.add({ b: 9 }, set)
let size = (m: Map<string, number | string>) => Map.size(m)
let Keep = (m: Map<string, number | string>, n: number) => m
export let kept = Keep(Map.empty, 0)
export let count = size(#{ "a": 1, "b": "c" })`,
  // `tsc` narrows a union to the type of its first value, and a `Set` or a `Map` of it
  // then has the narrow type.
  unionValues: `
let one: number | string = 1
let txt: number | string = "t"
let low: "a" | "b" = "a"
let high: "a" | "b" = "b"
export let set = Set.add(one, Set.fromArray([txt]))
export let map = #{ "a": one, "b": txt }
export let keys = #{ one: 1, txt: 2 }
export let entries = Map.fromEntries([(one, 1), (txt, 2)])
export let words = Set.add(low, Set.fromArray([high]))
export let local = (n: number) => let x: number | string = n in let y: number | string = "a" in Set.add(x, Set.fromArray([y]))
export let looped = (n: number) => loop (i = 0) {
  let x: number | string = 1 in let y: number | string = "a" in i == n ? Set.add(x, Set.fromArray([y])) : recur(i + 1)
}
export let fn : number | (number -> number) = x => x + 1
export let fn2 : number | (number -> number -> number) = (x, y) => x + y
export let text : (number -> number) | (string -> string) = (s: string) => s
export let joined = let x: number | string = "a" ++ "b" in Set.add(one, Set.fromArray([x]))`,
  // ADR 0323: a lambda can leave an optional field out, and `tsc` took its type for `a`.
  optionalResults: `
type O = { a?: number, b: number }
let start: O = { a: 1, b: 2 }
let twice = (h: a -> a, x: a) => h(h(x))
let both = (h: a -> b -> a, y: b, x: a) => h(h(x, y), y)
export let once = twice((o: O) => { b: o.b }, start).a
export let block = twice((o: O) => let k = o.b in { b: k }, start).a
export let curried = both((o: O) => (n: number) => { b: n }, 1, start).a
export let generic = (n: c) => both((o: O, z: c) => { b: 1 }, n, start).a
let force = (h: () -> O, x: a) => h()
export let forced = force(() => { b: 1 }, 0).a
let accept = (f: number | (string -> string), x: a) => x
export let accepted = accept((s: string) => s, 0)`,
  // ADR 0300: a local function is a plain arrow only if its `let` gets a type. `deep`,
  // `count` and `both` use a type variable and call themselves (TS7006, TS7023).
  localFunctions: `
export let deep = (x, n: number) => let go = (i, y) => i == 0 ? y : Array.length([go(i - 1, y)]) == 1 ? y : x in go(n, x)
export let count = (x, n: number) => let go = (i, y) => i == 0 ? 0 : 1 + go(i - 1, y) in go(n, x)
export let both = (x, n: number) => let ev = (i, y) => i == 0 ? [y] : Array.append(y, od(i - 1, y)) in let od = (i, y) => i == 0 ? [y] : Array.append(y, ev(i - 1, y)) in ev(n, x)
export let first = (x, n: number) => let pick = (a, b) => n > 0 ? a : b in pick(x, x)
export let sum = (n: number) => let go = (i, acc) => i == 0 ? acc : 1 + go(i - 1, acc) in n |> go(n)`,
  // ADR 0305: a host calls a callback with all its arguments.
  hostCallbacks: `
extern each : (string -> number -> ()) -> number = global "Number"
extern on : { id: number } -> (string -> number -> ()) -> () = send "on"
extern pick<A> : (A -> A -> number) -> [A] -> [A] = global "Array" "from"
let named = (s: string, n: number) => ()
export let a = () => { each((s, n) => ()); each(named); [each] |> map(f => f(named)) }
export let b = (bus: { id: number }) => bus->on((s, n) => ())
export let c = pick((x, y) => x - y, [2, 1])`,
  // ADR 0333: a pattern tests the member of a union, and `tsc` narrows with that test.
  unionMembers: `
type V = | C(number) | D
export let unit = (x: V | ()) => switch x { | C(n) => n | D => 0 | _ => 9 }
export let value = (x: V | number) => switch x { | C(1) => 1 | 0 => 2 | _ => 9 }
export let list = (x: V | [number]) => switch x { | C(n) => n | [a, b] => a + b | _ => 9 }
export let record = (x: V | { k: number }) => switch x { | C(n) => n | { k: 1 } => 3 | _ => 9 }
export let tuple = (x: string | (number, number)) => switch x { | (1, b) => b | _ => 9 }
export let nested = (x: Option<V | number>) => switch x { | Some(C(n)) => n | Some(0) => 7 | _ => 9 }
export let named = (x: Option<number | string>) => switch x { | Some(1 as a) => a + 1 | _ => 0 }
export let variant = (x: Option<V>) => switch x { | Some(C(n) as v) => (n, v) | _ => (0, D) }
export let alias = (x: Option<Option<number>>) => switch x { | Some(Some(_) as o) => (switch o { | Some(n) => n | None => 0 }) | _ => 5 }
export let same = (x: Option<[V]>) => switch x { | Some([D as h, ..._]) => h == C(1) ? 1 : 2 | _ => 3 }
export let looped = (xs: [V | ()]) => xs |> Array.reduce((acc, x) => switch x { | C(n) => acc + n | _ => acc }, 0)
export let field = (x: { v: V } | string) => switch x { | { v: C(n) } => n | _ => 9 }
export let fields = (x: { v: V, k: number } | { k: number }) => switch x { | { v: C(n), k } => n + k | _ => 9 }
export let pair = (x: Option<string | (string, number)>) => switch x { | Some(("p", b)) => b | _ => 9 }
export let items = (x: Option<[V | (number, number)]>) => switch x { | Some([(1, a), C(b)]) => a + b | _ => 9 }
export let rest = (x: [{ k: number }] | [{ k: string }]) => switch x { | [{ k: 1 }, ...r] => length(r) | _ => 9 }
@tag("kind")
type K = | A({ n: number }) | B
export let kind = (x: K | { n: number }) => switch x { | { n: 1 } => 5 | A({ n }) => n | _ => 9 }
export let options = (x: Option<number> | Option<string>) => switch x { | Some(_) => 1 | None => 0 }
export let results = (x: Result<number, string> | Result<string, number>) => switch x { | Ok(_) => 1 | Err(_) => 0 }
export let guarded = (x: (string, string) | string) => switch x { | (a, b) when a == "b" => b | _ => "other" }
export let guardedField = (x: { k: number } | string) => switch x { | { k } when k != 1 => k | _ => 9 }`,
  // The type of a parameter, a field, a payload or a local function is `(a, b) => c`, and
  // Mochi permits a call of it in steps.
  callsInSteps: `
type Op = { run: number -> string -> string }
type Step = | Step(number -> number -> number)
let id = (n: number, s: string) => s
export let param = (g: number -> string -> string) => g(1)("s")
export let half = (g: number -> string -> string) => ["x"] |> map(g(1))
export let generic = (g: a -> b -> a, x: a, y: b) => g(x)(y)
export let field = (r: { op: Op }) => (r.op.run(1)("s"), ["x"] |> map(r.op.run(1)))
export let payload = (s: Step) => switch s { | Step(f) => f(1)(2) }
export let item = [(a: number, b: number) => a + b] |> map(f => f(1)(1))
export let four = (g: number -> number -> number -> number -> number) => [g(1)(2)(3)(4), g(1, 2)(3, 4)]
export let local = (n: number) => let g = (a: number, b: number) => a + b + n in g(1)(2)
let one = (n: number) => let k = n in (a: number, b: number) => a + b + k
let two = (a: number, b: string) => let k = b in (c: bool) => (a, k, c)
export let overPartial = two(1)("x", true)
export let made = (one(1)(2)(3), [3] |> map(one(1)(2)))
let picked = Array.length([1]) > 1 ? id : id
export let value = picked(1)("s")
export let hides = (map: number -> number -> number) => map(1)(2)`,
  // ADR 0301: the type of a pattern, and a record pattern in a local `let`.
  patternTypes: `
type P = { x: number, y: number }
export let area = ({ x, y }: P) => x * y
export let swap = ((a, b): (number, string)) => (b, a)
export let local = (at: P) => let { x, y } = at in x + y
export let block = (at: P) => { let { x } : P = at; let (s, _) : (number, number) = (x, 1); s }
export let bound = (o: Option<P>) => let? { x }: P = o in Some(x)
export let extra = (o: Option<{ x: number }>) =>
  let? at: { x: number, q?: string } = o in Some(at.q)
export let task = (o: Task<{ x: number }, string>) =>
  let! at: { x: number, q?: string } = o in Task.of(at.q)
export let generic = (o: Option<{ x: a }>) =>
  let? at: { x: a, q?: string } = o in Some((at.x, at.q))
export let same = ({ v }: { v: a, w: b }, (y, _): (a, b)) => [v, y]
export let out : [string] = same({ v: "s", w: 1 }, ("t", 2))`,
  // ADR 0302: `P` has the same field names, but a written variable stays a variable.
  writtenVariables: `
type P = { p: number, n: number }
export let first = (at: { p: a, n: b }) => at.p
export let one : [string] = [first({ p: "s", n: 1 })]
export let apart = ({ p, n }: { p: a, n: b }) => (n, p)
export let two : (bool, string) = apart({ p: "s", n: true })
export let make = (x: a) => { p: x, n: x }
export let three = make("s").p ++ "t"
let whole : { p: a, n: b } -> b = at => at.n
export let four : [string] = [whole({ p: 1, n: "s" })]
export let local = (o: { x: a }) => let at: { x: a, q?: string } = o in (at.x, at.q)
export let loops = (o: { x: a }, n: number) => loop (i = 0) {
  let at: { x: a, q?: string } = o in i >= n ? (at.x, at.q) : recur(i + 1)
}
export let nested = (o: { x: a }) => [let at: { x: a, q?: string } = o in at.q]`,
  // A parameter that hides an outer one keeps its own arrow, and each `_` but the
  // last gets a name.
  hiddenParams: `
export let inner = a => a => a + 1
export let used : number = inner("x")(5)
export let pair = a => ((a, b)) => a + b
export let labels = a => (~b = a) => a => a + b
export let holes = (_, x, _) => x
export let picked : number = holes("s", 1, true)
export let chain = _ => k => _ => k
let go = (_, n, _) => n > 3 ? n : go(0, n + 1, "x")
export let out = go(0, 0, "")
let shown = (~size = 1, ~name?) => switch name { | Some(n) => n ++ show(size + 1) | None => "" }
export let text = shown(~name = "a")`,
  // The lambda in an argument gives a function, and only the call knows the type of `y`.
  functionResults: `
let made = [1] |> map(x => x > 0 ? y => x : y => 0)
export let numbers : [number] = made |> map(g => g("q"))
export let named = [1] |> map(x => { let k = x; y => k })
export let nested = [1] |> map(x => Array.map(y => (x, y)))
let app = (f: a -> b, x: a) => f(x)
export let whole : number = app(x => { let k = x; y => k }, 1)("s")`,
  // A local function without a type is `any`, and a cast for a call in steps would name
  // letters that `tsc` cannot resolve.
  localPartials: `
let given = (u: number) => { let f = (a, b, c) => (a, b, c); f(u) }
let later = (u: number) => { let f = (a, b) => (u, a, b); z => f(z) }
let each = (u: number) => { let f = (a, b, c, d) => (a, b, c, d); ["x"] |> map(f(u)) }
let typed = (u: number) => { let f = (a: number, b: string, c: bool) => (a, b, c); f(u) }
let again = (u: number) => { let f = (a, b, c, d) => (a, b, c, d); let h = f(u) in h(1) }
let hidden = (u: number) => {
  let f = (a, b, c) => (a, b, c);
  let g = (f: number -> string -> bool -> number) => f(u)("x", true);
  (f(u)("x", 1), g((a, b, c) => a))
}
let held = { f: (a, b, c) => (a, b, c) }
export let field = (u: number) => held.f(u)
export let picked = (u: number) => { let f = (a, b, c) => (a, b, c); let g = u > 0 ? f : f; g(u) }
export let param = (f: number -> a -> b -> a) => f(1)
export let out = (given(1)("x", true), later(1)("x", 2), each(1) |> map(g => g(1, 2)), typed(1)("x", true), again(1)(2, "x"), hidden(1))`,
  // A type variable of the result is a function in these calls, so they print as they are.
  declaredResults: `
let ap = (f, x) => f(x)
let id = x => x
let mk = (a: number) => { let k = a; (b: number) => k + b }
let last = (a, b, c) => c
let two = (h: number -> number -> r) => h(1, 2)
let indexed = u => Array.mapIndexed(last(u), [1])
let both = u => two(last(u))
let viaId = id(ap)(mk, 1)(2)
let either = (1 > 2 ? ap : ap)(mk, 1)(2)
let steps = id(last)(1)(2, 3)
let local = (n: number) => { let r = { id: id, ap: ap }; r.id(mk)(n)(2) + r.ap(mk, n)(2) }
let shadowed = xs => { let map = map; map(x => (x, x), xs) }
let field = xs => { let r = { filter: filter }; let filter = r.filter; filter(x => x == x, xs) }
export let out = (indexed(1), both("x"), viaId, either, steps, local(1), shadowed([1]), field([1]))`,
  // ADR 0269: every member of a string union is an arm, so there is no catch-all.
  stringUnionSwitch: `
type Size = "small" | "large"
type Shape = | Box(size: Size, count: number) | Dot
let pixels = (size: Size) => switch size { | "small" => 1 | "large" => 2 }
let area = (shape: Shape) => switch shape { | Box("small", n) => n | Box("large", n) => n * 4 | Dot => 1 }
let pair = (a: Size, b: Option<Size>) => switch (a, b) { | (_, None) => 0 | ("small", Some("small")) => 1 | (_, Some("large")) => 2 | ("large", Some("small")) => 3 }
let total : number = pixels("small") + area(Box("large", 2)) + pair("large", None)`,
  // ADR 0270: a lambda returns a record that has or omits an optional field.
  optionalFieldResult: `
type Item = { label: string, detail?: string }
let item : string -> number -> Item = (label, n) => { label, detail: show(n) }
let curried : string -> number -> Item = label => n => { label, detail: show(n) }
let bare : string -> Item = label => { label }
let each : Option<string> -> Item = o => switch o { | Some(d) => { label: "s", detail: d } | None => { label: "n", detail: "none" } }
let local = (k: number) => let f : string -> Item = label => { label, detail: show(k) } in Array.map(f, ["a", "b"]) |> Array.map((i: Item) => i.detail)
let part = item("p")
let out = (item("a", 1).detail, part(2).detail, curried("c", 3).detail, bare("b").detail, each(Some("d")).detail, local(4))`,
  // ADR 0272: a `let` statement in a block.
  blockLet: `
type Row = { b: number, text: string }
export let row = (n: number) => { let a = n + 1; let (b, c) = (a * 2, "c"); ignore(b); let r : Row = { b, text: c }; r }
export let sum = (x: Option<number>, y: number) => { let? a = x; ignore(a); let b = a + y; let xs : [number] = []; Some([...xs, b]) }`,
  unionEqualsCtor: `
type Light = | Off | On(level: number)
export let isNone = (x: Option<number> | ()) => x == None
export let isOff = (x: Light | string) => x == Off
export let isLit = (x: Light | ()) => Off != x`,
  // A lambda whose result is a function: `tsc` does not see the type that the call expects.
  literalInResult: `
type Move = { kind: "up" | "down" }
let ap = (f, x) => f(x)
let use = (xs: [number -> Move]) => length(xs)
export let block : [number -> Move] = [1] |> map(a => { let k = a; b => { kind: "up" } })
export let once : number -> Move = ap(a => { let k = a; b => { kind: "up" } }, 1)
export let used = [1] |> map(a => { let k = a; b => { kind: "up" } }) |> use
export let either : [number -> Move] = [1] |> map(a => a > 1 ? (b => { kind: "up" }) : (b => { kind: "down" }))
export let inArray : [number -> ["up" | "down"]] = [1] |> map(a => { let k = a; b => ["up"] })`,
  effectLoop: `
extern note : number -> () = global "console" "log"
let times = (count, draw) => loop (i = 0) { i == count ? () : do { draw(i); recur(i + 1) } }
export let all = (n: number) => { times(n, note); loop (i = 0) { i < n ? do { note(i); recur(i + 1) } : () }; n }
loop (i = 0) { i < 2 ? do { note(i); recur(i + 1) } : () }`,
  recordType: `
type Size = { w: number, h?: number }
type Shape = Circle({ r: number }) | Dot
export let across : { x: number, y?: string } -> number = p => p.x
export let grow = (p: { ...Size, by: { n: number } }) => { ...p, w: p.w + p.by.n }
export let all = (xs: [{ x: number, y?: string }]) => xs |> map(across)
export let swap : { a: a, b: b } -> { a: b, b: a } = p => { a: p.b, b: p.a }
export let area = (s: Shape) => switch s { | Circle({ r }) => r | Dot => across({ x: 0 }) }`,
  // An aliased element before a rest reads the array twice (`$arr` defaults).
  restAlias: `
export let f = (xs: [number]) => switch xs { | [n as t, ...tail] => n + t + Array.length(tail) | _ => 0 }
export let h = (p: Option<[number]>) => switch p { | Some([n as t, ...tail] as all) => n + t + Array.length(tail) + Array.length(all) | _ => 0 }`,
  // ADR 0276: the position is a number, whole call or partial.
  arrayPosition: `
type Row = { name: string }
export let place = Array.findIndex(x => x > 1, [1, 2])
export let hasBig = Array.some(x => x > 1)
export let allBig = [1, 2] |> Array.every(x => x > 1)
export let shifted = Array.mapIndexed(add)
export let ranked = (rows: [Row]) => rows |> Array.mapIndexed((row, i) => { name: row.name, rank: i + 1 })
export let pairs = Array.mapIndexed(x => i => (i, x), ["a"])`,
  // ADR 0279: whole calls, partial calls, and a match with its groups.
  regex: `
let word = Regex.make("([a-z])([0-9])?", "i")
export let isWord = Regex.test(word)
export let first = (s: string) => Regex.find(word, s) |> Option.map(m => m.index)
export let digits = (s: string) => Regex.findAll(word, s) |> Array.flatMap(m => switch m.groups { | [_, Some(d)] => [d] | _ => [] })
export let loud = Regex.replaceWith(word, m => Str.toUpper(m.text))
export let gone = (s: string) => s |> Regex.replace(word, "")
export let safe = (p: string) => Regex.parse(p, "") |> Result.mapErr(e => e.message)
export let same : Regex -> bool = r => r == word`,
  // ADR 0260: a scan reads the raw element, whose type is not the `Option`'s.
  arrayScan: `
type Size = { w: number, h: number }
type Shape = Circle(number) | Box(Size)
let boxes = (xs: [Size]) => loop (i = 0, sum = 0) {
  switch Array.get(i, xs) { | None => sum | Some({ w, h }) => recur(i + 1, sum + w * h) }
}
let inStep = (xs: [Size], ys: [Shape]) => loop (i = 0, sum = 0) {
  switch Array.get(i, ys) { | None => sum | Some(Box({ w, h })) => switch Array.get(i, xs) { | Some({ w, h }) => recur(i + 1, sum + w) | None => sum } | Some(Circle(r)) => recur(i + 1, sum + r) }
}

let nested = (shapes: [Shape]) => loop (i = 0, sum = 0) {
  switch Array.get(i, shapes) {
    | None => sum
    | Some(Circle(r)) when r > 10 => recur(i + 1, sum + 100)
    | Some(Circle(r)) => recur(i + 1, sum + r)
    | Some(Box({ w, h })) => recur(i + 1, sum + w * h)
  }
}
let opts = (xs: [Option<number>]) => loop (i = 0, sum = 0) {
  switch Array.get(i, xs) {
    | Some(Some(n)) => recur(i + 1, sum + n)
    | Some(None) => recur(i + 1, sum + 1)
    | None => sum
  }
}
let guarded = (xs: [number]) => loop (i = 0) {
  switch Array.get(i, xs) { | Some(x) when x > 3 => i | None => -1 | _ => recur(i + 1) }
}
let shared = (xs: [number]) => loop (i = 0) {
  switch Array.get(i, xs) { | Some(3) => recur(i + 1) | _ => i }
}
let shadow = (xs: [[number]]) => loop (i = 0) {
  switch Array.get(i, xs) { | Some(xs) => Array.length(xs) == 0 ? i : recur(i + 1) | None => 0 - i }
}
let own = (n: number) => loop (i = 0, acc = [1]) {
  i >= n ? acc : switch Array.get(i, acc) { | Some(x) => recur(i + 1, Array.append(x + 1, acc)) | None => acc }
}`,
  // ADR 0262: a fold's own array takes items of a wider type than one item has.
  ownAppends: `
type Shape = Sq(number) | Dot
type Kind = "a" | "b"
type Row = { id: number, note?: string }
let shapes = (xs: [number]) => Array.reduce((acc, x) => [...acc, x > 1 ? Sq(x) : Dot], [], xs)
let kinds = (xs: [Kind], first: Kind) => Array.reduce((acc: [Kind], x) => x == "a" ? Array.append(x, acc) : acc, [first], xs)
let rows = (xs: [Row]) => Array.reduce((acc: [Row], x) => acc ++ [{ ...x, id: 1 }, x], [], xs)
let pairs = (xs: [(string, number)]) => Array.reduce((acc, (k, v)) => Array.append((v, k), acc), [], xs)
let options = (xs: [number]) => Array.reduce((acc, x) => acc ++ [None, Some(x)], [], xs)
export let keep = (f: a -> bool, xs: [a]) => Array.reduce((acc, x) => f(x) ? Array.append(x, acc) : acc, [], xs)
export let flat = (xss: [[a]]) => Array.reduce((acc, xs) => acc ++ xs, [], xss)
let go = (i: number, acc) => i > 3 ? acc : go(i + 1, Array.append(i > 1 ? Some(i) : None, acc))
export let some = go(0, [])
let each = (f: a -> b, xs: [a], i: number, acc: [b]) => switch Array.get(i, xs) { | Some(x) => each(f, xs, i + 1, Array.append(f(x), acc)) | None => acc }
export let mapped = (f: a -> b, xs: [a]) => each(f, xs, 0, [])`,
  // ADR 0264: a fold owns the arrays in its record or tuple.
  ownFields: `
type Shape = Sq(number) | Dot
type Acc = { shapes: [Shape], names: [string] }
let gather = (xs: [number]) => Array.reduce((acc: Acc, x) => x > 1 ? { ...acc, shapes: acc.shapes ++ [Sq(x)] } : { shapes: acc.shapes ++ [Dot, Sq(x)], names: Array.append(show(x), acc.names) }, { shapes: [], names: [] }, xs)
let count = (xs: [number]) => Array.reduce((acc, x) => let (seen, n) = acc in ([...seen, Some(x)], n + 1), ([], 0), xs)
let nested = (xs: [string]) => Array.reduce(((s, errs), x) => x == "" ? (s, errs ++ [x]) : ({ ...s, out: s.out ++ [x] }, errs), ({ out: [], id: 1 }, []), xs)
export let halves = (f: a -> bool, xs: [a]) => Array.reduce(((yes, no), x) => f(x) ? (yes ++ [x], no) : (yes, no ++ [x]), ([], []), xs)`,
  // ADR 0265: a loop pushes in a branch of an argument.
  ownBranches: `
type Shape = Sq(number) | Dot
type Row = { id: number, note?: string }
let shapes = (n: number) => loop (i = 0, acc = []) { i > n ? acc : recur(i + 1, i > 1 ? acc ++ [Sq(i)] : i == 1 ? acc ++ [Dot, Sq(i)] : acc) }
let options = (n: number) => loop (i = 0, acc = []) { i > n ? acc : recur(i + 1, i == 1 ? [None] : acc ++ [Some(i)]) }
let rows = (xs: [Row]) => loop (i = 0, acc = []) { switch Array.get(i, xs) { | Some(x) => recur(i + 1, x.id > 1 ? Array.append({ ...x, id: 1 }, acc) : acc) | None => acc } }
let single = loop (acc = [1]) { Array.length(acc) > 5 ? acc : recur(Array.contains(2, acc) ? acc ++ [3] : acc ++ [2]) }
let joinFrom = (sep, parts, i, acc) => switch Array.get(i, parts) { | None => acc | Some(p) => joinFrom(sep, parts, i + 1, i == 0 ? Array.append(p, acc) : Array.append(p, Array.append(sep, acc))) }
export let join = (sep: a, parts: [a]) => joinFrom(sep, parts, 0, [])
let pick = (f: a -> Option<b>, xs: [a], i: number, acc: [b]) => i >= Array.length(xs) ? acc : pick(f, xs, i + 1, switch Array.get(i, xs) |> Option.flatMap(f) { | Some(y) => Array.append(y, acc) | None => acc })
export let picked = (f: a -> Option<b>, xs: [a]) => pick(f, xs, 0, [])`,
  // ADR 0286: a loop and a self tail call write to their own Map or Set.
  ownColls: `
type Kind = "a" | "b"
type Shape = Sq(number) | Dot
let kinds = (xs: [Kind]) => loop (i = 0, seen = Set.empty) { switch Array.get(i, xs) { | Some(x) => recur(i + 1, Set.add(x, seen)) | None => seen } }
let shapes = (xs: [string]) => loop (i = 0, m = Map.empty) { switch Array.get(i, xs) { | Some(x) => recur(i + 1, i > 1 ? Map.set(x, Sq(i), m) : i == 1 ? Map.set(x, Dot, m) : m) | None => (m, Map.size(m), () => m) } }
let resets = (n: number) => loop (i = 0, seen = #{ "a": 1 }) { i > n ? { seen, n } : recur(i + 1, i == 2 ? Map.empty : Map.set(show(i), i, seen)) }
let single = loop (seen = Set.fromArray([1])) { Set.size(seen) > 5 ? seen : recur(Set.add(Set.size(seen) + 1, seen)) }
let group = (f: a -> string, xs: [a], i: number, m: Map<string, [a]>) => switch Array.get(i, xs) { | Some(x) => group(f, xs, i + 1, Map.set(f(x), Array.append(x, Map.getOr([], f(x), m)), m)) | None => m }
export let groupBy = (f: a -> string, xs: [a]) => group(f, xs, 0, Map.empty)
let walk = (next: number -> [number], todo: [number], seen: Set<number>) => switch todo { | [] => Set.toArray(seen) | [n, ...rest] => Set.has(n, seen) ? walk(next, rest, seen) : walk(next, rest ++ next(n), Set.add(n, seen)) }
export let reach = (next: number -> [number], start: number) => walk(next, [start], Set.empty)`,
  // ADR 0287: a lambda goes to the helper, whose type accepts it. The native method
  // rejects `lastKind`, where the item has the type `string`.
  arrayCallbacks: `
type Kind = "a" | "b"
type Shape = Sq(number) | Dot
type Row = { id: number, note?: string }
let tables = #{ "x": #{ "k": 1 } }
export let found = (key: string) => Map.keys(tables) |> Array.reduce((acc, t) => Array.contains(key, Map.keys(tables)) ? Option.flatMap(Map.get(key), Map.get(t, tables)) : acc, None)
export let lastKind = (xs: [Kind]) => xs |> Array.reduce((acc: Kind, x) => x == "a" ? acc : x, "a")
export let any = (xs: [bool]) => xs |> Array.reduce((acc, x) => x || acc, false)
export let shape = (xs: [number]) => xs |> Array.reduce((acc, x) => x > 1 ? Sq(x) : acc, Dot)
export let row = (xs: [number], first: Row) => xs |> Array.reduce((acc: Row, x) => x > 1 ? { ...acc, id: x } : acc, first)
export let checked = (xs: [number]) => xs |> Array.reduce((acc, x) => x < 0 ? Err("low") : acc |> Result.map(n => n + x), Ok(0))
export let words = (xs: [number]) => xs |> Array.reduce((acc, x) => acc ++ show(x), "")
export let lengths = (xs: [string]) => xs |> Array.reduce((acc, x) => acc + Str.length(x), 0)
export let fold = (f: b -> a -> b, first: b, xs: [a]) => xs |> Array.reduce((acc, x) => f(acc, x), first)
export let last = (xs: [a]) => xs |> Array.reduce((acc, x) => Some(x), None)
export let every = (fs: [number -> number]) => fs |> Array.reduce((acc, f) => (n: number) => acc(f(n)), n => n)
export let nested = (xss: [[number]]) => xss |> Array.reduce((sum, xs) => Array.reduce((acc, x) => acc + x, sum, xs), 0)
export let merged = (ms: [Map<string, a>]) => ms |> Array.reduce((acc, m) => Array.reduce((into, k) => Map.has(k, into) ? into : acc, m, Map.keys(m)), Map.empty)
export let empties = [] |> Array.reduce((acc, x: number) => acc + x, 0)
export let ranked = (rows: [Row]) => rows |> Array.mapIndexed(({ id }, i) => { id, note: show(i) })
export let kinds = (xs: [a]) => xs |> Array.mapIndexed((x, i) => i > 0 ? Some((i, x)) : None)
export let adders = (xs: [number]) => xs |> Array.mapIndexed((x, i) => (n: number) => n + x + i)
export let shapes = (xs: [number]) => xs |> Array.mapIndexed((x, i) => x > i ? Sq(x) : Dot)`,
  // ADR 0261: a guarded arm falls through, and a step narrows the element.
  guardedScan: `
type Size = { w: number, h: number }
type Shape = Circle(number) | Box(Size)
type Node =
  | Wrap(Shape)
  | Leaf(string)

let deep = (xs: [Node]) =>
  loop (i = 0, sum = 0) {
    switch Array.get(i, xs) {
      | None => sum
      | Some(Wrap(Circle(r))) when r > 5 => recur(i + 1, sum + 1)
      | Some(Wrap(Circle(r))) => recur(i + 1, sum + r)
      | Some(Wrap(Box({ w, h }))) => recur(i + 1, sum + w * h)
      | Some(Leaf(_)) => recur(i + 1, sum)
    }
  }

let skip = (pred: string -> bool, s: string, i: number) => switch Str.get(i, s) {
  | Some(c) when pred(c) => skip(pred, s, i + 1)
  | _ => i
}

let skipCodes = (pred: number -> bool, s: string, i: number) => switch Str.codeAt(i, s) {
  | Some(c) when pred(c) => skipCodes(pred, s, i + 1)
  | _ => i
}

let skipItems = (pred: a -> bool, xs: [a], i: number) => switch Array.get(i, xs) {
  | Some(x) when pred(x) => skipItems(pred, xs, i + 1)
  | _ => i
}

let kinds = (xs: [number]) =>
  loop (i = 0, out = "") {
    switch Array.get(i, xs) {
      | Some(0) when i > 0 => recur(i + 1, out ++ "z")
      | Some(x) when x < 0 => recur(i + 1, out ++ "n")
      | Some(x) when x > 9 => recur(i + 1, out ++ "b")
      | Some(_) => recur(i + 1, out ++ "s")
      | None => out
    }
  }

let countdown = (n: number) =>
  loop (i = n, odd = 0) {
    switch i {
      | 0 => odd
      | k when k % 2 == 1 => recur(k - 1, odd + 1)
      | k => recur(k - 1, odd)
    }
  }`,
  // A nullary level stays in the annotation: `() => (x: number) => number`.
  nullaryThenLambda: `
export let mk = () => (x: number) => x + 1
export let r = mk()(3)
export let s = mk((), 3)`,
  // ADR 0171: a branch narrows a bool to \`true\` / \`false\`, so \`===\` fails (TS2367).
  narrowedBoolEq: `
export let f = (lhs: bool, rhs: bool) => lhs ? (rhs ? true : lhs == rhs) : false
export let g = (lhs: bool, rhs: bool) => lhs ? (rhs ? false : lhs != rhs) : true`,
  functionTailMatches: `
type Shape a = | Dot | Box(value: a) | Pair(a, a)
let $match = 3
let pick = (shape: Shape<a>, fallback: a) => let offset = $match in switch shape {
  | Dot => fallback
  | Box(fallback) => let fallback = fallback in fallback
  | Pair(a, _) => a
}
let remaining = (shape: Shape<number>) => switch shape { | Dot => 0 | rest => switch rest { | Box(n) => n | _ => 9 } }
let captured = (shape: Shape<a>) => switch shape { | Box(n) => () => Some(n) | _ => () => None }
let guarded = shape => switch shape { | Box(n) when n > 0 => n | Box(_) => 0 | _ => 1 }
let values = (pick(Box(2), 0), remaining(Pair(1, 2)), captured(Box("x"))())`,
  builtinMatchDispatch: `
let result = (r: Result<number, string>) => switch r { | Err(e) => e | Ok(n) => show(n) }
let option = (o: Option<number>) => switch o { | None => 0 | Some(n) => n }
let generic = (r: Result<a, e>) => switch r { | Ok(n) => Some(n) | Err(_) => None }
let genericOption = (o: Option<a>) => switch o { | Some(n) => Some(n) | None => None }
let steps = (values: [Result<number, string>]) => loop (remaining = values) { switch remaining {
  | [] => Ok(0)
  | [r, ...rest] => switch r { | Err(e) => Err(e) | Ok(n) => let used = n + 1 in recur(rest) }
} }
let chosen = (result(Ok(2)), option(Some(3)), generic(Ok(4)), genericOption(Some(5)))`,
  customDiscriminant: `
@tag("type")
type Ev = | @as("click") Click(x: number, y: number) | @as("key") Key(k: string) | Idle
let describe = (e: Ev) => switch e { | Click(x, y) => x + y | Key(k) => Str.length(k) | Idle => 0 }
let nested = (o: Option<Ev>) => switch o { | Some(Click(x, _)) => x | Some(Key(_)) => 1 | Some(Idle) => 2 | None => 3 }
let guarded = (e: Ev) => switch e { | Click(x, _) when x > 5 => 1 | Click(_, _) => 2 | _ => 3 }
let isIdle = (e: Ev) => e == Idle
let values = (describe(Click(1, 2)), nested(Some(Key("k"))), guarded(Idle), isIdle(Key("a")))`,
  structuralOrdering: `
type Entry = | Box(number) | Named(value: number)
type Row = { value?: number }
let rows = Array.sort([{value: 10}, {value: 2}])
let entries = Array.sort([Named(1), Box(10), Box(2)])
let order = (a: Row, b: Row) => compare(a, b)
let nested = compare({item: {value: 10}}, {item: {value: 2}})`,
  optionalMatchFusion: `
type Row a = { value?: a }
let $optional = 5
let $optional$ = 2
let getOr = (row: Row<a>, fallback: a) => switch row.value {
  | Some(v) => v
  | None => fallback
}
let reversed = (row: Row<number>) => switch row.value {
  | None => { value: $optional, next: () => $optional$ }
  | Some(v) => let old = v in { value: old + $optional, next: () => v }
}
let ignore = (row: Row<a>) => switch row.value { | Some(_) => true | None => false }
let nested = (outer: Row<Row<number>>) => switch outer.value {
  | Some(inner) => switch inner.value { | Some(n) => n | None => 1 }
  | None => 0
}
let get = (target: () -> Row<a>, fallback: a) => switch target().value { | Some(v) => v | None => fallback }
let guarded = (row: Row<number>) => switch row.value { | Some(v) when v > 0 => v | Some(_) => 0 | None => 0 }
let exposed = (row: Row<number>) => switch row.value { | Some(v) when v > 0 => Some(v) | rest => rest }
let payload = (row: Row<(number, string)>) => switch row.value { | Some((n, _)) => n | None => 0 }
let loopMatch = (row: Row<number>) => loop (i = 0) { switch row.value { | Some(n) => i >= n ? i : recur(i + 1) | None => i } }
let inner : Row<number> = { value: 2 }
let values = (getOr({}, 3), reversed({ value: 7 }), ignore({}), nested({ value: inner }), get(() => inner, 4), guarded({}), exposed({}), payload({ value: (2, "x") }))`,
  // ADR 0285: each arm is an `if`, and a name may hide the matched value.
  tailMatch: `
type E = Num(number) | Neg(E) | Add(E, E)
type Row = { value?: number }
let simp = (e: E) => switch e { | Add(Num(0), x) => simp(x) | Neg(Neg(x)) as all => (e == all ? simp(x) : 0) | Add(a, b) => simp(a) + simp(b) | Neg(a) => 0 - simp(a) | Num(n) => n }
let reuse = (x: Option<number>) => switch x { | Some(x) when x > 3 => x | Some(x) => let x = x + 1 in x | _ => let x = 7 in x }
let parts = (xs: [Option<number>]) => switch xs { | [Some(n) as first, ...rest] as all => (n, first, rest, all) | [...all] => (0, None, [], all) }
let either = (n: number, row: Row) => n > 0 ? switch row.value { | Some(v) => [v] | None => [] } : switch n { | 0 => [0] | m => [m, m] }
let bound = (o: Option<Option<number>>) => let? x = o in switch x { | Some(3) => Some(1) | y => y }
let leaves = (n: number, r: Result<number, string>) => loop (i = n) { i > 3 ? switch r { | Ok(x) when x > i => Ok(x) | Ok(_) => Err("low") | other => other } : recur(i + 1) }
let generic = (a, b) => switch (a, b) { | (Some(x), Some(y)) => Ok((x, y)) | (None, _) => Err("a") | _ => Err("b") }
let values = (simp(Add(Num(0), Num(2))), reuse(None), parts([Some(1)]), either(1, {}), bound(None), leaves(0, Ok(1)), generic(Some(1), Some("x")))`,
  // A test for a literal that TypeScript knows the value does not have.
  knownValue: `
type Mode = "dark" | "light"
let debug = false
let mode : Mode = "dark"
let level = (n: number) => switch debug { | true => n | _ => 0 }
let color = (n: number) => switch mode { | "dark" => n | "light" => 1 }
let after = (m: Mode) => m == "dark" ? 0 : switch m { | "dark" => 1 | "light" => 2 }
let fixed = (n: number) => switch 3 { | 1 => n | _ => 0 }
let picked = (n: number) => switch (n > 1 ? "a" : "b") { | "c" => n | _ => 0 }
let looped = (n: number) => loop (i = 0) { switch debug { | true => i | false => i > n ? i : recur(i + 1) } }
let values = (level(1), color(1), after("light"), fixed(1), picked(1), looped(1))`,
  tupleWildcards: `
let first = ((a, _, _)) => a
let middle = ((_, a, _)) => a
let last = ((_, _, a)) => a
let discard = ((_, _, _)) => 42
let values = (first((10, "ignored", true)), middle((false, 20, "ignored")), last(("ignored", false, 30)), discard((1, "two", false)))
let fromLet = let (_, _, a) = (false, "ignored", 30) in a`,
  // A ctor nested under an array slot, and under a tuple slot, of an enclosing
  // pattern (ADR 0031). The arm's type predicate has to refine all the way down
  // or the handler destructures an un-narrowed union — TS2339 on `_0`/`args`.
  nestedRefinement: `
type E =
  | Ref(string)
  | Call(E, [E])
let neqOperands = (fn: E, args: [E]) => switch (fn, args) {
  | (Ref("not"), [Call(Ref("eq"), [l, r])]) => Some((l, r))
  | _ => None
}
let firstCallee = (es: [E]) => switch es {
  | [Call(Ref(n), _), _] => n
  | _ => ""
}
let probe = neqOperands(Ref("not"), [Call(Ref("eq"), [Ref("a"), Ref("b")])])
let probe2 = firstCallee([Call(Ref("f"), []), Ref("x")])`,
  shapes: `
type Shape =
  | Circle(float)
  | Rect(float, float)
let area = shape => switch shape {
  | Circle(r) => mul(pi, mul(r, r))
  | Rect(w, h) => mul(w, h)
}
let hypot = (a, b) => sqrt(add(mul(a, a), mul(b, b)))
let total = area(Circle(2.0))`,
  generics: `
type Tree a =
  | Leaf
  | Node(a, Tree a, Tree a)
let leaf = Leaf
let one = Node(1, Leaf, Leaf)
let size = t => switch t {
  | Leaf => 0
  | Node(_v, l, r) => add(1, add(size(l), size(r)))
}`,
  options: `
type Color = | Red | Green | Blue
let toName = c => switch c {
  | Red => "red"
  | Green => "green"
  | Blue => "blue"
}
let firstUpper = s => Str.toUpper(Str.slice(0, 1, s))
let names = map(toName, [Red, Green, Blue])`,
  records: `
type Point = { x: number, y: number }
let origin = { x: 0.0, y: 0.0 }
let shift = (p, dx) => { ...p, x: add(p.x, dx) }
let dist = p => sqrt(add(mul(p.x, p.x), mul(p.y, p.y)))
let moved = shift(origin, 3.0)`,
  // Regression guard: CURRIED / piped prelude application. A flat runtime type
  // rejects \`map(f)(xs)\`; the overloaded (curry-aware) type + pipe flattening
  // (ADR 0026) make \`xs |> map(f)\` infer its element type. Covers top-level and
  // namespace (List/Option) builtins, eager + lazy collections, interpolation.
  pipelines: `
let doubled = [1, 2, 3] |> map(x => mul(x, 2))
let evens = [1, 2, 3, 4] |> filter(x => eq(0, 0))
let total = [1, 2, 3] |> map(x => add(x, 1)) |> reduce(add, 0)
let lazyDoubled = @{1, 2, 3} |> List.map(x => mul(x, 2))
let scores = #{"a": 1, "b": 2}
let bumped = Some(5) |> Option.map(x => add(x, 1))
let greet = name => "hello \${name}!"`,
  // Regression guard for ADR 0028: INNER lambda params over concrete types
  // (`n`, `acc`) would infer `any` under strict tsc; they must be annotated.
  // `compose` is generic — its value-position params must stay BARE (their
  // `<A,B,C>` letters aren't in scope in the value), typed contextually instead.
  higherOrder: `
let compose = (f, g, x) => f(g(x))
let pipeline = xs =>
  xs
  |> map(n => add(n, 1))
  |> filter(n => eq(n, n))
  |> reduce((acc, n) => add(acc, n), 0)`,
  // Regression guard for ADR 0031: NESTED patterns lower to guard-form arms
  // (`.with((_v) => …, handler)`). `@onrails/pattern` only narrows a handler for an
  // `x is U` guard, so without the emitted type predicate the handler destructure
  // (`Some(Circle(r))` → `{ value: { _0: r } }`) sees the full union → TS2339.
  // Covers a ctor inside a ctor, and a ctor at the head of an array pattern.
  nested: `
type Shape =
  | Circle(float)
  | Rect(float, float)
let describe = os => switch os {
  | Some(Circle(r)) => mul(r, r)
  | Some(Rect(w, h)) => mul(w, h)
  | _ => 0.0
}
let firstR = xs => switch xs {
  | [Circle(r), ..._rest] => r
  | _ => 0.0
}
let a = describe(Some(Circle(2.0)))
let b = firstR([Circle(1.0), Rect(2.0, 3.0)])`,
  // Regression guard for ADR 0035: an EMPTY collection seed (\`#{}\`) threaded
  // through a stateful fold. A \`let\`-generalized binder (\`s\`) and a top-level
  // one (\`seeded\`) both make the seed polymorphic, so the empty map otherwise
  // emits \`Map<unknown, unknown>\` and fails against the fold's \`Map<number,
  // number>\` state. The annotation (IIFE param + \`const\` type) pins them.
  emptyColl: `
let bump = st => { ...st, m: Map.set(st.n, st.n, st.m), n: add(st.n, 1) }
let seeded = { m: #{}, n: 0 }
let run = () =>
  let s = { m: #{}, n: 0 } in
  bump(bump(s)).m
let run2 = () => bump(seeded).m`,
  // Regression guard for ADR 0036: a tuple literal has no contextual tuple type
  // in a return, a \`Some(…)\` payload, or a call argument, so a bare \`[a, b]\`
  // widens to \`(A | B)[]\` and fails the binding's declared tuple type. Emitting
  // \`_tuple(a, b)\` (an identity whose rest param infers as a tuple) keeps it
  // \`[A, B]\`. Covers concrete + generic tuples, and a tuple built in a match arm.
  tuples: `
let pair = () => (1, "a")
let firstRest = xs => switch xs {
  | [x, ..._rest] => Some((x, _rest))
  | _ => None
}
let p = pair()
let r = firstRest([1, 2, 3])`,
  // Regression guard for ADR 0037: a CONCRETE curried function partially applied.
  // \`_curry\` makes \`inRange(48, 57)\` / \`clamp(0, 10)\` legal at runtime, but a flat
  // \`(a, b, c) => R\` binding type rejects the sub-arity call (TS2554). The
  // partial-application overload set accepts it — used as a \`map\` callback and
  // then fully applied. Generic functions stay flat (overloads break inference).
  partialApp: `
let inRange = (lo, hi, n) => and(gte(n, lo), lte(n, hi))
let bumped = map(inRange(48, 57), [50, 99])
let clamp = (lo, hi, n) => add(lo, add(hi, n))
let atMost = clamp(0, 10)
let one = atMost(5)`,
  // Regression guard for ADR 0038: an eager-array match with NO catch-all is
  // the \`[]\` + \`[h, ...t]\` length partition (check.ts proves it total). Its
  // guard arms test \`.length\` and don't narrow \`A[]\` structurally, so
  // \`@onrails/pattern\`'s \`.exhaustive()\` types as \`NonExhaustiveError<A[]>\` (TS2322).
  // The TS backend closes it with a throwing \`.otherwise\` instead. Covers a
  // concrete recursion and a generic (element-polymorphic) one.
  arrayMatch: `
let sumAll = xs => switch xs {
  | [] => 0
  | [h, ..._t] => add(h, sumAll(_t))
}
let count = xs => switch xs {
  | [] => 0
  | [_h, ..._t] => add(1, count(_t))
}
let s = sumAll([1, 2, 3])
let c = count([1, 2, 3])`,
  // Regression guard for ADR 0039: a match whose FIRST arm returns a record
  // field `doc: None` and a later arm returns `doc: Some(str)`. `@onrails/pattern` pins
  // the chain's return from the first arm, so a bare `None` (`Option<never>`)
  // there rejects the widening `Option<string>` arm (TS2322). The TS backend
  // annotates the nullary ctor in place (`None as Option<string>`) so the first
  // arm's field is already the wide type. Mirrors `packages/compiler/src/lexer/lexer.mochi` `mkTok`.
  noneAnnot: `
let mkTok = (tok, doc) => switch doc {
  | [] => { tok: tok, doc: None }
  | lines => { tok: tok, doc: Some(Str.join("\n", lines)) }
}
let a = mkTok(1, [])
let b = mkTok(2, ["x", "y"])`,
  // Regression guard for ADR 0040: two mutually-recursive functions thread a
  // state record; `conn` reaches a field (`acc`) through the sibling's return
  // via an intermediate `let`. `generalize` used to read env schemes WITHOUT
  // the current substitution, so the row var behind the monomorphic param `st`
  // looked free and was quantified — `conn` emitted `<A, B>` with decoupled
  // tails, and `s2.acc` on `{…} & B` rejected (TS2339). Zonking the env before
  // collecting its free vars keeps the local monomorphic (single `& A`), so the
  // accessed field is pinned. Mirrors `packages/compiler/src/infer/infer.mochi`'s Tarjan SCC state.
  monoRecurRow: `
let visit = (st, ws) => switch ws {
  | [] => st
  | [_w, ...rest] => gte(st.n, 3)
      ? visit({ ...st, low: add(st.low, 1) }, rest)
      : let st1 = conn(st) in visit({ ...st1, low: add(st1.low, 1) }, rest)
}
let conn = (st) =>
  let s1 = { ...st, low: st.n, idx: st.n } in
  let s2 = visit(s1, [1, 2]) in
  gte(s2.low, s2.idx) ? { ...s2, onS: s2.n, out: add(s2.n, s2.acc) } : s2
let go = conn({ n: 0, low: 0, idx: 0, onS: 0, out: 0, acc: 0 }).out`,
  // Regression guard for ADR 0042: a lambda NESTED in a generic binding's body
  // may name that binding's `<A, B, C>` letters. `firstPatterns` — an inner
  // `map`/`filter` callback (`a => a.pattern`) whose param is the enclosing
  // element type; tsc infers it `unknown` through the nested higher-order call
  // (`a` unusable). `lookupNested` — an empty `#{}` seed whose element type is an
  // enclosing letter; bare it emits `Map<unknown, unknown>` and rejects the
  // `Map<B, C>` slot. Both annotate with the in-scope letters. Mirrors
  // `packages/compiler/src/check/check.mochi`'s `checkSeqExhaustive` and `infer-expr.mochi`'s `inferNsField`.
  innerGenericScope: `
let firstPatterns = arms =>
  arms
  |> filter(a => Option.isNone(a.guard))
  |> map(a => a.pattern)
let lookupNested = (outer, inner, tbl) =>
  Map.get(inner, Map.getOr(#{}, outer, tbl))`,
  // ADR 0043: an applied ctor's phantom type param (`Ok`'s error, `Err`'s ok)
  // widens to `unknown` in an `@onrails/pattern` arm, clashing with a sibling arm. The
  // error type is pinned concretely (via `step`), so the recursion's Result is
  // fully concrete and each arm is cast to it — without the cast, tsc rejects
  // `Result<string, unknown>` against the recursive `Result<string, string>`.
  phantomCtorArm: `
let step = x => x ? Ok(1) : Err("bad")
let runAll = xs => switch xs {
  | [] => Ok("done")
  | [x, ...rest] => switch step(x) {
      | Err(e) => Err(e)
      | Ok(_) => runAll(rest)
    }
}`,
  // ADR 0056/0140: direct and flat-switch scalar recur, plus the step fallback.
  // The step protocol handles guarded and nested patterns while the while
  // dispatches on _tag). Loop param lets carry inferred annotations.
  loops: `
let rotate = n => loop (i = 0, a = 1, b = 2, c = 3) { i >= n ? (a, b, c) : recur(i + 1, b, c, a) }
let mixed = n => loop (i = 0, a = "left", b = "right", flag = true) { i >= n ? (a, flag) : recur(i + 1, b, a, !flag) }
let captured = loop (i = 0, read = () => 0) { i >= 2 ? read() : recur(i + 1, () => i) }
let identity = (value, n) => loop (i = 0, current = value) { i >= n ? current : recur(i + 1, current) }
let switchIdentity = (value, n) => loop (i = 0, current = value) { switch i >= n { | true => current | false => recur(i + 1, current) } }
let switchCapture = n => loop (i = 0, read = () => 0) { switch i >= n { | true => read() | false => recur(i + 1, () => i) } }
let guarded = n => loop (i = 0) { switch i { | x when x >= n => x | _ => recur(i + 1) } }
let shadowed = n => loop (i = 0) { switch Some(i) { | Some(i) => i >= n ? i : recur(i + 1) | None => i } }
let nested = n => loop (i = 0) { switch i >= n { | true => i | false => switch Some(i) { | Some(x) when x == 1 => recur(x + 1) | _ => recur(i + 1) } } }
let $loopMatch = 10
let switchCollision = n => loop (i = 0, a = "left", b = "right") { switch i >= n { | true => (a, b, $loopMatch) | false => recur(i + 1, b, a) } }
let $recur0 = 10
let collision = loop (i = 0, total = 0) { i >= 2 ? total : recur(i + 1, total + $recur0) }
let count = (n) => loop (i = 0) { i >= n ? i : recur(i + 1) }
let sum = (xs) =>
  loop (acc = 0, i = 0) {
    switch Array.get(i, xs) {
      | None => acc
      | Some(x) => recur(acc + x, i + 1)
    }
  }
let total = add(count(4), sum([1, 2, 3]))`,
};

beforeAll(() => {
  mkdirSync(DIR, { recursive: true });
  for (const [name, src] of Object.entries(PROGRAMS))
    writeFileSync(`${DIR}${name}.ts`, unwrapOk(codegenTs(src, { runtimeImport: RUNTIME_IMPORT })));
  writeFileSync(
    `${DIR}jsx.d.ts`,
    unwrapOk(
      emitDts(
        `
type Props = { label: string, disabled: bool, body: VNode }
let Button : Props -> VNode = props => <button>{props.body}{props.label}</button>
let Curried : Props -> string -> VNode = (props, suffix) => <div>{props.label ++ suffix}</div>
let child = <span />
let app = Button({ label: "Save", disabled: false, body: child })
let Tag = (~label: string, ~tone: string = "rose", ~size?: number) => <i title={tone}>{label}</i>
`,
        { runtimeImport: RUNTIME_IMPORT, dtsTypeNames: { VNode: 'import("preact").VNode' } },
      ),
    ),
  );
  // The declarations of exported externs. The file is a `.ts`, because `skipLibCheck`
  // skips the errors in a `.d.ts`.
  writeFileSync(
    `${DIR}externs.ts`,
    unwrapOk(
      emitDts(
        `
export extern type Canvas
export extern pi : number = global "Math" "PI"
export extern pow : number -> number -> number = global "Math" "pow"
export extern make : () -> Canvas = "./host" "make"
export extern find : Canvas -> string -> Option<Canvas> = nullable send "find"
export extern read : string -> Result<Option<string>, HostError> = try nullable global "read"
export extern load : Task<string -> number, HostError> = lazy "./host" "load"
export extern stop : Canvas -> () -> () = send "stop"
export extern label : Canvas -> number -> string = get "label"
export extern each<A, B> : (A -> B) -> [A] -> [B] = "./host" "each"
`,
        { runtimeImport: RUNTIME_IMPORT },
      ),
    ),
  );
  writeFileSync(
    `${DIR}externs-consumer.ts`,
    `
import { type Canvas, each, find, load, make, pi, pow, read, stop } from "./externs";
export const powers: number[] = [pow(pi, 2), pow(pi)(2)];
export const canvas: Canvas = make();
const found = find(canvas)("a");
export const next: Canvas = found._tag === "Some" ? found.value : canvas;
const text = read("k");
export const shown: string = text._tag === "Err" ? text.error.message : text.value._tag;
export const size = async (): Promise<number> => {
  const loaded = await load();
  return loaded._tag === "Ok" ? loaded.value("a") : 0;
};
stop(canvas)();
export const lengths: number[] = each((s: string) => s.length, ["a"]);
// @ts-expect-error The host takes numbers.
pow("a", 2);
// @ts-expect-error A Canvas is opaque.
find({}, "a");
`,
  );
  // The contract of an exported component accepts the props that its lambda takes.
  writeFileSync(
    `${DIR}inline-props.tsx`,
    `import { h, type VNode } from "preact";\n${unwrapOk(
      codegenTs(
        `
export let Card = (props: { label: string, tone?: "a" | "b", children?: VNode }) => {
  let big = switch props.tone { | None => false | Some("a") => false | Some("b") => true };
  <b>{props.label}{big ? "" : do { let n = 1; <i>{n}</i> }}</b>
}
export let Row = (~label: string, ~children: VNode) => <p>{label}{children}</p>
let ui = { Card }
export let app = <p><ui.Card label="x" /><ui.Card label="y" tone="b" /></p>
`,
        { runtimeImport: RUNTIME_IMPORT },
      ),
    )}`,
  );
  writeFileSync(
    `${DIR}jsx-consumer.ts`,
    `
import type { VNode } from "preact";
import { Button, Curried, Tag, app, child } from "./jsx";
const props = { label: "Save", disabled: false, body: child };
const nodes: VNode[] = [app, Button(props), Curried(props)("!"), Curried(props, "!")];
const tags: VNode[] = [Tag({ label: "a" }), Tag({ label: "a", tone: "b", size: 1 })];
// @ts-expect-error A label with no default is required.
Tag({ tone: "b" });
// @ts-expect-error JSX results must not accept an arbitrary scalar.
const badNode: typeof app = 42;
// @ts-expect-error The checked prop contract survives the host mapping.
Button({ ...props, disabled: "no" });
`,
  );
  writeFileSync(
    `${DIR}tsconfig.json`,
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        skipLibCheck: true,
        target: "es2020",
        module: "esnext",
        moduleResolution: "bundler",
        jsx: "react",
        jsxFactory: "h",
        paths: { preact: ["../../apps/docs/node_modules/preact"] },
      },
      include: ["*.ts", "*.tsx"],
    }),
  );
});

afterAll(() => rmSync(DIR, { recursive: true, force: true }));

test("emitted .ts type-checks under tsc --strict", () => {
  const proc = Bun.spawnSync(["bunx", "tsc", "-p", `${DIR}tsconfig.json`], { cwd: DIR });
  const out = `${proc.stdout.toString()}${proc.stderr.toString()}`.trim();
  expect(out).toBe("");
  expect(proc.exitCode).toBe(0);
});

test("a chain of generic locals compiles in linear time", () => {
  const chain = Array.from({ length: 60 }, (_, i) => `let x${i + 1} = u > 1 ? id(x${i}) : x${i};`);
  const code = `let id = x => x
export let t = (p: a, q: b, u: number, g: a -> b -> a) => { let x0 = g; ${chain.join(" ")} x60(p)(q) }`;
  expect(unwrapOk(codegenTs(code))).toContain("x60");
});
