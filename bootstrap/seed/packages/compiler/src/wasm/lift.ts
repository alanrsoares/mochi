import type {
  Expr,
  Field,
  InterpPart,
  LamParam,
  LoopParam,
  MapEntry,
  MatchArm,
  PatField,
  Pattern,
  SeqElem,
  Stmt,
  TypeExpr,
} from "../ast/ast";
import type { SpanAt, Ty } from "../infer/types";

/**
 * A lifted lambda: its name, its new top-level `let`, its curried type,
 * captures first, and the span table of the function it comes from.
 */
export type Lifted = { name: string; stmt: Stmt; ty: Ty; tys: Map<string, Ty> };
/**
 * A statement with the span table of its function, which maps `spanKey`s
 * to inferred types.
 */
export type LiftItem = { stmt: Stmt; tys: Map<string, Ty> };
export type LiftSt = { next: number; out: Lifted[] };

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_contains,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_range,
  _Array_reverse,
  _List_concat,
  _Map_delete,
  _Map_fromEntries,
  _Map_get,
  _Map_set,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _PMap,
  _PSet,
  _P_MIN,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _curry,
  _done,
  _eqHash,
  _hashStr,
  _keyOf,
  _list,
  _pBits,
  _pDel,
  _pDrop,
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
  _recur,
  _setAdd,
  _tuple,
  add,
  concat,
  eq,
  filter,
  length,
  map,
  reduce,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Types from "../infer/types";
import { exprSpan } from "../infer/infer";

/**
 * The span table's key for a node.
 */
export const spanKey: (sp: SpanAt) => string = (sp: SpanAt) => `${show(sp.start)}:${show(sp.end)}`;
const paramName: (p: LamParam) => Option<string> = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPName") {
        const { name } = $loopMatch;
        return Some(name) as Option<string>;
      }
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      return None as Option<string>;
    }
  }
};
export const paramNames: (params: LamParam[]) => string[] = (params: LamParam[]) =>
  _Array_flatMap(
    (p: LamParam) => _Option_mapOr([] as string[], (n: string) => [n], paramName(p)),
    params,
  );
const indexed: <A>(xs: A[]) => [number, A][] = <A>(xs: A[]) => {
  let i: number = 0;
  let acc = [] as [number, A][];
  while (true) {
    {
      const $loopMatch = _Array_get(i, xs);
      if ($loopMatch._tag === "Some") {
        const { value: x } = $loopMatch;
        const $recur0: number = i + 1;
        const $recur1 = concat(acc, [_tuple(i, x)]);
        i = $recur0;
        acc = $recur1;
        continue;
      }
      if ($loopMatch._tag === "None") {
        return acc;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const paramBinds: (p: LamParam) => string[] = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPName") {
        const { name } = $loopMatch;
        return [name];
      }
      if ($loopMatch._tag === "LPLabeled") {
        const { name } = $loopMatch;
        return [name];
      }
      if ($loopMatch._tag === "LPRecord") {
        const { fields } = $loopMatch;
        return fields;
      }
      if ($loopMatch._tag === "LPTuple") {
        const { names } = $loopMatch;
        return names;
      }
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const isLabeled: (p: LamParam) => boolean = (p: LamParam) => _Option_isSome(labelOf(p));
const labelOf: (p: LamParam) => Option<[string, boolean, Option<Expr>]> = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPLabeled") {
        const { name, optional, defaultValue: dflt } = $loopMatch;
        return Some(_tuple(name, optional, dflt)) as Option<[string, boolean, Option<Expr>]>;
      }
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      return None as Option<[string, boolean, Option<Expr>]>;
    }
  }
};
const paramDefaults: (params: LamParam[]) => Expr[] = (params: LamParam[]) =>
  _Array_flatMap(
    (p: LamParam) =>
      ((_v) =>
        _v._tag === "Some" && _v.value[2]._tag === "Some"
          ? (({ value: [, , { value: d }] }) => [d])(
              _v as Extract<Option<[string, boolean, Option<Expr>]>, { _tag: "Some" }> & {
                value: [
                  Extract<Option<[string, boolean, Option<Expr>]>, { _tag: "Some" }>["value"][0],
                  Extract<Option<[string, boolean, Option<Expr>]>, { _tag: "Some" }>["value"][1],
                  Extract<
                    Extract<Option<[string, boolean, Option<Expr>]>, { _tag: "Some" }>["value"][2],
                    { _tag: "Some" }
                  >,
                ];
              },
            )
          : ([] as Expr[]))(labelOf(p)),
    params,
  );
const mapDefault = (p: LamParam, f: (a: Expr) => Expr): LamParam =>
  ((_v) =>
    _v._tag === "LPLabeled" && _v.defaultValue._tag === "Some"
      ? (({ name, annot, optional, defaultValue: { value: d } }) =>
          Ast.LPLabeled(name, annot, optional, Some(f(d)) as Option<Expr>))(
          _v as Extract<LamParam, { _tag: "LPLabeled" }> & {
            defaultValue: Extract<
              Extract<LamParam, { _tag: "LPLabeled" }>["defaultValue"],
              { _tag: "Some" }
            >;
          },
        )
      : _v._tag === "LPSpanned"
        ? (({ param: inner, nameSpans: sps }) => Ast.LPSpanned(mapDefault(inner, f), sps))(_v)
        : p)(p);
const paramPat = (p: LamParam, spans: SpanAt[], at: SpanAt): Option<Pattern> => {
  const bind: (a: number, b: string) => Pattern = _curry(2, (i: number, n: string) =>
    Ast.PBind(n, _Option_unwrapOr(at, _Array_get(i, spans))),
  );
  const $match = p;
  switch ($match._tag) {
    case "LPRecord": {
      const { fields } = $match;
      return Some(
        Ast.PRecord(
          map(
            (inm: [number, string]) =>
              (([i, n]: [number, string]) => ({
                label: n,
                labelSpan: _Option_unwrapOr(at, _Array_get(i, spans)),
                pat: bind(i, n),
              }))(inm),
            indexed(fields),
          ),
          at,
        ),
      ) as Option<Pattern>;
    }
    case "LPTuple": {
      const { names } = $match;
      return Some(
        Ast.PTuple(
          map(
            (inm: [number, string]) => (([i, n]: [number, string]) => bind(i, n))(inm),
            indexed(names),
          ),
          at,
        ),
      ) as Option<Pattern>;
    }
    default: {
      return None as Option<Pattern>;
    }
  }
};
const spannedPat = (p: LamParam, at: SpanAt): Option<Pattern> => {
  const $match = p;
  switch ($match._tag) {
    case "LPSpanned": {
      const { param: inner, nameSpans: spans } = $match;
      return paramPat(inner, spans, at);
    }
    default: {
      return paramPat(p, [] as SpanAt[], at);
    }
  }
};
const isPipeHole: (a: Expr) => boolean = (a: Expr) =>
  ((_v) => (_v._tag === "ERef" && _v.name === "_" ? true : false))(a);
const isPipeAtom: (e: Expr) => boolean = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      return true;
    }
    case "ENum": {
      return true;
    }
    case "EStr": {
      return true;
    }
    case "EBool": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const bindPat = (p: LamParam, psp: SpanAt): Pattern =>
  ((_v) =>
    _v._tag === "LPSpanned" && _v.param._tag === "LPName"
      ? (({ param: { name: n }, nameSpans: spans }) =>
          Ast.PBind(n, _Option_unwrapOr(psp, _Array_head(spans))))(
          _v as Extract<LamParam, { _tag: "LPSpanned" }> & {
            param: Extract<Extract<LamParam, { _tag: "LPSpanned" }>["param"], { _tag: "LPName" }>;
          },
        )
      : _v._tag === "LPName"
        ? (({ name: n }) => Ast.PBind(n, psp))(_v)
        : ((other) => _Option_unwrapOr(Ast.PWild(psp), spannedPat(other, psp)))(_v))(p);
/**
 * unpattern : Expr -> Expr
 * Each lambda's record and tuple parameters become fresh `$p` names, and
 * its body a `switch` on each with the parameter's pattern (ADR 0183). The
 * lambda keeps its span, so its type still types the new parameters. The
 * new nodes take an empty span, which the span table has no type at.
 * `let? p = v in b` becomes `switch v { | Some(p) => b | None => None }`
 * or `switch v { | Ok(p) => b | Err($e) => Err($e) }` (ADR 0184). The new
 * `None` and `Err($e)` take the `let?`'s span, which has their type, and
 * the prelude spelling, so no program name binds them (ADR 0198).
 * A pipe into a call with a placeholder, `a |> f(x, _)`, becomes `f(x, a)`
 * (ADR 0153), with `a` bound first by a `let` unless it is a name or a literal.
 */
export const unpattern: (e: Expr) => Expr = (e: Expr) =>
  ((_v) =>
    _v._tag === "ELetBind" &&
    (({ param, paramSpan: psp, monad, value, body, span: sp }) =>
      monad === "Option" || monad === "Result")(_v)
      ? (({ param, paramSpan: psp, monad, value, body, span: sp }) =>
          ((at: SpanAt) =>
            ((ok: MatchArm) =>
              ((e: string) =>
                ((fail: MatchArm) => Ast.EMatch(unpattern(value), [ok, fail], sp))(
                  monad === "Option"
                    ? {
                        pattern: Ast.PCtor("None", [] as Pattern[], None as Option<string>, at),
                        guard: None,
                        body: Ast.ERef("prelude:None", sp),
                      }
                    : {
                        pattern: Ast.PCtor("Err", [Ast.PBind(e, at)], None as Option<string>, at),
                        guard: None,
                        body: Ast.ECall(
                          Ast.ERef("prelude:Err", at),
                          [Ast.ERef(e, at)],
                          None as Option<string>,
                          sp,
                        ),
                      },
                ))(`$e${show(sp.start)}`))({
              pattern: Ast.PCtor(
                monad === "Option" ? "Some" : "Ok",
                [bindPat(param, psp)],
                None as Option<string>,
                psp,
              ),
              guard: None,
              body: unpattern(body),
            }))({ start: sp.start, end: sp.start }))(_v)
      : _v._tag === "ELetBind" &&
          (({ param, monad, value, body, span: sp }) => monad === "Task")(_v)
        ? (({ param, monad, value, body, span: sp }) =>
            Ast.ECall(
              Ast.ERef("prelude:Task.andThen", synSpan$(sp, 1)),
              [unpattern(Ast.ELambda([param], body, synSpan$(sp, 2))), unpattern(value)],
              None as Option<string>,
              sp,
            ))(_v)
        : _v._tag === "ELambda" && _v.params.length === 0
          ? (({ body, span: sp }) =>
              Ast.ELambda(
                [Ast.LPName(`$u${show(sp.start)}`, None as Option<TypeExpr>)],
                unpattern(body),
                sp,
              ))(_v as Extract<Expr, { _tag: "ELambda" }>)
          : _v._tag === "EPipe" &&
              _v.right._tag === "ECall" &&
              (({ left, right: { fn, args, origin }, span: sp }) =>
                _Option_isSome(_Array_find(isPipeHole, args)))(
                _v as Extract<Expr, { _tag: "EPipe" }> & {
                  right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }>;
                },
              )
            ? (({ left, right: { fn, args, origin }, span: sp }) =>
                ((atom: boolean) =>
                  ((at: SpanAt) =>
                    ((name: string) =>
                      ((v: Expr) =>
                        ((call: Expr) =>
                          atom
                            ? call
                            : Ast.ELetIn(
                                name,
                                at,
                                None as Option<TypeExpr>,
                                unpattern(left),
                                call,
                                sp,
                              ))(
                          Ast.ECall(
                            unpattern(fn),
                            map((a: Expr) => (isPipeHole(a) ? v : unpattern(a)), args),
                            eq(origin, Some("labeled") as Option<string>)
                              ? (None as Option<string>)
                              : origin,
                            sp,
                          ),
                        ))(atom ? unpattern(left) : Ast.ERef(name, exprSpan(left))))(
                      `$pipe@${show(sp.start)}`,
                    ))({ start: sp.start, end: sp.start }))(isPipeAtom(left)))(
                _v as Extract<Expr, { _tag: "EPipe" }> & {
                  right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }>;
                },
              )
            : _v._tag === "EPipe" &&
                _v.right._tag === "ECall" &&
                _v.right.args.length === 0 &&
                (({ left, right: { fn, origin, span: csp }, fast, span: sp }) => fast === true)(
                  _v as Extract<Expr, { _tag: "EPipe" }> & {
                    right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }>;
                  },
                )
              ? (({ left, right: { fn, origin, span: csp }, fast, span: sp }) =>
                  Ast.EPipe(
                    unpattern(left),
                    Ast.ECall(unpattern(fn), [] as Expr[], origin, csp),
                    fast,
                    sp,
                  ))(
                  _v as Extract<Expr, { _tag: "EPipe" }> & {
                    right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }>;
                  },
                )
              : _v._tag === "ECall" && _v.origin._tag === "Some" && _v.origin.value === "labeled"
                ? (({ fn, args, span: sp }) =>
                    unpattern(Ast.ECall(fn, args, None as Option<string>, sp)))(
                    _v as Extract<Expr, { _tag: "ECall" }> & {
                      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
                    },
                  )
                : _v._tag === "ECall" &&
                    _v.args.length === 3 &&
                    _v.args[2]._tag === "EArr" &&
                    _v.origin._tag === "Some" &&
                    _v.origin.value === "jsx" &&
                    (({ fn, args: [tag, props, { elements: kids, span: asp }], span: sp }) =>
                      length(jsxKids(kids)) === length(kids))(
                      _v as Extract<Expr, { _tag: "ECall" }> & {
                        args: [
                          Extract<Expr, { _tag: "ECall" }>["args"][number],
                          Extract<Expr, { _tag: "ECall" }>["args"][number],
                          Extract<
                            Extract<Expr, { _tag: "ECall" }>["args"][number],
                            { _tag: "EArr" }
                          >,
                        ];
                        origin: Extract<
                          Extract<Expr, { _tag: "ECall" }>["origin"],
                          { _tag: "Some" }
                        >;
                      },
                    )
                  ? (({ fn, args: [tag, props, { elements: kids, span: asp }], span: sp }) =>
                      unpattern(
                        Ast.ECall(
                          fn,
                          [
                            tag,
                            jsxProps(props, sp),
                            Ast.ECall(
                              Ast.ERef("$jsx", asp),
                              jsxKids(kids),
                              None as Option<string>,
                              asp,
                            ),
                          ],
                          None as Option<string>,
                          sp,
                        ),
                      ))(
                      _v as Extract<Expr, { _tag: "ECall" }> & {
                        args: [
                          Extract<Expr, { _tag: "ECall" }>["args"][number],
                          Extract<Expr, { _tag: "ECall" }>["args"][number],
                          Extract<
                            Extract<Expr, { _tag: "ECall" }>["args"][number],
                            { _tag: "EArr" }
                          >,
                        ];
                        origin: Extract<
                          Extract<Expr, { _tag: "ECall" }>["origin"],
                          { _tag: "Some" }
                        >;
                      },
                    )
                  : _v._tag === "ECall" && _v.origin._tag === "Some" && _v.origin.value === "jsx"
                    ? (({ fn, args, span: sp }) =>
                        unpattern(Ast.ECall(fn, args, None as Option<string>, sp)))(
                        _v as Extract<Expr, { _tag: "ECall" }> & {
                          origin: Extract<
                            Extract<Expr, { _tag: "ECall" }>["origin"],
                            { _tag: "Some" }
                          >;
                        },
                      )
                    : _v._tag === "ECall" && _v.args.length === 0 && _v.origin._tag === "None"
                      ? (({ fn, span: sp }) =>
                          Ast.ECall(
                            unpattern(fn),
                            [Ast.EUnit({ start: sp.end, end: sp.end })],
                            None as Option<string>,
                            sp,
                          ))(
                          _v as Extract<Expr, { _tag: "ECall" }> & {
                            origin: Extract<
                              Extract<Expr, { _tag: "ECall" }>["origin"],
                              { _tag: "None" }
                            >;
                          },
                        )
                      : _v._tag === "ELambda" &&
                          (({ params, body, span: sp }) =>
                            _Option_isSome(_Array_find(isLabeled, params)))(_v)
                        ? (({ params, body, span: sp }) =>
                            ((at: SpanAt) =>
                              ((lab: string) =>
                                ((labels: [string, boolean, Option<Expr>][]) =>
                                  ((temp: (a: string) => string) =>
                                    ((named: Expr) =>
                                      ((body2: Expr) =>
                                        unpattern(
                                          Ast.ELambda(
                                            concat(
                                              filter((p: LamParam) => !isLabeled(p), params),
                                              [Ast.LPName(lab, None as Option<TypeExpr>)],
                                            ),
                                            body2,
                                            sp,
                                          ),
                                        ))(
                                        reduce(
                                          _curry(
                                            2,
                                            (acc: Expr, l: [string, boolean, Option<Expr>]) =>
                                              (([name, optional, dflt]: [
                                                string,
                                                boolean,
                                                Option<Expr>,
                                              ]) => {
                                                const field: Expr = Ast.EField(
                                                  Ast.ERef(lab, at),
                                                  name,
                                                  optional,
                                                  at,
                                                );
                                                const v: string = `$v${show(sp.start)}`;
                                                const value: Expr = _Option_match(
                                                  dflt,
                                                  () => field,
                                                  (d) =>
                                                    Ast.EMatch(
                                                      field,
                                                      [
                                                        {
                                                          pattern: Ast.PCtor(
                                                            "Some",
                                                            [Ast.PBind(v, at)],
                                                            None as Option<string>,
                                                            at,
                                                          ),
                                                          guard: None as Option<Expr>,
                                                          body: Ast.ERef(v, at),
                                                        },
                                                        {
                                                          pattern: Ast.PCtor(
                                                            "None",
                                                            [] as Pattern[],
                                                            None as Option<string>,
                                                            at,
                                                          ),
                                                          guard: None as Option<Expr>,
                                                          body: d,
                                                        },
                                                      ],
                                                      at,
                                                    ),
                                                );
                                                return Ast.ELetIn(
                                                  temp(name),
                                                  at,
                                                  None as Option<TypeExpr>,
                                                  value,
                                                  acc,
                                                  at,
                                                );
                                              })(l),
                                          ),
                                          named,
                                          _Array_reverse(labels),
                                        ),
                                      ))(
                                      reduce(
                                        _curry(2, (acc: Expr, l: [string, boolean, Option<Expr>]) =>
                                          (([name, , ,]: [string, boolean, Option<Expr>]) =>
                                            Ast.ELetIn(
                                              name,
                                              at,
                                              None as Option<TypeExpr>,
                                              Ast.ERef(temp(name), at),
                                              acc,
                                              at,
                                            ))(l),
                                        ),
                                        body,
                                        _Array_reverse(labels),
                                      ),
                                    ))((name: string) => `$lab${show(sp.start)}.${name}`))(
                                  _Array_flatMap(
                                    (p: LamParam) =>
                                      _Option_mapOr(
                                        [] as [string, boolean, Option<Expr>][],
                                        (l: [string, boolean, Option<Expr>]) => [l],
                                        labelOf(p),
                                      ),
                                    params,
                                  ),
                                ))(`$lab${show(sp.start)}`))({ start: sp.start, end: sp.start }))(
                            _v,
                          )
                        : _v._tag === "ELambda"
                          ? (({ params, body, span: sp }) =>
                              ((at: SpanAt) =>
                                ((parts: [LamParam, Option<[string, Pattern]>][]) =>
                                  ((body2: Expr) =>
                                    Ast.ELambda(
                                      map(
                                        (part: [LamParam, Option<[string, Pattern]>]) =>
                                          (([p, ,]: [LamParam, Option<[string, Pattern]>]) => p)(
                                            part,
                                          ),
                                        parts,
                                      ),
                                      body2,
                                      sp,
                                    ))(
                                    reduce(
                                      _curry(
                                        2,
                                        (acc: Expr, part: [LamParam, Option<[string, Pattern]>]) =>
                                          ((_v) =>
                                            _v[1]._tag === "Some"
                                              ? (([
                                                  ,
                                                  {
                                                    value: [n, pat],
                                                  },
                                                ]) =>
                                                  Ast.EMatch(
                                                    Ast.ERef(n, at),
                                                    [
                                                      {
                                                        pattern: pat,
                                                        guard: None as Option<Expr>,
                                                        body: acc,
                                                      },
                                                    ],
                                                    at,
                                                  ))(
                                                  _v as [
                                                    [LamParam, Option<[string, Pattern]>][0],
                                                    Extract<
                                                      [LamParam, Option<[string, Pattern]>][1],
                                                      { _tag: "Some" }
                                                    >,
                                                  ],
                                                )
                                              : acc)(part),
                                      ),
                                      unpattern(body),
                                      _Array_reverse(parts),
                                    ),
                                  ))(
                                  map(
                                    (ip: [number, LamParam]) =>
                                      (([i, p]: [number, LamParam]) =>
                                        _Option_match(
                                          spannedPat(p, at),
                                          () => _tuple(p, None as Option<[string, Pattern]>),
                                          (pat) => {
                                            const n: string = `$p${show(sp.start)}_${show(i)}`;
                                            return _tuple(
                                              Ast.LPName(n, None as Option<TypeExpr>),
                                              Some(_tuple(n, pat)) as Option<[string, Pattern]>,
                                            );
                                          },
                                        ))(ip),
                                    indexed(params),
                                  ),
                                ))({ start: sp.start, end: sp.start }))(_v)
                          : _v._tag === "ESet"
                            ? (({ elements: elems, span: sp }) =>
                                Ast.ECall(
                                  Ast.ERef("prelude:Set.fromArray", setRefSpan(sp)),
                                  [Ast.EArr(mapElems(elems, unpattern), sp)],
                                  None as Option<string>,
                                  sp,
                                ))(_v)
                            : mapChildren$(e, unpattern))(e);
/**
 * The span of the `Set.fromArray` reference that `unpattern` gives a set
 * literal at `sp`: empty, at its end. Inference records no empty span, and
 * no other node ends with the literal's closing brace.
 */
export const setRefSpan: (sp: SpanAt) => SpanAt = (sp: SpanAt) => ({ start: sp.end, end: sp.end });
/**
 * Where a JSX element's props record has its type (ADR 0228): the plugin
 * gives the record the element's span, which holds the element's type.
 */
export const jsxPropsSpan: (sp: SpanAt) => SpanAt = (sp: SpanAt) => ({
  start: sp.end,
  end: sp.end,
});
const jsxProps = (props: Expr, sp: SpanAt): Expr =>
  ((_v) =>
    _v._tag === "ERecord" && _v.spread._tag === "None"
      ? (({ fields }) => Ast.ERecord(fields, None as Option<Expr>, jsxPropsSpan(sp)))(
          _v as Extract<Expr, { _tag: "ERecord" }> & {
            spread: Extract<Extract<Expr, { _tag: "ERecord" }>["spread"], { _tag: "None" }>;
          },
        )
      : props)(props);
const jsxKids: (es: SeqElem[]) => Expr[] = (es: SeqElem[]) =>
  _Array_flatMap((e: SeqElem) => {
    const $match = e;
    switch ($match._tag) {
      case "SEExpr": {
        const { expr: x } = $match;
        return [x];
      }
      default: {
        return [] as Expr[];
      }
    }
  }, es);
const etaCtors$ = (e: Expr, arity: (a: string, b: SpanAt) => Option<number>): Expr =>
  ((_v) =>
    _v._tag === "ECall" && _v.fn._tag === "ERef"
      ? (({ fn: { name: c, span: csp }, args, origin, span: sp }) =>
          Ast.ECall(
            Ast.ERef(c, csp),
            map((a: Expr) => etaCtors$(a, arity), args),
            origin,
            sp,
          ))(
          _v as Extract<Expr, { _tag: "ECall" }> & {
            fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
          },
        )
      : _v._tag === "EPipe" && _v.right._tag === "ERef"
        ? (({ left, right: { name: c, span: csp }, fast, span: sp }) =>
            Ast.EPipe(etaCtors$(left, arity), Ast.ERef(c, csp), fast, sp))(
            _v as Extract<Expr, { _tag: "EPipe" }> & {
              right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ERef" }>;
            },
          )
        : _v._tag === "ERef"
          ? (({ name: c, span: sp }) =>
              _Option_match(
                arity(c, sp),
                () => e,
                (n) => {
                  const at: SpanAt = ctorCallSpan(sp);
                  const names: string[] = map(
                    (i: number) => `$c${show(sp.start)}_${show(i)}`,
                    _Array_range(0, n),
                  );
                  return Ast.ELambda(
                    map((x: string) => Ast.LPName(x, None as Option<TypeExpr>), names),
                    Ast.ECall(
                      Ast.ERef(c, sp),
                      map((x: string) => Ast.ERef(x, at), names),
                      None as Option<string>,
                      at,
                    ),
                    sp,
                  );
                },
              ))(_v)
          : mapChildren$(e, (x: Expr) => etaCtors$(x, arity)))(e);
/**
 * A constructor with fields used as a value, as in `Array.map(Some, xs)`,
 * is the lambda `($c_0, …) => Some($c_0, …)`: the emitter builds a variant
 * only in a saturated call. `arity(name, sp)` is the field count of a
 * constructor reference, or `None`. The call takes `ctorCallSpan`, which
 * the emitter types as the constructor's result.
 */
export const etaCtors: _Curry<[e: Expr, arity: (a: string, b: SpanAt) => Option<number>], Expr> =
  _curry(2, etaCtors$);
const synSpan$ = (sp: SpanAt, k: number): SpanAt => ({ start: sp.start, end: sp.start - 1 - k });
/**
 * The span of the `k`th node that a `List` lowering makes for the node at
 * `sp` (ADR 0212). It ends before it starts, so no source node has it, and
 * every span that holds `sp` holds it.
 */
export const synSpan: _Curry<[sp: SpanAt, k: number], SpanAt> = _curry(2, synSpan$);
const lowerableArm: <A, B>(arm: { guard: Option<A>; pattern: Pattern } & B) => boolean = <A, B>(
  arm: { guard: Option<A>; pattern: Pattern } & B,
) =>
  _Option_isNone(arm.guard) &&
  ((_v) =>
    _v._tag === "PList" && _v.rest._tag === "None"
      ? true
      : _v._tag === "PList" && _v.rest._tag === "Some" && _v.rest.value._tag === "PBind"
        ? true
        : _v._tag === "PList" && _v.rest._tag === "Some" && _v.rest.value._tag === "PWild"
          ? true
          : _v._tag === "PBind"
            ? true
            : _v._tag === "PWild"
              ? true
              : false)(arm.pattern);
const isListPat: (p: Pattern) => boolean = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PList": {
      return true;
    }
    default: {
      return false;
    }
  }
};
export const lazySwitch: <A, B>(arms: ({ pattern: Pattern; guard: Option<A> } & B)[]) => boolean = <
  A,
  B,
>(
  arms: ({ pattern: Pattern; guard: Option<A> } & B)[],
) =>
  _Option_isSome(
    _Array_find((a: { pattern: Pattern; guard: Option<A> } & B) => isListPat(a.pattern), arms),
  ) &&
  length(filter((a: { guard: Option<A>; pattern: Pattern } & B) => !lowerableArm(a), arms)) === 0;
const lowerLists$ = (e: Expr, isList: (a: SpanAt) => boolean): Expr =>
  ((_v) =>
    _v._tag === "EList"
      ? (({ elements: elems, span: sp }) =>
          lowerListLit(
            mapElems(elems, (x: Expr) => lowerLists$(x, isList)),
            sp,
          ))(_v)
      : _v._tag === "EMatch" && (({ scrutinee: scrut, arms, span: sp }) => lazySwitch(arms))(_v)
        ? (({ scrutinee: scrut, arms, span: sp }) =>
            ((v: string) =>
              ((ref: Expr) =>
                ((lowered: MatchArm[]) =>
                  Ast.ELetIn(
                    v,
                    exprSpan(scrut),
                    None as Option<TypeExpr>,
                    lowerLists$(scrut, isList),
                    lazyArm(lowered, 0, ref, sp),
                    sp,
                  ))(map((a: MatchArm) => ({ ...a, body: lowerLists$(a.body, isList) }), arms)))(
                Ast.ERef(v, exprSpan(scrut)),
              ))(`$ls${show(sp.start)}`))(_v)
        : _v._tag === "ECall" &&
            _v.fn._tag === "ERef" &&
            _v.fn.name === "concat" &&
            _v.args.length === 2 &&
            _v.origin._tag === "Some" &&
            _v.origin.value === "op" &&
            (({ fn: { span: fsp }, args: [a, b], span: sp }) => isList(sp))(
              _v as Extract<Expr, { _tag: "ECall" }> & {
                fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
              },
            )
          ? (({ fn: { span: fsp }, args: [a, b], span: sp }) =>
              Ast.ECall(
                Ast.ERef("prelude:List.concat", fsp),
                [lowerLists$(a, isList), lowerLists$(b, isList)],
                None as Option<string>,
                sp,
              ))(
              _v as Extract<Expr, { _tag: "ECall" }> & {
                fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
                origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
              },
            )
          : mapChildren$(e, (x: Expr) => lowerLists$(x, isList)))(e);
/**
 * lowerLists : Expr -> Expr
 * A `List` literal `@{a, ...s}` is `List.lcons(() => a, List.lspread(() =>
 * s, List.empty))`: each element and spread computes when a pull reaches
 * it. A lazy `List` switch binds its scrutinee once, then tries each arm in
 * turn: arm `@{p, q, ...r}` binds `l` to `List.lbuf(2, l)`, which forces the
 * first two cells once, and matches `[p, q, ..._]` on `List.lpull(2, l)`,
 * with `r` bound to `drop(2, l)`. An arm without a rest pulls
 * one more, so `@{p}` matches only a list of one. `a ++ b` on lists, where
 * `isList` holds at its span, is `List.concat(a, b)`. The new nodes take
 * `synSpan`s of the literal or the switch; the emitter types them
 * (ADR 0212).
 */
export const lowerLists: _Curry<[e: Expr, isList: (a: SpanAt) => boolean], Expr> = _curry(
  2,
  lowerLists$,
);
const lowerMaps$ = (e: Expr, mapAt: (a: SpanAt) => Option<string>): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "EMap": {
      const { entries, span: sp } = $match;
      return _Option_match(
        mapAt(sp),
        () => mapChildren$(e, (x: Expr) => lowerMaps$(x, mapAt)),
        (ns) =>
          Ast.ECall(
            Ast.ERef(`prelude:${ns}.fromEntries`, synSpan$(sp, 1)),
            [
              Ast.EArr(
                _Array_flatMap(
                  (i: number) =>
                    _Option_match(
                      _Array_get(i, entries),
                      () => [] as SeqElem[],
                      (x) => [
                        Ast.SEExpr(
                          Ast.ETuple(
                            [lowerMaps$(x.key, mapAt), lowerMaps$(x.value, mapAt)],
                            synSpan$(sp, 3 + i),
                          ),
                        ),
                      ],
                    ),
                  _Array_range(0, length(entries)),
                ),
                synSpan$(sp, 2),
              ),
            ],
            None as Option<string>,
            sp,
          ),
      );
    }
    default: {
      return mapChildren$(e, (x: Expr) => lowerMaps$(x, mapAt));
    }
  }
};
/**
 * lowerMaps : Expr -> Expr
 * A `Map` or `Dict` literal `#{k: v, ...}` is `Map.fromEntries([(k, v),
 * ...])` (`Dict.fromEntries` for a `Dict`), so only the helpers build a
 * `Map` and its hash index. `mapAt` names the type at a literal's span. The
 * call takes `synSpan(sp, 1)`, the array `synSpan(sp, 2)`, and entry `i`'s
 * tuple `synSpan(sp, 3 + i)`; the emitter types them (ADR 0221).
 */
export const lowerMaps: _Curry<[e: Expr, mapAt: (a: SpanAt) => Option<string>], Expr> = _curry(
  2,
  lowerMaps$,
);
const lowerListLit = (elems: SeqElem[], sp: SpanAt): Expr => {
  const n: number = length(elems);
  const at: (a: number) => SpanAt = (i: number) => (i === 0 ? sp : synSpan$(sp, 3 * i + 3));
  let i: number = n - 1;
  let acc: Expr = Ast.ERef("prelude:List.empty", n === 0 ? sp : synSpan$(sp, 0));
  while (true) {
    const _step = ((_v) =>
      _v._tag === "Some" && _v.value._tag === "SEExpr"
        ? (({ value: { expr: x } }) =>
            _recur(
              i - 1,
              Ast.ECall(
                Ast.ERef("prelude:List.lcons", synSpan$(sp, 3 * i + 1)),
                [Ast.ELambda([] as LamParam[], x, synSpan$(sp, 3 * i + 2)), acc],
                None as Option<string>,
                at(i),
              ),
            ))(
            _v as Extract<Option<SeqElem>, { _tag: "Some" }> & {
              value: Extract<
                Extract<Option<SeqElem>, { _tag: "Some" }>["value"],
                { _tag: "SEExpr" }
              >;
            },
          )
        : _v._tag === "Some" && _v.value._tag === "SESpread"
          ? (({ value: { expr: x } }) =>
              _recur(
                i - 1,
                Ast.ECall(
                  Ast.ERef("prelude:List.lspread", synSpan$(sp, 3 * i + 1)),
                  [Ast.ELambda([] as LamParam[], x, synSpan$(sp, 3 * i + 2)), acc],
                  None as Option<string>,
                  at(i),
                ),
              ))(
              _v as Extract<Option<SeqElem>, { _tag: "Some" }> & {
                value: Extract<
                  Extract<Option<SeqElem>, { _tag: "Some" }>["value"],
                  { _tag: "SESpread" }
                >;
              },
            )
          : _v._tag === "None"
            ? _done(acc)
            : (() => {
                throw new Error("non-exhaustive match");
              })())(_Array_get(i, elems));
    if (_step._tag === "recur") {
      [i, acc] = _step.args;
      continue;
    }
    return _step.value;
  }
};
const lazyArm: <A>(
  arms: ({ body: Expr; pattern: Pattern } & A)[],
  i: number,
  ref0: Expr,
  sp: SpanAt,
) => Expr = _curry(
  4,
  <A>(arms: ({ body: Expr; pattern: Pattern } & A)[], i: number, ref0: Expr, sp: SpanAt) =>
    ((_v) =>
      _v._tag === "Some" && _v.value.pattern._tag === "PList"
        ? (({
            value: {
              pattern: { elems: ps, rest },
              body,
            },
          }) =>
            ((k: number) =>
              ((want: number) =>
                ((b: number) =>
                  ((num: (a: number, b: number) => Expr) =>
                    ((rsp: SpanAt) =>
                      ((v: string) =>
                        ((ref: Expr) =>
                          ((pull: Expr) =>
                            ((bound: Expr) =>
                              ((hit: MatchArm) =>
                                Ast.ELetIn(
                                  v,
                                  rsp,
                                  None as Option<TypeExpr>,
                                  Ast.ECall(
                                    Ast.ERef("prelude:List.lbuf", synSpan$(sp, b + 8)),
                                    [num(want, 9), ref0],
                                    None as Option<string>,
                                    synSpan$(sp, b + 10),
                                  ),
                                  Ast.EMatch(
                                    pull,
                                    i + 1 < length(arms)
                                      ? [
                                          hit,
                                          {
                                            pattern: Ast.PWild(sp),
                                            guard: None as Option<Expr>,
                                            body: lazyArm(arms, i + 1, ref, sp),
                                          },
                                        ]
                                      : [hit],
                                    sp,
                                  ),
                                  sp,
                                ))({
                                pattern: Ast.PArr(
                                  ps,
                                  _Option_map((_: Pattern) => Ast.PWild(sp), rest),
                                  synSpan$(sp, b + 6),
                                ),
                                guard: None,
                                body: bound,
                              }))(
                              ((_v) =>
                                _v._tag === "Some" && _v.value._tag === "PBind"
                                  ? (({ value: { name: r, span: rsp } }) =>
                                      Ast.ELetIn(
                                        r,
                                        rsp,
                                        None as Option<TypeExpr>,
                                        Ast.ECall(
                                          Ast.ERef("prelude:drop", synSpan$(sp, b + 4)),
                                          [num(k, 5), ref],
                                          None as Option<string>,
                                          synSpan$(sp, b + 7),
                                        ),
                                        body,
                                        sp,
                                      ))(
                                      _v as Extract<Option<Pattern>, { _tag: "Some" }> & {
                                        value: Extract<
                                          Extract<Option<Pattern>, { _tag: "Some" }>["value"],
                                          { _tag: "PBind" }
                                        >;
                                      },
                                    )
                                  : body)(rest),
                            ))(
                            Ast.ECall(
                              Ast.ERef("prelude:List.lpull", synSpan$(sp, b + 1)),
                              [num(want, 2), ref],
                              None as Option<string>,
                              synSpan$(sp, b + 3),
                            ),
                          ))(Ast.ERef(v, rsp)))(`$lb${show(sp.start)}_${show(i)}`))(
                      exprSpan(ref0),
                    ))(
                    _curry(2, (x: number, j: number) => Ast.ENum(x, show(x), synSpan$(sp, b + j))),
                  ))(12 * i))(_Option_isSome(rest) ? k : k + 1))(length(ps)))(
            _v as Extract<Option<{ body: Expr; pattern: Pattern } & A>, { _tag: "Some" }> & {
              value: Extract<
                Option<{ body: Expr; pattern: Pattern } & A>,
                { _tag: "Some" }
              >["value"] & {
                pattern: Extract<
                  Extract<
                    Option<{ body: Expr; pattern: Pattern } & A>,
                    { _tag: "Some" }
                  >["value"]["pattern"],
                  { _tag: "PList" }
                >;
              };
            },
          )
        : _v._tag === "Some" && _v.value.pattern._tag === "PBind"
          ? (({
              value: {
                pattern: { name: x, span: xsp },
                body,
              },
            }) => Ast.ELetIn(x, xsp, None as Option<TypeExpr>, ref0, body, sp))(
              _v as Extract<Option<{ body: Expr; pattern: Pattern } & A>, { _tag: "Some" }> & {
                value: Extract<
                  Option<{ body: Expr; pattern: Pattern } & A>,
                  { _tag: "Some" }
                >["value"] & {
                  pattern: Extract<
                    Extract<
                      Option<{ body: Expr; pattern: Pattern } & A>,
                      { _tag: "Some" }
                    >["value"]["pattern"],
                    { _tag: "PBind" }
                  >;
                };
              },
            )
          : _v._tag === "Some"
            ? (({ value: { body } }) => body)(
                _v as Extract<Option<{ body: Expr; pattern: Pattern } & A>, { _tag: "Some" }>,
              )
            : _v._tag === "None"
              ? ref0
              : (() => {
                  throw new Error("non-exhaustive match");
                })())(_Array_get(i, arms)),
);
/**
 * The span of the call that `etaCtors` makes for a reference at `sp`:
 * empty, at its end. No other node ends with a name and has an empty span.
 */
export const ctorCallSpan: (sp: SpanAt) => SpanAt = (sp: SpanAt) => ({
  start: sp.end,
  end: sp.end,
});
const addAll: <A>(names: A[], set: Set<A>) => Set<A> = _curry(2, <A>(names: A[], set: Set<A>) =>
  reduce(
    _curry(2, (acc: Set<A>, n: A) => _Set_add(n, acc)),
    set,
    names,
  ),
);
const patNames: (p: Pattern) => string[] = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PBind": {
      const { name } = $match;
      return [name];
    }
    case "PAs": {
      const { pat: inner, name } = $match;
      return concat([name], patNames(inner));
    }
    case "PTuple": {
      const { elems: ps } = $match;
      return _Array_flatMap(patNames, ps);
    }
    case "PRecord": {
      const { fields: fs } = $match;
      return _Array_flatMap((f: PatField) => patNames(f.pat), fs);
    }
    case "PCtor": {
      const { args: ps } = $match;
      return _Array_flatMap(patNames, ps);
    }
    case "PArr": {
      const { elems: ps, rest } = $match;
      return concat(_Array_flatMap(patNames, ps), _Option_mapOr([] as string[], patNames, rest));
    }
    case "PList": {
      const { elems: ps, rest } = $match;
      return concat(_Array_flatMap(patNames, ps), _Option_mapOr([] as string[], patNames, rest));
    }
    case "POr": {
      const { alts } = $match;
      return _Option_mapOr([] as string[], patNames, _Array_head(alts));
    }
    default: {
      return [] as string[];
    }
  }
};
/**
 * Every name that a binder in `e` binds.
 */
export const rebinds: (e: Expr) => string[] = (e: Expr) => {
  const own: string[] = ((_v) =>
    _v._tag === "ELambda"
      ? (({ params }) => _Array_flatMap(paramBinds, params))(_v)
      : _v._tag === "ELetIn"
        ? (({ name: n }) => [n])(_v)
        : _v._tag === "ELetBind"
          ? (({ param }) => paramBinds(param))(_v)
          : _v._tag === "EMatch"
            ? (({ arms }) => _Array_flatMap((a: MatchArm) => patNames(a.pattern), arms))(_v)
            : _v._tag === "ELoop"
              ? (({ params }) => map((p: LoopParam) => p.name, params))(_v)
              : ([] as string[]))(e);
  return concat(own, _Array_flatMap(rebinds, children(e)));
};
/**
 * The expressions of an interpolation's parts, in order.
 */
export const interpExprs: (parts: InterpPart[]) => Expr[] = (parts: InterpPart[]) =>
  _Array_flatMap((p: InterpPart) => {
    const $match = p;
    switch ($match._tag) {
      case "IPExpr": {
        const { expr: x } = $match;
        return [x];
      }
      case "IPLit": {
        return [] as Expr[];
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }, parts);
const withInterpExprs = (parts: InterpPart[], xs: Expr[]): InterpPart[] =>
  (([out, ,]: [InterpPart[], number]) => out)(
    reduce(
      _curry(2, (acc: [InterpPart[], number], p: InterpPart) =>
        (([done, i]: [InterpPart[], number]) => {
          const $match = p;
          switch ($match._tag) {
            case "IPExpr": {
              const { expr: x } = $match;
              return _tuple(
                concat(done, [Ast.IPExpr(_Option_unwrapOr(x, _Array_get(i, xs)))]),
                i + 1,
              );
            }
            default: {
              const lit = $match;
              return _tuple(concat(done, [lit]), i);
            }
          }
        })(acc),
      ),
      _tuple([] as InterpPart[], 0),
      parts,
    ),
  );
const isOp: (origin: Option<string>) => boolean = (origin: Option<string>) =>
  ((_v) => (_v._tag === "Some" && _v.value === "op" ? true : false))(origin);
const freeRefs$ = (e: Expr, bound: Set<string>): [string, SpanAt][] => {
  let $e = e;
  let $bound = bound;
  while (true) {
    const e = $e,
      bound = $bound;
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ERef") {
        const { name, span: sp } = $loopMatch;
        return _Set_has(name, bound) ? ([] as [string, SpanAt][]) : [_tuple(name, sp)];
      }
      if ($loopMatch._tag === "ENum") {
        return [] as [string, SpanAt][];
      }
      if ($loopMatch._tag === "EUnit") {
        return [] as [string, SpanAt][];
      }
      if ($loopMatch._tag === "EBool") {
        return [] as [string, SpanAt][];
      }
      if ($loopMatch._tag === "EStr") {
        return [] as [string, SpanAt][];
      }
      if ($loopMatch._tag === "ECall") {
        const { fn, args, origin } = $loopMatch;
        return concat(
          isOp(origin) ? ([] as [string, SpanAt][]) : freeRefs$(fn, bound),
          _Array_flatMap((a: Expr) => freeRefs$(a, bound), args),
        );
      }
      if ($loopMatch._tag === "ELambda") {
        const { params, body } = $loopMatch;
        return ((positional: LamParam[]) =>
          concat(
            _Array_flatMap(
              (d: Expr) => freeRefs$(d, addAll(_Array_flatMap(paramBinds, positional), bound)),
              paramDefaults(params),
            ),
            freeRefs$(body, addAll(_Array_flatMap(paramBinds, params), bound)),
          ))(filter((p: LamParam) => !isLabeled(p), params));
      }
      if ($loopMatch._tag === "ELetIn") {
        const { name, value, body } = $loopMatch;
        return ((_v) =>
          _v._tag === "ELambda"
            ? (([group, rest]: [
                {
                  name: string;
                  ns: SpanAt;
                  annot: Option<TypeExpr>;
                  fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                  sp: SpanAt;
                }[],
                Expr,
              ]) => {
                const inner: Set<string> = addAll(
                  map(
                    (g: {
                      name: string;
                      ns: SpanAt;
                      annot: Option<TypeExpr>;
                      fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                      sp: SpanAt;
                    }) => g.name,
                    group,
                  ),
                  bound,
                );
                return concat(
                  _Array_flatMap(
                    (g: {
                      fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                      name: string;
                      ns: SpanAt;
                      annot: Option<TypeExpr>;
                      sp: SpanAt;
                    }) => freeRefs$(groupLambda(g), inner),
                    group,
                  ),
                  freeRefs$(rest, inner),
                );
              })(localGroup(e))
            : concat(freeRefs$(value, bound), freeRefs$(body, _Set_add(name, bound))))(value);
      }
      if ($loopMatch._tag === "EPipe") {
        const { left, right } = $loopMatch;
        return concat(freeRefs$(left, bound), freeRefs$(right, bound));
      }
      if ($loopMatch._tag === "ETernary") {
        const { cond: c, thenE: t, elseE: f } = $loopMatch;
        return concat(concat(freeRefs$(c, bound), freeRefs$(t, bound)), freeRefs$(f, bound));
      }
      if ($loopMatch._tag === "EMatch") {
        const { scrutinee: scrut, arms } = $loopMatch;
        return concat(
          freeRefs$(scrut, bound),
          _Array_flatMap((arm: MatchArm) => {
            const inner: Set<string> = addAll(patNames(arm.pattern), bound);
            return concat(
              _Option_mapOr([] as [string, SpanAt][], (g: Expr) => freeRefs$(g, inner), arm.guard),
              freeRefs$(arm.body, inner),
            );
          }, arms),
        );
      }
      if ($loopMatch._tag === "ERecord") {
        const { fields, spread } = $loopMatch;
        return concat(
          _Array_flatMap((f: Field) => freeRefs$(f.value, bound), fields),
          _Option_mapOr([] as [string, SpanAt][], (s: Expr) => freeRefs$(s, bound), spread),
        );
      }
      if ($loopMatch._tag === "EField") {
        const { target, name, span: sp } = $loopMatch;
        {
          const $loopMatch = target;
          if ($loopMatch._tag === "ERef") {
            const { name: ns, span: nsp } = $loopMatch;
            return _Set_has(ns, bound)
              ? ([] as [string, SpanAt][])
              : [_tuple(ns, nsp), _tuple(`${ns}.${name}`, sp)];
          }
          const $recur0 = target;
          const $recur1 = bound;
          $e = $recur0;
          $bound = $recur1;
          continue;
        }
      }
      if ($loopMatch._tag === "EArr") {
        const { elements: elems } = $loopMatch;
        return _Array_flatMap((x: Expr) => freeRefs$(x, bound), elemExprs(elems));
      }
      if ($loopMatch._tag === "EList") {
        const { elements: elems } = $loopMatch;
        return _Array_flatMap((x: Expr) => freeRefs$(x, bound), elemExprs(elems));
      }
      if ($loopMatch._tag === "ESet") {
        const { elements: elems } = $loopMatch;
        return _Array_flatMap((x: Expr) => freeRefs$(x, bound), elemExprs(elems));
      }
      if ($loopMatch._tag === "EMap") {
        const { entries } = $loopMatch;
        return _Array_flatMap(
          (x: MapEntry) => concat(freeRefs$(x.key, bound), freeRefs$(x.value, bound)),
          entries,
        );
      }
      if ($loopMatch._tag === "ELoop") {
        const { params, body } = $loopMatch;
        return concat(
          _Array_flatMap((p: LoopParam) => freeRefs$(p.init, bound), params),
          freeRefs$(
            body,
            addAll(
              map((p: LoopParam) => p.name, params),
              bound,
            ),
          ),
        );
      }
      if ($loopMatch._tag === "ELetBind") {
        const { param, value, body } = $loopMatch;
        return concat(freeRefs$(value, bound), freeRefs$(body, addAll(paramBinds(param), bound)));
      }
      if ($loopMatch._tag === "ERecur") {
        const { args } = $loopMatch;
        return _Array_flatMap((a: Expr) => freeRefs$(a, bound), args);
      }
      if ($loopMatch._tag === "ETuple") {
        const { elements: es } = $loopMatch;
        return _Array_flatMap((a: Expr) => freeRefs$(a, bound), es);
      }
      if ($loopMatch._tag === "EDo") {
        const { exprs: es } = $loopMatch;
        return _Array_flatMap((a: Expr) => freeRefs$(a, bound), es);
      }
      if ($loopMatch._tag === "EInterp") {
        const { parts } = $loopMatch;
        return _Array_flatMap((a: Expr) => freeRefs$(a, bound), interpExprs(parts));
      }
      throw new Error("non-exhaustive match");
    }
  }
};
export const freeRefs: _Curry<[e: Expr, bound: Set<string>], [string, SpanAt][]> = _curry(
  2,
  freeRefs$,
);
const uniqueLocals$ = (e: Expr, scope: Map<string, string>): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      const { name: n, span: sp } = $match;
      return _Option_mapOr(e, (u: string) => Ast.ERef(u, sp), _Map_get(n, scope));
    }
    case "ELambda": {
      const { params, body, span: sp } = $match;
      const positional: LamParam[] = filter((p: LamParam) => !isLabeled(p), params);
      const dscope: Map<string, string> = without(_Array_flatMap(paramBinds, positional), scope);
      return Ast.ELambda(
        map((p: LamParam) => mapDefault(p, (d: Expr) => uniqueLocals$(d, dscope)), params),
        uniqueLocals$(body, without(_Array_flatMap(paramBinds, params), scope)),
        sp,
      );
    }
    case "ELetIn": {
      const { name, nameSpan: ns, annot, value, body, span: sp } = $match;
      const $match$ = value;
      switch ($match$._tag) {
        case "ELambda": {
          return (([group, rest]: [
            {
              name: string;
              ns: SpanAt;
              annot: Option<TypeExpr>;
              fn: { params: LamParam[]; body: Expr; sp: SpanAt };
              sp: SpanAt;
            }[],
            Expr,
          ]) => {
            const inner: Map<string, string> = reduce(
              _curry(
                2,
                (
                  m: Map<string, string>,
                  g: {
                    name: string;
                    ns: SpanAt;
                    annot: Option<TypeExpr>;
                    fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                    sp: SpanAt;
                  },
                ) => _Map_set(g.name, uniqueName(g.name, g.ns), m),
              ),
              scope,
              group,
            );
            return withGroup(
              map(
                (g: {
                  name: string;
                  ns: SpanAt;
                  annot: Option<TypeExpr>;
                  fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                  sp: SpanAt;
                }) => ({ ...g, name: uniqueName(g.name, g.ns) }),
                group,
              ),
              map(
                (g: {
                  fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                  name: string;
                  ns: SpanAt;
                  annot: Option<TypeExpr>;
                  sp: SpanAt;
                }) => uniqueLocals$(groupLambda(g), inner),
                group,
              ),
              uniqueLocals$(rest, inner),
            );
          })(localGroup(e));
        }
        default: {
          return Ast.ELetIn(
            uniqueName(name, ns),
            ns,
            annot,
            uniqueLocals$(value, scope),
            uniqueLocals$(body, _Map_set(name, uniqueName(name, ns), scope)),
            sp,
          );
        }
      }
    }
    case "EMatch": {
      const { scrutinee: scrut, arms, span: sp } = $match;
      return Ast.EMatch(
        uniqueLocals$(scrut, scope),
        map((a: MatchArm) => {
          const inner: Map<string, string> = without(patNames(a.pattern), scope);
          return {
            ...a,
            guard: _Option_map((g: Expr) => uniqueLocals$(g, inner), a.guard),
            body: uniqueLocals$(a.body, inner),
          };
        }, arms),
        sp,
      );
    }
    case "ELoop": {
      const { params, body, span: sp } = $match;
      return Ast.ELoop(
        map((p: LoopParam) => ({ ...p, init: uniqueLocals$(p.init, scope) }), params),
        uniqueLocals$(
          body,
          without(
            map((p: LoopParam) => p.name, params),
            scope,
          ),
        ),
        sp,
      );
    }
    case "ELetBind": {
      const { param, paramSpan: psp, monad, value, body, span: sp } = $match;
      return Ast.ELetBind(
        param,
        psp,
        monad,
        uniqueLocals$(value, scope),
        uniqueLocals$(body, without(paramBinds(param), scope)),
        sp,
      );
    }
    default: {
      return mapChildren$(e, (x: Expr) => uniqueLocals$(x, scope));
    }
  }
};
/**
 * `e` with each `let … in` binder and its references renamed to
 * `name$<binder start>`, which no other binder has. Scopes are inference's:
 * a local lambda sees its adjacent group (ADR 0067, 0197), any other
 * initializer does not see its own name, and a parameter, pattern or loop
 * name hides an outer local. After this, a rewrite that moves a group
 * boundary (eta-expansion, hoisting) cannot change what a name means.
 */
export const uniqueLocals: _Curry<[e: Expr, scope: Map<string, string>], Expr> = _curry(
  2,
  uniqueLocals$,
);
const uniqueName = (name: string, ns: SpanAt): string => concat(concat(name, "$"), show(ns.start));
const elemExprs: (elems: SeqElem[]) => Expr[] = (elems: SeqElem[]) =>
  map((el: SeqElem) => {
    const $match = el;
    switch ($match._tag) {
      case "SEExpr": {
        const { expr: x } = $match;
        return x;
      }
      case "SESpread": {
        const { expr: x } = $match;
        return x;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }, elems);
const mapElems = (elems: SeqElem[], f: (a: Expr) => Expr): SeqElem[] =>
  map((el: SeqElem) => {
    const $match = el;
    switch ($match._tag) {
      case "SEExpr": {
        const { expr: x } = $match;
        return Ast.SEExpr(f(x));
      }
      case "SESpread": {
        const { expr: x } = $match;
        return Ast.SESpread(f(x));
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }, elems);
const zipWith: <A, B, C>(f: (a: A, b: B) => C, xs: A[], ys: B[]) => C[] = _curry(
  3,
  <A, B, C>(f: (a: A, b: B) => C, xs: A[], ys: B[]) => {
    let i: number = 0;
    let acc = [] as C[];
    while (true) {
      const _step = ((_v) =>
        _v[0]._tag === "Some" && _v[1]._tag === "Some"
          ? (([{ value: x }, { value: y }]) => _recur(i + 1, concat(acc, [f(x, y)])))(
              _v as [
                Extract<[Option<A>, Option<B>][0], { _tag: "Some" }>,
                Extract<[Option<A>, Option<B>][1], { _tag: "Some" }>,
              ],
            )
          : _done(acc))(_tuple(_Array_get(i, xs), _Array_get(i, ys)));
      if (_step._tag === "recur") {
        [i, acc] = _step.args;
        continue;
      }
      return _step.value;
    }
  },
);
const firstRefs: <A, B>(refs: [A, B][]) => [A, B][] = <A, B>(refs: [A, B][]) =>
  reduce(
    _curry(2, (acc: [A, B][], r: [A, B]) =>
      (([n, ,]: [A, B]) =>
        _Option_isSome(_Array_find((x: [A, B]) => (([m, ,]: [A, B]) => eq(m, n))(x), acc))
          ? acc
          : concat(acc, [r]))(r),
    ),
    [] as [A, B][],
    refs,
  );
const liftAll = (
  es: Expr[],
  locals: Set<string>,
  owner: string,
  tys: Map<string, Ty>,
  st: LiftSt,
): [Expr[], LiftSt] =>
  reduce(
    _curry(2, (acc: [Expr[], LiftSt], e: Expr) =>
      (([done, s]: [Expr[], LiftSt]) =>
        (([e2, s2]: [Expr, LiftSt]) => _tuple(concat(done, [e2]), s2))(
          lift(e, locals, owner, tys, s),
        ))(acc),
    ),
    _tuple([] as Expr[], st),
    es,
  );
const liftOpt = (
  o: Option<Expr>,
  locals: Set<string>,
  owner: string,
  tys: Map<string, Ty>,
  st: LiftSt,
): [Option<Expr>, LiftSt] =>
  _Option_match(
    o,
    () => _tuple(None as Option<Expr>, st),
    (e) =>
      (([e2, s2]: [Expr, LiftSt]) => _tuple(Some(e2) as Option<Expr>, s2))(
        lift(e, locals, owner, tys, st),
      ),
  );
const mapChildren$ = (e: Expr, f: (a: Expr) => Expr): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      return e;
    }
    case "ENum": {
      return e;
    }
    case "EUnit": {
      return e;
    }
    case "EBool": {
      return e;
    }
    case "EStr": {
      return e;
    }
    case "ECall": {
      const { fn, args, origin, span: sp } = $match;
      return Ast.ECall(isOp(origin) ? fn : f(fn), map(f, args), origin, sp);
    }
    case "ELambda": {
      const { params, body, span: sp } = $match;
      return Ast.ELambda(
        map((p: LamParam) => mapDefault(p, f), params),
        f(body),
        sp,
      );
    }
    case "ELetIn": {
      const { name, nameSpan: ns, annot, value, body, span: sp } = $match;
      return Ast.ELetIn(name, ns, annot, f(value), f(body), sp);
    }
    case "ELetBind": {
      const { param, paramSpan: psp, monad, value, body, span: sp } = $match;
      return Ast.ELetBind(param, psp, monad, f(value), f(body), sp);
    }
    case "EPipe": {
      const { left, right, fast, span: sp } = $match;
      return Ast.EPipe(f(left), f(right), fast, sp);
    }
    case "ETernary": {
      const { cond: c, thenE: t, elseE: x, span: sp } = $match;
      return Ast.ETernary(f(c), f(t), f(x), sp);
    }
    case "EMatch": {
      const { scrutinee: scrut, arms, span: sp } = $match;
      return Ast.EMatch(
        f(scrut),
        map((a: MatchArm) => ({ ...a, guard: _Option_map(f, a.guard), body: f(a.body) }), arms),
        sp,
      );
    }
    case "ERecord": {
      const { fields, spread, span: sp } = $match;
      return Ast.ERecord(
        map((x: Field) => ({ ...x, value: f(x.value) }), fields),
        _Option_map(f, spread),
        sp,
      );
    }
    case "EField": {
      const { target, name, optional, span: sp } = $match;
      return Ast.EField(f(target), name, optional, sp);
    }
    case "ELoop": {
      const { params, body, span: sp } = $match;
      return Ast.ELoop(
        map((p: LoopParam) => ({ ...p, init: f(p.init) }), params),
        f(body),
        sp,
      );
    }
    case "ERecur": {
      const { args, span: sp } = $match;
      return Ast.ERecur(map(f, args), sp);
    }
    case "ETuple": {
      const { elements: es, span: sp } = $match;
      return Ast.ETuple(map(f, es), sp);
    }
    case "EDo": {
      const { exprs: es, span: sp } = $match;
      return Ast.EDo(map(f, es), sp);
    }
    case "EArr": {
      const { elements: elems, span: sp } = $match;
      return Ast.EArr(mapElems(elems, f), sp);
    }
    case "EList": {
      const { elements: elems, span: sp } = $match;
      return Ast.EList(mapElems(elems, f), sp);
    }
    case "ESet": {
      const { elements: elems, span: sp } = $match;
      return Ast.ESet(mapElems(elems, f), sp);
    }
    case "EMap": {
      const { entries, span: sp } = $match;
      return Ast.EMap(
        map((x: MapEntry) => ({ key: f(x.key), value: f(x.value) }), entries),
        sp,
      );
    }
    case "EInterp": {
      const { parts, span: sp } = $match;
      return Ast.EInterp(withInterpExprs(parts, map(f, interpExprs(parts))), sp);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const mapChildren: _Curry<[e: Expr, f: (a: Expr) => Expr], Expr> = _curry(2, mapChildren$);
export const localGroup: (e: Expr) => [
  {
    name: string;
    ns: SpanAt;
    annot: Option<TypeExpr>;
    fn: { params: LamParam[]; body: Expr; sp: SpanAt };
    sp: SpanAt;
  }[],
  Expr,
] = (e: Expr) => {
  let cur: Expr = e;
  let acc: {
    name: string;
    ns: SpanAt;
    annot: Option<TypeExpr>;
    fn: { params: LamParam[]; body: Expr; sp: SpanAt };
    sp: SpanAt;
  }[] = [] as {
    name: string;
    ns: SpanAt;
    annot: Option<TypeExpr>;
    fn: { params: LamParam[]; body: Expr; sp: SpanAt };
    sp: SpanAt;
  }[];
  while (true) {
    const _step = ((_v) =>
      _v._tag === "ELetIn" && _v.value._tag === "ELambda"
        ? (({
            name,
            nameSpan: ns,
            annot,
            value: { params, body, span: lsp },
            body: rest,
            span: sp,
          }) =>
            _Option_isSome(
              _Array_find(
                (g: {
                  name: string;
                  ns: SpanAt;
                  annot: Option<TypeExpr>;
                  fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                  sp: SpanAt;
                }) => g.name === name,
                acc,
              ),
            )
              ? _done(_tuple(acc, cur))
              : _recur(
                  rest,
                  concat(acc, [
                    {
                      name: name,
                      ns: ns,
                      annot: annot,
                      fn: { params: params, body: body, sp: lsp },
                      sp: sp,
                    },
                  ]),
                ))(
            _v as Extract<Expr, { _tag: "ELetIn" }> & {
              value: Extract<Extract<Expr, { _tag: "ELetIn" }>["value"], { _tag: "ELambda" }>;
            },
          )
        : _done(_tuple(acc, cur)))(cur);
    if (_step._tag === "recur") {
      [cur, acc] = _step.args;
      continue;
    }
    return _step.value;
  }
};
export const groupLambda: <A, B>(
  g: { fn: { params: LamParam[]; body: Expr; sp: SpanAt } & A } & B,
) => Expr = <A, B>(g: { fn: { params: LamParam[]; body: Expr; sp: SpanAt } & A } & B) =>
  Ast.ELambda(g.fn.params, g.fn.body, g.fn.sp);
export const withGroup: <A>(
  group: ({ name: string; ns: SpanAt; annot: Option<TypeExpr>; sp: SpanAt } & A)[],
  values: Expr[],
  rest: Expr,
) => Expr = _curry(
  3,
  <A>(
    group: ({ name: string; ns: SpanAt; annot: Option<TypeExpr>; sp: SpanAt } & A)[],
    values: Expr[],
    rest: Expr,
  ) =>
    reduce(
      _curry(
        2,
        (
          acc: Expr,
          gv: [{ name: string; ns: SpanAt; annot: Option<TypeExpr>; sp: SpanAt } & A, Expr],
        ) =>
          (([g, v]: [
            { name: string; ns: SpanAt; annot: Option<TypeExpr>; sp: SpanAt } & A,
            Expr,
          ]) => Ast.ELetIn(g.name, g.ns, g.annot, v, acc, g.sp))(gv),
      ),
      rest,
      _Array_reverse(
        zipWith(
          _curry(
            2,
            (g: { name: string; ns: SpanAt; annot: Option<TypeExpr>; sp: SpanAt } & A, v: Expr) =>
              _tuple(g, v),
          ),
          group,
          values,
        ),
      ),
    ),
);
const without = (names: string[], m: Map<string, string>): Map<string, string> =>
  reduce(
    _curry(2, (acc: Map<string, string>, n: string) => _Map_delete(n, acc)),
    m,
    names,
  );
const callLifted = (e: Expr, renames: Map<string, string>, caps: Expr[]): Expr =>
  ((_v) =>
    _v._tag === "ERef"
      ? (({ name: n, span: sp }) =>
          _Option_match(
            _Map_get(n, renames),
            () => e,
            (l) =>
              length(caps) === 0
                ? Ast.ERef(l, sp)
                : Ast.ECall(Ast.ERef(l, sp), caps, None as Option<string>, sp),
          ))(_v)
      : _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.origin._tag === "None"
        ? (({ fn: { name: n, span: nsp }, args, span: sp }) =>
            ((args2: Expr[]) =>
              _Option_match(
                _Map_get(n, renames),
                () => Ast.ECall(Ast.ERef(n, nsp), args2, None as Option<string>, sp),
                (l) => Ast.ECall(Ast.ERef(l, nsp), concat(caps, args2), None as Option<string>, sp),
              ))(map((a: Expr) => callLifted(a, renames, caps), args)))(
            _v as Extract<Expr, { _tag: "ECall" }> & {
              fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
              origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
            },
          )
        : _v._tag === "ELambda"
          ? (({ params, body, span: sp }) =>
              Ast.ELambda(
                params,
                callLifted(body, without(paramNames(params), renames), caps),
                sp,
              ))(_v)
          : _v._tag === "ELetIn" && _v.value._tag === "ELambda"
            ? (([group, rest]: [
                {
                  name: string;
                  ns: SpanAt;
                  annot: Option<TypeExpr>;
                  fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                  sp: SpanAt;
                }[],
                Expr,
              ]) => {
                const inner: Map<string, string> = without(
                  map(
                    (g: {
                      name: string;
                      ns: SpanAt;
                      annot: Option<TypeExpr>;
                      fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                      sp: SpanAt;
                    }) => g.name,
                    group,
                  ),
                  renames,
                );
                return withGroup(
                  group,
                  map(
                    (g: {
                      fn: { params: LamParam[]; body: Expr; sp: SpanAt };
                      name: string;
                      ns: SpanAt;
                      annot: Option<TypeExpr>;
                      sp: SpanAt;
                    }) => callLifted(groupLambda(g), inner, caps),
                    group,
                  ),
                  callLifted(rest, inner, caps),
                );
              })(localGroup(e))
            : _v._tag === "ELetIn"
              ? (({ name, nameSpan: ns, annot, value, body, span: sp }) =>
                  Ast.ELetIn(
                    name,
                    ns,
                    annot,
                    callLifted(value, renames, caps),
                    callLifted(body, without([name], renames), caps),
                    sp,
                  ))(_v)
              : _v._tag === "ELoop"
                ? (({ params, body, span: sp }) =>
                    Ast.ELoop(
                      map(
                        (p: LoopParam) => ({ ...p, init: callLifted(p.init, renames, caps) }),
                        params,
                      ),
                      callLifted(
                        body,
                        without(
                          map((p: LoopParam) => p.name, params),
                          renames,
                        ),
                        caps,
                      ),
                      sp,
                    ))(_v)
                : _v._tag === "EMatch"
                  ? (({ scrutinee: scrut, arms, span: sp }) =>
                      Ast.EMatch(
                        callLifted(scrut, renames, caps),
                        map((a: MatchArm) => {
                          const inner: Map<string, string> = without(patNames(a.pattern), renames);
                          return {
                            ...a,
                            guard: _Option_map((g: Expr) => callLifted(g, inner, caps), a.guard),
                            body: callLifted(a.body, inner, caps),
                          };
                        }, arms),
                        sp,
                      ))(_v)
                  : mapChildren$(e, (x: Expr) => callLifted(x, renames, caps)))(e);
const renameAt = (e: Expr, at: Map<string, string>): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      const { name: n, span: sp } = $match;
      return _Option_mapOr(e, (m: string) => Ast.ERef(m, sp), _Map_get(`${n}@${spanKey(sp)}`, at));
    }
    default: {
      return mapChildren$(e, (x: Expr) => renameAt(x, at));
    }
  }
};
const capName: (n: string) => string = (n: string) => `${n}#cap`;
const liftFns = (
  fns: { body: Expr; params: LamParam[]; sp: SpanAt }[],
  group: string[],
  locals: Set<string>,
  owner: string,
  tys: Map<string, Ty>,
  st: LiftSt,
): Option<{ values: Expr[]; st: LiftSt }> => {
  const caps: [string, SpanAt][] = filter(
    (r: [string, SpanAt]) => (([n, ,]: [string, SpanAt]) => _Set_has(n, locals))(r),
    firstRefs(
      _Array_flatMap(
        (f: { body: Expr; params: LamParam[]; sp: SpanAt }) =>
          freeRefs$(f.body, _Set_fromArray(concat(group, paramNames(f.params)))),
        fns,
      ),
    ),
  );
  const capNames: string[] = map(
    (r: [string, SpanAt]) => (([n, ,]: [string, SpanAt]) => n)(r),
    caps,
  );
  const capParams: string[] = map(capName, capNames);
  const capRefs: Expr[] = map(
    (r: [string, SpanAt]) => (([n, s]: [string, SpanAt]) => Ast.ERef(capName(n), s))(r),
    caps,
  );
  const capTys: Ty[] = _Array_flatMap(
    (r: [string, SpanAt]) =>
      (([, s]: [string, SpanAt]) =>
        _Option_mapOr([] as Ty[], (t: Ty) => [t], _Map_get(spanKey(s), tys)))(r),
    caps,
  );
  const lamTys: Ty[] = _Array_flatMap(
    (f: { sp: SpanAt; body: Expr; params: LamParam[] }) =>
      _Option_mapOr([] as Ty[], (t: Ty) => [t], _Map_get(spanKey(f.sp), tys)),
    fns,
  );
  const patterned: { params: LamParam[]; body: Expr; sp: SpanAt }[] = filter(
    (f: { params: LamParam[]; body: Expr; sp: SpanAt }) =>
      length(paramNames(f.params)) !== length(f.params),
    fns,
  );
  const names: string[] = reduce(
    _curry(2, (acc: string[], _: { body: Expr; params: LamParam[]; sp: SpanAt }) =>
      concat(acc, [`${owner}#lam${show(st.next + length(acc))}`]),
    ),
    [] as string[],
    fns,
  );
  const renames: Map<string, string> = _Map_fromEntries(
    zipWith(
      _curry(2, (g: string, n: string) => _tuple(g, n)),
      group,
      names,
    ),
  );
  const parts: { params: LamParam[]; body: Expr; sp: SpanAt; name: string; ty: Ty }[] = zipWith(
    _curry(2, (f: { sp: SpanAt; body: Expr; params: LamParam[] }, l: { ty: Ty; name: string }) => ({
      params: f.params,
      body: f.body,
      sp: f.sp,
      name: l.name,
      ty: l.ty,
    })),
    fns,
    zipWith(
      _curry(2, (n: string, t: Ty) => ({ name: n, ty: t })),
      names,
      lamTys,
    ),
  );
  return length(lamTys) === length(fns) &&
    length(capTys) === length(caps) &&
    length(patterned) === 0
    ? (Some({
        values: map(
          (p: { name: string; sp: SpanAt; params: LamParam[]; body: Expr; ty: Ty }) =>
            length(caps) === 0
              ? Ast.ERef(p.name, p.sp)
              : Ast.ECall(
                  Ast.ERef(p.name, p.sp),
                  map((n: string) => Ast.ERef(n, p.sp), capNames),
                  None as Option<string>,
                  p.sp,
                ),
          parts,
        ),
        st: reduce(
          _curry(
            2,
            (
              s: LiftSt,
              p: { body: Expr; params: LamParam[]; ty: Ty; name: string; sp: SpanAt },
            ) => {
              const capsAt: Map<string, string> = _Map_fromEntries(
                _Array_flatMap(
                  (r: [string, SpanAt]) =>
                    (([n, sp]: [string, SpanAt]) =>
                      _Array_contains(n, capNames)
                        ? [_tuple(`${n}@${spanKey(sp)}`, capName(n))]
                        : ([] as [string, string][]))(r),
                  freeRefs$(p.body, _Set_fromArray(concat(group, paramNames(p.params)))),
                ),
              );
              const body1: Expr = callLifted(
                renameAt(p.body, capsAt),
                without(paramNames(p.params), renames),
                capRefs,
              );
              return (([body2, s2]: [Expr, LiftSt]) => {
                const ty: Ty = reduce(
                  _curry(2, (acc: Ty, t: Ty) => Types.TyFn(t, acc)),
                  p.ty,
                  _Array_reverse(capTys),
                );
                const stmt: Stmt = Ast.SLet(
                  p.name,
                  p.sp,
                  None as Option<TypeExpr>,
                  Ast.ELambda(
                    concat(
                      map((n: string) => Ast.LPName(n, None as Option<TypeExpr>), capParams),
                      p.params,
                    ),
                    body2,
                    p.sp,
                  ),
                  false,
                  None as Option<string>,
                  p.sp,
                );
                return {
                  next: s2.next,
                  out: concat(s2.out, [{ name: p.name, stmt: stmt, ty: ty, tys: tys }]),
                };
              })(
                lift(body1, _Set_fromArray(concat(capParams, paramNames(p.params))), owner, tys, s),
              );
            },
          ),
          { next: st.next + length(fns), out: st.out },
          parts,
        ),
      }) as Option<{ values: Expr[]; st: LiftSt }>)
    : (None as Option<{ values: Expr[]; st: LiftSt }>);
};
const liftLambda = (
  e: Expr,
  params: LamParam[],
  body: Expr,
  sp: SpanAt,
  locals: Set<string>,
  owner: string,
  tys: Map<string, Ty>,
  st: LiftSt,
): [Expr, LiftSt] =>
  _Option_match(
    liftFns([{ params: params, body: body, sp: sp }], [] as string[], locals, owner, tys, st),
    () => _tuple(e, st),
    (r) => _tuple(_Option_unwrapOr(e, _Array_head(r.values)), r.st),
  );
const liftGroup = (
  e: Expr,
  locals: Set<string>,
  owner: string,
  tys: Map<string, Ty>,
  st: LiftSt,
): [Expr, LiftSt] =>
  (([group, rest]: [
    {
      name: string;
      ns: SpanAt;
      annot: Option<TypeExpr>;
      fn: { params: LamParam[]; body: Expr; sp: SpanAt };
      sp: SpanAt;
    }[],
    Expr,
  ]) => {
    const names: string[] = map(
      (g: {
        name: string;
        ns: SpanAt;
        annot: Option<TypeExpr>;
        fn: { params: LamParam[]; body: Expr; sp: SpanAt };
        sp: SpanAt;
      }) => g.name,
      group,
    );
    return _Option_match(
      liftFns(
        map(
          (g: {
            fn: { params: LamParam[]; body: Expr; sp: SpanAt };
            name: string;
            ns: SpanAt;
            annot: Option<TypeExpr>;
            sp: SpanAt;
          }) => g.fn,
          group,
        ),
        names,
        locals,
        owner,
        tys,
        st,
      ),
      () => _tuple(e, st),
      (r) =>
        (([rest2, st2]: [Expr, LiftSt]) => _tuple(withGroup(group, r.values, rest2), st2))(
          lift(rest, addAll(names, locals), owner, tys, r.st),
        ),
    );
  })(localGroup(e));
const lift = (
  e: Expr,
  locals: Set<string>,
  owner: string,
  tys: Map<string, Ty>,
  st: LiftSt,
): [Expr, LiftSt] =>
  ((_v) =>
    _v._tag === "ERef"
      ? _tuple(e, st)
      : _v._tag === "ENum"
        ? _tuple(e, st)
        : _v._tag === "EUnit"
          ? _tuple(e, st)
          : _v._tag === "EBool"
            ? _tuple(e, st)
            : _v._tag === "EStr"
              ? _tuple(e, st)
              : _v._tag === "ELambda"
                ? (({ params, body, span: sp }) =>
                    liftLambda(e, params, body, sp, locals, owner, tys, st))(_v)
                : _v._tag === "ECall"
                  ? (({ fn, args, origin, span: sp }) =>
                      (([fn2, s1]: [Expr, LiftSt]) =>
                        (([args2, s2]: [Expr[], LiftSt]) =>
                          _tuple(Ast.ECall(fn2, args2, origin, sp), s2))(
                          liftAll(args, locals, owner, tys, s1),
                        ))(lift(fn, locals, owner, tys, st)))(_v)
                  : _v._tag === "ELetIn" && _v.value._tag === "ELambda"
                    ? liftGroup(e, locals, owner, tys, st)
                    : _v._tag === "ELetIn"
                      ? (({ name, nameSpan: ns, annot, value, body, span: sp }) =>
                          (([v2, s1]: [Expr, LiftSt]) =>
                            (([b2, s2]: [Expr, LiftSt]) =>
                              _tuple(Ast.ELetIn(name, ns, annot, v2, b2, sp), s2))(
                              lift(body, _Set_add(name, locals), owner, tys, s1),
                            ))(lift(value, locals, owner, tys, st)))(_v)
                      : _v._tag === "EPipe"
                        ? (({ left, right, fast, span: sp }) =>
                            (([l2, s1]: [Expr, LiftSt]) =>
                              (([r2, s2]: [Expr, LiftSt]) =>
                                _tuple(Ast.EPipe(l2, r2, fast, sp), s2))(
                                lift(right, locals, owner, tys, s1),
                              ))(lift(left, locals, owner, tys, st)))(_v)
                        : _v._tag === "ETernary"
                          ? (({ cond: c, thenE: t, elseE: f, span: sp }) =>
                              (([xs, s]: [Expr[], LiftSt]) =>
                                ((_v) =>
                                  _v.length === 3
                                    ? (([c2, t2, f2]) => _tuple(Ast.ETernary(c2, t2, f2, sp), s))(
                                        _v,
                                      )
                                    : _tuple(e, st))(xs))(
                                liftAll([c, t, f], locals, owner, tys, st),
                              ))(_v)
                          : _v._tag === "EMatch"
                            ? (({ scrutinee: scrut, arms, span: sp }) =>
                                (([s2, st1]: [Expr, LiftSt]) =>
                                  (([arms2, st2]: [MatchArm[], LiftSt]) =>
                                    _tuple(Ast.EMatch(s2, arms2, sp), st2))(
                                    reduce(
                                      _curry(2, (acc: [MatchArm[], LiftSt], arm: MatchArm) =>
                                        (([done, s]: [MatchArm[], LiftSt]) => {
                                          const inner: Set<string> = addAll(
                                            patNames(arm.pattern),
                                            locals,
                                          );
                                          return (([g2, sg]: [Option<Expr>, LiftSt]) =>
                                            (([b2, sb]: [Expr, LiftSt]) =>
                                              _tuple(
                                                concat(done, [
                                                  { pattern: arm.pattern, guard: g2, body: b2 },
                                                ]),
                                                sb,
                                              ))(lift(arm.body, inner, owner, tys, sg)))(
                                            liftOpt(arm.guard, inner, owner, tys, s),
                                          );
                                        })(acc),
                                      ),
                                      _tuple([] as MatchArm[], st1),
                                      arms,
                                    ),
                                  ))(lift(scrut, locals, owner, tys, st)))(_v)
                            : _v._tag === "ERecord"
                              ? (({ fields, spread, span: sp }) =>
                                  (([vs, s1]: [Expr[], LiftSt]) =>
                                    (([sp2, s2]: [Option<Expr>, LiftSt]) => {
                                      const fields2: Field[] = zipWith(
                                        _curry(2, (f: Field, v: Expr) => ({ ...f, value: v })),
                                        fields,
                                        vs,
                                      );
                                      return _tuple(Ast.ERecord(fields2, sp2, sp), s2);
                                    })(liftOpt(spread, locals, owner, tys, s1)))(
                                    liftAll(
                                      map((f: Field) => f.value, fields),
                                      locals,
                                      owner,
                                      tys,
                                      st,
                                    ),
                                  ))(_v)
                              : _v._tag === "EField"
                                ? (({ target, name, optional, span: sp }) =>
                                    (([t2, s]: [Expr, LiftSt]) =>
                                      _tuple(Ast.EField(t2, name, optional, sp), s))(
                                      lift(target, locals, owner, tys, st),
                                    ))(_v)
                                : _v._tag === "ELoop"
                                  ? (({ params, body, span: sp }) =>
                                      (([inits, s1]: [Expr[], LiftSt]) => {
                                        const params2: LoopParam[] = zipWith(
                                          _curry(2, (p: LoopParam, v: Expr) => ({ ...p, init: v })),
                                          params,
                                          inits,
                                        );
                                        return (([b2, s2]: [Expr, LiftSt]) =>
                                          _tuple(Ast.ELoop(params2, b2, sp), s2))(
                                          lift(
                                            body,
                                            addAll(
                                              map((p: LoopParam) => p.name, params),
                                              locals,
                                            ),
                                            owner,
                                            tys,
                                            s1,
                                          ),
                                        );
                                      })(
                                        liftAll(
                                          map((p: LoopParam) => p.init, params),
                                          locals,
                                          owner,
                                          tys,
                                          st,
                                        ),
                                      ))(_v)
                                  : _v._tag === "ERecur"
                                    ? (({ args, span: sp }) =>
                                        (([args2, s]: [Expr[], LiftSt]) =>
                                          _tuple(Ast.ERecur(args2, sp), s))(
                                          liftAll(args, locals, owner, tys, st),
                                        ))(_v)
                                    : _v._tag === "ETuple"
                                      ? (({ elements: es, span: sp }) =>
                                          (([es2, s]: [Expr[], LiftSt]) =>
                                            _tuple(Ast.ETuple(es2, sp), s))(
                                            liftAll(es, locals, owner, tys, st),
                                          ))(_v)
                                      : _v._tag === "EArr"
                                        ? (({ elements: elems, span: sp }) =>
                                            (([xs, s]: [SeqElem[], LiftSt]) =>
                                              _tuple(Ast.EArr(xs, sp), s))(
                                              liftElems(elems, locals, owner, tys, st),
                                            ))(_v)
                                        : _v._tag === "EList"
                                          ? (({ elements: elems, span: sp }) =>
                                              (([xs, s]: [SeqElem[], LiftSt]) =>
                                                _tuple(Ast.EList(xs, sp), s))(
                                                liftElems(elems, locals, owner, tys, st),
                                              ))(_v)
                                          : _v._tag === "ESet"
                                            ? (({ elements: elems, span: sp }) =>
                                                (([xs, s]: [SeqElem[], LiftSt]) =>
                                                  _tuple(Ast.ESet(xs, sp), s))(
                                                  liftElems(elems, locals, owner, tys, st),
                                                ))(_v)
                                            : _v._tag === "EMap"
                                              ? (({ entries, span: sp }) =>
                                                  (([xs, s]: [Expr[], LiftSt]) =>
                                                    _tuple(
                                                      Ast.EMap(
                                                        map(
                                                          (ix: [number, MapEntry]) =>
                                                            (([i, x]: [number, MapEntry]) => ({
                                                              key: _Option_unwrapOr(
                                                                x.key,
                                                                _Array_get(2 * i, xs),
                                                              ),
                                                              value: _Option_unwrapOr(
                                                                x.value,
                                                                _Array_get(2 * i + 1, xs),
                                                              ),
                                                            }))(ix),
                                                          indexed(entries),
                                                        ),
                                                        sp,
                                                      ),
                                                      s,
                                                    ))(
                                                    liftAll(
                                                      _Array_flatMap(
                                                        (x: MapEntry) => [x.key, x.value],
                                                        entries,
                                                      ),
                                                      locals,
                                                      owner,
                                                      tys,
                                                      st,
                                                    ),
                                                  ))(_v)
                                              : _v._tag === "EDo"
                                                ? (({ exprs: es, span: sp }) =>
                                                    (([es2, s]: [Expr[], LiftSt]) =>
                                                      _tuple(Ast.EDo(es2, sp), s))(
                                                      liftAll(es, locals, owner, tys, st),
                                                    ))(_v)
                                                : _v._tag === "ELetBind"
                                                  ? (({
                                                      param,
                                                      paramSpan: psp,
                                                      monad,
                                                      value,
                                                      body,
                                                      span: sp,
                                                    }) =>
                                                      (([v2, s1]: [Expr, LiftSt]) =>
                                                        (([b2, s2]: [Expr, LiftSt]) =>
                                                          _tuple(
                                                            Ast.ELetBind(
                                                              param,
                                                              psp,
                                                              monad,
                                                              v2,
                                                              b2,
                                                              sp,
                                                            ),
                                                            s2,
                                                          ))(
                                                          lift(
                                                            body,
                                                            addAll(paramBinds(param), locals),
                                                            owner,
                                                            tys,
                                                            s1,
                                                          ),
                                                        ))(lift(value, locals, owner, tys, st)))(_v)
                                                  : _v._tag === "EInterp"
                                                    ? (({ parts, span: sp }) =>
                                                        (([xs, s]: [Expr[], LiftSt]) =>
                                                          _tuple(
                                                            Ast.EInterp(
                                                              withInterpExprs(parts, xs),
                                                              sp,
                                                            ),
                                                            s,
                                                          ))(
                                                          liftAll(
                                                            interpExprs(parts),
                                                            locals,
                                                            owner,
                                                            tys,
                                                            st,
                                                          ),
                                                        ))(_v)
                                                    : (() => {
                                                        throw new Error("non-exhaustive match");
                                                      })())(e);
const liftElems = (
  elems: SeqElem[],
  locals: Set<string>,
  owner: string,
  tys: Map<string, Ty>,
  st: LiftSt,
): [SeqElem[], LiftSt] =>
  (([xs, s]: [Expr[], LiftSt]) =>
    _tuple(
      zipWith(
        _curry(2, (el: SeqElem, x: Expr) => {
          const $match = el;
          switch ($match._tag) {
            case "SEExpr": {
              return Ast.SEExpr(x);
            }
            case "SESpread": {
              return Ast.SESpread(x);
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }),
        elems,
        xs,
      ),
      s,
    ))(liftAll(elemExprs(elems), locals, owner, tys, st));
/**
 * The program with every inner lambda of a top-level function or value
 * lifted, and the lifted functions, in order. Each statement comes with its
 * span table, which maps `spanKey`s to inferred types.
 */
export const liftProgram: (items: LiftItem[]) => { stmts: Stmt[]; lifted: Lifted[] } = (
  items: LiftItem[],
) =>
  ((r: [Stmt[], LiftSt]) =>
    (([done, st]: [Stmt[], LiftSt]) => ({ stmts: done, lifted: st.out }))(r))(
    reduce(
      _curry(2, (acc: [Stmt[], LiftSt], item: LiftItem) =>
        (([done, st]: [Stmt[], LiftSt]) =>
          ((_v) =>
            _v._tag === "SLet" && _v.value._tag === "ELambda"
              ? (({
                  name,
                  nameSpan: ns,
                  annot,
                  value: { params, body, span: lsp },
                  exported,
                  doc,
                  span: sp,
                }) =>
                  (([b2, st2]: [Expr, LiftSt]) =>
                    _tuple(
                      concat(done, [
                        Ast.SLet(name, ns, annot, Ast.ELambda(params, b2, lsp), exported, doc, sp),
                      ]),
                      st2,
                    ))(lift(body, _Set_fromArray(paramNames(params)), name, item.tys, st)))(
                  _v as Extract<Stmt, { _tag: "SLet" }> & {
                    value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
                  },
                )
              : _v._tag === "SLet"
                ? (({ name, nameSpan: ns, annot, value, exported, doc, span: sp }) =>
                    (([v2, st2]: [Expr, LiftSt]) =>
                      _tuple(
                        concat(done, [Ast.SLet(name, ns, annot, v2, exported, doc, sp)]),
                        st2,
                      ))(lift(value, new Set<string>(), name, item.tys, st)))(_v)
                : ((other) => _tuple(concat(done, [other]), st))(_v))(item.stmt))(acc),
      ),
      _tuple([] as Stmt[], { next: 0, out: [] as Lifted[] }),
      items,
    ),
  );
export const children: (e: Expr) => Expr[] = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ERef": {
      return [] as Expr[];
    }
    case "ENum": {
      return [] as Expr[];
    }
    case "EUnit": {
      return [] as Expr[];
    }
    case "EBool": {
      return [] as Expr[];
    }
    case "EStr": {
      return [] as Expr[];
    }
    case "ECall": {
      const { fn, args, origin } = $match;
      return concat(isOp(origin) ? ([] as Expr[]) : [fn], args);
    }
    case "ELambda": {
      const { params, body } = $match;
      return concat(paramDefaults(params), [body]);
    }
    case "ELetIn": {
      const { value, body } = $match;
      return [value, body];
    }
    case "ELetBind": {
      const { value, body } = $match;
      return [value, body];
    }
    case "EPipe": {
      const { left, right } = $match;
      return [left, right];
    }
    case "ETernary": {
      const { cond: c, thenE: t, elseE: f } = $match;
      return [c, t, f];
    }
    case "EMatch": {
      const { scrutinee: scrut, arms } = $match;
      return concat(
        [scrut],
        _Array_flatMap(
          (arm: MatchArm) =>
            concat(
              _Option_mapOr([] as Expr[], (g: Expr) => [g], arm.guard),
              [arm.body],
            ),
          arms,
        ),
      );
    }
    case "ERecord": {
      const { fields, spread } = $match;
      return concat(
        map((f: Field) => f.value, fields),
        _Option_mapOr([] as Expr[], (s: Expr) => [s], spread),
      );
    }
    case "EField": {
      const { target } = $match;
      return [target];
    }
    case "ELoop": {
      const { params, body } = $match;
      return concat(
        map((p: LoopParam) => p.init, params),
        [body],
      );
    }
    case "ERecur": {
      const { args } = $match;
      return args;
    }
    case "ETuple": {
      const { elements: es } = $match;
      return es;
    }
    case "EDo": {
      const { exprs: es } = $match;
      return es;
    }
    case "EArr": {
      const { elements: elems } = $match;
      return elemExprs(elems);
    }
    case "EList": {
      const { elements: elems } = $match;
      return elemExprs(elems);
    }
    case "ESet": {
      const { elements: elems } = $match;
      return elemExprs(elems);
    }
    case "EMap": {
      const { entries } = $match;
      return _Array_flatMap((x: MapEntry) => [x.key, x.value], entries);
    }
    case "EInterp": {
      const { parts } = $match;
      return interpExprs(parts);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Every use of a name in an expression, with the number of arguments it is
 * called with, or -1 where it is used as a value. Locals that shadow a
 * top-level name count too, which only makes a closure stub that goes unused.
 */
export const uses: (e: Expr) => [string, number][] = (e: Expr) =>
  ((_v) =>
    _v._tag === "ERef"
      ? (({ name }) => [_tuple(name, -1)])(_v)
      : _v._tag === "ECall" && _v.fn._tag === "ERef" && _v.origin._tag === "None"
        ? (({ fn: { name }, args }) =>
            concat([_tuple(name, length(args))], _Array_flatMap(uses, args)))(
            _v as Extract<Expr, { _tag: "ECall" }> & {
              fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
              origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
            },
          )
        : _v._tag === "EPipe" && _v.right._tag === "ERef"
          ? (({ left, right: { name } }) => concat([_tuple(name, 1)], uses(left)))(
              _v as Extract<Expr, { _tag: "EPipe" }> & {
                right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ERef" }>;
              },
            )
          : _v._tag === "EPipe" &&
              _v.right._tag === "ECall" &&
              _v.right.fn._tag === "ERef" &&
              _v.right.origin._tag === "None"
            ? (({
                left,
                right: {
                  fn: { name },
                  args,
                },
              }) =>
                concat(
                  concat([_tuple(name, length(args) + 1)], uses(left)),
                  _Array_flatMap(uses, args),
                ))(
                _v as Extract<Expr, { _tag: "EPipe" }> & {
                  right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }> & {
                    fn: Extract<
                      Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }>["fn"],
                      { _tag: "ERef" }
                    >;
                    origin: Extract<
                      Extract<
                        Extract<Expr, { _tag: "EPipe" }>["right"],
                        { _tag: "ECall" }
                      >["origin"],
                      { _tag: "None" }
                    >;
                  };
                },
              )
            : _Array_flatMap(uses, children(e)))(e);
