import type { Expr, LamParam, Stmt } from "../ast/ast";
import type { SpanAt, Ty } from "../infer/types";
import type { HookErr } from "../extensions/plugin";
import type { GenOpts } from "./gen-opts";
import type { GCtx } from "./gen-ctx";

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_flatMap,
  _Array_get,
  _Array_prepend,
  _Array_some,
  _Map_get,
  _Map_getOr,
  _Map_keys,
  _Map_set,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Set_toArray,
  _Set_union,
  _Str_contains,
  _Str_join,
  _Str_split,
  _built,
  _curry,
  _tuple,
  concat,
  filter,
  length,
  map,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { isInner, localBinderNames } from "../ast/names";
import { children, stmtExprs } from "../ast/walk";
import { lowerStmtVectors } from "../infer/vectors";
import * as Hooks from "./gen-opts";
import * as Gen from "./gen-ctx";
import { arrTempKey } from "./pattern";
import { ctorKeysFromStmts, seedBuiltinCtorKeys } from "../ast/ctors";
import { isPrimTy, jsGenOpts, primOperandAt, unionOperandAt, recordOperandAt } from "./gen-opts";
import { hook2, tempName, throwError } from "./gen-ctx";
import { collapseLambda } from "./lam-params";
import { rewriteLoops } from "./loops";
import { bareLocals, hostLambdas, matchLib } from "./forms";
import { externText, externTwin, genImport, genType, jsDoc } from "./decls";
import { boundNames, sourceRefs } from "./refs";
import { opUses, preamble, runtimeImports, withOpAliases } from "./helpers";
import { genArrow, genExpr, genLetValue } from "./expr";
const exportLine: (l: string) => string = (l: string) => `export ${l}`;
/**
 * Arity of a top-level `let` that gets a raw twin (ADR 0149): a lambda whose
 * collapsed spine has >= 2 plain params, bound under a name no local binder
 * reuses anywhere in the module (so a call by that name is always this one).
 */
const rawArityOf = (locals: Set<string>, s: Stmt): Option<number> => {
  const $match = s;
  if ($match._tag === "SLet" && $match.value._tag === "ELambda") {
    const {
      name,
      value: { params, body },
    } = $match as Extract<Stmt, { _tag: "SLet" }> & {
      value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
    };
    if (!isInner(name) && !_Set_has(name, locals)) {
      const [cparams, , fills] = collapseLambda(params, body);
      return length(cparams) >= 2 && length(fills) === 0
        ? (Some(length(cparams)) as Option<number>)
        : (None as Option<number>);
    }
  }
  return None as Option<number>;
};
const arityTable$ = (locals: Set<string>, stmts: Stmt[]): Map<string, number> =>
  _built(
    stmts.reduce((acc: Map<string, number>, s: Stmt) => {
      const $match = s;
      if ($match._tag === "SLet" && $match.value._tag === "ELambda") {
        const {
          name,
          value: { params, body },
        } = $match as Extract<Stmt, { _tag: "SLet" }> & {
          value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
        };
        if (!isInner(name) && !_Set_has(name, locals)) {
          const [cparams, , fills] = collapseLambda(params, body);
          return length(fills) === 0 ? acc.set(name, length(cparams)) : acc;
        }
      }
      if ($match._tag === "SLet" && $match.value._tag === "ERef") {
        const {
          name,
          value: { name: target },
        } = $match as Extract<Stmt, { _tag: "SLet" }> & {
          value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ERef" }>;
        };
        if (!isInner(name) && !_Set_has(name, locals)) {
          const $match$ = _Map_get(target, acc);
          switch ($match$._tag) {
            case "Some": {
              const { value: n } = $match$;
              return acc.set(name, n);
            }
            case "None": {
              return acc;
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }
      }
      return acc;
    }, new Map<string, number>()),
  );
export const arityTable: _Curry<[locals: Set<string>, stmts: Stmt[]], Map<string, number>> = _curry(
  2,
  arityTable$,
);
const isUnary: (body: Expr) => boolean = (body: Expr) => {
  while (true) {
    {
      const $loopMatch = body;
      if ($loopMatch._tag === "ELetIn") {
        const { body: rest } = $loopMatch;
        body = rest;
        continue;
      }
      if ($loopMatch._tag === "ELambda") {
        const { params, body: inner } = $loopMatch;
        return (([own, , ,]: [LamParam[], Expr, { labVar: string; labs: LamParam[] }[]]) =>
          length(own) === 1)(collapseLambda(params, inner));
      }
      return false;
    }
  }
};
/**
 * The functions of `arityTable` with two or more parameters that give a function of one.
 */
const unaryResults = (arity: Map<string, number>, stmts: Stmt[]): Set<string> =>
  _Set_fromArray(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      if ($match._tag === "SLet" && $match.value._tag === "ELambda") {
        const {
          name,
          value: { params, body },
        } = $match as Extract<Stmt, { _tag: "SLet" }> & {
          value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
        };
        if (_Map_getOr(0, name, arity) > 1) {
          const [, rest, ,] = collapseLambda(params, body);
          return isUnary(rest) ? [name] : ([] as string[]);
        }
      }
      return [] as string[];
    }, stmts),
  );
/**
 * The name of a statement that gets a twin, the arity, and the name to give the twin.
 * The backend may decline: the JS backend has no `annotateRaw` hook and takes every
 * eligible function; the TS backend's hook answers `None` for a binding it cannot
 * annotate strict-clean. An extern has a twin in JavaScript only: in TypeScript its
 * parameters would need types (ADR 0294).
 */
const twinOf = (ctx: GCtx, locals: Set<string>, s: Stmt): Option<[string, number, string]> => {
  const $match = s;
  if ($match._tag === "SLet") {
    const { name, value } = $match;
    if (
      _Option_mapOr(
        true,
        (hook: (a: string, b: Expr) => Option<string>) => _Option_isSome(hook(name, value)),
        ctx.annotateRaw,
      )
    ) {
      return _Option_map((n: number) => _tuple(name, n, `${name}$`), rawArityOf(locals, s));
    }
  }
  if ($match._tag === "SExtern") {
    const { name } = $match;
    if (!_Option_isSome(ctx.annotateRaw) && !_Set_has(name, locals)) {
      return _Option_map(([n, raw]: [number, string]) => _tuple(name, n, raw), externTwin(s));
    }
  }
  return None as Option<[string, number, string]>;
};
/**
 * Register a raw twin for every eligible top-level function. The raw name
 * goes through `tempName`, so it cannot capture a bound name or value ref.
 */
const withRawTwins = (ctx: GCtx, locals: Set<string>, stmts: Stmt[], i: number): GCtx => {
  const $match = _Array_get(i, stmts);
  switch ($match._tag) {
    case "None": {
      return ctx;
    }
    case "Some": {
      const { value: s } = $match;
      const $match$ = twinOf(ctx, locals, s);
      if ($match$._tag === "Some") {
        const {
          value: [name, n, raw],
        } = $match$ as Extract<Option<[string, number, string]>, { _tag: "Some" }>;
        const twin: string = tempName(ctx, raw);
        const next: GCtx = {
          ...ctx,
          userNames: _Set_add(twin, ctx.userNames),
          rawNames: _Map_set(name, twin, ctx.rawNames),
          rawArity: _Map_set(name, n, ctx.rawArity),
        };
        return withRawTwins(next, locals, stmts, i + 1);
      }
      if ($match$._tag === "None") {
        return withRawTwins(ctx, locals, stmts, i + 1);
      }
      throw new Error("non-exhaustive match");
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const hasJsxExpr: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  if ($match._tag === "ECall" && $match.origin._tag === "Some" && $match.origin.value === "jsx") {
    return true;
  }
  return _Array_some(hasJsxExpr, children(e));
};
const hasJsxStmt: (stmts: Stmt[]) => boolean = (stmts: Stmt[]) =>
  _Array_some(hasJsxExpr, stmtExprs(stmts));
const bindsHNonHoisted = (ctx: GCtx, s: Stmt): boolean => {
  const $match = s;
  if ($match._tag === "SLet" && $match.name === "h") {
    return true;
  }
  if ($match._tag === "SExtern" && $match.name === "h") {
    return _Str_contains("const h", externText(ctx, s));
  }
  return false;
};
const jsxAliasSuffix = (ctx: GCtx, s: Stmt): string => {
  if (bindsHNonHoisted(ctx, s)) {
    const $match = ctx.jsxAlias;
    switch ($match._tag) {
      case "Some": {
        const { value: alias } = $match;
        return `
const ${alias} = h;`;
      }
      case "None": {
        return "";
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  } else {
    return "";
  }
};
const genStmt = (ctx: GCtx, s: Stmt): string => {
  const base: string = ((_v) =>
    _v._tag === "SError"
      ? (({ span: sp }) =>
          throwError(ctx, `codegen invariant: error node reached codegen at ${show(sp.start)}`))(_v)
      : _v._tag === "SImport"
        ? genImport(s, ctx.moduleExt)
        : _v._tag === "SImportNs"
          ? genImport(s, ctx.moduleExt)
          : _v._tag === "SType"
            ? (({ exported }) =>
                ((decls: string) =>
                  decls === ""
                    ? ""
                    : exported
                      ? _Str_join("\n", map(exportLine, _Str_split("\n", decls)))
                      : decls)(genType(ctx, s)))(_v)
            : _v._tag === "SExtern"
              ? (({ name, exported, doc }) =>
                  ((docComment: string) =>
                    exported
                      ? `${docComment}${externText(ctx, s)}
export { ${name} };`
                      : `${docComment}${externText(ctx, s)}`)(ctx.docs ? jsDoc(doc) : ""))(_v)
              : _v._tag === "SLet"
                ? (({ name, nameSpan, value, exported, doc }) =>
                    ((doExport: boolean) =>
                      ((docComment: string) =>
                        ((annot: string) =>
                          ((head: string) => {
                            const $match = _tuple(_Map_get(name, ctx.rawNames), value);
                            if ($match[0]._tag === "Some" && $match[1]._tag === "ELambda") {
                              const [{ value: raw }, { params, body, span: sp }] = $match as [
                                Extract<[Option<string>, Expr][0], { _tag: "Some" }>,
                                Extract<[Option<string>, Expr][1], { _tag: "ELambda" }>,
                              ];
                              const [arrow, arity] = genArrow(
                                ctx,
                                params,
                                body,
                                sp,
                                _Option_unwrapOr("", hook2(ctx.annotateRaw, name, value)),
                              );
                              return !exported && !_Set_has(name, ctx.publicRefs)
                                ? `${docComment}const ${raw} = ${arrow};`
                                : `const ${raw} = ${arrow};
${head}_curry(${show(arity)}, ${raw});`;
                            }
                            return `${head}${genLetValue(ctx, nameSpan, value)};`;
                          })(`${docComment}${doExport ? "export " : ""}const ${name}${annot} = `))(
                          _Option_unwrapOr("", hook2(ctx.annotateLet, name, value)),
                        ))(ctx.docs && !isInner(name) ? jsDoc(doc) : ""))(
                      exported && !isInner(name),
                    ))(_v)
                : _v._tag === "SExpr"
                  ? (({ value }) => `${genExpr(ctx, value)};`)(_v)
                  : (() => {
                      throw new Error("non-exhaustive match");
                    })())(s);
  return concat(base, jsxAliasSuffix(ctx, s));
};
const genStmtAllFrom = (ctx: GCtx, stmts: Stmt[], i: number): string[] => {
  const $match = _Array_get(i, stmts);
  switch ($match._tag) {
    case "None": {
      return [] as string[];
    }
    case "Some": {
      const { value: s } = $match;
      return _Array_prepend(genStmt(ctx, s), genStmtAllFrom(ctx, stmts, i + 1));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * What the program's names decide, before the raw twins: ctor keys, the names
 * it binds and reads, and the operator aliases. `caller`: the module reads
 * each prelude helper from the caller's scope (`withOpAliases`).
 */
const moduleCtx: <A>(
  stmts: Stmt[],
  imported: Map<string, string[]>,
  ns: Map<string, Map<string, string>>,
  jsDefs: Map<string, A>,
  runtimeDeps: Map<string, string[]>,
  opts: GenOpts,
  caller: boolean,
) => GCtx = _curry(
  7,
  <A>(
    stmts: Stmt[],
    imported: Map<string, string[]>,
    ns: Map<string, Map<string, string>>,
    jsDefs: Map<string, A>,
    runtimeDeps: Map<string, string[]>,
    opts: GenOpts,
    caller: boolean,
  ) => {
    const customCtorKeys: Map<string, string[]> = ctorKeysFromStmts(stmts, imported);
    const localBinders: Set<string> = localBinderNames(stmts);
    const [bareFns, bareCallees] = bareLocals(stmts);
    const ctx: GCtx = {
      annotateLet: opts.annotateLet,
      annotateRaw: opts.annotateRaw,
      annotateExtern: opts.annotateExtern,
      annotateCtor: opts.annotateCtor,
      annotateParams: opts.annotateParams,
      annotateEmpty: opts.annotateEmpty,
      annotateLetin: opts.annotateLetin,
      annotateBind: opts.annotateBind,
      annotateUnion: opts.annotateUnion,
      annotateCall: opts.annotateCall,
      annotatePartial: opts.annotatePartial,
      annotateArgs: opts.annotateArgs,
      guardBaseType: opts.guardBaseType,
      hiddenTags: opts.hiddenTags,
      listBuffer: opts.listBuffer,
      flattenPipe: opts.flattenPipe,
      tupleHelper: opts.tupleHelper,
      preserveInfix: opts.preserveInfix,
      preserveJsx: opts.preserveJsx,
      primOperand: opts.primOperand,
      unionOperand: opts.unionOperand,
      recordOperand: opts.recordOperand,
      nativeKeys: opts.nativeKeys,
      fnResult: opts.fnResult,
      moduleExt: opts.moduleExt,
      docs: opts.docs,
      keys: seedBuiltinCtorKeys(stmts, customCtorKeys),
      customCtorKeys: customCtorKeys,
      ns: ns,
      rawNames: new Map<string, string>(),
      rawArity: new Map<string, number>(),
      arity: arityTable$(localBinders, stmts),
      givesUnary: unaryResults(arityTable$(localBinders, stmts), stmts),
      bareFns: _Set_union(bareFns, hostLambdas(stmts, localBinders)),
      bareCallees: bareCallees,
      valueRefs: _Set_fromArray([] as string[]),
      publicRefs: _Set_fromArray([] as string[]),
      userNames: _Set_union(boundNames(_Set_fromArray([] as string[]), stmts), localBinders),
      localBinders: localBinders,
      opAliases: new Map<string, string>(),
      jsxAlias: None as Option<string>,
      helperDefs: new Map<string, string>(),
    };
    const aliased: GCtx = withOpAliases(ctx, stmts, jsDefs, runtimeDeps, caller);
    const valueRefs: Set<string> = sourceRefs(aliased, stmts);
    const userNames: Set<string> = _Set_union(boundNames(valueRefs, stmts), localBinders);
    const base: GCtx = { ...aliased, valueRefs: valueRefs, userNames: userNames };
    const jsxAlias: Option<string> =
      _Set_has("h", localBinders) && hasJsxStmt(stmts)
        ? (Some(tempName(base, "_jsx")) as Option<string>)
        : (None as Option<string>);
    return {
      ...base,
      jsxAlias: jsxAlias,
      userNames: _Option_mapOr(userNames, (a: string) => _Set_add(a, userNames), jsxAlias),
    };
  },
);
const codegenWith$ = (
  stmts: Stmt[],
  imported: Map<string, string[]>,
  useRuntime: boolean,
  ns: Map<string, Map<string, string>>,
  jsDefs: Map<string, string>,
  runtimeDeps: Map<string, string[]>,
  opts: GenOpts,
): string => emitted(stmts, imported, useRuntime, ns, jsDefs, runtimeDeps, opts).text;
/**
 * `useRuntime`: inline the prelude builtins the program uses, so the emitted
 * module runs standalone. `ns`/`jsDefs`/`runtimeDeps` are the TS prelude's
 * `namespaceRuntime`/`preludeJsDefs`/`runtimeDeps` tables, converted to
 * mochi Maps — the same tables the TS codegen consults, not a fork of them.
 * Emit one program under explicit backend options. The JS backend calls
 * `codegen` (all hooks `None`); the TS backend supplies annotation hooks and
 * the `flattenPipe` / `tupleHelper` / `moduleExt` switches (ADR 0026 / 0090).
 */
export const codegenWith: _Curry<
  [
    stmts: Stmt[],
    imported: Map<string, string[]>,
    useRuntime: boolean,
    ns: Map<string, Map<string, string>>,
    jsDefs: Map<string, string>,
    runtimeDeps: Map<string, string[]>,
    opts: GenOpts,
  ],
  string
> = _curry(7, codegenWith$);
const codegenImports$ = (
  stmts0: Stmt[],
  imported: Map<string, string[]>,
  ns: Map<string, Map<string, string>>,
  jsDefs: Map<string, string>,
  runtimeDeps: Map<string, string[]>,
  opts: GenOpts,
): { text: string; helpers: string[]; jsxAlias: Option<string> } => {
  const { text, named, stmts } = emitted(stmts0, imported, false, ns, jsDefs, runtimeDeps, opts);
  return { text: text, helpers: runtimeImports(named, stmts, jsDefs), jsxAlias: named.jsxAlias };
};
/**
 * `codegenWith` for the TypeScript backend, with the runtime helpers that the text
 * needs, for the line `import { … } from "@mochi-lang/runtime"`.
 */
export const codegenImports: _Curry<
  [
    stmts0: Stmt[],
    imported: Map<string, string[]>,
    ns: Map<string, Map<string, string>>,
    jsDefs: Map<string, string>,
    runtimeDeps: Map<string, string[]>,
    opts: GenOpts,
  ],
  { text: string; helpers: string[]; jsxAlias: Option<string> }
> = _curry(6, codegenImports$);
/**
 * The text, with the context and the statements that it came from.
 */
const emitted = (
  stmts0: Stmt[],
  imported: Map<string, string[]>,
  useRuntime: boolean,
  ns: Map<string, Map<string, string>>,
  jsDefs: Map<string, string>,
  runtimeDeps: Map<string, string[]>,
  opts: GenOpts,
): { text: string; named: GCtx; stmts: Stmt[] } => {
  const stmts: Stmt[] = rewriteLoops(
    { ns: ns, prim: opts.primOperand, bool: opts.boolOperand },
    lowerStmtVectors(stmts0),
  );
  const bare: GCtx = moduleCtx(
    stmts,
    imported,
    ns,
    jsDefs,
    runtimeDeps,
    opts,
    !useRuntime && !opts.preserveInfix,
  );
  const named: GCtx = {
    ...bare,
    keys: reduce(
      _curry(2, (m: Map<string, string[]>, [key, kinds]: [string, string[]]) =>
        _Map_set(key, kinds, m),
      ),
      _Map_set(arrTempKey, [tempName(bare, "$arr")], bare.keys),
      opts.places,
    ),
  };
  const ctx1: GCtx = withRawTwins(
    {
      ...named,
      helperDefs: useRuntime && !opts.preserveInfix ? jsDefs : new Map<string, string>(),
    },
    named.localBinders,
    stmts,
    0,
  );
  const publicRefs: Set<string> = sourceRefs(ctx1, stmts);
  const exportedNames: Set<string> = _built(
    stmts.reduce(
      (acc: Set<string>, s: Stmt) => {
        const $match = s;
        if ($match._tag === "SLet" && $match.exported === true) {
          const { name } = $match;
          return acc.add(name);
        }
        if ($match._tag === "SExtern" && $match.exported === true) {
          const { name } = $match;
          return acc.add(name);
        }
        return acc;
      },
      _Set_fromArray([] as string[]),
    ),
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
  const header: string = _Set_has(matchLib, publicRefs)
    ? `import { match } from "${matchLib}";

`
    : "";
  const helpers: string = preamble(ctx, stmts, useRuntime, jsDefs, runtimeDeps);
  const jsxPreamble: string = _Array_some((s: Stmt) => bindsHNonHoisted(ctx, s), stmts)
    ? ""
    : _Option_match(
        ctx.jsxAlias,
        () => "",
        (alias) => `const ${alias} = h;

`,
      );
  const body: string = _Str_join("\n", genStmtAllFrom(ctx, stmts, 0));
  return {
    text: `${header}${helpers}${jsxPreamble}${body}
`,
    named: named,
    stmts: stmts,
  };
};
/**
 * The JS backend with `runtime: false` reads each prelude helper by name from
 * the caller's scope. A top-level binding of that name hides it, so an
 * operator on that helper could only call the binding (ADR 0161). One error
 * per such binding, at its statement; the compile drivers reject the program.
 * `types` are the inferred types, so an operation that codegen lowers without
 * its helper is no collision (ADR 0171).
 */
export const callerOpCollisions: <A, B>(
  stmts: Stmt[],
  ns: Map<string, Map<string, string>>,
  jsDefs: Map<string, A>,
  types: ({ ty: Ty; span: SpanAt } & B)[],
) => HookErr[] = _curry(
  4,
  <A, B>(
    stmts: Stmt[],
    ns: Map<string, Map<string, string>>,
    jsDefs: Map<string, A>,
    types: ({ ty: Ty; span: SpanAt } & B)[],
  ) => {
    const ctx: GCtx = {
      ...moduleCtx(
        stmts,
        new Map<string, string[]>(),
        ns,
        jsDefs,
        new Map<string, string[]>(),
        jsGenOpts,
        false,
      ),
      primOperand: primOperandAt(isPrimTy, types),
      unionOperand: unionOperandAt(types),
      recordOperand: recordOperandAt(isPrimTy, types),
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
): string => codegenWith$(stmts, imported, useRuntime, ns, jsDefs, runtimeDeps, jsGenOpts);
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
