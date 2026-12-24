import type { AliasField, Ctor, Expr, LamParam, Name, Stmt, TypeExpr } from "../ast/ast";
import type { SpanAt, St, Ty, TypeAt } from "../infer/types";
import type { AliasInfo } from "../infer/schemes";
import type { GlslClosure, GlslErr, GlslState, GlslValue } from "./glsl-state";
import type { GlslArg, GlslCtx, GlslModule } from "./glsl-expr";

/**
 * A typed module. `imports` has the path of each module that it names, and `aliases` the
 * types that it can name.
 */
export type GlslSource = {
  path: string;
  gpu: boolean;
  stmts: Stmt[];
  types: TypeAt[];
  aliases: Map<string, AliasInfo>;
  imports: Map<string, string>;
};
export type GlslHost = { values: Map<string, GlslValue>; lines: string[]; st: GlslState };

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_append,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _List_concat,
  _Map_fromEntries,
  _Map_get,
  _Map_getOr,
  _Map_has,
  _Map_keys,
  _Map_set,
  _Option_flatMap,
  _Option_isSome,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _PMap,
  _P_MIN,
  _Set_fromArray,
  _Set_union,
  _Str_join,
  _Str_length,
  _Str_slice,
  _Str_startsWith,
  _Str_toNumber,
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
  _pOf,
  _pOrder,
  _pPut,
  _pSame,
  _setAdd,
  _tuple,
  concat,
  eq,
  map,
  mod,
  reduce,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { exprSpan, spanKey } from "../ast/spans";
import { typeExprToType } from "../infer/schemes";
import * as Schemes from "../infer/schemes";
import { mkSt, showType, takeArrows, tArrow } from "../infer/types";
import * as Types from "../infer/types";
import { isShaderValue } from "../infer/sized-arrays";
import { vectorFields } from "../infer/vectors";
import { canon } from "../wasm/mono";
import { pathCode, textOf } from "./glsl-code";
import { callFn, evalExpr, topCtx } from "./glsl-expr";
import * as Walk from "./glsl-expr";
import {
  badHostNames,
  cannotUse,
  closedFields,
  GlslArray,
  GlslFn,
  GlslRecord,
  glslType,
  indented,
  newGlobal,
  newLocal,
  startState,
} from "./glsl-state";
import * as Glsl from "./glsl-state";

const topNames: (stmt: Stmt) => [string, Stmt][] = (stmt: Stmt) => {
  const $match = stmt;
  switch ($match._tag) {
    case "SLet": {
      const { name } = $match;
      return [_tuple(name, stmt)];
    }
    case "SExtern": {
      const { name } = $match;
      return [_tuple(name, stmt)];
    }
    case "SType": {
      const { ctors } = $match;
      return map((c: Ctor) => _tuple(c.name, stmt), ctors);
    }
    default: {
      return [] as [string, Stmt][];
    }
  }
};
const moduleOf: (m: GlslSource) => GlslModule = (m: GlslSource) => {
  const from: (a: string) => string = (spec: string) => _Map_getOr("", spec, m.imports);
  return {
    path: m.path,
    gpu: m.gpu,
    tops: _Map_fromEntries(_Array_flatMap(topNames, m.stmts)),
    named: _Map_fromEntries(
      _Array_flatMap((s: Stmt) => {
        const $match = s;
        switch ($match._tag) {
          case "SImport": {
            const { names, from: spec } = $match;
            return map((n: Name) => _tuple(n.name, from(spec)), names);
          }
          default: {
            return [] as [string, string][];
          }
        }
      }, m.stmts),
    ),
    quals: _Map_fromEntries(
      _Array_flatMap((s: Stmt) => {
        const $match = s;
        switch ($match._tag) {
          case "SImportNs": {
            const { alias, from: spec } = $match;
            return [_tuple(alias.name, from(spec))];
          }
          default: {
            return [] as [string, string][];
          }
        }
      }, m.stmts),
    ),
    types: _Map_fromEntries(map((t: TypeAt) => _tuple(spanKey(t.span), t.ty), m.types)),
  };
};
const aliasedType = (te: TypeExpr, aliases: Map<string, AliasInfo>): Ty =>
  (([t, , ,]: [Ty, Map<string, Ty>, St]) => t)(
    typeExprToType(te, new Map<string, Ty>(), mkSt(0), aliases, _Set_fromArray([] as string[])),
  );
const recordNames: (mods: GlslSource[]) => Map<string, string> = (mods: GlslSource[]) =>
  _Map_fromEntries(
    _Array_flatMap(
      (m: GlslSource) =>
        _Array_flatMap(
          (s: Stmt) =>
            ((_v) =>
              _v._tag === "SType" && _v.params.length === 0 && _v.alias._tag === "Some"
                ? (({ name, span: sp }) => [
                    _tuple(showType(canon(aliasedType(Ast.TyName(name, sp), m.aliases))), name),
                  ])(
                    _v as Extract<Stmt, { _tag: "SType" }> & {
                      alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "Some" }>;
                    },
                  )
                : ([] as [string, string][]))(s),
          m.stmts,
        ),
      mods,
    ),
  );
const withSizes: (aliases: Map<string, AliasInfo>) => Map<string, AliasInfo> = (
  aliases: Map<string, AliasInfo>,
) =>
  reduce(
    _curry(2, (acc: Map<string, AliasInfo>, name: string) => {
      const $match = _Map_get(name, acc);
      switch ($match._tag) {
        case "Some": {
          const { value: info } = $match;
          return _Map_set(name, { ...info, fields: map(sizedField, info.fields) }, acc);
        }
        case "None": {
          return acc;
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }),
    aliases,
    _Map_keys(aliases),
  );
const sizedField: (f: AliasField) => AliasField = (f: AliasField) => {
  const $match = f.fieldType;
  switch ($match._tag) {
    case "TySized": {
      const { elem, size, span: sp } = $match;
      return { ...f, fieldType: Ast.TyApp(`[;${show(size)}]`, [elem], sp) };
    }
    default: {
      return f;
    }
  }
};
const sizeOf: (name: string) => Option<number> = (name: string) =>
  _Str_startsWith("[;", name)
    ? _Str_toNumber(_Str_slice(2, _Str_length(name) - 1, name))
    : (None as Option<number>);
const aliasesAt = (path: string, sources: GlslSource[]): Map<string, AliasInfo> =>
  _Option_mapOr(
    new Map<string, AliasInfo>(),
    (m: GlslSource) => withSizes(m.aliases),
    _Array_find((m: GlslSource) => m.path === path, sources),
  );
const declaredParam = (
  i: number,
  annot: Option<TypeExpr>,
  path: string,
  fn: GlslClosure,
  inferred: Ty,
  sources: GlslSource[],
): Ty => {
  const types: Ty[] = _Option_match(
    annot,
    () => [] as Ty[],
    (te) =>
      (([params, ,]: [Ty[], Ty]) => params)(
        takeArrows(aliasedType(te, aliasesAt(path, sources)), 2),
      ),
  );
  const $match = _Array_get(i, types);
  switch ($match._tag) {
    case "Some": {
      const { value: t } = $match;
      return t;
    }
    case "None": {
      return _Option_mapOr(
        inferred,
        (te: TypeExpr) => aliasedType(te, aliasesAt(fn.path, sources)),
        _Option_flatMap(annotOf, _Array_get(i, fn.params)),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const annotOf: (p: LamParam) => Option<TypeExpr> = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      if ($loopMatch._tag === "LPName") {
        const { annot } = $loopMatch;
        return annot;
      }
      return None as Option<TypeExpr>;
    }
  }
};
const hostFields = (
  what: string,
  t: Ty,
  path: string,
  sp: SpanAt,
  st: GlslState,
): { fields: { label: string; ty: Ty }[]; st: GlslState } => {
  const $match = t;
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      const $match$ = closedFields(row);
      switch ($match$._tag) {
        case "Some": {
          const { value: fields } = $match$;
          return {
            fields: fields,
            st: reduce(
              _curry(2, (acc: GlslState, name: string) =>
                cannotUse(`the name '${name}' for ${what}: a shader cannot have it`, path, sp, acc),
              ),
              st,
              badHostNames(fields),
            ),
          };
        }
        case "None": {
          return noFields(what, path, sp, st);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    default: {
      return noFields(what, path, sp, st);
    }
  }
};
const noFields: <A>(
  what: string,
  path: string,
  sp: SpanAt,
  st: GlslState,
) => { fields: A[]; st: GlslState } = _curry(
  4,
  <A>(what: string, path: string, sp: SpanAt, st: GlslState) => ({
    fields: [] as A[],
    st: cannotUse(`${what} without a record type that has all the fields`, path, sp, st),
  }),
);
const reserve: <A>(fields: ({ label: string } & A)[], st: GlslState) => GlslState = _curry(
  2,
  <A>(fields: ({ label: string } & A)[], st: GlslState) => ({
    ...st,
    globals: _Set_union(
      st.globals,
      _Set_fromArray(map((f: { label: string } & A) => f.label, fields)),
    ),
  }),
);

const noHost: (st: GlslState) => GlslHost = (st: GlslState) => ({
  values: new Map<string, GlslValue>(),
  lines: [] as string[],
  st: st,
});
const withHost = (
  host: GlslHost,
  name: string,
  value: GlslValue,
  line: string,
  st: {
    consts: string[];
    entry: string;
    errs: { end: number; message: string; path: string; start: number }[];
    functions: string[];
    globals: Set<string>;
    inWork: string[];
    lines: string[];
    locals: Set<string>;
    made: Map<string, GlslValue>;
    own: Set<string>;
    structText: string[];
    structs: Map<string, { labels: string[]; name: string; zero: string }>;
    typeNames: Map<string, string>;
  },
): GlslHost => ({
  values: _Map_set(name, value, host.values),
  lines: _Array_append(line, host.lines),
  st: st,
});
const uniformType = (
  name: string,
  t: Ty,
  path: string,
  sp: SpanAt,
  st: GlslState,
): { name: string; zero: string; st: GlslState } => {
  const type_: { name: string; zero: string; st: GlslState } = glslType(t, path, sp, st);
  return isShaderValue(t) || !eq(type_.st.errs, st.errs)
    ? type_
    : {
        ...type_,
        st: cannotUse(
          `the uniform '${name}': a uniform is a number, a bool, a closed record of them, or an array of them with a size`,
          path,
          sp,
          type_.st,
        ),
      };
};
const addUniform = (host: GlslHost, name: string, t: Ty, path: string, sp: SpanAt): GlslHost =>
  ((_v) =>
    _v._tag === "TyCon" &&
    _v.args.length === 1 &&
    (({ name: con, args: [item] }) => _Option_isSome(sizeOf(con)))(
      _v as Extract<Ty, { _tag: "TyCon" }>,
    )
      ? (({ name: con, args: [item] }) =>
          ((type_: { name: string; zero: string; st: GlslState }) =>
            ((size: number) =>
              withHost(
                host,
                name,
                GlslArray(name, size),
                `uniform ${type_.name} ${name}[${show(size)}];`,
                type_.st,
              ))(_Option_unwrapOr(0, sizeOf(con))))(uniformType(name, item, path, sp, host.st)))(
          _v as Extract<Ty, { _tag: "TyCon" }>,
        )
      : _v._tag === "TyCon" && _v.name === "Array"
        ? {
            ...host,
            st: cannotUse(
              `the uniform '${name}': an array needs a size, such as '[number; 10]'`,
              path,
              sp,
              host.st,
            ),
          }
        : ((type_: { name: string; zero: string; st: GlslState }) =>
            withHost(host, name, pathCode(name, 1), `uniform ${type_.name} ${name};`, type_.st))(
            uniformType(name, t, path, sp, host.st),
          ))(t);
const addVarying = (
  host: GlslHost,
  name: string,
  t: Ty,
  uniforms: GlslHost,
  path: string,
  sp: SpanAt,
): GlslHost => {
  const isNumbers: boolean = _Option_isSome(vectorFields(t)) || showType(t) === "number";
  return _Map_has(name, uniforms.values)
    ? { ...host, st: cannotUse(`'${name}' as a uniform and also as a varying`, path, sp, host.st) }
    : isNumbers
      ? ((type_: { name: string; zero: string; st: GlslState }) =>
          withHost(host, name, pathCode(name, 1), `in ${type_.name} ${name};`, type_.st))(
          glslType(t, path, sp, host.st),
        )
      : {
          ...host,
          st: cannotUse(
            `the varying '${name}': a varying is a number or a vector`,
            path,
            sp,
            host.st,
          ),
        };
};
const section: (lines: string[]) => string[] = (lines: string[]) =>
  eq(lines, [] as string[]) ? ([] as string[]) : ["", ...lines];
const isPixel: (t: Ty) => boolean = (t: Ty) =>
  ((_v) =>
    _v._tag === "TyCon" && _v.name === "Option" && _v.args.length === 1
      ? (({ args: [color] }) => eq(vectorFields(color), Some("xyzw") as Option<string>))(
          _v as Extract<Ty, { _tag: "TyCon" }>,
        )
      : false)(t);
const noEntry: <C>(message: string, path: string, sp: SpanAt) => Result<C, GlslErr[]> = _curry(
  3,
  <C>(message: string, path: string, sp: SpanAt) =>
    Err([{ path: path, message: message, start: sp.start, end: sp.end }]) as Result<C, GlslErr[]>,
);
const glslShader$ = (
  sources: GlslSource[],
  path: string,
  name: string,
): Result<string, GlslErr[]> => {
  const mods: Map<string, GlslModule> = _Map_fromEntries(
    map((m: GlslSource) => _tuple(m.path, moduleOf(m)), sources),
  );
  const entry: Option<{ span: SpanAt; annot: Option<TypeExpr>; value: Expr }> = _Option_match(
    _Array_find((m: GlslSource) => m.path === path, sources),
    () => None as Option<{ span: SpanAt; annot: Option<TypeExpr>; value: Expr }>,
    (m) =>
      _Array_head(
        _Array_flatMap((s: Stmt) => {
          const $match = s;
          switch ($match._tag) {
            case "SLet": {
              const { name: own, nameSpan: span, annot, value } = $match;
              return own === name
                ? [{ span: span, annot: annot, value: value }]
                : ([] as { span: SpanAt; annot: Option<TypeExpr>; value: Expr }[]);
            }
            default: {
              return [] as { span: SpanAt; annot: Option<TypeExpr>; value: Expr }[];
            }
          }
        }, m.stmts),
      ),
  );
  return ((_v) =>
    _v[0]._tag === "Some" && _v[1]._tag === "Some"
      ? (([{ value: mod }, { value: e }]) =>
          shaderOf(
            mods,
            mod,
            name,
            e.span,
            e.annot,
            e.value,
            sources,
            startState(name, recordNames(sources)),
          ))(
          _v as [
            Extract<
              [
                Option<GlslModule>,
                Option<{ span: SpanAt; annot: Option<TypeExpr>; value: Expr }>,
              ][0],
              { _tag: "Some" }
            >,
            Extract<
              [
                Option<GlslModule>,
                Option<{ span: SpanAt; annot: Option<TypeExpr>; value: Expr }>,
              ][1],
              { _tag: "Some" }
            >,
          ],
        )
      : (noEntry(`there is no function '${name}' for a shader`, path, {
          start: 0,
          end: 0,
        }) as Result<string, GlslErr[]>))(_tuple(_Map_get(path, mods), entry));
};
/**
 * The text of the fragment shader for the function `name` of the module at `path`, or
 * every error. `sources` has the modules of the graph.
 */
export const glslShader: _Curry<
  [sources: GlslSource[], path: string, name: string],
  Result<string, GlslErr[]>
> = _curry(3, glslShader$);
const shaderOf = (
  mods: Map<string, GlslModule>,
  mod: GlslModule,
  name: string,
  sp: SpanAt,
  annot: Option<TypeExpr>,
  value: Expr,
  sources: GlslSource[],
  st0: GlslState,
): Result<string, GlslErr[]> => {
  const cx: GlslCtx = topCtx(mods, mod, name);
  const fn: { v: GlslValue; st: GlslState } = evalExpr(Ast.ERef(name, sp), cx, st0);
  const t: Ty = _Map_getOr(Types.tVar(-1), spanKey(exprSpan(value)), mod.types);
  const shape: [Ty[], Ty] = takeArrows(t, 2);
  return ((_v) =>
    _v[0]._tag === "GlslFn" &&
    _v[1][0].length === 2 &&
    (([{ fn: closure }, [[uniformsT, varyingsT], result]]) => isPixel(result))(
      _v as [Extract<[GlslValue, [Ty[], Ty]][0], { _tag: "GlslFn" }>, [GlslValue, [Ty[], Ty]][1]],
    )
      ? (([{ fn: closure }, [[uniformsT, varyingsT], result]]) =>
          ((us: { fields: { label: string; ty: Ty }[]; st: GlslState }) =>
            ((vs: { fields: { label: string; ty: Ty }[]; st: GlslState }) =>
              ((uniforms: GlslHost) =>
                ((varyings: GlslHost) =>
                  ((args: GlslArg[]) =>
                    ((out: { name: string; st: GlslState }) =>
                      ((color: { v: GlslValue; st: GlslState }) =>
                        ((pixel: { name: string; zero: string; st: GlslState }) =>
                          ((local: { name: string; st: GlslState }) =>
                            eq(pixel.st.errs, [] as GlslErr[])
                              ? (Ok(
                                  _Str_join("\n", [
                                    "#version 300 es",
                                    "precision highp float;",
                                    "precision highp int;",
                                    ...section(pixel.st.structText),
                                    ...section(uniforms.lines),
                                    ...section(varyings.lines),
                                    `out vec4 ${out.name};`,
                                    ...section(pixel.st.consts),
                                    ..._Array_flatMap((f: string) => ["", f], pixel.st.functions),
                                    "",
                                    "void main() {",
                                    ...indented([
                                      `${pixel.name} ${local.name} = ${textOf(color.v)};`,
                                      `if (!${local.name}.some) discard;`,
                                      `${out.name} = ${local.name}.value;`,
                                    ]),
                                    "}",
                                    "",
                                  ]),
                                ) as Result<string, GlslErr[]>)
                              : (Err(pixel.st.errs) as Result<string, GlslErr[]>))(
                            newLocal("color", pixel.st),
                          ))(glslType(result, mod.path, sp, color.st)))(
                        callFn(closure, args, t, cx, sp, out.st),
                      ))(newGlobal("outColor", varyings.st)))([
                    { v: GlslRecord(uniforms.values), sp: sp },
                    { v: GlslRecord(varyings.values), sp: sp },
                  ]))(
                  reduce(
                    _curry(2, (host: GlslHost, f: { label: string; ty: Ty }) =>
                      addVarying(host, f.label, f.ty, uniforms, mod.path, sp),
                    ),
                    noHost(uniforms.st),
                    vs.fields,
                  ),
                ))(
                reduce(
                  _curry(2, (host: GlslHost, f: { label: string; ty: Ty }) =>
                    addUniform(host, f.label, f.ty, mod.path, sp),
                  ),
                  noHost(reserve(concat(us.fields, vs.fields), vs.st)),
                  us.fields,
                ),
              ))(
              hostFields(
                "the varyings",
                declaredParam(1, annot, mod.path, closure, varyingsT, sources),
                mod.path,
                sp,
                us.st,
              ),
            ))(
            hostFields(
              "the uniforms",
              declaredParam(0, annot, mod.path, closure, uniformsT, sources),
              mod.path,
              sp,
              fn.st,
            ),
          ))(
          _v as [
            Extract<[GlslValue, [Ty[], Ty]][0], { _tag: "GlslFn" }>,
            [GlslValue, [Ty[], Ty]][1],
          ],
        )
      : eq(fn.st.errs, [] as GlslErr[])
        ? (noEntry(
            `the shader '${name}' must be a function '(uniforms, varyings) => Option<Vec4>'`,
            mod.path,
            sp,
          ) as Result<string, GlslErr[]>)
        : (Err(fn.st.errs) as Result<string, GlslErr[]>))(_tuple(fn.v, shape));
};
