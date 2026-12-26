// Gleam-style external bindings: `extern name : type = "module" "export"`.
import { expect, test } from "bun:test";
import { compile, compileTargets } from "@mochi-lang/compiler";
import { format } from "@mochi-lang/dx/format";
import { compileAndEval, compileJs, typeOf } from "@mochi-lang/test-support";
import { isErr, isOk, unwrapOk } from "@onrails/result";

const js = (src: string) => compileJs(src, { runtime: true });

// Closed-world, like the TS-core `inferProgram(…, {})` it replaces. An extern is
// not a `let`, so read its generalized type back through a probe binding.
const schemeOf = (src: string, name: string): string =>
  typeOf(`${src}\nlet probe = ${name}`, "probe", { open: false });

test("an extern's declared type becomes its scheme", () => {
  expect(schemeOf(`extern sqrt : number -> number = "node:module" "sqrt"`, "sqrt")).toBe(
    "number -> number",
  );
});

test("JS extern conventions emit direct global, member, and constructor access", () => {
  const src = `extern random : () -> number = global "Math" "random"
extern getName : a -> string = get "name"
extern setName : a -> string -> () = set "name"
extern trim : string -> string = send "trim"
extern Date : number -> a = new "Date"`;
  const out = js(src);
  expect(out).toContain('const random = globalThis["Math"]["random"]?.bind(globalThis["Math"]);');
  expect(out).toContain('const getName = ($receiver) => $receiver["name"];');
  expect(out).toContain('const setName = ($receiver, $value) => ($receiver["name"] = $value);');
  expect(out).toContain('const trim = ($receiver) => $receiver["trim"]();');
  expect(out).toContain('const Date = _curry(1, ($a0) => new globalThis["Date"]($a0));');
  expect(unwrapOk(format(src))).toBe(`${src}\n`);
});

// ADR 0267: each of these compiled and then did the wrong thing.
const TICK = `extern tick : (() -> ()) -> number -> (() -> ()) = "./fx" "tick"\n`;

test("a host that returns a function runs at its last real argument", () => {
  const log: string[] = [];
  const tick = (f: () => void, ms: number) => {
    log.push(`start ${ms}`);
    f();
    return () => log.push("stop");
  };
  expect(js(`export ${TICK}`)).toContain("const tick = _curry(2, $tick);");
  compileAndEval(`${TICK}let r = tick(() => (), 100)`, "r", { tick });
  expect(log).toEqual(["start 100"]);
  compileAndEval(`${TICK}let r = tick(() => ())(100)()`, "r", { $tick: tick });
  compileAndEval(`${TICK}let r = tick(() => (), 100, ())`, "r", { $tick: tick });
  expect(log.slice(1)).toEqual(["start 100", "stop", "start 100", "stop"]);
});

test("a one-argument host that returns a function takes the unit in a second call", () => {
  const src = `extern on : string -> () -> string = "./fx" "on"\n`;
  const $on = (...args: string[]) => {
    expect(args).toEqual(["x"]);
    return () => `off ${args[0]}`;
  };
  expect(compileAndEval(`${src}let r = on("x", ())`, "r", { $on })).toBe("off x");
  expect(compileAndEval(`${src}let r = on("x")()`, "r", { $on })).toBe("off x");
});

test("a constructor with one argument has the helper that it calls", () => {
  const src = `extern type Url
extern url : string -> Url = new "URL"
extern host : Url -> string = get "host"
let r = host(url("https://mochi.dev/x"))`;
  expect(js(src)).toContain("const _curry =");
  expect(compileAndEval(src, "r")).toBe("mochi.dev");
});

test("a unit parameter passes no argument to a constructor or a method", () => {
  const src = `extern type Date
extern today : () -> Date = new "Date"
extern time : Date -> () -> number = send "getTime"
let r = time(today(), ()) > 0`;
  expect(js(src)).toContain('const today = () => new globalThis["Date"]();');
  expect(js(src)).toContain('_curry(2, ($receiver) => $receiver["getTime"]())');
  expect(compileAndEval(src, "r")).toBe(true);
});

test("a method of a global object keeps its this", () => {
  const src = `extern resolved : number -> a = global "Promise" "resolve"
let r = resolved(1)`;
  expect(compileAndEval(src, "r")).toBeInstanceOf(Promise);
});

test("a missing method of a global does not stop the module from loading", () => {
  const src = `extern share : string -> () = global "Math" "notHere"\nlet r = 1`;
  expect(compileAndEval(src, "r")).toBe(1);
});

test("a global function with two parameters is curried", () => {
  const src = `extern parseInt : string -> number -> number = global "parseInt"
extern pow : number -> number -> number = global "Math" "pow"
let part = parseInt("11")
let r = [part(2), parseInt("11", 16), pow(2)(5), pow(2, 5)]`;
  expect(compileAndEval(src, "r")).toEqual([3, 17, 32, 32]);
});

test("the TypeScript backend gives a host its type (ADR 0315)", () => {
  const src = `extern pow : number -> number -> number = global "Math" "pow"\nlet r = pow(2, 5)`;
  expect(unwrapOk(compileTargets(src)).ts).toContain(
    'const pow: _Curry<[a: number, b: number], number> = _curry(2, (globalThis as any)["Math"]["pow"]?.bind((globalThis as any)["Math"]));',
  );
});

test("module constructors retain opaque host types at the extern boundary", () => {
  const src = `extern type Vector3
extern type Quaternion
extern vector3 : number -> number -> number -> Vector3 = new "three" "Vector3"
extern setVector3 : Vector3 -> number -> number -> number -> Vector3 = send "set"
extern quaternion : () -> Quaternion = new "three" "Quaternion"
let point = vector3(1, 2, 3)
let moved = setVector3(point, 4, 5, 6)`;
  const out = js(src);
  expect(out).toContain('import { Vector3 as $vector3 } from "three";');
  expect(out).toContain("const vector3 = ($a0, $a1, $a2) => new $vector3($a0, $a1, $a2);");
  expect(isErr(compile(`${src}\nlet wrong = setVector3(quaternion(), 1, 2, 3)`))).toBe(true);
  expect(unwrapOk(format(src))).toBe(`${src}\n`);
  const targets = unwrapOk(compileTargets(src));
  expect(targets.ts).toContain("declare const Vector3: unique symbol;");
  expect(targets.dts).toContain("export type Vector3 = { readonly [Vector3]: never };");
});

test("a variadic extern spreads its list argument into the host call", () => {
  const src = `extern max : [number] -> number = variadic "Math" "max"
let r = max([3, 9, 4])`;
  expect(js(src)).toContain('const max = ($a0) => globalThis["Math"]["max"](...$a0);');
  expect(compileAndEval(src, "r")).toBe(9);
  expect(unwrapOk(format(src))).toBe(`${src}\n`);
  const targets = unwrapOk(compileTargets(src));
  expect(targets.ts).toContain(
    'const max: (a: number[]) => number = ($a0: any) => (globalThis as any)["Math"]["max"](...$a0);',
  );
  expect(isErr(compile(`${src}\nlet bad = max(1)`))).toBe(true);
  expect(isErr(compile('extern f : number -> number = variadic "Math" "abs"'))).toBe(true);
  expect(isErr(compile('extern f : [number] -> number -> number = variadic "Math" "max"'))).toBe(
    true,
  );
});

test("get_index and set_index emit bracket access", () => {
  const src = `extern at : [number] -> number -> number = get_index
extern put : [number] -> number -> number -> number = set_index
let xs = [1, 2, 3]
let r = [at(xs, 1), put(xs, 0, 9), at(xs, 0)]`;
  expect(js(src)).toContain("const at = ($receiver, $key) => $receiver[$key];");
  expect(js(src)).toContain("const put = ($receiver, $key, $value) => ($receiver[$key] = $value);");
  expect(compileAndEval(src, "r")).toEqual([2, 9, 9]);
  expect(unwrapOk(format(src))).toBe(`${src}\n`);
  expect(unwrapOk(compileTargets(src)).ts).toContain("$receiver[$key]");
  expect(isErr(compile("extern at : [number] -> number = get_index"))).toBe(true);
  expect(isErr(compile("extern put : [number] -> number -> number = set_index"))).toBe(true);
});

test("composes functions with >> infix operator desugaring", () => {
  const code = `
    let inc = x => add(x, 1)
    let double = x => mul(x, 2)
    let incThenDouble = inc >> double
    let res = incThenDouble(5)
  `;
  expect(isOk(compile(code))).toBe(true);
});

test("desugars arithmetic binary operators (+, -, *, /, %) to prelude calls", () => {
  const code = `
    let a = 10 + 5 * 2 - 4 / 2 % 3
  `;
  const res = compile(code);
  expect(isOk(res)).toBe(true);
});

test("desugars ++ concatenation infix operator for strings and arrays", () => {
  const code = `
    let s = "hello " ++ "world"
    let arr = [1, 2] ++ [3, 4]
  `;
  const res = compile(code);
  expect(isOk(res)).toBe(true);
});

test("desugars comparison infixes (==, !=, <, <=, >, >=)", () => {
  const code = `
    let a = 1 == 1
    let b = 1 != 2
    let c = 1 < 2
    let d = 1 <= 1
    let e = 2 > 1
    let f = 2 >= 2
  `;
  const res = compile(code);
  expect(isOk(res)).toBe(true);
});

test("desugars logical infixes (&&, ||)", () => {
  const code = `
    let a = true && false
    let b = true || false
    let c = (1 < 2) && (3 == 3)
  `;
  const res = compile(code);
  expect(isOk(res)).toBe(true);
});

test("desugars prefix unary operators (- and !)", () => {
  const code = `
    let x = 5
    let a = -x
    let b = -(1 + 2)
    let c = !true
    let d = !(1 == 2)
  `;
  const res = compile(code);
  expect(isOk(res)).toBe(true);
});

test("desugars backtick infix function calls (`fn`) to fn(left, right)", () => {
  const code = `
    let myAdd = (a, b) => a + b
    let res1 = 10 \`myAdd\` 20
    let res2 = 10 \`add\` 20
  `;
  const res = compile(code);
  expect(isOk(res)).toBe(true);
});
test("lowercase names in a signature are generalized type variables", () => {
  // a -> a is polymorphic
  expect(schemeOf(`extern id : a -> a = "./u.js" "id"`, "id")).toMatch(/^'t\d+ -> 't\d+$/);
});

test("explicit extern binders use TypeScript-style angle syntax", () => {
  const src = `extern map<T, U> : (T -> U) -> T -> U = "./u.js" "map"`;
  expect(schemeOf(src, "map")).toMatch(/^\('t\d+ -> 't\d+\) -> 't\d+ -> 't\d+$/);
  expect(unwrapOk(format(src))).toBe(`extern map<T, U> : (T -> U) -> T -> U = "./u.js" "map"\n`);
});

test("type declarations and applications use angle-bracket generics", () => {
  const src = `type Result<T, E> = | Ok(value: T) | Err(error: E)
extern roundTrip<T, E> : Result<T, E> -> Result<T, E> = "./runtime.js" "roundTrip"`;
  expect(isErr(compile(src))).toBe(false);
  expect(unwrapOk(format(src))).toContain("type Result<T, E>");
  expect(unwrapOk(format(src))).toContain("Result<T, E> -> Result<T, E>");
});

test("default-export extern emits a default import", () => {
  expect(js(`extern tw : a = "@styled-cva/react" "default"`)).toBe(
    'import tw from "@styled-cva/react";\n',
  );
});

test("a same-named export emits a plain import", () => {
  expect(js(`extern sqrt : number -> number = "node:module" "sqrt"`)).toBe(
    `import { sqrt } from "node:module";\n`,
  );
});

test("a differently-named export emits an aliased import", () => {
  expect(js(`extern identity : a -> a = "./u.js" "id"`)).toBe(
    `import { id as identity } from "./u.js";\n`,
  );
});

test("multi-arg extern import is _curry-wrapped", () => {
  const out = js(`extern draw : string -> string -> number = "./u.js" "draw"\nlet r = draw("a")`);
  expect(out).toContain('import { draw as $draw } from "./u.js";');
  expect(out).toContain("const draw = _curry(2, $draw);");
  expect(out).toContain("const _curry =");
});

test("aliased multi-arg extern still wraps under the surface name", () => {
  const out = js(`extern paint : string -> string -> number = "./u.js" "draw"\nlet r = paint("a")`);
  expect(out).toContain('import { draw as $paint } from "./u.js";');
  expect(out).toContain("const paint = _curry(2, $paint);");
});

test("flat multi-arg host survives multi-arg emit and partial application", () => {
  const src = `extern add2 : number -> number -> number = "./u.js" "add2"
let a = add2(10, 32)
let b = add2(10)(32)`;
  const code = unwrapOk(compile(src)).replace(
    /import \{ add2 as \$add2 \} from "[^"]+";/,
    "const $add2 = (x, y) => x + y;",
  );
  const out = new Function(`${code}\nreturn { a, b };`)() as { a: number; b: number };
  expect(out).toEqual({ a: 42, b: 42 });
});

test("exported multi-arg extern wraps then re-exports the local binding", () => {
  const out = js(`export extern draw : string -> string -> number = "./u.js" "draw"`);
  expect(out).toContain("const draw = _curry(2, $draw);");
  expect(out).toContain("export { draw };");
});

test("an extern is usable and type-checked at its call sites", () => {
  const src = `extern triple : number -> number = "./u.js" "triple"\nlet a = triple(7)`;
  expect(isErr(compile(src))).toBe(false);
  expect(js(src)).toContain("const a = triple(7);");
});

test("calling an extern with the wrong argument type is a type error", () => {
  const src = `extern triple : number -> number = "./u.js" "triple"\nlet bad = triple("x")`;
  expect(isErr(compile(src))).toBe(true);
});

test("extern round-trips through the formatter", () => {
  const src = `extern  hypot:number->number->number="node:math"  "hypot"`;
  expect(unwrapOk(format(src))).toBe(
    `extern hypot : number -> number -> number = "node:math" "hypot"\n`,
  );
});

test("an applied type constructor in a signature is a parameterized type", () => {
  // `Task a e` is Task applied to two vars — polymorphic in payload + error.
  expect(schemeOf(`extern of : a -> Task a e = "./t.js" "of"`, "of")).toMatch(
    /^'t\d+ -> Task<'t\d+, 't\d+>$/,
  );
});

test("applied type constructors unify across a chain", () => {
  const ok = `extern delay : number -> Task number string = "./t.js" "delay"
extern run : Task number string -> number = "./t.js" "run"
let a = run(delay(1))`;
  expect(isErr(compile(ok))).toBe(false);
  // Task number string ≠ Task string string — the payload type must match.
  const bad = `extern delay : number -> Task number string = "./t.js" "delay"
extern needStr : Task string string -> number = "./t.js" "needStr"
let a = needStr(delay(1))`;
  expect(isErr(compile(bad))).toBe(true);
});

test("applied types round-trip through the formatter using angle brackets", () => {
  const src = `extern mapT : (a -> b) -> Task a e -> Task b e = "./t.js" "mapT"`;
  expect(unwrapOk(format(src))).toBe(
    `extern mapT : (a -> b) -> Task<a, e> -> Task<b, e> = "./t.js" "mapT"\n`,
  );
});
