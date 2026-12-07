/**
 * Stage 0 spike (#214): typed AST -> WAT.
 *
 * Reuses the real front end (lex -> parse -> check -> infer) through the seed's
 * `typedProgram`, then walks the AST directly (no Core IR yet). Everything
 * outside the subset is a capability error, not a silent miscompile.
 *
 * Subset: top-level `let`s (functions and constants, monomorphic or polymorphic),
 * `type` variants (+ prelude Option/Result), prelude number/bool operators,
 * ternary, `let … in`, lambdas (closures), first-class and partially applied
 * functions / constructors / operators, `switch` on literals and constructors
 * (nested, guards, binds, `as`, or-patterns), `loop`/`recur`, pipes.
 *
 * Value representation (the issue's diagram, minus Record/Str):
 * - Each value has a rep: `f64` (number), `i32` (bool) or `any` (anyref). Type
 *   variables, functions, variants and unit are `any`. A number crossing into
 *   `any` is boxed (`$BoxF64`); a bool becomes an `i31ref`; unit is `null`.
 * - Variants: `$Data { tag }` and one shape subtype per payload arity
 *   (`$D1`, `$D2`, …; payload fields are `anyref`). Tags are global ctor indices.
 * - Closures: `$Closure { code: (ref func), arity }`; a lambda's captures live in
 *   a final subtype `$Env_k`. Every closure body has the uniform type
 *   `$CodeN = (self, anyref × N) -> anyref`. Unknown calls go through
 *   `$__applyN` (eval/apply); a short call builds a `$Pap`. Known saturated
 *   calls to top-level functions are direct (and `return_call` in tail position).
 */
import { type Expr, type Pattern, type Stmt, showType, type Ty } from "@mochi/compiler/infer/types";
import { err, ok, type Result } from "@onrails/result";
import * as seed from "../../../bootstrap/seed/compile.bundle.mjs";

/**
 * How a value is held in wasm: `f64` number, `i32` bool, `str` externref (a JS
 * string, via JS String Builtins), `any` anyref (boxed / heap).
 */
export type Rep = "f64" | "i32" | "str" | "any";
/** An emitted expression; `never` marks code that always branches away (`recur`, `return_call`). */
type Emitted = { code: string; rep: Rep | "never" };

export type FuncExport = { kind: "func"; name: string; params: Rep[]; result: Rep };
export type GlobalExport = { kind: "global"; name: string; rep: Rep };
export type SpikeExport = FuncExport | GlobalExport;
/** What the host needs to rebuild a JS-backend-shaped variant (`{ _tag, …fields }`). */
export type CtorInfo = {
  name: string;
  tag: number;
  arity: number;
  tagKey: string;
  tagLit: string;
  fields: string[];
};
/** `labels[id]` is the record label with that global id (host decodes records with it). */
export type EmitOutput = {
  wat: string;
  exports: SpikeExport[];
  ctors: CtorInfo[];
  labels: string[];
};

type Span = { start: number; end: number };
type Scheme = { vars: unknown[]; ty: Ty };
type Typed = {
  env: Map<string, Scheme>;
  types: { span: Span; ty: Ty }[];
};
type TypedProgram = (src: string) => Result<[Stmt[], Typed], unknown[]>;

// `typedProgram` is exported by the seed bundle but not declared in its `.d.mts`.
const typedProgram = (seed as unknown as { typedProgram: TypedProgram }).typedProgram;

class Unsupported extends Error {}
const unsupported = (what: string): never => {
  throw new Unsupported(what);
};

/** Closure arities with a `$CodeN` type and an `$__applyN` entry point. */
export const MAX_ARITY = 6;

const wt = (r: Rep): string => (r === "any" ? "anyref" : r === "str" ? "externref" : r);

const isCon = (ty: Ty, name: string): boolean =>
  ty._tag === "TyCon" && ty.name === name && ty.args.length === 0;

type RowInfo = { labels: string[]; closed: boolean };
/** A record type's labels, and whether the row is closed (no row variable). */
const rowOf = (ty: Ty): RowInfo => {
  if (ty._tag !== "TyRecord") return unsupported(`field access on \`${showType(ty)}\``);
  const labels: string[] = [];
  let row = ty.row;
  while (row._tag === "RowExtend") {
    if (row.optional) return unsupported("optional record field (absent ≠ unit needs a design)");
    labels.push(row.label);
    row = row.rest;
  }
  return { labels, closed: row._tag === "RowEmpty" };
};

const repOf = (ty: Ty, adts: ReadonlySet<string>): Rep => {
  if (isCon(ty, "number")) return "f64";
  if (isCon(ty, "bool")) return "i32";
  if (isCon(ty, "string")) return "str";
  if (ty._tag === "TySingleton" && ty.base === "string") return "str";
  if (ty._tag === "TyOneOf" && ty.members.every((m) => repOf(m, adts) === "str")) return "str";
  if (ty._tag === "TyRecord") {
    let row = ty.row;
    while (row._tag === "RowExtend") {
      repOf(row.fieldType, adts);
      row = row.rest;
    }
    return "any";
  }
  if (isCon(ty, "unit") || ty._tag === "TyVar") return "any";
  if (ty._tag === "TyFn") {
    repOf(ty.from, adts);
    repOf(ty.to, adts);
    return "any";
  }
  if (ty._tag === "TyCon" && adts.has(ty.name)) {
    for (const a of ty.args) repOf(a, adts);
    return "any";
  }
  return unsupported(
    `type \`${showType(ty)}\` (Stage 0 has number/bool/string/records/variants/functions)`,
  );
};

/** Move `rep` -> `to`: box/unbox at polymorphic boundaries. */
const coerce = (e: Emitted, to: Rep): string => {
  if (e.rep === "never" || e.rep === to) return e.code;
  if (to === "any")
    return e.rep === "f64"
      ? `(struct.new $BoxF64 ${e.code})`
      : e.rep === "str"
        ? `(any.convert_extern ${e.code})`
        : `(ref.i31 ${e.code})`;
  if (e.rep === "any")
    return to === "f64"
      ? `(struct.get $BoxF64 0 (ref.cast (ref $BoxF64) ${e.code}))`
      : to === "str"
        ? `(extern.convert_any ${e.code})`
        : `(i31.get_s (ref.cast (ref i31) ${e.code}))`;
  return unsupported(`coercion ${e.rep} -> ${to}`);
};

type ELambda = Extract<Expr, { _tag: "ELambda" }>;
type ERecord = Extract<Expr, { _tag: "ERecord" }>;
type EMatch = Extract<Expr, { _tag: "EMatch" }>;
type LamParam = ELambda["params"][number];

/** `x => y => e` and `(x, y) => e` are the same curried function; take one arity (as JS does). */
const flatten = (lam: ELambda): { params: LamParam[]; body: Expr } => {
  if (lam.params.length === 0) return unsupported("nullary lambda `() => …`");
  let params = [...lam.params];
  let body = lam.body;
  while (body._tag === "ELambda" && body.params.length > 0) {
    params = [...params, ...body.params];
    body = body.body;
  }
  return { params, body };
};

/** Peel `arity` arrows off a curried function type. */
const signatureOf = (
  ty: Ty,
  arity: number,
  adts: ReadonlySet<string>,
): { params: Rep[]; result: Rep } => {
  const params: Rep[] = [];
  let cur = ty;
  for (let i = 0; i < arity; i++) {
    if (cur._tag !== "TyFn") return unsupported("function type with fewer arrows than params");
    params.push(repOf(cur.from, adts));
    cur = cur.to;
  }
  return { params, result: repOf(cur, adts) };
};

const paramName = (p: LamParam): string =>
  p._tag === "LPSpanned"
    ? paramName(p.param)
    : p._tag === "LPName"
      ? p.name
      : unsupported(`parameter pattern ${p._tag}`);

/** Every `ERef` name under a node (over-approximates free variables; shadowing is harmless). */
const refNames = (node: unknown, out: Set<string>): Set<string> => {
  if (Array.isArray(node)) for (const n of node) refNames(n, out);
  else if (node !== null && typeof node === "object") {
    const o = node as Record<string, unknown>;
    if (o._tag === "ERef") out.add(o.name as string);
    for (const v of Object.values(o)) refNames(v, out);
  }
  return out;
};

const f64Lit = (n: number): string =>
  Number.isNaN(n) ? "nan" : n === Infinity ? "inf" : n === -Infinity ? "-inf" : String(n);

const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

// ── intrinsics: prelude operators the subset lowers inline ───────────────────

type Intrinsic = { params: Rep[]; result: Rep; op: (args: string[]) => string };
const bin =
  (op: string) =>
  ([a, b]: string[]): string =>
    `(${op} ${a} ${b})`;
const un =
  (op: string) =>
  ([a]: string[]): string =>
    `(${op} ${a})`;
const helper =
  (fn: string) =>
  (args: string[]): string =>
    `(call ${fn} ${args.join(" ")})`;
const F2F: Rep[] = ["f64", "f64"];

const INTRINSICS: ReadonlyMap<string, Intrinsic> = new Map([
  ["add", { params: F2F, result: "f64", op: bin("f64.add") }],
  ["sub", { params: F2F, result: "f64", op: bin("f64.sub") }],
  ["mul", { params: F2F, result: "f64", op: bin("f64.mul") }],
  ["div", { params: F2F, result: "f64", op: bin("f64.div") }],
  ["min", { params: F2F, result: "f64", op: bin("f64.min") }],
  ["max", { params: F2F, result: "f64", op: bin("f64.max") }],
  ["lt", { params: F2F, result: "i32", op: bin("f64.lt") }],
  ["lte", { params: F2F, result: "i32", op: bin("f64.le") }],
  ["gt", { params: F2F, result: "i32", op: bin("f64.gt") }],
  ["gte", { params: F2F, result: "i32", op: bin("f64.ge") }],
  // The JS backend lowers `&&`/`||` to eager `and(a, b)`/`or(a, b)` calls; mirror it.
  ["and", { params: ["i32", "i32"], result: "i32", op: bin("i32.and") }],
  ["or", { params: ["i32", "i32"], result: "i32", op: bin("i32.or") }],
  ["not", { params: ["i32"], result: "i32", op: un("i32.eqz") }],
  ["negate", { params: ["f64"], result: "f64", op: un("f64.neg") }],
  ["abs", { params: ["f64"], result: "f64", op: un("f64.abs") }],
  ["floor", { params: ["f64"], result: "f64", op: un("f64.floor") }],
  ["ceil", { params: ["f64"], result: "f64", op: un("f64.ceil") }],
  ["sqrt", { params: ["f64"], result: "f64", op: un("f64.sqrt") }],
  ["round", { params: ["f64"], result: "f64", op: helper("$__round") }],
  ["sign", { params: ["f64"], result: "f64", op: helper("$__sign") }],
  ["mod", { params: F2F, result: "f64", op: helper("$__mod") }],
  ["pow", { params: F2F, result: "f64", op: helper("$__pow") }],
  // `++` lowers to the prelude's polymorphic `concat`; only its string instance is in the subset.
  ["concat", { params: ["str", "str"], result: "str", op: helper("$__concat") }],
  ["Str.concat", { params: ["str", "str"], result: "str", op: helper("$__concat") }],
  [
    "Str.length",
    { params: ["str"], result: "f64", op: ([s]) => `(f64.convert_i32_u (call $__strLen ${s}))` },
  ],
  [
    "Str.fromCode",
    {
      params: ["f64"],
      result: "str",
      op: ([n]) => `(call $__fromCharCode (call $__toU16 ${n}))`,
    },
  ],
  ["Str.codeAt", { params: ["f64", "str"], result: "any", op: helper("$__codeAt") }],
  ["Str.slice", { params: ["f64", "f64", "str"], result: "str", op: helper("$__slice") }],
]);

/**
 * Strings are JS strings held as `externref` and handled by the JS String Builtins
 * (`builtins: ["js-string"]`); literals are `importedStringConstants` globals. Number
 * formatting is a host import: ECMAScript Number::toString has no builtin.
 */
const STRING_IMPORTS = `
  (import "wasm:js-string" "concat" (func $__concat (param externref externref) (result (ref extern))))
  (import "wasm:js-string" "length" (func $__strLen (param externref) (result i32)))
  (import "wasm:js-string" "equals" (func $__strEq (param externref externref) (result i32)))
  (import "wasm:js-string" "fromCharCode" (func $__fromCharCode (param i32) (result (ref extern))))
  (import "wasm:js-string" "charCodeAt" (func $__charCodeAt (param externref i32) (result i32)))
  (import "wasm:js-string" "substring" (func $__substring (param externref i32 i32) (result (ref extern))))
  ;; show(n) = Number::toString (host); show(s) = JSON.stringify (host).
  (import "env" "numStr" (func $__numStr (param f64) (result externref)))
  (import "env" "quote" (func $__quote (param externref) (result externref)))`;

const stringHelpers = (someTag: number): string => `
  ;; String.fromCharCode's ToUint16: NaN/±inf -> 0, else trunc mod 2^16 (exact: 2^16 is a power of 2).
  (func $__toU16 (param $x f64) (result i32) (local $t f64)
    (if (f64.ne (f64.sub (local.get $x) (local.get $x)) (f64.const 0)) (then (return (i32.const 0))))
    (local.set $t (f64.trunc (local.get $x)))
    (i32.trunc_f64_u (f64.sub (local.get $t)
      (f64.mul (f64.floor (f64.div (local.get $t) (f64.const 65536))) (f64.const 65536)))))
  ;; String.prototype.slice's index: ToIntegerOrInfinity, negative counts from the end, clamp.
  (func $__relIdx (param $x f64) (param $len f64) (result i32)
    (if (f64.ne (local.get $x) (local.get $x)) (then (return (i32.const 0))))
    (local.set $x (f64.trunc (local.get $x)))
    (if (f64.lt (local.get $x) (f64.const 0))
      (then (local.set $x (f64.max (f64.add (local.get $len) (local.get $x)) (f64.const 0))))
      (else (local.set $x (f64.min (local.get $x) (local.get $len)))))
    (i32.trunc_f64_u (local.get $x)))
  (func $__slice (param $a f64) (param $b f64) (param $s externref) (result externref) (local $len f64)
    (local.set $len (f64.convert_i32_u (call $__strLen (local.get $s))))
    (call $__substring (local.get $s)
      (call $__relIdx (local.get $a) (local.get $len)) (call $__relIdx (local.get $b) (local.get $len))))
  ;; Str.codeAt: i >= 0 && i < length ? Some(charCodeAt(i)) : None (the builtin traps out of range).
  (func $__codeAt (param $i f64) (param $s externref) (result anyref)
    (if (result anyref) (i32.and (f64.ge (local.get $i) (f64.const 0))
        (f64.lt (local.get $i) (f64.convert_i32_u (call $__strLen (local.get $s)))))
      (then (struct.new $D1 (i32.const ${someTag}) (struct.new $BoxF64 (f64.convert_i32_u
        (call $__charCodeAt (local.get $s) (i32.trunc_f64_u (local.get $i)))))))
      (else (global.get $ctor_None))))`;

/**
 * Records: \`$Record { shape, fields }\`. Fields sit in canonical order (ascending global
 * label id), so a closed row reads a constant index; \`$Shape\` keeps the sorted label
 * ids (open-row lookup) and the construction order (\`show\` / JS key order).
 */
const RECORD_RUNTIME = `
  ;; Open-row field access: linear scan of the shape's sorted label ids.
  (func $__lookup (param $s (ref $Shape)) (param $id i32) (result i32) (local $ls (ref null $I32s)) (local $i i32)
    (local.set $ls (struct.get $Shape 0 (local.get $s)))
    (loop $next
      (if (i32.eq (array.get $I32s (local.get $ls) (local.get $i)) (local.get $id)) (then (return (local.get $i))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $next))
    (unreachable))
  (func $__getField (param $r (ref $Record)) (param $id i32) (result anyref)
    (array.get $Args (struct.get $Record 1 (local.get $r))
      (call $__lookup (struct.get $Record 0 (local.get $r)) (local.get $id))))
  ;; { ...r, a: x } on an open row. Spread only updates (the type is preserved), so the shape is reused.
  (func $__update (param $r (ref $Record)) (param $ids (ref $I32s)) (param $vs (ref $Args)) (result (ref $Record))
    (local $f (ref null $Args)) (local $n i32) (local $i i32)
    (local.set $n (array.len (struct.get $Record 1 (local.get $r))))
    (local.set $f (array.new $Args (ref.null none) (local.get $n)))
    (array.copy $Args $Args (local.get $f) (i32.const 0) (struct.get $Record 1 (local.get $r)) (i32.const 0) (local.get $n))
    (block $done (loop $next
      (br_if $done (i32.ge_u (local.get $i) (array.len (local.get $ids))))
      (array.set $Args (local.get $f)
        (call $__lookup (struct.get $Record 0 (local.get $r)) (array.get $I32s (local.get $ids) (local.get $i)))
        (array.get $Args (local.get $vs) (local.get $i)))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $next)))
    (struct.new $Record (struct.get $Record 0 (local.get $r)) (ref.as_non_null (local.get $f))))
  (func $__recLen (export "__recLen") (param $v anyref) (result i32)
    (array.len (struct.get $Record 1 (ref.cast (ref $Record) (local.get $v)))))
  ;; Label id / value at construction-order position k.
  (func $__recLabel (export "__recLabel") (param $v anyref) (param $k i32) (result i32) (local $s (ref null $Shape))
    (local.set $s (struct.get $Record 0 (ref.cast (ref $Record) (local.get $v))))
    (array.get $I32s (struct.get $Shape 0 (local.get $s)) (array.get $I32s (struct.get $Shape 1 (local.get $s)) (local.get $k))))
  (func $__recField (export "__recField") (param $v anyref) (param $k i32) (result anyref) (local $r (ref null $Record))
    (local.set $r (ref.cast (ref $Record) (local.get $v)))
    (array.get $Args (struct.get $Record 1 (local.get $r))
      (array.get $I32s (struct.get $Shape 1 (struct.get $Record 0 (local.get $r))) (local.get $k))))`;

/** Number semantics the JS backend gets from `Math`/`%`, rebuilt in wasm. */
const NUMBER_RUNTIME = `
  ;; ECMAScript Math.pow has no wasm instruction: imported from the host.
  (import "env" "pow" (func $__pow (param f64 f64) (result f64)))
  ;; JS \`%\` (truncated fmod). NOT exact: a - trunc(a/b)*b drifts once a/b rounds
  ;; (e.g. 5.5 % 0.1). Exact needs a bit-level fmod port (musl) or a host import.
  (func $__rem (param $a f64) (param $b f64) (result f64)
    (if (result f64) (f64.eq (f64.abs (local.get $b)) (f64.const inf))
      (then (if (result f64) (f64.eq (f64.abs (local.get $a)) (f64.const inf))
        (then (f64.const nan)) (else (local.get $a))))
      (else (f64.copysign
        (f64.sub (local.get $a)
          (f64.mul (f64.trunc (f64.div (local.get $a) (local.get $b))) (local.get $b)))
        (local.get $a)))))
  ;; mochi \`mod\` = ((a % b) + b) % b (runtime.ts), not plain \`%\`.
  (func $__mod (param $a f64) (param $b f64) (result f64)
    (call $__rem (f64.add (call $__rem (local.get $a) (local.get $b)) (local.get $b)) (local.get $b)))
  ;; Math.round: half rounds toward +inf, and (-0.5, -0] rounds to -0.
  (func $__round (param $x f64) (result f64) (local $r f64)
    (local.set $r (f64.floor (local.get $x)))
    (if (f64.ge (f64.sub (local.get $x) (local.get $r)) (f64.const 0.5))
      (then (local.set $r (f64.add (local.get $r) (f64.const 1)))))
    (if (result f64) (f64.eq (local.get $r) (f64.const 0))
      (then (f64.copysign (f64.const 0) (local.get $x))) (else (local.get $r))))
  ;; Math.sign: ±0 and NaN pass through.
  (func $__sign (param $x f64) (result f64)
    (if (result f64) (f64.gt (local.get $x) (f64.const 0)) (then (f64.const 1))
      (else (if (result f64) (f64.lt (local.get $x) (f64.const 0)) (then (f64.const -1))
        (else (local.get $x))))))`;

// ── GC runtime: value types, eval/apply, host reflection ─────────────────────

const xs = (n: number): string =>
  range(n)
    .map((i) => `(local.get $x${i})`)
    .join(" ");
const anyParams = (n: number): string =>
  range(n)
    .map((i) => `(param $x${i} anyref)`)
    .join(" ");
const anyArg = (i: number): Emitted => ({ code: `(local.get $x${i})`, rep: "any" });
const codeCall = (n: number, clo: string, args: string, tail: boolean): string =>
  `(${tail ? "return_call_ref" : "call_ref"} $Code${n} ${clo} ${args} (ref.cast (ref $Code${n}) (struct.get $Closure 0 ${clo})))`;

const gcTypes = (maxCtorArity: number): string =>
  [
    "(type $BoxF64 (struct (field f64)))",
    "(type $Data (sub (struct (field i32))))",
    ...range(maxCtorArity).map(
      (i) =>
        `(type $D${i + 1} (sub final $Data (struct (field i32) ${"(field anyref) ".repeat(i + 1)})))`,
    ),
    "(type $Args (array (mut anyref)))",
    "(type $Closure (sub (struct (field (ref func)) (field i32))))",
    ...range(MAX_ARITY).map(
      (i) =>
        `(type $Code${i + 1} (func (param (ref $Closure)) ${"(param anyref) ".repeat(i + 1)}(result anyref)))`,
    ),
    "(type $Pap (sub final $Closure (struct (field (ref func)) (field i32) (field (ref $Closure)) (field (ref $Args)))))",
    "(type $I32s (array i32))",
    "(type $Shape (struct (field (ref $I32s)) (field (ref $I32s))))",
    "(type $Record (struct (field (ref $Shape)) (field (ref $Args))))",
    "(type $Strs (array externref))",
    // Per-ctor descriptor `show` reads: head text, keyed (custom @tag) flag, arity, field prefixes.
    "(type $CtorDesc (struct (field externref) (field i32) (field i32) (field (ref $Strs))))",
    "(type $CtorDescs (array (ref $CtorDesc)))",
  ]
    .map((t) => `  ${t}`)
    .join("\n");

const applyRuntime = (): string => {
  const papCode = (k: number): string =>
    k === MAX_ARITY - 1
      ? `(ref.func $__pap${k})`
      : `(if (result (ref func)) (i32.eq (local.get $k) (i32.const ${k})) (then (ref.func $__pap${k})) (else ${papCode(k + 1)}))`;
  const nth = (i: number): string => `(array.get $Args (local.get $args) (i32.const ${i}))`;
  const exact = range(MAX_ARITY)
    .map((i) => {
      const n = i + 1;
      const args = range(n).map(nth).join(" ");
      const clo = "(local.get $c)";
      return `(if (i32.eq (local.get $a) (i32.const ${n})) (then
        (if (i32.eq (local.get $n) (i32.const ${n})) (then ${codeCall(n, clo, args, true)}))
        (local.set $r ${codeCall(n, clo, args, false)})))`;
    })
    .join("\n      ");
  const applyN = range(MAX_ARITY).map((i) => {
    const n = i + 1;
    return `  ;; Unknown call with ${n} arg(s): exact arity calls the code, otherwise the generic path.
  (func $__apply${n} (param $f anyref) ${anyParams(n)} (result anyref) (local $c (ref null $Closure))
    (local.set $c (ref.cast (ref $Closure) (local.get $f)))
    (if (i32.eq (struct.get $Closure 1 (local.get $c)) (i32.const ${n}))
      (then ${codeCall(n, "(ref.as_non_null (local.get $c))", xs(n), true)}))
    (return_call $__applyArr (ref.as_non_null (local.get $c)) (array.new_fixed $Args ${n} ${xs(n)})))`;
  });
  const paps = range(MAX_ARITY - 1).map((i) => {
    const k = i + 1;
    const sets = range(k)
      .map(
        (j) =>
          `(array.set $Args (local.get $all) (i32.add (local.get $m) (i32.const ${j})) (local.get $x${j}))`,
      )
      .join(" ");
    return `  ;; A partial application waiting for ${k} more arg(s): append them and re-apply.
  (func $__pap${k} (type $Code${k}) (param $self (ref $Closure)) ${anyParams(k)} (result anyref)
    (local $p (ref null $Pap)) (local $m i32) (local $all (ref null $Args))
    (local.set $p (ref.cast (ref $Pap) (local.get $self)))
    (local.set $m (array.len (struct.get $Pap 3 (local.get $p))))
    (local.set $all (array.new $Args (ref.null none) (i32.add (local.get $m) (i32.const ${k}))))
    (array.copy $Args $Args (local.get $all) (i32.const 0) (struct.get $Pap 3 (local.get $p)) (i32.const 0) (local.get $m))
    ${sets}
    (return_call $__applyArr (struct.get $Pap 2 (local.get $p)) (ref.as_non_null (local.get $all))))`;
  });
  return `
  (elem declare func ${range(MAX_ARITY - 1)
    .map((i) => `$__pap${i + 1}`)
    .join(" ")})
${applyN.join("\n")}
  ;; Eval/apply: fewer args than the arity -> $Pap; exact -> call; more -> call, then apply the rest.
  (func $__applyArr (param $c (ref $Closure)) (param $args (ref $Args)) (result anyref)
    (local $n i32) (local $a i32) (local $k i32) (local $r anyref) (local $rest (ref null $Args))
    (loop $again
      (local.set $n (array.len (local.get $args)))
      (local.set $a (struct.get $Closure 1 (local.get $c)))
      (if (i32.lt_u (local.get $n) (local.get $a)) (then
        (local.set $k (i32.sub (local.get $a) (local.get $n)))
        (return (struct.new $Pap ${papCode(1)} (local.get $k) (local.get $c) (local.get $args)))))
      ${exact}
      (local.set $rest (array.new $Args (ref.null none) (i32.sub (local.get $n) (local.get $a))))
      (array.copy $Args $Args (local.get $rest) (i32.const 0) (local.get $args) (local.get $a)
        (i32.sub (local.get $n) (local.get $a)))
      (local.set $args (ref.as_non_null (local.get $rest)))
      (local.set $c (ref.cast (ref $Closure) (local.get $r)))
      (br $again))
    (unreachable))
${paps.join("\n")}`;
};

/** Exports the host uses to read `any` results (WasmGC structs are opaque to JS). */
const reflectRuntime = (maxCtorArity: number): string => {
  const field = range(maxCtorArity)
    .map((i) => {
      const k = i + 1;
      const picks = range(k)
        .map(
          (j) =>
            `(if (i32.eq (local.get $i) (i32.const ${j})) (then (return (struct.get $D${k} ${j + 1} (ref.cast (ref $D${k}) (local.get $v))))))`,
        )
        .join(" ");
      return `(if (ref.test (ref $D${k}) (local.get $v)) (then ${picks}))`;
    })
    .join("\n    ");
  return `
  ;; 0 unit, 1 bool (i31), 2 number (BoxF64), 3 variant, 4 closure, 5 record, 6 host (string).
  (func $__kind (export "__kind") (param $v anyref) (result i32)
    (if (ref.is_null (local.get $v)) (then (return (i32.const 0))))
    (if (ref.test (ref i31) (local.get $v)) (then (return (i32.const 1))))
    (if (ref.test (ref $BoxF64) (local.get $v)) (then (return (i32.const 2))))
    (if (ref.test (ref $Data) (local.get $v)) (then (return (i32.const 3))))
    (if (ref.test (ref $Closure) (local.get $v)) (then (return (i32.const 4))))
    (if (ref.test (ref $Record) (local.get $v)) (then (return (i32.const 5))))
    (i32.const 6))
  (func $__f64 (export "__f64") (param $v anyref) (result f64)
    (struct.get $BoxF64 0 (ref.cast (ref $BoxF64) (local.get $v))))
  (func $__bool (export "__bool") (param $v anyref) (result i32)
    (i31.get_s (ref.cast (ref i31) (local.get $v))))
  (func $__tag (export "__tag") (param $v anyref) (result i32)
    (struct.get $Data 0 (ref.cast (ref $Data) (local.get $v))))
  (func $__field (export "__field") (param $v anyref) (param $i i32) (result anyref)
    ${field}
    (unreachable))
  (func $__box (export "__box") (param $x f64) (result anyref) (struct.new $BoxF64 (local.get $x)))
  (func $__boxBool (export "__boxBool") (param $x i32) (result anyref) (ref.i31 (local.get $x)))`;
};

// ── per-function emission ────────────────────────────────────────────────────

type Local = { id: string; rep: Rep };
type Scope = ReadonlyMap<string, Local>;
type LoopCtx = { label: string; params: Local[]; rep: Rep };
/** `tail`: the expression's value is the function's return value. `loop`: recur target. */
type Pos = { tail: boolean; loop: LoopCtx | null };
const NON_TAIL: Pos = { tail: false, loop: null };
const TAIL: Pos = { tail: true, loop: null };

type FnSig = FuncExport & { arity: number };
type Module = {
  fns: Map<string, FnSig>;
  globals: Map<string, GlobalExport>;
  ctors: Map<string, CtorInfo>;
  adts: Set<string>;
  typeAt: Map<string, Ty>;
  /** Lambda bodies, closure wrappers and their globals, emitted on demand. */
  out: string[];
  envTypes: string[];
  declared: Set<string>;
  closures: Set<string>;
  nLam: number;
  /** String literal -> imported constant global. */
  strs: Map<string, string>;
  /** Record label -> global id (whole program; fields are laid out by ascending id). */
  labels: Map<string, number>;
  /** Static shape key -> global (shapes only come from literals: spread never adds labels). */
  shapes: Map<string, string>;
  shapeDefs: string[];
  needShow: boolean;
};

const spanKey = (s: Span): string => `${s.start}:${s.end}`;

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/** A string constant: an `importedStringConstants` global whose import name is the text. */
const strConst = (mod: Module, s: string): string => {
  if (LONE_SURROGATE.test(s))
    return unsupported("string literal with a lone surrogate (import names are UTF-8)");
  let g = mod.strs.get(s);
  if (g === undefined) {
    g = `$str_${mod.strs.size}`;
    mod.strs.set(s, g);
  }
  return `(global.get ${g})`;
};

/** WAT string escaping of UTF-8 bytes (`\hh` for anything not plain printable ASCII). */
const watString = (s: string): string =>
  [...new TextEncoder().encode(s)]
    .map((b) =>
      b >= 0x20 && b < 0x7f && b !== 0x22 && b !== 0x5c
        ? String.fromCharCode(b)
        : `\\${b.toString(16).padStart(2, "0")}`,
    )
    .join("");

const labelId = (mod: Module, name: string): number => {
  let id = mod.labels.get(name);
  if (id === undefined) {
    id = mod.labels.size;
    mod.labels.set(name, id);
  }
  return id;
};

/** The static shape global for labels in construction order. */
const shapeGlobal = (mod: Module, ids: readonly number[]): string => {
  const sorted = [...ids].sort((a, b) => a - b);
  const order = ids.map((id) => sorted.indexOf(id));
  const key = `${sorted.join(",")}|${order.join(",")}`;
  let g = mod.shapes.get(key);
  if (g === undefined) {
    g = `$shape_${mod.shapes.size}`;
    mod.shapes.set(key, g);
    const arr = (xs: number[]): string =>
      `(array.new_fixed $I32s ${xs.length} ${xs.map((x) => `(i32.const ${x})`).join(" ")})`;
    mod.shapeDefs.push(
      `  (global ${g} (ref $Shape) (struct.new $Shape ${arr(sorted)} ${arr(order)}))`,
    );
  }
  return g;
};

const hasFn = (ty: Ty): boolean =>
  ty._tag === "TyFn" || (ty._tag === "TyCon" && ty.args.some(hasFn));

class FnEmitter {
  readonly locals: Local[] = [];
  private n = 0;
  constructor(
    private readonly mod: Module,
    /** This function's return rep: a tail call is a `return_call` only when it matches. */
    private readonly ret: Rep,
  ) {}

  fresh(name: string, rep: Rep): Local {
    const local = { id: `$${name}_${this.n++}`, rep };
    this.locals.push(local);
    return local;
  }

  localDecls(): string {
    return this.locals.map((l) => `(local ${l.id} ${wt(l.rep)})`).join(" ");
  }

  label(kind: string): string {
    return `$${kind}_${this.n++}`;
  }

  private tyAt(span: Span): Ty {
    return this.mod.typeAt.get(spanKey(span)) ?? unsupported("missing inferred type");
  }

  private hmTy(span: Span): Rep {
    return repOf(this.tyAt(span), this.mod.adts);
  }

  /** `Str.length` etc.: a field of a capitalised name that is not a local or a ctor. */
  private nsName(e: Expr, scope: Scope): string | null {
    if (e._tag !== "EField" || e.target._tag !== "ERef") return null;
    const ns = e.target.name;
    return /^[A-Z]/.test(ns) && !scope.has(ns) && !this.mod.ctors.has(ns)
      ? `${ns}.${e.name}`
      : null;
  }

  private as(e: Expr, scope: Scope, rep: Rep): string {
    return coerce(this.expr(e, scope, NON_TAIL), rep);
  }

  expr(e: Expr, scope: Scope, pos: Pos): Emitted {
    switch (e._tag) {
      case "ENum":
        return { code: `(f64.const ${f64Lit(e.value)})`, rep: "f64" };
      case "EBool":
        return { code: `(i32.const ${e.value ? 1 : 0})`, rep: "i32" };
      case "EUnit":
        return { code: "(ref.null none)", rep: "any" };
      case "EStr":
        return { code: strConst(this.mod, e.value), rep: "str" };
      case "EInterp": {
        // A template literal: the parts are strings (the checker requires it), joined left to right.
        const parts = e.parts.flatMap((p) =>
          p._tag === "IPLit"
            ? p.value === ""
              ? []
              : [strConst(this.mod, p.value)]
            : [this.as(p.expr, scope, "str")],
        );
        const [head, ...rest] = parts;
        const code = rest.reduce(
          (acc, p) => `(call $__concat ${acc} ${p})`,
          head ?? strConst(this.mod, ""),
        );
        return { code, rep: "str" };
      }
      case "ERecord":
        return this.record(e, scope);
      case "EField": {
        const q = this.nsName(e, scope);
        if (q !== null) return this.ref(q, scope);
        if (e.optional) return unsupported("optional field access `?.`");
        const row = rowOf(this.tyAt(e.target.span));
        const id = labelId(this.mod, e.name);
        const rec = `(ref.cast (ref $Record) ${this.as(e.target, scope, "any")})`;
        // Closed row: the record has exactly these labels, so the slot is the label's rank.
        const code = row.closed
          ? `(array.get $Args (struct.get $Record 1 ${rec}) (i32.const ${row.labels
              .map((l) => labelId(this.mod, l))
              .sort((a, b) => a - b)
              .indexOf(id)}))`
          : `(call $__getField ${rec} (i32.const ${id}))`;
        return { code: coerce({ code, rep: "any" }, this.hmTy(e.span)), rep: this.hmTy(e.span) };
      }
      case "ERef":
        return this.ref(e.name, scope);
      case "ECall":
        return this.call(e.fn, e.args, scope, pos);
      case "EPipe": {
        const right = e.right;
        if (right._tag === "ECall")
          return this.call(
            right.fn,
            e.fast ? [e.left, ...right.args] : [...right.args, e.left],
            scope,
            pos,
          );
        return this.call(right, [e.left], scope, pos);
      }
      case "ETernary": {
        const rep = this.hmTy(e.span);
        const c = this.as(e.cond, scope, "i32");
        const t = coerce(this.expr(e.thenE, scope, pos), rep);
        const f = coerce(this.expr(e.elseE, scope, pos), rep);
        return { code: `(if (result ${wt(rep)}) ${c} (then ${t}) (else ${f}))`, rep };
      }
      case "ELetIn": {
        const v = this.expr(e.value, scope, NON_TAIL);
        if (v.rep === "never") return unsupported("let bound to a diverging expression");
        const local = this.fresh(e.name, v.rep);
        const body = this.expr(e.body, new Map(scope).set(e.name, local), pos);
        const rep = body.rep === "never" ? this.hmTy(e.span) : body.rep;
        return {
          code: `(block (result ${wt(rep)}) (local.set ${local.id} ${v.code}) ${body.code})`,
          rep,
        };
      }
      case "ELoop": {
        const rep = this.hmTy(e.span);
        let inner: Scope = scope;
        const inits: string[] = [];
        const params: Local[] = [];
        for (const p of e.params) {
          const v = this.expr(p.init, inner, NON_TAIL);
          if (v.rep === "never") return unsupported("diverging loop initialiser");
          const local = this.fresh(p.name, v.rep);
          inits.push(`(local.set ${local.id} ${v.code})`);
          params.push(local);
          inner = new Map(inner).set(p.name, local);
        }
        const label = this.label("loop");
        const body = this.expr(e.body, inner, { tail: pos.tail, loop: { label, params, rep } });
        return {
          code: `(block (result ${wt(rep)}) ${inits.join(" ")} (loop ${label} (result ${wt(rep)}) ${coerce(body, rep)}))`,
          rep,
        };
      }
      case "ERecur": {
        const loop = pos.loop ?? unsupported("recur outside loop tail position");
        if (e.args.length !== loop.params.length) return unsupported("recur arity");
        // Evaluate every argument before rebinding any parameter (left to right).
        const temps = e.args.map((a, i) => {
          const param = loop.params[i] as Local;
          const tmp = this.fresh("recur", param.rep);
          return { tmp, param, code: `(local.set ${tmp.id} ${this.as(a, scope, param.rep)})` };
        });
        const sets = temps.map((t) => `(local.set ${t.param.id} (local.get ${t.tmp.id}))`);
        return {
          code: `(block (result ${wt(loop.rep)}) ${temps.map((t) => t.code).join(" ")} ${sets.join(" ")} (br ${loop.label}))`,
          rep: "never",
        };
      }
      case "EMatch":
        return this.match(e, scope, pos);
      case "ELambda":
        return this.lambda(e, scope);
      default:
        return unsupported(`expression ${e._tag}`);
    }
  }

  /** A record literal, or `{ ...r, a: x }` (an update: spread never adds labels in mochi). */
  private record(e: ERecord, scope: Scope): Emitted {
    if (e.spread._tag === "Some") return this.update(e, e.spread.value, scope);
    const ids = e.fields.map((f) => labelId(this.mod, f.name));
    const sorted = [...ids].sort((a, b) => a - b);
    const vals = e.fields.map((f) => this.as(f.value, scope, "any"));
    const shape = shapeGlobal(this.mod, ids);
    // Evaluate in source order; store in canonical order (temps only when they differ).
    let pre = "";
    let slots = vals;
    if (ids.some((id, i) => id !== sorted[i])) {
      const tmps = vals.map((v) => {
        const t = this.fresh("fv", "any");
        pre += `(local.set ${t.id} ${v}) `;
        return t;
      });
      slots = sorted.map((id) => `(local.get ${(tmps[ids.indexOf(id)] as Local).id})`);
    }
    return {
      code: `(block (result anyref) ${pre}(struct.new $Record (global.get ${shape}) (array.new_fixed $Args ${ids.length} ${slots.join(" ")})))`,
      rep: "any",
    };
  }

  private update(e: ERecord, src: Expr, scope: Scope): Emitted {
    const row = rowOf(this.tyAt(src.span));
    const r = this.fresh("rec", "any");
    const rec = `(ref.cast (ref $Record) (local.get ${r.id}))`;
    const ids = e.fields.map((f) => labelId(this.mod, f.name));
    const setR = `(local.set ${r.id} ${this.as(src, scope, "any")})`;
    const vals = e.fields.map((f) => this.as(f.value, scope, "any"));
    if (!row.closed) {
      const idArr = `(array.new_fixed $I32s ${ids.length} ${ids.map((i) => `(i32.const ${i})`).join(" ")})`;
      return {
        code: `(block (result anyref) ${setR} (call $__update ${rec} ${idArr} (array.new_fixed $Args ${vals.length} ${vals.join(" ")})))`,
        rep: "any",
      };
    }
    // Closed row: copy every slot by constant index, new values in place; reuse the shape.
    const tmps = vals.map((v) => ({ t: this.fresh("fv", "any"), v }));
    const rowIds = row.labels.map((l) => labelId(this.mod, l)).sort((a, b) => a - b);
    const slots = rowIds.map((id, k) => {
      const j = ids.indexOf(id);
      return j >= 0
        ? `(local.get ${(tmps[j] as { t: Local }).t.id})`
        : `(array.get $Args (struct.get $Record 1 ${rec}) (i32.const ${k}))`;
    });
    return {
      code: `(block (result anyref) ${setR} ${tmps.map(({ t, v }) => `(local.set ${t.id} ${v})`).join(" ")} (struct.new $Record (struct.get $Record 0 ${rec}) (array.new_fixed $Args ${rowIds.length} ${slots.join(" ")})))`,
      rep: "any",
    };
  }

  /** `show`: static rep picks the formatter; boxed values go through the descriptor-driven `$__show`. */
  private show(arg: Expr, scope: Scope): Emitted {
    if (hasFn(this.tyAt(arg.span))) return unsupported("show on a function (JS prints its source)");
    const v = this.expr(arg, scope, NON_TAIL);
    switch (v.rep) {
      case "f64":
        return { code: `(call $__numStr ${v.code})`, rep: "str" };
      case "i32":
        return {
          code: `(if (result externref) ${v.code} (then ${strConst(this.mod, "true")}) (else ${strConst(this.mod, "false")}))`,
          rep: "str",
        };
      case "str":
        return { code: `(call $__quote ${v.code})`, rep: "str" };
      case "any":
        this.mod.needShow = true;
        return { code: `(call $__show ${v.code})`, rep: "str" };
      default:
        return unsupported("show on a diverging expression");
    }
  }

  /** A name used as a value: local, global, or a first-class function / ctor / operator. */
  private ref(name: string, scope: Scope): Emitted {
    const local = scope.get(name);
    if (local) return { code: `(local.get ${local.id})`, rep: local.rep };
    const ctor = this.mod.ctors.get(name);
    if (ctor)
      return ctor.arity === 0
        ? { code: `(global.get $ctor_${name})`, rep: "any" }
        : this.closureOf(`c_${name}`, ctor.arity, () =>
            this.construct(
              ctor,
              range(ctor.arity).map((i) => anyArg(i).code),
            ),
          );
    const fn = this.mod.fns.get(name);
    if (fn)
      return this.closureOf(`f_${name}`, fn.arity, () => ({
        code: `(call $f_${name} ${fn.params.map((r, i) => coerce(anyArg(i), r)).join(" ")})`,
        rep: fn.result,
      }));
    const g = this.mod.globals.get(name);
    if (g) return { code: `(global.get $g_${name})`, rep: g.rep };
    if (name === "show")
      return this.closureOf("i_show", 1, () => {
        this.mod.needShow = true;
        return { code: "(call $__show (local.get $x0))", rep: "str" };
      });
    const intr = INTRINSICS.get(name);
    if (intr)
      return this.closureOf(`i_${name}`, intr.params.length, () => ({
        code: intr.op(intr.params.map((r, i) => coerce(anyArg(i), r))),
        rep: intr.result,
      }));
    return unsupported(`reference to \`${name}\` (not in the Stage 0 subset)`);
  }

  /**
   * A static closure over a known callee: one wrapper with the uniform `$CodeN`
   * signature (unbox args, call, box result) and one immutable global holding it.
   */
  private closureOf(key: string, arity: number, body: () => Emitted): Emitted {
    if (arity > MAX_ARITY) return unsupported(`closure of arity ${arity} > ${MAX_ARITY}`);
    if (!this.mod.closures.has(key)) {
      this.mod.closures.add(key);
      this.mod.out.push(
        `  (func $w_${key} (type $Code${arity}) (param $self (ref $Closure)) ${anyParams(arity)} (result anyref)\n    ${coerce(body(), "any")})`,
        `  (global $clo_${key} (ref $Closure) (struct.new $Closure (ref.func $w_${key}) (i32.const ${arity})))`,
      );
    }
    return { code: `(global.get $clo_${key})`, rep: "any" };
  }

  private construct(ctor: CtorInfo, args: string[]): Emitted {
    return {
      code: `(struct.new $D${ctor.arity} (i32.const ${ctor.tag}) ${args.join(" ")})`,
      rep: "any",
    };
  }

  private call(fn: Expr, args: Expr[], scope: Scope, pos: Pos): Emitted {
    if (args.length === 0) return unsupported("nullary call `f()`");
    const qualified = this.nsName(fn, scope);
    if (qualified !== null) return this.intrinsicCall(qualified, args, scope, pos);
    if (fn._tag !== "ERef" || scope.has(fn.name))
      return this.apply(this.expr(fn, scope, NON_TAIL), args, scope, pos);
    const name = fn.name;
    const ctor = this.mod.ctors.get(name);
    if (ctor) {
      if (args.length === ctor.arity)
        return this.construct(
          ctor,
          args.map((a) => this.as(a, scope, "any")),
        );
      return this.apply(this.ref(name, scope), args, scope, pos);
    }
    const target = this.mod.fns.get(name);
    if (target) {
      // Short: a $Pap over the static closure. Exact: direct. Long: direct, then apply the rest.
      if (args.length < target.arity) return this.apply(this.ref(name, scope), args, scope, pos);
      const rest = args.slice(target.arity);
      const tail = pos.tail && rest.length === 0 && target.result === this.ret;
      const direct = target.params.map((r, i) => this.as(args[i] as Expr, scope, r)).join(" ");
      const called: Emitted = {
        code: `(${tail ? "return_call" : "call"} $f_${name} ${direct})`,
        rep: tail ? "never" : target.result,
      };
      return rest.length === 0 ? called : this.apply(called, rest, scope, pos);
    }
    if (this.mod.globals.has(name)) return this.apply(this.ref(name, scope), args, scope, pos);
    return this.intrinsicCall(name, args, scope, pos);
  }

  private intrinsicCall(name: string, args: Expr[], scope: Scope, pos: Pos): Emitted {
    if (name === "eq") return this.eq(args, scope);
    if (name === "show" && args.length === 1) return this.show(args[0] as Expr, scope);
    const intr = INTRINSICS.get(name);
    if (intr) {
      if (args.length !== intr.params.length)
        return this.apply(this.ref(name, scope), args, scope, pos);
      const emitted = args.map((a, i) => this.as(a, scope, intr.params[i] as Rep));
      return { code: intr.op(emitted), rep: intr.result };
    }
    return unsupported(`call to \`${name}\` (not in the Stage 0 subset)`);
  }

  /** `==` on a statically number/bool type; structural eq on heap values needs descriptors. */
  private eq(args: Expr[], scope: Scope): Emitted {
    if (args.length !== 2) return unsupported("partial application of eq");
    const [a, b] = args as [Expr, Expr];
    const ty = this.mod.typeAt.get(spanKey(a.span));
    const rep = ty === undefined ? this.expr(a, scope, NON_TAIL).rep : repOf(ty, this.mod.adts);
    if (rep === "any")
      return unsupported(
        "structural `eq` on boxed values (needs ctor descriptors, Stage 1); polymorphic eq is rejected for the same reason",
      );
    if (rep === "never") return unsupported("eq on a diverging expression");
    if (rep === "str")
      return {
        code: `(call $__strEq ${this.as(a, scope, rep)} ${this.as(b, scope, rep)})`,
        rep: "i32",
      };
    return {
      code: `(${rep}.eq ${this.as(a, scope, rep)} ${this.as(b, scope, rep)})`,
      rep: "i32",
    };
  }

  /** Unknown callee: eval/apply through `$__applyN`, in chunks of at most MAX_ARITY args. */
  private apply(f: Emitted, args: Expr[], scope: Scope, pos: Pos): Emitted {
    let code = coerce(f, "any");
    let tail = false;
    for (let i = 0; i < args.length; i += MAX_ARITY) {
      const chunk = args.slice(i, i + MAX_ARITY);
      tail = pos.tail && i + MAX_ARITY >= args.length && this.ret === "any";
      const as = chunk.map((a) => this.as(a, scope, "any")).join(" ");
      code = `(${tail ? "return_call" : "call"} $__apply${chunk.length} ${code} ${as})`;
    }
    return { code, rep: tail ? "never" : "any" };
  }

  /** Closure conversion: captured locals are copied into a fresh `$Env_k` subtype of `$Closure`. */
  private lambda(e: ELambda, scope: Scope): Emitted {
    const { params, body } = flatten(e);
    if (params.length > MAX_ARITY)
      return unsupported(`lambda arity ${params.length} > ${MAX_ARITY}`);
    const names = params.map(paramName);
    const caps = [...refNames(body, new Set())]
      .filter((n) => scope.has(n) && !names.includes(n))
      .map((n) => [n, scope.get(n) as Local] as const);
    const k = this.mod.nLam++;
    const fname = `$lam_${k}`;
    const env = caps.length === 0 ? "$Closure" : `$Env_${k}`;
    if (caps.length > 0)
      this.mod.envTypes.push(
        `  (type $Env_${k} (sub final $Closure (struct (field (ref func)) (field i32) ${caps.map(([, l]) => `(field ${wt(l.rep)})`).join(" ")})))`,
      );
    const em = new FnEmitter(this.mod, "any");
    const inner = new Map<string, Local>();
    names.forEach((n, i) => {
      inner.set(n, { id: `$x${i}`, rep: "any" });
    });
    const loads = caps.map(([n, l], i) => {
      const local = em.fresh(n, l.rep);
      inner.set(n, local);
      return `(local.set ${local.id} (struct.get ${env} ${i + 2} (ref.cast (ref ${env}) (local.get $self))))`;
    });
    const b = coerce(em.expr(body, inner, TAIL), "any");
    this.mod.out.push(
      `  (func ${fname} (type $Code${names.length}) (param $self (ref $Closure)) ${anyParams(names.length)} (result anyref) ${em.localDecls()}\n    ${loads.join(" ")}\n    ${b})`,
    );
    this.mod.declared.add(fname);
    return {
      code: `(struct.new ${env} (ref.func ${fname}) (i32.const ${names.length}) ${caps.map(([, l]) => `(local.get ${l.id})`).join(" ")})`,
      rep: "any",
    };
  }

  /** Linear arms: each arm is a block that branches past itself when its test fails. */
  private match(e: EMatch, scope: Scope, pos: Pos): Emitted {
    const rep = this.hmTy(e.span);
    const s = this.expr(e.scrutinee, scope, NON_TAIL);
    if (s.rep === "never") return unsupported("diverging scrutinee");
    const scrut = this.fresh("scrut", s.rep);
    const done = this.label("match");
    const arms = e.arms.map((arm) => {
      const skip = this.label("arm");
      const { steps, binds } = this.pattern(arm.pattern, scrut, skip);
      const armScope = new Map(scope);
      for (const [k, v] of binds) armScope.set(k, v);
      const guard =
        arm.guard._tag === "Some"
          ? `(br_if ${skip} (i32.eqz ${this.as(arm.guard.value, armScope, "i32")}))`
          : "";
      const body = coerce(this.expr(arm.body, armScope, pos), rep);
      return `(block ${skip} ${steps.join(" ")} ${guard} (br ${done} ${body}))`;
    });
    return {
      code: `(block ${done} (result ${wt(rep)}) (local.set ${scrut.id} ${s.code}) ${arms.join(" ")} (unreachable))`,
      rep,
    };
  }

  /**
   * A pattern as straight-line `steps` that `br` to `skip` on mismatch (and load
   * ctor fields into locals for nested patterns), plus the names it binds.
   */
  private pattern(
    p: Pattern,
    v: Local,
    skip: string,
  ): { steps: string[]; binds: [string, Local][] } {
    const get: Emitted = { code: `(local.get ${v.id})`, rep: v.rep };
    switch (p._tag) {
      case "PWild":
      case "PUnit":
        return { steps: [], binds: [] };
      case "PBind":
        return { steps: [], binds: [[p.name, v]] };
      case "PLit":
        return {
          steps: [
            `(br_if ${skip} (i32.eqz (f64.eq ${coerce(get, "f64")} (f64.const ${f64Lit(p.value)}))))`,
          ],
          binds: [],
        };
      case "PStr":
        return {
          steps: [
            `(br_if ${skip} (i32.eqz (call $__strEq ${coerce(get, "str")} ${strConst(this.mod, p.value)})))`,
          ],
          binds: [],
        };
      case "PBool": {
        const b = coerce(get, "i32");
        return { steps: [`(br_if ${skip} ${p.value ? `(i32.eqz ${b})` : b})`], binds: [] };
      }
      case "PAs": {
        const inner = this.pattern(p.pat, v, skip);
        return { steps: inner.steps, binds: [...inner.binds, [p.name, v]] };
      }
      case "PCtor": {
        const ctor = this.mod.ctors.get(p.ctor) ?? unsupported(`constructor ${p.ctor}`);
        if (p.args.length !== ctor.arity) return unsupported(`${p.ctor} pattern arity`);
        const any = coerce(get, "any");
        const steps = [
          `(br_if ${skip} (i32.ne (struct.get $Data 0 (ref.cast (ref $Data) ${any})) (i32.const ${ctor.tag})))`,
        ];
        const binds: [string, Local][] = [];
        p.args.forEach((sub, j) => {
          if (sub._tag === "PWild") return;
          const fld = this.fresh("fld", "any");
          steps.push(
            `(local.set ${fld.id} (struct.get $D${ctor.arity} ${j + 1} (ref.cast (ref $D${ctor.arity}) ${any})))`,
          );
          const inner = this.pattern(sub, fld, skip);
          steps.push(...inner.steps);
          binds.push(...inner.binds);
        });
        return { steps, binds };
      }
      case "POr": {
        const ok = this.label("or");
        const alts = p.alts.map((a) => {
          const fail = this.label("alt");
          return { fail, ...this.pattern(a, v, fail) };
        });
        // Every alternative binds the same names (checked by the front end): copy each
        // alternative's binding into one shared local before leaving the or-block.
        const shared = (alts[0]?.binds ?? []).map(
          ([n, l]) => [n, this.fresh(n, l.rep)] as [string, Local],
        );
        const tries = alts.map((a) => {
          const own = new Map(a.binds);
          const copies = shared.map(([n, l]) => {
            const from = own.get(n) ?? unsupported(`or-pattern alternative without \`${n}\``);
            return `(local.set ${l.id} ${coerce({ code: `(local.get ${from.id})`, rep: from.rep }, l.rep)})`;
          });
          return `(block ${a.fail} ${a.steps.join(" ")} ${copies.join(" ")} (br ${ok}))`;
        });
        return { steps: [`(block ${ok} ${tries.join(" ")} (br ${skip}))`], binds: shared };
      }
      default:
        return unsupported(`pattern ${p._tag}`);
    }
  }
}

// ── module ───────────────────────────────────────────────────────────────────

const typeTable = (typed: Typed): Map<string, Ty> =>
  new Map(typed.types.map((t) => [spanKey(t.span), t.ty]));

/** Prelude variants, shaped like `runtime.ts` builds them. */
const PRELUDE_TYPES: readonly { name: string; ctors: [string, string[]][] }[] = [
  {
    name: "Option",
    ctors: [
      ["None", []],
      ["Some", ["value"]],
    ],
  },
  {
    name: "Result",
    ctors: [
      ["Ok", ["value"]],
      ["Err", ["error"]],
    ],
  },
];

/**
 * `show` for boxed values, read off descriptors (whole program, so they are static
 * tables): `$__ctorDescs[tag]` and `$__labelNames[label id]`. Mirrors runtime.ts `show`:
 * `_tag` variants print `Name(a, b)`; custom-`@tag` ones and records print `{ k: v }`.
 */
const showRuntime = (mod: Module, ctors: readonly CtorInfo[]): string => {
  const s = (text: string): string => strConst(mod, text);
  const descs = ctors.map((c) => {
    const keyed = c.tagKey !== "_tag";
    const head = keyed ? `{ ${c.tagKey}: ${JSON.stringify(c.tagLit)}` : c.tagLit;
    const prefixes = keyed ? c.fields.map((f) => s(`, ${f}: `)) : [];
    return `(struct.new $CtorDesc ${s(head)} (i32.const ${keyed ? 1 : 0}) (i32.const ${c.arity}) (array.new_fixed $Strs ${prefixes.length} ${prefixes.join(" ")}))`;
  });
  const labelNames = [...mod.labels.keys()].map(s);
  const concat = (a: string, b: string): string => `(call $__concat ${a} ${b})`;
  return `
  (global $__ctorDescs (ref $CtorDescs) (array.new_fixed $CtorDescs ${descs.length} ${descs.join(" ")}))
  (global $__labelNames (ref $Strs) (array.new_fixed $Strs ${labelNames.length} ${labelNames.join(" ")}))
  (func $__show (param $v anyref) (result externref)
    (if (ref.is_null (local.get $v)) (then (return ${s("undefined")})))
    (if (ref.test (ref i31) (local.get $v)) (then (return
      (if (result externref) (i31.get_s (ref.cast (ref i31) (local.get $v))) (then ${s("true")}) (else ${s("false")})))))
    (if (ref.test (ref $BoxF64) (local.get $v))
      (then (return (call $__numStr (struct.get $BoxF64 0 (ref.cast (ref $BoxF64) (local.get $v)))))))
    (if (ref.test (ref $Data) (local.get $v)) (then (return (call $__showData (ref.cast (ref $Data) (local.get $v))))))
    (if (ref.test (ref $Record) (local.get $v)) (then (return (call $__showRecord (ref.cast (ref $Record) (local.get $v))))))
    ;; JS prints a function's source text; the spike cannot match it.
    (if (ref.test (ref $Closure) (local.get $v)) (then (return ${s("<fn>")})))
    (call $__quote (extern.convert_any (local.get $v))))
  (func $__showData (param $d (ref $Data)) (result externref)
    (local $desc (ref null $CtorDesc)) (local $n i32) (local $i i32) (local $acc externref) (local $keyed i32)
    (local.set $desc (array.get $CtorDescs (global.get $__ctorDescs) (struct.get $Data 0 (local.get $d))))
    (local.set $acc (struct.get $CtorDesc 0 (local.get $desc)))
    (local.set $keyed (struct.get $CtorDesc 1 (local.get $desc)))
    (local.set $n (struct.get $CtorDesc 2 (local.get $desc)))
    (if (i32.eqz (local.get $keyed)) (then
      (if (i32.eqz (local.get $n)) (then (return (local.get $acc))))
      (local.set $acc ${concat("(local.get $acc)", s("("))})))
    (block $done (loop $next
      (br_if $done (i32.ge_u (local.get $i) (local.get $n)))
      (if (local.get $keyed)
        (then (local.set $acc ${concat("(local.get $acc)", "(array.get $Strs (struct.get $CtorDesc 3 (local.get $desc)) (local.get $i))")}))
        (else (if (local.get $i) (then (local.set $acc ${concat("(local.get $acc)", s(", "))})))))
      (local.set $acc ${concat("(local.get $acc)", "(call $__show (call $__field (local.get $d) (local.get $i)))")})
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $next)))
    ${concat("(local.get $acc)", `(if (result externref) (local.get $keyed) (then ${s(" }")}) (else ${s(")")}))`)})
  (func $__showRecord (param $r (ref $Record)) (result externref)
    (local $sh (ref null $Shape)) (local $f (ref null $Args)) (local $n i32) (local $k i32) (local $pos i32) (local $acc externref)
    (local.set $sh (struct.get $Record 0 (local.get $r)))
    (local.set $f (struct.get $Record 1 (local.get $r)))
    (local.set $n (array.len (local.get $f)))
    ;; JS: String({}) for a key-less object.
    (if (i32.eqz (local.get $n)) (then (return ${s("[object Object]")})))
    (local.set $acc ${s("{ ")})
    (block $done (loop $next
      (br_if $done (i32.ge_u (local.get $k) (local.get $n)))
      (if (local.get $k) (then (local.set $acc ${concat("(local.get $acc)", s(", "))})))
      (local.set $pos (array.get $I32s (struct.get $Shape 1 (local.get $sh)) (local.get $k)))
      (local.set $acc ${concat(
        concat(
          "(local.get $acc)",
          "(array.get $Strs (global.get $__labelNames) (array.get $I32s (struct.get $Shape 0 (local.get $sh)) (local.get $pos)))",
        ),
        s(": "),
      )})
      (local.set $acc ${concat("(local.get $acc)", "(call $__show (array.get $Args (local.get $f) (local.get $pos)))")})
      (local.set $k (i32.add (local.get $k) (i32.const 1)))
      (br $next)))
    ${concat("(local.get $acc)", s(" }"))})`;
};

type SType = Extract<Stmt, { _tag: "SType" }>;
type SLet = Extract<Stmt, { _tag: "SLet" }>;

const collectCtors = (types: SType[]): { ctors: Map<string, CtorInfo>; adts: Set<string> } => {
  const ctors = new Map<string, CtorInfo>();
  const adts = new Set<string>();
  const add = (name: string, fields: string[], tagKey: string, tagLit: string): void => {
    ctors.set(name, { name, tag: ctors.size, arity: fields.length, tagKey, tagLit, fields });
  };
  for (const t of PRELUDE_TYPES) {
    adts.add(t.name);
    for (const [name, fields] of t.ctors) add(name, fields, "_tag", name);
  }
  for (const t of types) {
    // Record aliases are expanded by the type checker; only variants need ctors.
    if (t.ctors.length === 0) continue;
    adts.add(t.name);
    for (const c of t.ctors)
      add(
        c.name,
        c.fields.map((f, i) => (f.name._tag === "Some" ? f.name.value : `_${i}`)),
        c.tagKey,
        c.tagLit,
      );
  }
  return { ctors, adts };
};

const emitModule = (stmts: Stmt[], typed: Typed): EmitOutput => {
  const types = stmts.filter((s): s is SType => s._tag === "SType");
  const lets = stmts
    .filter((s) => s._tag !== "SType")
    .map((s) =>
      s._tag === "SLet" ? s : unsupported(`top-level ${s._tag} (only \`let\`/\`type\` in Stage 0)`),
    );
  const { ctors, adts } = collectCtors(types);
  const mod: Module = {
    fns: new Map(),
    globals: new Map(),
    ctors,
    adts,
    typeAt: typeTable(typed),
    out: [],
    envTypes: [],
    declared: new Set(),
    closures: new Set(),
    nLam: 0,
    strs: new Map(),
    labels: new Map(),
    shapes: new Map(),
    shapeDefs: [],
    needShow: false,
  };
  // Pass 1: signatures, so bodies can call forward (mutual recursion).
  const tyOf = (s: SLet): Ty =>
    (typed.env.get(s.name) ?? unsupported(`no scheme for ${s.name}`)).ty;
  for (const s of lets) {
    const ty = tyOf(s);
    if (s.value._tag === "ELambda") {
      const arity = flatten(s.value).params.length;
      const sig = signatureOf(ty, arity, adts);
      mod.fns.set(s.name, { kind: "func", name: s.name, arity, ...sig });
    } else mod.globals.set(s.name, { kind: "global", name: s.name, rep: repOf(ty, adts) });
  }
  // Pass 2: bodies. Constants initialise in source order from the start function.
  const funcs: string[] = [];
  const inits: string[] = [];
  const startEm = new FnEmitter(mod, "any");
  for (const s of lets) {
    const value = s.value;
    if (value._tag === "ELambda") {
      const sig = mod.fns.get(s.name) as FnSig;
      const em = new FnEmitter(mod, sig.result);
      const scope = new Map<string, Local>();
      const flat = flatten(value);
      const params = flat.params.map((p, i) => {
        const local = { id: `$p${i}`, rep: sig.params[i] as Rep };
        scope.set(paramName(p), local);
        return `(param ${local.id} ${wt(local.rep)})`;
      });
      const body = coerce(em.expr(flat.body, scope, TAIL), sig.result);
      funcs.push(
        `  (func $f_${s.name} ${params.join(" ")} (result ${wt(sig.result)}) ${em.localDecls()}\n    ${body})\n  (export "${s.name}" (func $f_${s.name}))`,
      );
    } else {
      const g = mod.globals.get(s.name) as GlobalExport;
      const zero =
        g.rep === "f64" ? "(f64.const 0)" : g.rep === "i32" ? "(i32.const 0)" : "(ref.null none)";
      funcs.push(
        `  (global $g_${s.name} (mut ${wt(g.rep)}) ${zero})\n  (export "${s.name}" (global $g_${s.name}))`,
      );
      inits.push(
        `(global.set $g_${s.name} ${coerce(startEm.expr(value, new Map(), NON_TAIL), g.rep)})`,
      );
    }
  }
  const start =
    inits.length === 0
      ? ""
      : `  (func $__start ${startEm.localDecls()}\n    ${inits.join("\n    ")})\n  (start $__start)`;
  const ctorList = [...ctors.values()].sort((a, b) => a.tag - b.tag);
  const maxCtorArity = Math.max(0, ...ctorList.map((c) => c.arity));
  const singletons = ctorList
    .filter((c) => c.arity === 0)
    .map((c) => `  (global $ctor_${c.name} (ref $Data) (struct.new $Data (i32.const ${c.tag})))`);
  const declare =
    mod.declared.size === 0 ? "" : `  (elem declare func ${[...mod.declared].join(" ")})`;
  const tagOf = (name: string): number => (ctors.get(name) as CtorInfo).tag;
  // Last: it interns the descriptor strings and label names the string imports must list.
  const show = mod.needShow ? showRuntime(mod, ctorList) : "";
  const strImports = [...mod.strs].map(
    ([s, g]) => `  (import "'" "${watString(s)}" (global ${g} (ref extern)))`,
  );
  const wat = [
    "(module",
    // One rec group: binaryen parses with GC off, and two distinct groups that only
    // differ in which struct a `ref` field points at ($Shape vs $Record) are rejected
    // as "identical after binary writing". It also makes every type nominal-like.
    "  (rec",
    gcTypes(maxCtorArity),
    ...mod.envTypes,
    "  )",
    STRING_IMPORTS,
    ...strImports,
    NUMBER_RUNTIME,
    stringHelpers(tagOf("Some")),
    RECORD_RUNTIME,
    ...mod.shapeDefs,
    show,
    applyRuntime(),
    reflectRuntime(maxCtorArity),
    ...singletons,
    declare,
    ...mod.out,
    ...funcs,
    `${start})`,
    "",
  ].join("\n");
  return {
    wat,
    exports: [...mod.fns.values(), ...mod.globals.values()],
    ctors: ctorList,
    labels: [...mod.labels.keys()],
  };
};

export type EmitError =
  | { kind: "frontend"; diagnostics: unknown[] }
  | { kind: "unsupported"; message: string };

/** mochi source -> WAT, or why the spike cannot lower it. */
export const emitWat = (src: string): Result<EmitOutput, EmitError> => {
  const typed = typedProgram(src);
  if (typed._tag === "Err") return err({ kind: "frontend", diagnostics: typed.error });
  const [stmts, info] = typed.value;
  try {
    return ok(emitModule(stmts, info));
  } catch (e) {
    if (e instanceof Unsupported) return err({ kind: "unsupported", message: e.message });
    throw e;
  }
};
