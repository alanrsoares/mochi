import type { Expr, Stmt } from "../ast/ast";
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
  _Map_get,
  _Map_keys,
  _Map_set,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_unwrapOr,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Set_toArray,
  _Set_union,
  _Str_join,
  _Str_split,
  _built,
  _curry,
  _tuple,
  filter,
  length,
  map,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { isInner, localBinderNames } from "../ast/names";
import { lowerStmtVectors } from "../infer/vectors";
import * as Hooks from "./gen-opts";
import * as Gen from "./gen-ctx";
import { arrTempKey } from "./pattern";
import { ctorKeysFromStmts, seedBuiltinCtorKeys } from "../ast/ctors";
import { isPrimTy, jsGenOpts, primOperandAt, recordOperandAt } from "./gen-opts";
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
  if (
    typeof $match === "object" &&
    $match._tag === "SLet" &&
    typeof $match.value === "object" &&
    $match.value._tag === "ELambda"
  ) {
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
      if (
        typeof $match === "object" &&
        $match._tag === "SLet" &&
        typeof $match.value === "object" &&
        $match.value._tag === "ELambda"
      ) {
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
      if (
        typeof $match === "object" &&
        $match._tag === "SLet" &&
        typeof $match.value === "object" &&
        $match.value._tag === "ERef"
      ) {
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
/**
 * The name of a statement that gets a twin, the arity, and the name to give the twin.
 * The backend may decline: the JS backend has no `annotateRaw` hook and takes every
 * eligible function; the TS backend's hook answers `None` for a binding it cannot
 * annotate strict-clean. An extern has a twin in JavaScript only: in TypeScript its
 * parameters would need types (ADR 0294).
 */
const twinOf = (ctx: GCtx, locals: Set<string>, s: Stmt): Option<[string, number, string]> => {
  const $match = s;
  if (typeof $match === "object" && $match._tag === "SLet") {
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
  if (typeof $match === "object" && $match._tag === "SExtern") {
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
      if (typeof $match$ === "object" && $match$._tag === "Some") {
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
      if (typeof $match$ === "object" && $match$._tag === "None") {
        return withRawTwins(ctx, locals, stmts, i + 1);
      }
      throw new Error("non-exhaustive match");
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const genStmt = (ctx: GCtx, s: Stmt): string => {
  const $match = s;
  switch ($match._tag) {
    case "SError": {
      const { span: sp } = $match;
      return throwError(ctx, `codegen invariant: error node reached codegen at ${show(sp.start)}`);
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
        ? `${docComment}${externText(ctx, s)}
export { ${name} };`
        : `${docComment}${externText(ctx, s)}`;
    }
    case "SLet": {
      const { name, nameSpan, value, exported, doc } = $match;
      const doExport: boolean = exported && !isInner(name);
      const docComment: string = ctx.docs && !isInner(name) ? jsDoc(doc) : "";
      const annot: string = _Option_unwrapOr("", hook2(ctx.annotateLet, name, value));
      const head: string = `${docComment}${doExport ? "export " : ""}const ${name}${annot} = `;
      const $match$ = _tuple(_Map_get(name, ctx.rawNames), value);
      if (
        typeof $match$[0] === "object" &&
        $match$[0]._tag === "Some" &&
        typeof $match$[1] === "object" &&
        $match$[1]._tag === "ELambda"
      ) {
        const [{ value: raw }, { params, body, span: sp }] = $match$ as [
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
      flattenPipe: opts.flattenPipe,
      tupleHelper: opts.tupleHelper,
      preserveInfix: opts.preserveInfix,
      preserveJsx: opts.preserveJsx,
      primOperand: opts.primOperand,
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
      bareFns: _Set_union(bareFns, hostLambdas(stmts, localBinders)),
      bareCallees: bareCallees,
      valueRefs: _Set_fromArray([] as string[]),
      publicRefs: _Set_fromArray([] as string[]),
      userNames: _Set_union(boundNames(_Set_fromArray([] as string[]), stmts), localBinders),
      localBinders: localBinders,
      opAliases: new Map<string, string>(),
      helperDefs: new Map<string, string>(),
    };
    const aliased: GCtx = withOpAliases(ctx, stmts, jsDefs, runtimeDeps, caller);
    const valueRefs: Set<string> = sourceRefs(aliased, stmts);
    return {
      ...aliased,
      valueRefs: valueRefs,
      userNames: _Set_union(boundNames(valueRefs, stmts), localBinders),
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
): { text: string; helpers: string[] } => {
  const { text, named, stmts } = emitted(stmts0, imported, false, ns, jsDefs, runtimeDeps, opts);
  return { text: text, helpers: runtimeImports(named, stmts, jsDefs) };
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
  { text: string; helpers: string[] }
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
  const named: GCtx = moduleCtx(
    stmts,
    imported,
    ns,
    jsDefs,
    runtimeDeps,
    opts,
    !useRuntime && !opts.preserveInfix,
  );
  const ctx1: GCtx = withRawTwins(
    {
      ...named,
      keys: reduce(
        _curry(2, (m: Map<string, string[]>, [key, kinds]: [string, string[]]) =>
          _Map_set(key, kinds, m),
        ),
        _Map_set(arrTempKey, [tempName(named, "$arr")], named.keys),
        opts.places,
      ),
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
        if (typeof $match === "object" && $match._tag === "SLet" && $match.exported === true) {
          const { name } = $match;
          return acc.add(name);
        }
        if (typeof $match === "object" && $match._tag === "SExtern" && $match.exported === true) {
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
  const body: string = _Str_join("\n", genStmtAllFrom(ctx, stmts, 0));
  return {
    text: `${header}${helpers}${body}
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
