/**
 * Stage 0 programs: number arithmetic, direct / tail / mutual recursion, closures,
 * partial application, parametric variants, a list fold, records (open and closed
 * rows, update spread) and strings (interpolation, `show`, `Str.*`).
 * Each case is evaluated on the JS backend and on wasm; results must be `Object.is`.
 */
import type { SpikeValue } from "./wasm.ts";

export type Case = { call: string; args: readonly SpikeValue[] } | { read: string };

export type Program = {
  name: string;
  src: string;
  cases: readonly Case[];
  /** A gap the spike knowingly has; the spec marks it `test.failing`. */
  knownGap?: string;
};

const calls = (fn: string, argss: readonly (readonly SpikeValue[])[]): Case[] =>
  argss.map((args) => ({ call: fn, args }));

export const PROGRAMS: readonly Program[] = [
  {
    name: "arith",
    src: `let poly = (x, y) => x * x - 3 * y / 2 + 1
let mix = x => abs(negate(x)) + floor(x / 3) + ceil(x / 3) + min(x, 2) + max(x, 2)
let roots = x => sqrt(x) + sign(x)
let rnd = x => round(x)
let power = (b, e) => pow(b, e)
let between = (lo, x, hi) => lo <= x && x <= hi
let differs = (a: number, b: number) => a != b
let k = poly(3, 4)
let flag = between(0, k, 10)`,
    cases: [
      ...calls("poly", [
        [3, 4],
        [-1.5, 0.25],
        [1e308, 1],
        [0, 0],
      ]),
      ...calls("mix", [[7], [-7.5], [0], [-0], [1e-9]]),
      ...calls("roots", [[16], [2], [-4], [0], [-0]]),
      ...calls("rnd", [
        [2.5],
        [-2.5],
        [-0.4],
        [0.49999999999999994],
        [1e300],
        [-0.5],
        [Number.NaN],
      ]),
      ...calls("power", [
        [2, 10],
        [2, 0.5],
        [-8, 1 / 3],
        [10, -2],
      ]),
      ...calls("between", [
        [0, 5, 10],
        [0, 11, 10],
        [0, Number.NaN, 10],
      ]),
      ...calls("differs", [
        [1, 1],
        [1, 2],
        [Number.NaN, Number.NaN],
        [0, -0],
      ]),
      { read: "k" },
      { read: "flag" },
    ],
  },
  {
    name: "integer-mod",
    src: `let m = (a, b) => a % b
let gcd = (a, b) => b == 0 ? a : gcd(b, a % b)
let lcm = (a, b) => a / gcd(a, b) * b`,
    cases: [
      ...calls("m", [
        [7, 3],
        [-7, 3],
        [7, -3],
        [-7, -3],
        [0, 5],
        [-6, 3],
        [5, 0],
        [1e15 + 7, 10],
      ]),
      ...calls("gcd", [
        [48, 18],
        [17, 5],
        [0, 9],
        [1071, 462],
        [-12, 18],
        [2 ** 40, 6 ** 10],
      ]),
      ...calls("lcm", [
        [4, 6],
        [21, 6],
        [7, 13],
      ]),
    ],
  },
  {
    name: "float-mod",
    src: "let m = (a, b) => a % b",
    cases: calls("m", [
      [5.5, 2],
      [5.5, 0.1],
      [1e17, 3],
      [-0.3, 0.1],
    ]),
    knownGap: "$__rem uses a - trunc(a/b)*b; JS `%` is an exact fmod",
  },
  {
    name: "factorial",
    src: `let fact = n => n <= 1 ? 1 : n * fact(n - 1)
let factAcc = (n, acc) => n == 0 ? acc : factAcc(n - 1, acc * n)
let factM = n => switch n { | 0 => 1 | k => k * factM(k - 1) }
let factLoop = n => loop (i = n, acc = 1) { i <= 1 ? acc : recur(i - 1, acc * i) }`,
    cases: [
      ...calls("fact", [[0], [1], [10], [20], [170], [171]]),
      ...calls("factAcc", [
        [0, 1],
        [10, 1],
        [25, 1],
        [171, 1],
      ]),
      ...calls("factM", [[0], [12], [170]]),
      ...calls("factLoop", [[0], [5], [22], [200]]),
    ],
  },
  {
    name: "fib",
    src: `let fib = n => n < 2 ? n : fib(n - 1) + fib(n - 2)
let fibIter = (n, a, b) => n == 0 ? a : fibIter(n - 1, b, a + b)
let fibLoop = n => loop (i = 0, a = 0, b = 1) { i == n ? a : recur(i + 1, b, a + b) }
let fibM = n => switch n { | 0 | 1 => n | k when k > 1 => fibM(k - 1) + fibM(k - 2) | _ => 0 }`,
    cases: [
      ...calls("fib", [[0], [1], [2], [10], [25]]),
      ...calls("fibIter", [
        [0, 0, 1],
        [50, 0, 1],
        [78, 0, 1],
        [1476, 0, 1],
        [1477, 0, 1],
      ]),
      ...calls("fibLoop", [[0], [1], [90], [1500]]),
      ...calls("fibM", [[0], [1], [20], [-3]]),
    ],
  },
  {
    name: "collatz",
    src: `let steps = n => loop (x = n, k = 0) {
  switch x {
    | 1 => k
    | y when y % 2 == 0 => recur(y / 2, k + 1)
    | y => recur(3 * y + 1, k + 1)
  }
}
let longest = limit => loop (i = 1, best = 1, bestSteps = 0) {
  i > limit ? best : let s = steps(i) in s > bestSteps ? recur(i + 1, i, s) : recur(i + 1, best, bestSteps)
}`,
    cases: [...calls("steps", [[1], [6], [27], [97]]), ...calls("longest", [[1000], [10000]])],
  },
  {
    name: "mutual",
    src: `let isEven = n => n == 0 ? true : isOdd(n - 1)
let isOdd = n => n == 0 ? false : isEven(n - 1)
let sumTo = (n, acc) => n == 0 ? acc : sumTo(n - 1, acc + n)
let ack = (m, n) => m == 0 ? n + 1 : n == 0 ? ack(m - 1, 1) : ack(m - 1, ack(m, n - 1))`,
    cases: [
      ...calls("isEven", [[0], [7], [1000], [5000]]),
      ...calls("isOdd", [[0], [7], [5001]]),
      ...calls("sumTo", [
        [0, 0],
        [100, 0],
        [5000, 0],
      ]),
      ...calls("ack", [
        [2, 3],
        [3, 3],
      ]),
    ],
  },
  {
    name: "closures",
    src: `let makeAdder = (x: number) => (y: number) => x + y
let twice = (f, x) => f(f(x))
let compose = (f, g) => x => f(g(x))
let affine = (k: number, b: number) => compose(x => x + b, x => x * k)
let viaTwice = (n: number) => twice(makeAdder(n), 10)
let viaCompose = (k: number, b: number, x: number) => affine(k, b)(x)
let captures = (n: number) => let step = 3 in let f = x => x + step + n in f(f(0))
let captureBool = (flag: bool, a: number) => let pick = x => flag ? x : negate(x) in pick(a) + pick(1)
let nested = (a: number) => let f = b => c => a + b * c in f(2)(3) + f(4, 5)
let deeper = (a: number) => let f = b => let g = c => a * 100 + b * 10 + c in g in f(2)(3)
let applyN = (f, n, x) => loop (i = n, acc = x) { i <= 0 ? acc : recur(i - 1, f(acc)) }
let powerOfTwo = (n: number) => applyN(x => x * 2, n, 1)
let letPoly = (b: bool) => let id = x => x in id(b) && id(3) > 2
let flip = (f, a, b) => f(b, a)
let minus = (a: number, b: number) => flip((x, y) => x - y, a, b)`,
    cases: [
      ...calls("viaTwice", [[1], [-2.5], [0]]),
      ...calls("viaCompose", [
        [2, 1, 5],
        [-1, 0, 3],
        [0.5, 0.25, -8],
      ]),
      ...calls("captures", [[0], [4]]),
      ...calls("captureBool", [
        [true, 5],
        [false, 5],
        [false, -0],
      ]),
      ...calls("nested", [[1], [-3]]),
      ...calls("deeper", [[1], [7]]),
      ...calls("powerOfTwo", [[0], [10], [1024]]),
      ...calls("letPoly", [[true], [false]]),
      ...calls("minus", [
        [10, 3],
        [3, 10],
      ]),
      ...calls("makeAdder", [[2, 3]]),
    ],
  },
  {
    name: "partial-application",
    src: `let add3 = (a, b, c) => a + b + c
let p1 = add3(1)
let p12 = add3(1, 2)
let viaGlobal = (x: number) => p1(2)(x) + p1(2, x) + p12(x)
let viaLocal = (x: number) => let q = add3(x) in let r = q(10) in r(100) + q(1, 1)
let twice = (f, x) => f(f(x))
let sections = (x: number) => twice((+ 1), x) + twice((* 3), x) + twice(sub(100), x)
let opAsValue = (x: number) => twice(max(x), 0) + twice(negate, x)
let over = (f, a, b) => f(a)(b)
let overApply = (x: number) => over(add3(x), 2, 3) + over(add, x, 1)
let k3 = (a, b, c) => a * 100 + b * 10 + c
let fromUnknown = (x: number) => let g = flipped => flipped(1)(2)(x) in g(k3) + g((a, b) => c => a + b + c)
let ctorPartial = (x: number) => switch Some(x) |> Some { | Some(Some(v)) => v | _ => 0 }
let wide = (a, b, c, d, e, f) => a + b * 2 + c * 3 + d * 4 + e * 5 + f * 6
let wideCurried = (x: number) => let w = wide(1, 2, 3) in w(4, 5, x)
let six = (a, b, c, d, e, f) => let s = a + b + c + d + e + f in g => s * g
let chunked = (x: number) => let h = six in h(1, 2, 3, 4, 5, 6, x)`,
    cases: [
      ...calls("viaGlobal", [[0], [5]]),
      ...calls("viaLocal", [[0], [-7]]),
      ...calls("sections", [[1], [-2]]),
      ...calls("opAsValue", [[3], [-3]]),
      ...calls("overApply", [[0], [10]]),
      ...calls("fromUnknown", [[3], [9]]),
      ...calls("ctorPartial", [[42]]),
      ...calls("wideCurried", [[8]]),
      ...calls("chunked", [[2]]),
    ],
  },
  {
    name: "curry-shapes",
    src: `let k3 = (a, b, c) => a * 100 + b * 10 + c
let s1 = (a: number, b: number, c: number) => k3(a)(b)(c)
let s2 = (a: number, b: number, c: number) => k3(a, b)(c)
let s3 = (a: number, b: number, c: number) => k3(a)(b, c)
let s4 = (a: number, b: number, c: number) => let f = k3 in f(a)(b, c) - f(a, b, c) + f(a, b)(c)
let s5 = (a: number, b: number, c: number) => let f = x => y => z => k3(x, y, z) in f(a, b, c) + f(a)(b)(c)`,
    cases: ["s1", "s2", "s3", "s4", "s5"].flatMap((f) =>
      calls(f, [
        [1, 2, 3],
        [-0, 0, -0],
        [0.1, 0.2, 0.3],
      ]),
    ),
  },
  {
    name: "variants",
    src: `type Shape = | Circle(r: number) | Rect(w: number, h: number) | Tri(number, number, number)
@tag("kind")
type Ev = | @as("click") Click(x: number, y: number) | Key(code: number) | Idle
let safeDiv = (a: number, b: number) => b == 0 ? None : Some(a / b)
let mapOpt = (f, o) => switch o { | Some(v) => Some(f(v)) | None => None }
let flatMapOpt = (f, o) => switch o { | Some(v) => f(v) | None => None }
let withDefault = (d, o) => switch o { | Some(v) => v | None => d }
let calc = (a: number, b: number, c: number) =>
  safeDiv(a, b) |> flatMapOpt(q => safeDiv(q, c)) |> mapOpt(x => x + 1) |> withDefault(-1)
let classify = (a: number, b: number) => switch safeDiv(a, b) { | Some(0) => 0 | Some(q) when q < 0 => -1 | Some(_) => 1 | None => 99 }
let nestedOpt = (n: number) => switch (n > 0 ? Some(n > 10 ? Some(n) : None) : None) {
  | Some(Some(x)) => x
  | Some(None) => 0
  | None => -1
}
let area = s => switch s {
  | Circle(r) => 3 * r * r
  | Rect(w, h) => w * h
  | Tri(a, b, c) => let p = (a + b + c) / 2 in sqrt(p * (p - a) * (p - b) * (p - c))
}
let shapeOf = (k: number, x: number) => k == 0 ? Circle(x) : k == 1 ? Rect(x, x + 1) : Tri(x, x, x)
let areaOf = (k: number, x: number) => area(shapeOf(k, x))
let divResult = (a: number, b: number) => b == 0 ? Err(a < 0) : Ok(a / b)
let resultCode = (a: number, b: number) => switch divResult(a, b) {
  | Ok(v) when v > 1 => 1
  | Ok(_) => 0
  | Err(true) => 2
  | Err(false) => 3
}
let ev = (n: number) => n == 0 ? Idle : n > 0 ? Click(n, n * 2) : Key(negate(n))
let evCode = (n: number) => switch ev(n) { | Click(_, _) | Key(_) => 1 | Idle => 0 }
type Pt = | P2(number, number) | P1(number)
let firstOr = (n: number) => switch (n > 0 ? P2(n, 0) : P1(negate(n))) { | P2(x, _) | P1(x) => x * 10 }
let someTen = Some(10)
let unwrapped = withDefault(0, someTen)
let pair = (a: number) => Some(Ok(a > 0))`,
    cases: [
      ...calls("safeDiv", [
        [1, 2],
        [1, 0],
        [-0, 5],
      ]),
      ...calls("calc", [
        [12, 3, 2],
        [12, 0, 2],
        [12, 3, 0],
      ]),
      ...calls("classify", [
        [0, 5],
        [-4, 2],
        [4, 2],
        [4, 0],
      ]),
      ...calls("nestedOpt", [[20], [5], [-1]]),
      ...calls("areaOf", [
        [0, 2],
        [1, 3],
        [2, 2],
      ]),
      ...calls("shapeOf", [
        [0, 1],
        [1, 3],
        [2, 4],
      ]),
      ...calls("divResult", [
        [3, 2],
        [-3, 0],
      ]),
      ...calls("resultCode", [
        [9, 3],
        [1, 3],
        [-1, 0],
        [1, 0],
      ]),
      ...calls("ev", [[0], [3], [-7]]),
      ...calls("evCode", [[0], [3], [-7]]),
      ...calls("firstOr", [[4], [-4]]),
      { read: "someTen" },
      { read: "unwrapped" },
      ...calls("pair", [[1], [-1]]),
    ],
  },
  {
    name: "list-fold",
    src: `type Lst<a> = | Nil | Cons(a, Lst<a>)
let range = (lo: number, hi: number) => loop (i = hi, acc = Nil) { i < lo ? acc : recur(i - 1, Cons(i, acc)) }
let foldl = (f, acc, xs) => switch xs { | Nil => acc | Cons(h, t) => foldl(f, f(acc, h), t) }
let foldr = (f, xs, z) => switch xs { | Nil => z | Cons(h, t) => f(h, foldr(f, t, z)) }
let mapL = (f, xs) => foldr((x, acc) => Cons(f(x), acc), xs, Nil)
let filterL = (p, xs) => foldr((x, acc) => p(x) ? Cons(x, acc) : acc, xs, Nil)
let reverseL = xs => foldl((acc, x) => Cons(x, acc), Nil, xs)
let lengthL = xs => foldl((n, _) => n + 1, 0, xs)
let sumL = xs => foldl(add, 0, xs)
let anyL = (p, xs) => foldl((acc, x) => acc || p(x), false, xs)
let maxL = xs => foldl((m, x) => switch m { | None => Some(x) | Some(y) => Some(max(x, y)) }, None, xs)
let sumSquaresOfOdds = (n: number) => range(1, n) |> filterL(x => x % 2 == 1) |> mapL(x => x * x) |> sumL
let hasMultipleOf = (k: number, n: number) => anyL(x => x % k == 0, range(1, n))
let toList = (n: number) => range(1, n)
let revList = (n: number) => reverseL(range(1, n))
let lenOf = (n: number) => lengthL(range(1, n))
let maxUpTo = (n: number) => maxL(range(1, n))
let sumTo = (n: number) => sumL(range(1, n))
let adders = (n: number) => range(1, n) |> mapL(k => x => x + k) |> foldl((acc, f) => f(acc), 0)`,
    cases: [
      ...calls("sumSquaresOfOdds", [[0], [1], [10], [999]]),
      ...calls("hasMultipleOf", [
        [7, 6],
        [7, 7],
        [13, 100],
      ]),
      ...calls("toList", [[0], [3]]),
      ...calls("revList", [[4]]),
      ...calls("lenOf", [[0], [250]]),
      ...calls("maxUpTo", [[0], [9]]),
      ...calls("sumTo", [[100], [1000]]),
      ...calls("adders", [[10]]),
    ],
  },
  {
    name: "records",
    // Closed rows read a constant slot; open rows (getX, sumXY, setX, polyGet, lastOpen)
    // look the label up in the record's shape. Key order must survive (JS object order).
    src: `type P = { x: number, y: number }
let mk = (a: number, b: number) => { y: b, x: a }
let getX = p => p.x
let getY = p => p.y
let sumXY = p => p.x + p.y
let norm2 = (p: P) => p.x * p.x + p.y * p.y
let viaOpen = (a: number, b: number) => getX(mk(a, b)) + getY({ x: 0, y: b, z: true }) + sumXY({ w: 1, y: b, x: a })
let viaClosed = (a: number, b: number) => norm2(mk(a, b)) + norm2({ x: b, y: a })
let moved = (a: number) => { ...mk(a, 2), x: 100 }
let setX = (r, v: number) => { ...r, x: v }
let setBoth = (a: number) => setX({ tag: "pt", x: 1, y: a }, a * 2)
let nested = (a: number) => { pt: mk(a, a + 1), opt: Some(a), f: (x: number) => x + a, ok: a > 0 }
let applyF = (a: number) => let r = nested(a) in r.f(r.pt.x) + getY(r.pt)
let boxed = (a: number) => { v: a }
let pick = (b: bool) => getX({ x: b, y: 1 })
let first = (b: bool) => getX({ x: Some(b) })
let polyGet = (a: number) => let g = r => r.v in g(boxed(a)) + g({ v: 1, w: 2 })
let empty = (a: number) => let e = {} in a
let order = (a: number) => { b: a, a: a + 1, c: a + 2 }
let reorder = (a: number) => { ...order(a), a: 0 }
let total = (n: number) => loop (i = 0, acc = { s: 0, c: 0 }) { i >= n ? acc.s / acc.c : recur(i + 1, { ...acc, s: acc.s + i, c: acc.c + 1 }) }
let origin = { x: 0, y: 0 }
let originX = getX(origin)
type W = { a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number }
let mkW = (i: number) => { h: i, g: 1, f: 2, e: 3, d: 4, c: 5, b: 6, a: 7 }
let lastOpen = r => r.h + r.a
let lastClosed = (r: W) => r.h + r.a
let sumOpen = (n: number) => loop (i = 0, acc = 0) { i >= n ? acc : recur(i + 1, acc + lastOpen(mkW(i))) }
let sumClosed = (n: number) => loop (i = 0, acc = 0) { i >= n ? acc : recur(i + 1, acc + lastClosed(mkW(i))) }`,
    cases: [
      ...calls("mk", [[1, 2]]),
      ...calls("viaOpen", [
        [3, 4],
        [-0, 0.5],
      ]),
      ...calls("viaClosed", [[3, 4]]),
      ...calls("moved", [[5]]),
      ...calls("setBoth", [[7]]),
      ...calls("nested", [[2]]),
      ...calls("applyF", [[3], [-1]]),
      ...calls("boxed", [[1], [-0]]),
      ...calls("pick", [[true], [false]]),
      ...calls("first", [[false]]),
      ...calls("polyGet", [[4]]),
      ...calls("empty", [[1]]),
      ...calls("order", [[1]]),
      ...calls("reorder", [[1]]),
      ...calls("total", [[10], [0]]),
      ...calls("sumOpen", [[100]]),
      ...calls("sumClosed", [[100]]),
      { read: "origin" },
      { read: "originX" },
    ],
  },
  {
    name: "strings",
    // JS String Builtins + imported string constants; `show` on numbers is the host's
    // Number::toString, on boxed values the descriptor-driven `$__show`.
    src: `type Shape = | Circle(r: number) | Rect(w: number, h: number) | Tri(number, number, number)
@tag("kind")
type Ev = | @as("click") Click(x: number, y: number) | Key(code: number) | Idle
let greet = (name: string) => "hello, \${name}!"
let fmt = (n: number) => "n=\${show(n)}"
let both = (b: bool, n: number) => "\${show(b)}/\${show(n)}/\${show(n > 0)}"
let len = (s: string) => Str.length(s)
let cat = (a: string, b: string) => a ++ b ++ a
let same = (a: string, b: string) => a == b
let code = (s: string) => switch s { | "a" => 1 | "héllo" => 2 | "" => 3 | _ => 0 }
let quoted = (s: string) => show(s)
let unicode = (n: number) => "π≈\${show(n)} — ✓ 😀 \\"q\\" \\\\ tab\\there"
let emojiLen = Str.length("😀")
let fromCode = (c: number) => Str.fromCode(c)
let lone = (c: number) => let s = Str.fromCode(c) in "[\${s}]"
let codeAt = (i: number, s: string) => Str.codeAt(i, s)
let slice = (a: number, b: number, s: string) => Str.slice(a, b, s)
let repeat = (s: string, n: number) => loop (i = n, acc = "") { i <= 0 ? acc : recur(i - 1, acc ++ s) }
let pad = (n: number) => let s = show(n) in Str.length(s) < 6 ? repeat(" ", 6 - Str.length(s)) ++ s : s
let polyShow = x => "<\${show(x)}>"
let showRec = (a: number) => show({ y: a, x: "s", z: Some(a > 1), u: () })
let showShape = (k: number) => show(k == 0 ? Circle(1.5) : k == 1 ? Rect(2, 3) : Tri(1, 2, 3))
let showEv = (n: number) => show(n == 0 ? Idle : n > 0 ? Click(n, n * 2) : Key(negate(n)))
let showOpt = (n: number) => show(n > 0 ? Some(Ok(n)) : n < 0 ? Some(Err("neg")) : None)
let showEmpty = (n: number) => show({})
let names = (n: number) => loop (i = 0, acc = "") { i >= n ? acc : recur(i + 1, i == 0 ? show(i) : "\${acc}, \${show(i)}") }
let viaHof = (s: string) => let wrap = (f, x) => f(x) in wrap(Str.length, s) + wrap(x => Str.length(x ++ x), s)
type Person = { name: string, age: number }
let label = (p: Person) => "\${p.name} (\${show(p.age)})"
let people = (a: number) => label({ age: a, name: "Ada" })
let piece = (s: string) => switch Str.codeAt(0, s) { | Some(c) when c < 97 => "upper" | Some(_) => "lower" | None => "empty" }`,
    cases: [
      ...calls("greet", [["wörld"], [""]]),
      ...calls("fmt", [
        [1.5],
        [-0],
        [Number.NaN],
        [Infinity],
        [1e21],
        [1e-7],
        [0.1 + 0.2],
        [-1e300],
        [123456789012345680000],
      ]),
      ...calls("both", [[true, -2]]),
      ...calls("len", [["héllo😀"], [""]]),
      ...calls("cat", [["ab", "c"]]),
      ...calls("same", [
        ["x", "x"],
        ["x", "y"],
        ["", ""],
      ]),
      ...calls("code", [["a"], ["héllo"], [""], ["zz"]]),
      ...calls("quoted", [['a"b\\c\n😀']]),
      ...calls("unicode", [[3.14]]),
      { read: "emojiLen" },
      ...calls("fromCode", [[65], [65601.9], [-1], [Number.NaN], [1e20]]),
      ...calls("lone", [[0xd800], [0xdc00]]),
      ...calls("codeAt", [
        [1, "abc"],
        [3, "abc"],
        [-1, "abc"],
        [0.5, "abc"],
        [Number.NaN, "abc"],
      ]),
      ...calls("slice", [
        [1, -1, "hello"],
        [-3, 100, "hello"],
        [3, 1, "hello"],
        [Number.NaN, 2.7, "hello"],
        [-Infinity, Infinity, "hello"],
      ]),
      ...calls("repeat", [
        ["ab", 3],
        ["x", 0],
      ]),
      ...calls("pad", [[42], [1234567], [-0.5]]),
      ...calls("polyShow", [[5], [true], ["s"]]),
      ...calls("showRec", [[2], [0]]),
      ...calls("showShape", [[0], [1], [2]]),
      ...calls("showEv", [[0], [3], [-4]]),
      ...calls("showOpt", [[1], [-1], [0]]),
      ...calls("showEmpty", [[0]]),
      ...calls("names", [[0], [4]]),
      ...calls("viaHof", [["abc"]]),
      ...calls("people", [[36]]),
      ...calls("piece", [["Abc"], ["abc"], [""]]),
    ],
  },
  {
    name: "or-pattern-guard",
    src: `@tag("kind")
type Ev = | @as("click") Click(x: number, y: number) | Key(code: number) | Idle
let ev = (n: number) => n == 0 ? Idle : n > 0 ? Click(n, n * 2) : Key(negate(n))
let evCode = (n: number) => switch ev(n) {
  | Click(x, _) | Key(x) when x > 100 => 2
  | Click(_, _) | Key(_) => 1
  | Idle => 0
}`,
    cases: calls("evCode", [[0], [3], [500], [-7], [-500]]),
    knownGap:
      "JS backend bug, wasm is right: an or-pattern's guard only covers the last alternative " +
      "(`click || (Key && guard)`), and binders are destructured by the first alternative's " +
      "field name (`({ x })` on a `Key { code }`)",
  },
];

/** Tail-call depth JS cannot reach (no TCO in the JS backend): wasm-only checks. */
export const DEEP: readonly {
  program: string;
  call: string;
  args: SpikeValue[];
  expect: SpikeValue;
}[] = [
  { program: "mutual", call: "isEven", args: [1_000_000], expect: true },
  { program: "mutual", call: "sumTo", args: [1_000_000, 0], expect: 500000500000 },
  { program: "factorial", call: "factAcc", args: [1_000_000, 1], expect: Infinity },
  // foldl over a 1e6-cell list: tail calls through a polymorphic HOF + boxed accumulator.
  { program: "list-fold", call: "sumTo", args: [1_000_000], expect: 500000500000 },
  { program: "list-fold", call: "lenOf", args: [1_000_000], expect: 1_000_000 },
];
