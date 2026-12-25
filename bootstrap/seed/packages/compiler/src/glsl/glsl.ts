import type { AliasField, Ctor, Expr, LamParam, Name, Stmt, TypeExpr } from "../ast/ast";
import type { SpanAt, St, Ty, TypeAt } from "../infer/types";
import type { AliasInfo } from "../infer/schemes";
import type { GlslClosure, GlslErr, GlslState, GlslValue } from "./glsl-state";
import type { GlslArg, GlslCtx, GlslModule } from "./glsl-expr";

export type GlslStage = { _tag: "GlslFragment" } | { _tag: "GlslVertex" };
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
  _Array_some,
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
import { fieldName } from "./glsl-names";
import { pathCode, termCode, textOf } from "./glsl-code";
import { callFn, evalExpr, topCtx } from "./glsl-expr";
import * as Walk from "./glsl-expr";
import {
  badHostNames,
  cannotUse,
  closedFields,
  GlslArray,
  GlslFn,
  GlslRecord,
  GlslTexture,
  glslType,
  indented,
  newGlobal,
  newLocal,
  startState,
} from "./glsl-state";
import * as Glsl from "./glsl-state";
export const GlslFragment: GlslStage = { _tag: "GlslFragment" };
export const GlslVertex: GlslStage = { _tag: "GlslVertex" };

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
        _Array_flatMap((s: Stmt) => {
          const $match = s;
          if (
            $match._tag === "SType" &&
            $match.params.length === 0 &&
            $match.alias._tag === "Some"
          ) {
            const { name, span: sp } = $match as Extract<Stmt, { _tag: "SType" }> & {
              alias: Extract<Extract<Stmt, { _tag: "SType" }>["alias"], { _tag: "Some" }>;
            };
            return [_tuple(showType(canon(aliasedType(Ast.TyName(name, sp), m.aliases))), name)];
          }
          return [] as [string, string][];
        }, m.stmts),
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
          `the uniform '${name}': a uniform is a number, a bool, a texture, a closed record of numbers and bools, or an array of them with a size`,
          path,
          sp,
          type_.st,
        ),
      };
};
const addUniform = (host: GlslHost, name: string, t: Ty, path: string, sp: SpanAt): GlslHost => {
  const $match = t;
  if ($match._tag === "TyCon" && $match.args.length === 1) {
    const {
      name: con,
      args: [item],
    } = $match as Extract<Ty, { _tag: "TyCon" }>;
    if (_Option_isSome(sizeOf(con))) {
      const type_: { name: string; zero: string; st: GlslState } = uniformType(
        name,
        item,
        path,
        sp,
        host.st,
      );
      const size: number = _Option_unwrapOr(0, sizeOf(con));
      return withHost(
        host,
        name,
        GlslArray(name, size),
        `uniform ${type_.name} ${name}[${show(size)}];`,
        type_.st,
      );
    }
  }
  if ($match._tag === "TyCon" && $match.name === "Array") {
    return {
      ...host,
      st: cannotUse(
        `the uniform '${name}': an array needs a size, such as '[number; 10]'`,
        path,
        sp,
        host.st,
      ),
    };
  }
  if ($match._tag === "TyCon" && $match.name === "Texture" && $match.args.length === 0) {
    return withHost(host, name, GlslTexture(name), `uniform highp sampler2D ${name};`, host.st);
  }
  {
    const type_: { name: string; zero: string; st: GlslState } = uniformType(
      name,
      t,
      path,
      sp,
      host.st,
    );
    return withHost(host, name, pathCode(name, 1), `uniform ${type_.name} ${name};`, type_.st);
  }
};
const addVarying = (
  host: GlslHost,
  way: string,
  name: string,
  t: Ty,
  uniforms: GlslHost,
  path: string,
  sp: SpanAt,
): GlslHost => {
  const isNumbers: boolean = _Option_isSome(vectorFields(t)) || showType(t) === "number";
  return _Map_has(name, uniforms.values)
    ? withoutHost(host, `'${name}' as a uniform and also as a varying`, path, sp)
    : isNumbers
      ? ((type_: { name: string; zero: string; st: GlslState }) =>
          withHost(host, name, pathCode(name, 1), `${way} ${type_.name} ${name};`, type_.st))(
          glslType(t, path, sp, host.st),
        )
      : withoutHost(host, `the varying '${name}': a varying is a number or a vector`, path, sp);
};
const withoutHost = (host: GlslHost, what: string, path: string, sp: SpanAt): GlslHost => ({
  ...host,
  st: cannotUse(what, path, sp, host.st),
});
const withInput = (host: GlslHost, name: string, value: GlslValue): GlslHost => ({
  ...host,
  values: _Map_set(name, value, host.values),
});
const addPixelInput = (
  host: GlslHost,
  name: string,
  t: Ty,
  uniforms: GlslHost,
  path: string,
  sp: SpanAt,
): GlslHost =>
  name !== "fragCoord"
    ? addVarying(host, "in", name, t, uniforms, path, sp)
    : eq(vectorFields(t), Some("xyzw") as Option<string>)
      ? withInput(host, name, pathCode("gl_FragCoord", 1))
      : withoutHost(
          host,
          "'fragCoord' with another type: it is the position of the pixel, a Vec4",
          path,
          sp,
        );
const addVertexInput = (
  host: GlslHost,
  name: string,
  t: Ty,
  path: string,
  sp: SpanAt,
): GlslHost => {
  const $match = _tuple(name, showType(t));
  if ($match[0] === "vertex" && $match[1] === "number") {
    return withInput(host, name, termCode("float(gl_VertexID)", 1));
  }
  if ($match[0] === "instance" && $match[1] === "number") {
    return withInput(host, name, termCode("float(gl_InstanceID)", 1));
  }
  return withoutHost(
    host,
    `'${name}' for a vertex: it has the numbers 'vertex' and 'instance'`,
    path,
    sp,
  );
};
const addVertexOutput = (
  host: GlslHost,
  name: string,
  t: Ty,
  uniforms: GlslHost,
  path: string,
  sp: SpanAt,
): GlslHost =>
  name === "position"
    ? host
    : name === "fragCoord"
      ? withoutHost(
          host,
          "'fragCoord' as a varying: the GPU gives it to the fragment shader",
          path,
          sp,
        )
      : addVarying(host, "out", name, t, uniforms, path, sp);
const section: (lines: string[]) => string[] = (lines: string[]) =>
  eq(lines, [] as string[]) ? ([] as string[]) : ["", ...lines];
const isPixel: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  if ($match._tag === "TyCon" && $match.name === "Option" && $match.args.length === 1) {
    const {
      args: [color],
    } = $match as Extract<Ty, { _tag: "TyCon" }>;
    return eq(vectorFields(color), Some("xyzw") as Option<string>);
  }
  return false;
};
const isCorner: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyRecord": {
      const { row } = $match;
      return _Array_some(
        (f: { label: string; ty: Ty }) =>
          f.label === "position" && eq(vectorFields(f.ty), Some("xyzw") as Option<string>),
        _Option_unwrapOr([] as { label: string; ty: Ty }[], closedFields(row)),
      );
    }
    default: {
      return false;
    }
  }
};
const makes = (stage: GlslStage, result: Ty): boolean => {
  const $match = stage;
  switch ($match._tag) {
    case "GlslFragment": {
      return isPixel(result);
    }
    case "GlslVertex": {
      return isCorner(result);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const noEntry: <C>(message: string, path: string, sp: SpanAt) => Result<C, GlslErr[]> = _curry(
  3,
  <C>(message: string, path: string, sp: SpanAt) =>
    Err([{ path: path, message: message, start: sp.start, end: sp.end }]) as Result<C, GlslErr[]>,
);
const glslShader$ = (
  stage: GlslStage,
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
  const $match = _tuple(_Map_get(path, mods), entry);
  if ($match[0]._tag === "Some" && $match[1]._tag === "Some") {
    const [{ value: mod }, { value: e }] = $match as [
      Extract<
        [Option<GlslModule>, Option<{ span: SpanAt; annot: Option<TypeExpr>; value: Expr }>][0],
        { _tag: "Some" }
      >,
      Extract<
        [Option<GlslModule>, Option<{ span: SpanAt; annot: Option<TypeExpr>; value: Expr }>][1],
        { _tag: "Some" }
      >,
    ];
    return shaderOf(
      stage,
      mods,
      mod,
      name,
      e.span,
      e.annot,
      e.value,
      sources,
      startState(name, recordNames(sources)),
    );
  }
  return noEntry(`there is no function '${name}' for a shader`, path, {
    start: 0,
    end: 0,
  }) as Result<string, GlslErr[]>;
};
/**
 * The text of the shader for the function `name` of the module at `path`, or
 * every error. `sources` has the modules of the graph.
 */
export const glslShader: _Curry<
  [stage: GlslStage, sources: GlslSource[], path: string, name: string],
  Result<string, GlslErr[]>
> = _curry(4, glslShader$);
const shaderOf = (
  stage: GlslStage,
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
  const path: string = mod.path;
  const fn: { v: GlslValue; st: GlslState } = evalExpr(Ast.ERef(name, sp), cx, st0);
  const t: Ty = _Map_getOr(Types.tVar(-1), spanKey(exprSpan(value)), mod.types);
  return (([params, result]: [Ty[], Ty]) => {
    const $match = _tuple(fn.v, params);
    if ($match[0]._tag === "GlslFn" && $match[1].length === 2) {
      const [{ fn: closure }, [uniformsT, inputT]] = $match as [
        Extract<[GlslValue, Ty[]][0], { _tag: "GlslFn" }>,
        [GlslValue, Ty[]][1],
      ];
      if (makes(stage, result)) {
        const us: { fields: { label: string; ty: Ty }[]; st: GlslState } = hostFields(
          "the uniforms",
          declaredParam(0, annot, path, closure, uniformsT, sources),
          path,
          sp,
          fn.st,
        );
        const ins: { fields: { label: string; ty: Ty }[]; st: GlslState } = hostFields(
          ((_v) =>
            _v._tag === "GlslFragment"
              ? "the varyings"
              : _v._tag === "GlslVertex"
                ? "the numbers of a vertex"
                : (() => {
                    throw new Error("non-exhaustive match");
                  })())(stage),
          declaredParam(1, annot, path, closure, inputT, sources),
          path,
          sp,
          us.st,
        );
        const outs: { fields: { label: string; ty: Ty }[]; st: GlslState } = ((_v) =>
          _v._tag === "GlslFragment"
            ? { fields: [] as { label: string; ty: Ty }[], st: ins.st }
            : _v._tag === "GlslVertex"
              ? hostFields("the varyings", result, path, sp, ins.st)
              : (() => {
                  throw new Error("non-exhaustive match");
                })())(stage);
        const uniforms: GlslHost = reduce(
          _curry(2, (host: GlslHost, f: { label: string; ty: Ty }) =>
            addUniform(host, f.label, f.ty, path, sp),
          ),
          noHost(reserve(concat(concat(us.fields, ins.fields), outs.fields), outs.st)),
          us.fields,
        );
        const inputs: GlslHost = reduce(
          _curry(2, (host: GlslHost, f: { label: string; ty: Ty }) => {
            const $match$ = stage;
            switch ($match$._tag) {
              case "GlslFragment": {
                return addPixelInput(host, f.label, f.ty, uniforms, path, sp);
              }
              case "GlslVertex": {
                return addVertexInput(host, f.label, f.ty, path, sp);
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          }),
          noHost(uniforms.st),
          ins.fields,
        );
        const outputs: GlslHost = reduce(
          _curry(2, (host: GlslHost, f: { label: string; ty: Ty }) =>
            addVertexOutput(host, f.label, f.ty, uniforms, path, sp),
          ),
          noHost(inputs.st),
          outs.fields,
        );
        const args: GlslArg[] = [
          { v: GlslRecord(uniforms.values), sp: sp },
          { v: GlslRecord(inputs.values), sp: sp },
        ];
        const color: { name: string; st: GlslState } = newGlobal("outColor", outputs.st);
        const made: { v: GlslValue; st: GlslState } = callFn(closure, args, t, cx, sp, color.st);
        const type_: { name: string; zero: string; st: GlslState } = glslType(
          result,
          path,
          sp,
          made.st,
        );
        const local: { name: string; st: GlslState } = newLocal(
          ((_v) =>
            _v._tag === "GlslFragment"
              ? "color"
              : _v._tag === "GlslVertex"
                ? "corner"
                : (() => {
                    throw new Error("non-exhaustive match");
                  })())(stage),
          type_.st,
        );
        const first: string = `${type_.name} ${local.name} = ${textOf(made.v)};`;
        return (([declared, body]: [string[], string[]]) =>
          eq(type_.st.errs, [] as GlslErr[])
            ? (Ok(
                _Str_join("\n", [
                  "#version 300 es",
                  "precision highp float;",
                  "precision highp int;",
                  ...section(type_.st.structText),
                  ...section(uniforms.lines),
                  ...declared,
                  ...section(type_.st.consts),
                  ..._Array_flatMap((f: string) => ["", f], type_.st.functions),
                  "",
                  "void main() {",
                  ...indented(body),
                  "}",
                  "",
                ]),
              ) as Result<string, GlslErr[]>)
            : (Err(type_.st.errs) as Result<string, GlslErr[]>))(
          ((_v) =>
            _v._tag === "GlslFragment"
              ? _tuple(
                  [...section(inputs.lines), `out vec4 ${color.name};`],
                  [
                    first,
                    `if (!${local.name}.some) discard;`,
                    `${color.name} = ${local.name}.value;`,
                  ],
                )
              : _v._tag === "GlslVertex"
                ? _tuple(section(outputs.lines), [
                    first,
                    `gl_Position = ${local.name}.position;`,
                    ...map(
                      (out: string) => `${out} = ${local.name}.${fieldName(out)};`,
                      _Map_keys(outputs.values),
                    ),
                  ])
                : (() => {
                    throw new Error("non-exhaustive match");
                  })())(stage),
        );
      }
    }
    return eq(fn.st.errs, [] as GlslErr[])
      ? (noEntry(
          ((_v) =>
            _v._tag === "GlslFragment"
              ? `the shader '${name}' must be a function '(uniforms, varyings) => Option<Vec4>'`
              : _v._tag === "GlslVertex"
                ? `the vertex shader '${name}' must be a function '(uniforms, { vertex, instance }) => { position: Vec4 }', and each other field of the result is a varying`
                : (() => {
                    throw new Error("non-exhaustive match");
                  })())(stage),
          path,
          sp,
        ) as Result<string, GlslErr[]>)
      : (Err(fn.st.errs) as Result<string, GlslErr[]>);
  })(takeArrows(t, 2));
};
