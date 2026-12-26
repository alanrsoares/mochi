// TypeScript declaration emission.
import { expect, test } from "bun:test";
import { emitDts } from "@mochi-lang/compiler";
import { unwrapOk } from "@onrails/result";

const dts = (src: string): string => unwrapOk(emitDts(src)).trim();

const CURRY = "_Curry<[a: number, b: number], number>";

const hostTypes = { VNode: 'import("preact").VNode' };

test("host declaration spellings reach curried JSX returns and VNode props", () => {
  const source = `
type Props = { body: VNode, label: string }
let Card : Props -> string -> VNode = (props, suffix) =>
  <div>{props.body}{props.label ++ suffix}</div>
type InlineProps = { body: VNode }
let Inline : InlineProps -> VNode = props => <div>{props.body}</div>
let child = <span />
let inline = Inline({ body: child })
let app = Card({ body: child, label: "Hello" }, "!")
let nodes = [app, child]
`;
  const out = unwrapOk(emitDts(source, { dtsTypeNames: hostTypes }));
  expect(out).toContain('body: import("preact").VNode');
  expect(out).toContain('_Curry<[props: Props, _1: string], import("preact").VNode>');
  expect(out).toContain('const nodes: import("preact").VNode[];');
  expect(out).toContain('import type { _Curry } from "@mochi-lang/runtime";');
  expect(out).not.toContain("body: unknown");
  expect(out).not.toMatch(/=> any|const \w+: any/);
});

test("declaration type mappings can name a different host and respect local declarations", () => {
  const out = unwrapOk(
    emitDts(
      "type Local = { count: number }\nlet local : Local = { count: 1 }\nlet node = <div />",
      {
        dtsTypeNames: { VNode: 'import("other-host").Node', Local: "never" },
      },
    ),
  );
  expect(out).toContain('const node: import("other-host").Node;');
  expect(out).toContain("export type Local = { count: number };");
  expect(out).toContain("const local: Local;");
  const plainName = unwrapOk(
    emitDts('extern node : HostNode = "./host" "node"\nlet app = node', {
      dtsTypeNames: { HostNode: "unknown" },
    }),
  );
  expect(plainName).toContain("const app: unknown;");
});

test("a plain value declares a const of its type", () => {
  expect(dts("let answer = 42")).toBe("export declare const answer: number;");
});

test("a single-param lambda declares a unary function", () => {
  expect(dts("let inc = x => add(x, 1)")).toBe("export declare const inc: (x: number) => number;");
});

test("a nullary lambda declares () => T (ADR 0014)", () => {
  expect(dts("let one = () => 1")).toBe("export declare const one: () => number;");
});

test("an equality obligation is a doc line, not a TypeScript constraint (ADR 0138)", () => {
  const out = dts("let same = (x, y) => x == y");
  expect(out).toContain("@requires Eq <A>");
  expect(out).toContain("export declare const same:");
  expect(out).not.toContain("Eq<A>");
});

test("a unit result declares undefined, the type of the emitted value (ADR 0054)", () => {
  expect(dts("let nothing = ()")).toBe("export declare const nothing: undefined;");
  expect(dts("let drop = x => ignore(x)")).toBe(
    "export declare const drop: <A>(x: A) => undefined;",
  );
});

test("an array of functions parenthesizes the arrow (Wave 8)", () => {
  // Without parens, `(a: A) => B[]` means "function returning B[]".
  expect(dts('extern id : a -> a = "./x" "id"\nlet hs = [id]')).toBe(
    "export declare const hs: ((a: unknown) => unknown)[];",
  );
});

test("a concrete multi-param lambda declares a curry-compatible type (ADR 0093)", () => {
  // `_curry` makes it callable in any grouping — `sum(a, b)` or `sum(a)(b)` —
  // so the type is `_Curry`, which accepts every argument prefix. This replaced
  // the 2^(n-1) overload set of ADR 0037; the helper decls ride along.
  expect(dts("let sum = (a, b) => add(a, b)")).toContain(
    "export declare const sum: _Curry<[a: number, b: number], number>;",
  );
});

test("a .d.ts naming _Curry imports it from the runtime, not redeclares it", () => {
  expect(dts("let sum = (a, b) => add(a, b)")).toContain(
    'import type { _Curry } from "@mochi-lang/runtime";',
  );
});

test("a curried definition stays curried, with generics for polymorphism", () => {
  const src =
    "type Result a e = | Ok(a) | Err(e)\nlet fmap = f => r => switch r { | Ok(v) => Ok(f(v)) | Err(e) => Err(e) }";
  expect(dts(src)).toContain(
    "export declare const fmap: <A, B, C>(f: (a: A) => B) => (r: Result<A, C>) => Result<B, C>;",
  );
});

test("a variant decl emits a tagged-union type matching the runtime", () => {
  expect(dts("type Result a e = | Ok(a) | Err(e)")).toBe(
    'export type Result<A, B> =\n  | { _tag: "Ok"; value: A }\n  | { _tag: "Err"; error: B };',
  );
});

test("a nullary variant emits tag-only members", () => {
  expect(dts("type Color = | Red | Green")).toBe(
    'export type Color =\n  | { _tag: "Red" }\n  | { _tag: "Green" };',
  );
});

test("an extern that is not exported is omitted (it is an import)", () => {
  expect(dts(`extern sqrt : number -> number = "node:module" "sqrt"`)).toBe("");
});

test.each([
  ['pi : number = global "Math" "PI"', "number"],
  ['now : () -> number = global "Date" "now"', "() => number"],
  ['abs : number -> number = global "Math" "abs"', "(a: number) => number"],
  ['pow : number -> number -> number = global "Math" "pow"', CURRY],
  ['join : number -> number -> number = curried "./host" "join"', CURRY],
  ['part : number -> number -> number = curried "./host" "default"', CURRY],
  ['same<A> : A -> A -> bool = "./host" "same"', "<A>(a: A, b: A) => boolean"],
  // A `()` is a call of its own, and a `get` takes its receiver only (ADR 0267).
  ['timer : string -> () -> number = "./host" "timer"', "(a: string) => () => number"],
  ['size : string -> () -> number = send "size"', "(a: string) => () => number"],
  ['at : string -> number -> number = get "at"', "(a: string) => (a: number) => number"],
  ['find : string -> Option<number> = nullable global "find"', "(a: string) => Option<number>"],
  [
    'read : string -> Result<number, HostError> = try global "read"',
    "(a: string) => Result<number, { name: string; message: string }>",
  ],
  [
    'load : Task<number, HostError> = lazy "./host" "load"',
    "() => Promise<Result<number, { name: string; message: string }>>",
  ],
  // A default import has no `_curry`, so a part of the arguments is not a call (ADR 0009).
  ['sub : number -> number -> number = "./host" "default"', "(a: number, b: number) => number"],
  ['eq<A> : A -> A -> bool = "./host" "default"', "<A>(a: A, b: A) => boolean"],
  [
    'div : number -> number -> Option<number> = nullable "./host" "default"',
    "_Curry<[a: number, b: number], Option<number>>",
  ],
])("an exported extern declares its calls: %s", (extern, type) => {
  const name = extern.split(/[ <]/)[0];
  expect(dts(`export extern ${extern}`)).toEndWith(`export declare const ${name}: ${type};`);
});

test("an alias of a function type does not hide a call", () => {
  const src = `type Unary = (number -> number)
export extern abs : number -> number = global "Math" "abs"
export let add = (x: number, y: number) => x + y
export let twice = (f: Unary) => (x: number) => f(f(x))
export let pick = (b: bool) => b ? abs : abs`;
  expect(dts(src).split("\n").slice(-4)).toEqual([
    "export declare const abs: (a: number) => number;",
    "export declare const add: _Curry<[x: number, y: number], number>;",
    "export declare const twice: _Curry<[f: Unary, x: number], number>;",
    "export declare const pick: (b: boolean) => Unary;",
  ]);
});

test("the parameters of a long extern have legal names", () => {
  const sig = `${"number -> ".repeat(28)}number`;
  for (const name of ["big", "default"])
    expect(dts(`export extern big : ${sig} = "./host" "${name}"`)).toContain(
      "z: number, t26: number, t27: number",
    );
});

test("an exported extern keeps its doc comment and its place", () => {
  const src =
    'let a = 1\n/// The sine.\nexport extern sin : number -> number = global "Math" "sin"';
  expect(dts(src)).toBe(
    "export declare const a: number;\n/**\n * The sine.\n */\nexport declare const sin: (a: number) => number;",
  );
});

test("destructuring temps are not declared", () => {
  const out = dts("let p = { x: 1, y: 2 }\nlet { x, y } = p");
  expect(out).not.toContain("$d");
  expect(out).toContain("export declare const x: number;");
});

// ADR 0011 §5 — component dts still fires off JSX provenance, not `fn.name === "h"`.
test("a real JSX lambda declares as a host-agnostic component (ADR 0010 #17)", () => {
  const out = dts('let Card = props => <div className="card">{props.title}</div>');
  expect(out).toContain("export declare const Card: (props:");
  expect(out).toContain(") => any;");
});

// ADR 0055 — the blessed `type Props` + annotation idiom must survive emit:
// the alias is named in the sidecar, not degraded to an open props bag.
test("an annotated component names its Props alias (ADR 0055)", () => {
  const out = dts(
    "type Props = { title: string }\nlet Card : Props -> VNode = props => <div>{props.title}</div>",
  );
  expect(out).toContain("export type Props = { title: string };");
  expect(out).toContain("export declare const Card: (props: Props) => any;");
  expect(out).not.toContain("Record<string, unknown>");
});

// ADR 0055 — `VNode` is the jsx plugin's vocabulary; it must never appear as a
// dangling (undeclared) name in TS output.
test("a bare VNode binding never leaks the plugin's type name (ADR 0055)", () => {
  const out = dts("let el = <div />");
  expect(out).toBe("export declare const el: any;");
});

// ADR 0055 — `unit` in arrow-return position renders `void`, so a declared
// handler prop accepts the host's ordinary `() => void` callbacks.
test("unit-returning fields render void, standalone unit stays undefined", () => {
  const out = dts("type P = { onRun: () -> (), tag: string }\nlet mk = (p) => p.onRun");
  expect(out).toContain("onRun: () => void");
  expect(dts("let nothing = ()")).toBe("export declare const nothing: undefined;");
});

test("a written D.Shape folds back with a type-only star import (C5 dts)", () => {
  const src = [
    'import * as D from "./shapes"',
    'extern mk : number -> D.Shape = "./shapes" "Circle"',
    "export let c : D.Shape = mk(1)",
  ].join("\n");
  const out = dts(src);
  expect(out).toContain('import type * as D from "./shapes.mochi";');
  expect(out).toContain("export declare const c: D.Shape;");
});

test("docstrings on let bindings emit in .d.ts", () => {
  expect(dts("/// The answer to life.\nlet answer = 42")).toBe(
    "/**\n * The answer to life.\n */\nexport declare const answer: number;",
  );
});

test("docstrings on type declarations emit in .d.ts", () => {
  expect(dts("/// Result type.\ntype Result a e = | Ok(a) | Err(e)")).toBe(
    '/**\n * Result type.\n */\nexport type Result<A, B> =\n  | { _tag: "Ok"; value: A }\n  | { _tag: "Err"; error: B };',
  );
});

test("docstrings are omitted from .d.ts when docs: false is passed", () => {
  const src = "/// Result type.\ntype Result a e = | Ok(a) | Err(e)\n/// A binding.\nlet x = 1";
  const out = unwrapOk(emitDts(src, { docs: false }));
  expect(out).not.toContain("/**");
});
