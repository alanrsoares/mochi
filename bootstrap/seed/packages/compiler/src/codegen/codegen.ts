import type { Ctor, Expr, LamParam, Stmt } from "../ast/ast";
import type { SpanAt, Ty } from "../infer/types";
import type { PErr } from "../parser/parser";
import type { CtorFactoryTs, ParamAnnots } from "./gen-opts";
import type { GCtx } from "./gen-ctx";

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_concat,
  _Array_flatMap,
  _Array_get,
  _Array_prepend,
  _List_concat,
  _Map_get,
  _Map_getOr,
  _Map_keys,
  _Map_set,
  _Option_isSome,
  _Option_match,
  _Option_unwrapOr,
  _PMap,
  _PSet,
  _P_MIN,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Set_toArray,
  _Set_union,
  _Str_join,
  _Str_split,
  _Str_startsWith,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
  _list,
  _pBits,
  _pEmpty,
  _pFind,
  _pFindIn,
  _pFrom,
  _pHash,
  _pIns,
  _pLeaves,
  _pMix,
  _pOrder,
  _pPut,
  _pSame,
  _setAdd,
  _tuple,
  add,
  concat,
  filter,
  length,
  map,
  reduce,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Gen from "./gen-ctx";
import { arrTempKey, someOf } from "./pattern";
import { localBinderNames } from "../infer/local-names";
import { ctorKeysFromStmts, seedBuiltinCtorKeys } from "../ast/ctors";
import { isPrimTy, jsGenOpts, primOperandAt } from "./gen-opts";
import { hook2, tempName } from "./gen-ctx";
import { collapseLambda } from "./lam-params";
import { tailLoops } from "./loops";
import { usesMatchLib } from "./forms";
import { genExtern, genImport, genType, jsDoc } from "./decls";
import { boundNames, collectValueRefs } from "./refs";
import {
  noOpAliases,
  opAliasPreamble,
  opUses,
  preludePreamble,
  runtimeRefNames,
  withOpAliases,
} from "./helpers";
import { genArrow, genExpr } from "./expr";
const exportLine: (l: string) => string = (l: string) => `export ${l}`;
/**
 * Arity of a top-level `let` that gets a raw twin (ADR 0149): a lambda whose
 * collapsed spine has >= 2 plain params, bound under a name no local binder
 * reuses anywhere in the module (so a call by that name is always this one).
 */
const rawArityOf = (locals: Set<string>, s: Stmt): Option<number> =>
  ((_v) =>
    _v._tag === "SLet" &&
    _v.value._tag === "ELambda" &&
    (({ name, value: { params, body } }) => !_Str_startsWith("$", name) && !_Set_has(name, locals))(
      _v as Extract<Stmt, { _tag: "SLet" }> & {
        value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
      },
    )
      ? (({ name, value: { params, body } }) =>
          (([cparams, , fills]: [LamParam[], Expr, { labVar: string; labs: LamParam[] }[]]) =>
            length(cparams) >= 2 && length(fills) === 0
              ? (Some(length(cparams)) as Option<number>)
              : (None as Option<number>))(collapseLambda(params, body)))(
          _v as Extract<Stmt, { _tag: "SLet" }> & {
            value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
          },
        )
      : (None as Option<number>))(s);
const arityTable = (locals: Set<string>, stmts: Stmt[]): Map<string, number> =>
  reduce(
    _curry(2, (acc: Map<string, number>, s: Stmt) =>
      ((_v) =>
        _v._tag === "SLet" &&
        _v.value._tag === "ELambda" &&
        (({ name, value: { params, body } }) =>
          !_Str_startsWith("$", name) && !_Set_has(name, locals))(
          _v as Extract<Stmt, { _tag: "SLet" }> & {
            value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
          },
        )
          ? (({ name, value: { params, body } }) =>
              (([cparams, , fills]: [LamParam[], Expr, { labVar: string; labs: LamParam[] }[]]) =>
                length(fills) === 0 ? _Map_set(name, length(cparams), acc) : acc)(
                collapseLambda(params, body),
              ))(
              _v as Extract<Stmt, { _tag: "SLet" }> & {
                value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
              },
            )
          : _v._tag === "SLet" &&
              _v.value._tag === "ERef" &&
              (({ name, value: { name: target } }) =>
                !_Str_startsWith("$", name) && !_Set_has(name, locals))(
                _v as Extract<Stmt, { _tag: "SLet" }> & {
                  value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ERef" }>;
                },
              )
            ? (({ name, value: { name: target } }) =>
                _Option_match(
                  _Map_get(target, acc),
                  () => acc,
                  (n) => _Map_set(name, n, acc),
                ))(
                _v as Extract<Stmt, { _tag: "SLet" }> & {
                  value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ERef" }>;
                },
              )
            : acc)(s),
    ),
    new Map<string, number>(),
    stmts,
  );
/**
 * The backend may decline a twin: the JS backend has no `annotateRaw` hook
 * and takes every eligible function; the TS backend's hook answers `None` for
 * a binding it cannot annotate strict-clean.
 */
const rawTwinAllowed = (ctx: GCtx, name: string, value: Expr): boolean =>
  _Option_match(
    ctx.annotateRaw,
    () => true,
    (h) => _Option_isSome(h(name, value)),
  );
/**
 * Register a raw twin for every eligible top-level function. The raw name
 * goes through `tempName`, so it cannot capture a bound name or value ref.
 */
const withRawTwins = (ctx: GCtx, locals: Set<string>, stmts: Stmt[], i: number): GCtx =>
  _Option_match(
    _Array_get(i, stmts),
    () => ctx,
    (s) =>
      ((_v) =>
        _v[0]._tag === "SLet" &&
        _v[1]._tag === "Some" &&
        (([{ name, value }, { value: n }]) => rawTwinAllowed(ctx, name, value))(
          _v as [
            Extract<[Stmt, Option<number>][0], { _tag: "SLet" }>,
            Extract<[Stmt, Option<number>][1], { _tag: "Some" }>,
          ],
        )
          ? (([{ name, value }, { value: n }]) =>
              ((next: GCtx) => withRawTwins(next, locals, stmts, i + 1))({
                ...ctx,
                rawNames: _Map_set(name, tempName(ctx, `${name}$`), ctx.rawNames),
                rawArity: _Map_set(name, n, ctx.rawArity),
              }))(
              _v as [
                Extract<[Stmt, Option<number>][0], { _tag: "SLet" }>,
                Extract<[Stmt, Option<number>][1], { _tag: "Some" }>,
              ],
            )
          : withRawTwins(ctx, locals, stmts, i + 1))(_tuple(s, rawArityOf(locals, s))),
  );
const genStmt = (ctx: GCtx, s: Stmt): string => {
  const $match = s;
  switch ($match._tag) {
    case "SError": {
      const { span: sp } = $match;
      return `throw new Error("codegen invariant: error node reached codegen at ${show(sp.start)}");`;
    }
    case "SImport": {
      return genImport(s, ctx.moduleExt);
    }
    case "SImportNs": {
      return genImport(s, ctx.moduleExt);
    }
    case "SType": {
      const { exported } = $match;
      const decls: string = genType(ctx, s);
      return decls === ""
        ? ""
        : exported
          ? _Str_join("\n", map(exportLine, _Str_split("\n", decls)))
          : decls;
    }
    case "SExtern": {
      const { name, exported, doc } = $match;
      const docComment: string = ctx.docs ? jsDoc(doc) : "";
      return exported
        ? `${docComment}${genExtern(s)}
export { ${name} };`
        : `${docComment}${genExtern(s)}`;
    }
    case "SLet": {
      const { name, value, exported, doc } = $match;
      const doExport: boolean = exported && !_Str_startsWith("$", name);
      const docComment: string = ctx.docs && !_Str_startsWith("$", name) ? jsDoc(doc) : "";
      const annot: string = _Option_unwrapOr("", hook2(ctx.annotateLet, name, value));
      const head: string = `${docComment}${doExport ? "export " : ""}const ${name}${annot} = `;
      return ((_v) =>
        _v[0]._tag === "Some" && _v[1]._tag === "ELambda"
          ? (([{ value: raw }, { params, body, span: sp }]) =>
              (([arrow, arity]: [string, number]) =>
                !exported && !_Set_has(name, ctx.publicRefs)
                  ? `${docComment}const ${raw} = ${arrow};`
                  : `const ${raw} = ${arrow};
${head}_curry(${show(arity)}, ${raw});`)(
                genArrow(
                  ctx,
                  params,
                  body,
                  sp,
                  _Option_unwrapOr("", hook2(ctx.annotateRaw, name, value)),
                ),
              ))(
              _v as [
                Extract<[Option<string>, Expr][0], { _tag: "Some" }>,
                Extract<[Option<string>, Expr][1], { _tag: "ELambda" }>,
              ],
            )
          : `${head}${genExpr(ctx, value)};`)(_tuple(_Map_get(name, ctx.rawNames), value));
    }
    case "SExpr": {
      const { value } = $match;
      return `${genExpr(ctx, value)};`;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genStmtAllFrom = (ctx: GCtx, stmts: Stmt[], i: number): string[] =>
  _Option_match(
    _Array_get(i, stmts),
    () => [] as string[],
    (s) => _Array_prepend(genStmt(ctx, s), genStmtAllFrom(ctx, stmts, i + 1)),
  );
/**
 * `useRuntime`: inline the prelude builtins the program uses, so the emitted
 * module runs standalone. `ns`/`jsDefs`/`runtimeDeps` are the TS prelude's
 * `namespaceRuntime`/`preludeJsDefs`/`runtimeDeps` tables, converted to
 * mochi Maps — the same tables the TS codegen consults, not a fork of them.
 * Emit one program under explicit backend options. The JS backend calls
 * `codegen` (all hooks `None`); the TS backend supplies annotation hooks and
 * the `flattenPipe` / `tupleHelper` / `moduleExt` switches (ADR 0026 / 0090).
 */
export const codegenWith: <A>(
  stmts0: Stmt[],
  imported: Map<string, string[]>,
  useRuntime: boolean,
  ns: Map<string, Map<string, string>>,
  jsDefs: Map<string, string>,
  runtimeDeps: Map<string, string[]>,
  opts: {
    docs: boolean;
    moduleExt: string;
    fnResult: Option<(a: SpanAt) => boolean>;
    primOperand: Option<(a: Expr) => boolean>;
    preserveJsx: boolean;
    preserveInfix: boolean;
    tupleHelper: boolean;
    flattenPipe: boolean;
    guardBaseType: Option<(a: Expr) => Option<string>>;
    annotateCall: Option<(a: Expr) => Option<string>>;
    annotateLetin: Option<(a: Expr) => Option<string>>;
    annotateEmpty: Option<(a: Expr) => Option<string>>;
    annotateParams: Option<(a: SpanAt, b: number) => ParamAnnots>;
    annotateCtor: Option<(a: Stmt, b: Ctor) => Option<CtorFactoryTs>>;
    annotateRaw: Option<(a: string, b: Expr) => Option<string>>;
    annotateLet: Option<(a: string, b: Expr) => Option<string>>;
  } & A,
) => string = _curry(
  7,
  <A>(
    stmts0: Stmt[],
    imported: Map<string, string[]>,
    useRuntime: boolean,
    ns: Map<string, Map<string, string>>,
    jsDefs: Map<string, string>,
    runtimeDeps: Map<string, string[]>,
    opts: {
      docs: boolean;
      moduleExt: string;
      fnResult: Option<(a: SpanAt) => boolean>;
      primOperand: Option<(a: Expr) => boolean>;
      preserveJsx: boolean;
      preserveInfix: boolean;
      tupleHelper: boolean;
      flattenPipe: boolean;
      guardBaseType: Option<(a: Expr) => Option<string>>;
      annotateCall: Option<(a: Expr) => Option<string>>;
      annotateLetin: Option<(a: Expr) => Option<string>>;
      annotateEmpty: Option<(a: Expr) => Option<string>>;
      annotateParams: Option<(a: SpanAt, b: number) => ParamAnnots>;
      annotateCtor: Option<(a: Stmt, b: Ctor) => Option<CtorFactoryTs>>;
      annotateRaw: Option<(a: string, b: Expr) => Option<string>>;
      annotateLet: Option<(a: string, b: Expr) => Option<string>>;
    } & A,
  ) => {
    const stmts: Stmt[] = tailLoops(stmts0);
    const keys0: Map<string, string[]> = ctorKeysFromStmts(stmts, imported);
    const keys: Map<string, string[]> = seedBuiltinCtorKeys(stmts, keys0);
    const userNames0: Set<string> = _Set_union(
      boundNames(_Set_fromArray([] as string[]), stmts),
      localBinderNames(stmts),
    );
    const ctx0: GCtx = withOpAliases(
      {
        keys: keys,
        customCtorKeys: keys0,
        ns: ns,
        annotateLet: opts.annotateLet,
        annotateRaw: opts.annotateRaw,
        annotateCtor: opts.annotateCtor,
        annotateParams: opts.annotateParams,
        annotateEmpty: opts.annotateEmpty,
        annotateLetin: opts.annotateLetin,
        annotateCall: opts.annotateCall,
        guardBaseType: opts.guardBaseType,
        flattenPipe: opts.flattenPipe,
        tupleHelper: opts.tupleHelper,
        preserveInfix: opts.preserveInfix,
        preserveJsx: opts.preserveJsx,
        primOperand: opts.primOperand,
        fnResult: opts.fnResult,
        moduleExt: opts.moduleExt,
        rawNames: new Map<string, string>(),
        rawArity: new Map<string, number>(),
        arity: arityTable(localBinderNames(stmts), stmts),
        valueRefs: _Set_fromArray([] as string[]),
        publicRefs: _Set_fromArray([] as string[]),
        userNames: userNames0,
        localBinders: localBinderNames(stmts),
        opAliases: noOpAliases,
        docs: opts.docs,
      },
      stmts,
      jsDefs,
      runtimeDeps,
      !useRuntime && !opts.preserveInfix,
    );
    const valueRefs: Set<string> = collectValueRefs(ctx0, stmts, 0, _Set_fromArray([] as string[]));
    const userNames: Set<string> = _Set_union(
      boundNames(valueRefs, stmts),
      localBinderNames(stmts),
    );
    const named: GCtx = { ...ctx0, valueRefs: valueRefs, userNames: userNames };
    const ctx1: GCtx = withRawTwins(
      { ...named, keys: _Map_set(arrTempKey, [tempName(named, "$arr")], keys) },
      localBinderNames(stmts),
      stmts,
      0,
    );
    const publicRefs: Set<string> = collectValueRefs(
      ctx1,
      stmts,
      0,
      _Set_fromArray([] as string[]),
    );
    const exportedNames: Set<string> = reduce(
      _curry(2, (acc: Set<string>, s: Stmt) =>
        ((_v) =>
          _v._tag === "SLet" && _v.exported === true
            ? (({ name }) => _Set_add(name, acc))(_v)
            : acc)(s),
      ),
      _Set_fromArray([] as string[]),
      stmts,
    );
    const ctx: GCtx = {
      ...ctx1,
      publicRefs: publicRefs,
      rawNames: reduce(
        _curry(2, (m: Map<string, string>, n: string) =>
          _Set_has(n, exportedNames) || _Set_has(n, publicRefs) ? m : _Map_set(n, n, m),
        ),
        ctx1.rawNames,
        _Map_keys(ctx1.rawNames),
      ),
    };
    const needsMatch: boolean = someOf((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { value } = $match;
          return usesMatchLib(ctx, value);
        }
        case "SExpr": {
          const { value } = $match;
          return usesMatchLib(ctx, value);
        }
        default: {
          return false;
        }
      }
    }, stmts);
    const header: string = needsMatch ? 'import { match } from "@onrails/pattern";\n\n' : "";
    const preamble: string = concat(
      useRuntime ? preludePreamble(ctx, stmts, jsDefs, runtimeDeps) : "",
      opAliasPreamble(ctx, stmts, useRuntime, jsDefs, runtimeDeps),
    );
    const body: string = _Str_join("\n", genStmtAllFrom(ctx, stmts, 0));
    return `${header}${preamble}${body}
`;
  },
);
/**
 * The ctx `runtimeDepNames` and `callerOpCollisions` read: the one
 * `codegenWith` builds, with every module-bound helper aliased.
 */
const opDepCtx: <A>(
  stmts: Stmt[],
  imported: Map<string, string[]>,
  ns: Map<string, Map<string, string>>,
  jsDefs: Map<string, A>,
  runtimeDeps: Map<string, string[]>,
) => GCtx = _curry(
  5,
  <A>(
    stmts: Stmt[],
    imported: Map<string, string[]>,
    ns: Map<string, Map<string, string>>,
    jsDefs: Map<string, A>,
    runtimeDeps: Map<string, string[]>,
  ) => {
    const keys0: Map<string, string[]> = ctorKeysFromStmts(stmts, imported);
    const keys: Map<string, string[]> = seedBuiltinCtorKeys(stmts, keys0);
    const userNames0: Set<string> = _Set_union(
      boundNames(_Set_fromArray([] as string[]), stmts),
      localBinderNames(stmts),
    );
    const ctx0: GCtx = withOpAliases(
      {
        keys: keys,
        customCtorKeys: keys0,
        ns: ns,
        annotateLet: None as Option<(a: string, b: Expr) => Option<string>>,
        annotateRaw: None as Option<(a: string, b: Expr) => Option<string>>,
        annotateCtor: None as Option<(a: Stmt, b: Ctor) => Option<CtorFactoryTs>>,
        annotateParams: None as Option<(a: SpanAt, b: number) => ParamAnnots>,
        annotateEmpty: None as Option<(a: Expr) => Option<string>>,
        annotateLetin: None as Option<(a: Expr) => Option<string>>,
        annotateCall: None as Option<(a: Expr) => Option<string>>,
        guardBaseType: None as Option<(a: Expr) => Option<string>>,
        flattenPipe: false,
        tupleHelper: false,
        preserveInfix: false,
        preserveJsx: false,
        primOperand: None as Option<(a: Expr) => boolean>,
        fnResult: None as Option<(a: SpanAt) => boolean>,
        moduleExt: ".js",
        rawNames: new Map<string, string>(),
        rawArity: new Map<string, number>(),
        arity: new Map<string, number>(),
        valueRefs: _Set_fromArray([] as string[]),
        publicRefs: _Set_fromArray([] as string[]),
        userNames: userNames0,
        localBinders: localBinderNames(stmts),
        opAliases: noOpAliases,
        docs: false,
      },
      stmts,
      jsDefs,
      runtimeDeps,
      false,
    );
    const valueRefs: Set<string> = collectValueRefs(ctx0, stmts, 0, _Set_fromArray([] as string[]));
    return { ...ctx0, valueRefs: valueRefs };
  },
);
/**
 * The runtime helpers a program references, for the TS backend's
 * `import { … } from "@mochi/runtime"` line. Builds the same ctx `codegenWith`
 * does, so the two agree on ctor keys and namespace ids.
 */
export const runtimeDepNames: <A>(
  stmts0: Stmt[],
  imported: Map<string, string[]>,
  ns: Map<string, Map<string, string>>,
  jsDefs: Map<string, A>,
  runtimeDeps: Map<string, string[]>,
) => string[] = _curry(
  5,
  <A>(
    stmts0: Stmt[],
    imported: Map<string, string[]>,
    ns: Map<string, Map<string, string>>,
    jsDefs: Map<string, A>,
    runtimeDeps: Map<string, string[]>,
  ) => {
    const stmts: Stmt[] = tailLoops(stmts0);
    const ctx: GCtx = opDepCtx(stmts, imported, ns, jsDefs, runtimeDeps);
    return _Array_concat(
      runtimeRefNames(ctx, stmts, jsDefs, runtimeDeps),
      map((b: string) => `${b} as ${_Map_getOr(b, b, ctx.opAliases)}`, opUses(ctx, stmts)),
    );
  },
);
/**
 * The JS backend with `runtime: false` reads each prelude helper by name from
 * the caller's scope. A top-level binding of that name hides it, so an
 * operator on that helper could only call the binding (ADR 0161). One error
 * per such binding, at its statement; the compile drivers reject the program.
 * `types` are the inferred types, so an operation that codegen lowers without
 * its helper is no collision (ADR 0171).
 */
export const callerOpCollisions: <A, B, C, D, E>(
  stmts: Stmt[],
  ns: Map<string, Map<string, string>>,
  jsDefs: Map<string, A>,
  types: ({ ty: Ty; span: { start: B; end: C } & D } & E)[],
) => PErr[] = _curry(
  4,
  <A, B, C, D, E>(
    stmts: Stmt[],
    ns: Map<string, Map<string, string>>,
    jsDefs: Map<string, A>,
    types: ({ ty: Ty; span: { start: B; end: C } & D } & E)[],
  ) => {
    const ctx: GCtx = {
      ...opDepCtx(stmts, new Map<string, string[]>(), ns, jsDefs, new Map<string, string[]>()),
      primOperand: primOperandAt(isPrimTy, types),
    };
    const used: Set<string> = _Set_fromArray(opUses(ctx, stmts));
    return _Array_flatMap(
      (s: Stmt) =>
        map(
          (n: string) => ({
            message: `\`${n}\` hides the prelude helper an operator calls: with \`runtime: false\` the module cannot reach the caller's \`${n}\`. Rename the binding, or compile with the runtime`,
            start: Ast.stmtSpan(s).start,
            end: Ast.stmtSpan(s).end,
          }),
          filter(
            (n: string) => _Set_has(n, used),
            _Set_toArray(boundNames(_Set_fromArray([] as string[]), [s])),
          ),
        ),
      stmts,
    );
  },
);
const codegen$ = (
  stmts: Stmt[],
  imported: Map<string, string[]>,
  useRuntime: boolean,
  ns: Map<string, Map<string, string>>,
  jsDefs: Map<string, string>,
  runtimeDeps: Map<string, string[]>,
): string => codegenWith(stmts, imported, useRuntime, ns, jsDefs, runtimeDeps, jsGenOpts);
/**
 * The JS backend: no annotations, `.js` siblings — byte-identical to the
 * output before `codegenWith` existed.
 */
export const codegen: _Curry<
  [
    stmts: Stmt[],
    imported: Map<string, string[]>,
    useRuntime: boolean,
    ns: Map<string, Map<string, string>>,
    jsDefs: Map<string, string>,
    runtimeDeps: Map<string, string[]>,
  ],
  string
> = _curry(6, codegen$);
