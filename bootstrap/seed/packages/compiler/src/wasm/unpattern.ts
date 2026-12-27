import type { Expr, LamParam, MatchArm, Pattern, SeqElem, TypeExpr } from "../ast/ast";
import type { Row, SpanAt, Ty, TypeAt } from "../infer/types";

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_reverse,
  _Array_some,
  _Map_get,
  _Option_flatMap,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_unwrapOr,
  _curry,
  _tuple,
  concat,
  eq,
  length,
  map,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { exprSpan, spanKey, synSpan } from "../ast/spans";
import { splitParams, tempMark } from "../ast/names";
import { children, labelOf, mapChildren } from "../ast/walk";
import { isPipeAtom, isPipeHole } from "../ast/pipe";
import * as Types from "../infer/types";
import { indexed } from "./code";
const startOf: (sp: SpanAt) => SpanAt = (sp: SpanAt) => ({ start: sp.start, end: sp.start });
const paramPat = (p: LamParam, spans: SpanAt[], at: SpanAt): Option<Pattern> => {
  const bind: (a: number, b: string) => Pattern = (i: number, n: string) =>
    Ast.PBind(n, _Option_unwrapOr(at, _Array_get(i, spans)));
  const $match = p;
  switch ($match._tag) {
    case "LPRecord": {
      const { fields } = $match;
      return Some(
        Ast.PRecord(
          map((inm: [number, string]) => {
            const [i, n] = inm;
            return {
              label: n,
              labelSpan: _Option_unwrapOr(at, _Array_get(i, spans)),
              pat: bind(i, n),
            };
          }, indexed(fields)),
          at,
        ),
      ) as Option<Pattern>;
    }
    case "LPTuple": {
      const { names } = $match;
      return Some(
        Ast.PTuple(
          map((inm: [number, string]) => {
            const [i, n] = inm;
            return bind(i, n);
          }, indexed(names)),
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
const bindPat = (p: LamParam, psp: SpanAt): Pattern => {
  const $match = p;
  if (
    typeof $match === "object" &&
    $match._tag === "LPSpanned" &&
    typeof $match.param === "object" &&
    $match.param._tag === "LPName"
  ) {
    const {
      param: { name: n },
      nameSpans: spans,
    } = $match as Extract<LamParam, { _tag: "LPSpanned" }> & {
      param: Extract<Extract<LamParam, { _tag: "LPSpanned" }>["param"], { _tag: "LPName" }>;
    };
    return Ast.PBind(n, _Option_unwrapOr(psp, _Array_head(spans)));
  }
  if (typeof $match === "object" && $match._tag === "LPName") {
    const { name: n } = $match;
    return Ast.PBind(n, psp);
  }
  {
    const other = $match;
    return _Option_unwrapOr(Ast.PWild(psp), spannedPat(other, psp));
  }
};
const bindSwitch = (
  pat: Pattern,
  isOption: boolean,
  value: Expr,
  body: Expr,
  sp: SpanAt,
  psp: SpanAt,
): Expr => {
  const at: SpanAt = startOf(sp);
  const e: string = `${tempMark}e${show(sp.start)}`;
  const ok: MatchArm = {
    pattern: Ast.PCtor(isOption ? "Some" : "Ok", [pat], None as Option<string>, psp),
    guard: None,
    body: body,
  };
  const fail: MatchArm = isOption
    ? {
        pattern: Ast.PCtor("None", [] as Pattern[], None as Option<string>, at),
        guard: None,
        body: Ast.ERef("prelude:None", sp),
      }
    : {
        pattern: Ast.PCtor("Err", [Ast.PBind(e, at)], None as Option<string>, at),
        guard: None,
        body: Ast.ECall(Ast.ERef("prelude:Err", at), [Ast.ERef(e, at)], None as Option<string>, sp),
      };
  return Ast.EMatch(value, [ok, fail], sp);
};
const labelValue = (field: Expr, dflt: Option<Expr>, sp: SpanAt): Expr => {
  const at: SpanAt = startOf(sp);
  const v: string = `${tempMark}v${show(sp.start)}`;
  const $match = dflt;
  switch ($match._tag) {
    case "Some": {
      const { value: d } = $match;
      return Ast.EMatch(
        field,
        [
          {
            pattern: Ast.PCtor("Some", [Ast.PBind(v, at)], None as Option<string>, at),
            guard: None as Option<Expr>,
            body: Ast.ERef(v, at),
          },
          {
            pattern: Ast.PCtor("None", [] as Pattern[], None as Option<string>, at),
            guard: None as Option<Expr>,
            body: d,
          },
        ],
        at,
      );
    }
    case "None": {
      return field;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const labeledLambda = (params: LamParam[], body: Expr, sp: SpanAt): Expr => {
  const at: SpanAt = startOf(sp);
  const lab: string = `${tempMark}lab${show(sp.start)}`;
  const temp: (a: string) => string = (name: string) => `${lab}.${name}`;
  const [positional, ,] = splitParams(params);
  const labels: [string, boolean, Option<Expr>][] = _Array_reverse(
    _Array_flatMap(
      (p: LamParam) =>
        _Option_mapOr(
          [] as [string, boolean, Option<Expr>][],
          (l: [string, boolean, Option<Expr>]) => [l],
          labelOf(p),
        ),
      params,
    ),
  );
  const named: Expr = reduce(
    _curry(2, (acc: Expr, l: [string, boolean, Option<Expr>]) => {
      const [name, , ,] = l;
      return Ast.ELetIn(name, at, None as Option<TypeExpr>, Ast.ERef(temp(name), at), acc, at);
    }),
    body,
    labels,
  );
  const bound: Expr = reduce(
    _curry(2, (acc: Expr, l: [string, boolean, Option<Expr>]) => {
      const [name, optional, dflt] = l;
      const field: Expr = Ast.EField(Ast.ERef(lab, at), name, optional, at);
      return Ast.ELetIn(
        temp(name),
        at,
        None as Option<TypeExpr>,
        labelValue(field, dflt, sp),
        acc,
        at,
      );
    }),
    named,
    labels,
  );
  return Ast.ELambda(concat(positional, [Ast.LPName(lab, None as Option<TypeExpr>)]), bound, sp);
};
const plainLambda = (params: LamParam[], body: Expr, sp: SpanAt): Expr => {
  const at: SpanAt = startOf(sp);
  const parts: [LamParam, Option<[string, Pattern]>][] = map((ip: [number, LamParam]) => {
    const [i, p] = ip;
    const $match = spannedPat(p, at);
    switch ($match._tag) {
      case "Some": {
        const { value: pat } = $match;
        const n: string = `${tempMark}p${show(sp.start)}_${show(i)}`;
        return _tuple(
          Ast.LPName(n, None as Option<TypeExpr>),
          Some(_tuple(n, pat)) as Option<[string, Pattern]>,
        );
      }
      case "None": {
        return _tuple(p, None as Option<[string, Pattern]>);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }, indexed(params));
  const body2: Expr = reduce(
    _curry(2, (acc: Expr, part: [LamParam, Option<[string, Pattern]>]) => {
      const $match = part;
      if (typeof $match[1] === "object" && $match[1]._tag === "Some") {
        const [
          ,
          {
            value: [n, pat],
          },
        ] = $match as [
          [LamParam, Option<[string, Pattern]>][0],
          Extract<[LamParam, Option<[string, Pattern]>][1], { _tag: "Some" }>,
        ];
        return Ast.EMatch(
          Ast.ERef(n, at),
          [{ pattern: pat, guard: None as Option<Expr>, body: acc }],
          at,
        );
      }
      return acc;
    }),
    body,
    _Array_reverse(parts),
  );
  return Ast.ELambda(
    map((part: [LamParam, Option<[string, Pattern]>]) => {
      const [p, ,] = part;
      return p;
    }, parts),
    body2,
    sp,
  );
};
const fillHole = (left: Expr, fn: Expr, args: Expr[], origin: Option<string>, sp: SpanAt): Expr => {
  const atom: boolean = isPipeAtom(left);
  const name: string = `${tempMark}pipe@${show(sp.start)}`;
  const v: Expr = atom ? unpattern(left) : Ast.ERef(name, exprSpan(left));
  const call: Expr = Ast.ECall(
    unpattern(fn),
    map((a: Expr) => (isPipeHole(a) ? v : unpattern(a)), args),
    eq(origin, Some("labeled") as Option<string>) ? (None as Option<string>) : origin,
    sp,
  );
  return atom
    ? call
    : Ast.ELetIn(name, startOf(sp), None as Option<TypeExpr>, unpattern(left), call, sp);
};
/**
 * unpattern : Expr -> Expr
 * `e` in the syntax that the later passes know: each parameter is a plain
 * name, each pipe fills its call, and `let?` is a `switch`. A new node takes a
 * span that the span table types already, or one that `unpatternTys` types, or
 * an empty one, which has no type.
 */
export const unpattern: (e: Expr) => Expr = (e: Expr) => {
  const $match = e;
  if (typeof $match === "object" && $match._tag === "ELetBind") {
    const { param, monad, value, body, span: sp } = $match;
    if (monad === "Task") {
      return Ast.ECall(
        Ast.ERef("prelude:Task.andThen", synSpan(sp, 1)),
        [unpattern(Ast.ELambda([param], body, synSpan(sp, 2))), unpattern(value)],
        None as Option<string>,
        sp,
      );
    }
  }
  if (typeof $match === "object" && $match._tag === "ELetBind") {
    const { param, paramSpan: psp, monad, value, body, span: sp } = $match;
    return bindSwitch(
      bindPat(param, psp),
      monad === "Option",
      unpattern(value),
      unpattern(body),
      sp,
      psp,
    );
  }
  if (typeof $match === "object" && $match._tag === "ELambda" && $match.params.length === 0) {
    const { body, span: sp } = $match as Extract<Expr, { _tag: "ELambda" }>;
    return Ast.ELambda(
      [Ast.LPName(`${tempMark}u${show(sp.start)}`, None as Option<TypeExpr>)],
      unpattern(body),
      sp,
    );
  }
  if (typeof $match === "object" && $match._tag === "ELambda") {
    const { params, body, span: sp } = $match;
    return _Option_isSome(_Array_find((p: LamParam) => _Option_isSome(labelOf(p)), params))
      ? unpattern(labeledLambda(params, body, sp))
      : plainLambda(params, unpattern(body), sp);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    $match.args.length === 1 &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "Some" &&
    $match.origin.value === "glsl"
  ) {
    const {
      args: [text],
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
    };
    return text;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "EPipe" &&
    typeof $match.right === "object" &&
    $match.right._tag === "ECall"
  ) {
    const {
      left,
      right: { fn, args, origin },
      span: sp,
    } = $match as Extract<Expr, { _tag: "EPipe" }> & {
      right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }>;
    };
    if (_Array_some(isPipeHole, args)) {
      return fillHole(left, fn, args, origin, sp);
    }
  }
  if (
    typeof $match === "object" &&
    $match._tag === "EPipe" &&
    typeof $match.right === "object" &&
    $match.right._tag === "ECall" &&
    $match.right.args.length === 0
  ) {
    const {
      left,
      right: { fn, origin, span: csp },
      fast,
      span: sp,
    } = $match as Extract<Expr, { _tag: "EPipe" }> & {
      right: Extract<Extract<Expr, { _tag: "EPipe" }>["right"], { _tag: "ECall" }>;
    };
    if ((fast as boolean) === true) {
      return Ast.EPipe(
        unpattern(left),
        Ast.ECall(unpattern(fn), [] as Expr[], origin, csp),
        fast,
        sp,
      );
    }
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "Some" &&
    $match.origin.value === "labeled"
  ) {
    const {
      fn,
      args,
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
    };
    return unpattern(Ast.ECall(fn, args, None as Option<string>, sp));
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    $match.args.length === 3 &&
    typeof $match.args[2] === "object" &&
    $match.args[2]._tag === "EArr" &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "Some" &&
    $match.origin.value === "jsx"
  ) {
    const {
      fn,
      args: [tag, props, { elements: kids, span: asp }],
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      args: [
        Extract<Expr, { _tag: "ECall" }>["args"][number],
        Extract<Expr, { _tag: "ECall" }>["args"][number],
        Extract<Extract<Expr, { _tag: "ECall" }>["args"][number], { _tag: "EArr" }>,
      ];
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
    };
    if (length(jsxKids(kids)) === length(kids)) {
      return unpattern(
        Ast.ECall(
          fn,
          [
            tag,
            jsxProps(props, sp),
            Ast.ECall(Ast.ERef(`${tempMark}jsx`, asp), jsxKids(kids), None as Option<string>, asp),
          ],
          None as Option<string>,
          sp,
        ),
      );
    }
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "Some" &&
    $match.origin.value === "jsx"
  ) {
    const {
      fn,
      args,
      span: sp,
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
    };
    return unpattern(Ast.ECall(fn, args, None as Option<string>, sp));
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    $match.args.length === 0 &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "None"
  ) {
    const { fn, span: sp } = $match as Extract<Expr, { _tag: "ECall" }> & {
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "None" }>;
    };
    return Ast.ECall(
      unpattern(fn),
      [Ast.EUnit({ start: sp.end, end: sp.end })],
      None as Option<string>,
      sp,
    );
  }
  return mapChildren(e, unpattern);
};
const jsxPropsSpan: (sp: SpanAt) => SpanAt = (sp: SpanAt) => ({ start: sp.end, end: sp.end });
const jsxProps = (props: Expr, sp: SpanAt): Expr => {
  const $match = props;
  if (
    typeof $match === "object" &&
    $match._tag === "ERecord" &&
    typeof $match.spread === "object" &&
    $match.spread._tag === "None"
  ) {
    const { fields } = $match as Extract<Expr, { _tag: "ERecord" }> & {
      spread: Extract<Extract<Expr, { _tag: "ERecord" }>["spread"], { _tag: "None" }>;
    };
    return Ast.ERecord(fields, None as Option<Expr>, jsxPropsSpan(sp));
  }
  return props;
};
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
const propsTy: <A>(
  fields: ({ name: string; value: Expr } & A)[],
  tyAt: Map<number, Ty>,
) => Option<Ty> = _curry(
  2,
  <A>(fields: ({ name: string; value: Expr } & A)[], tyAt: Map<number, Ty>) =>
    _Option_map(
      (r: Row) => Types.TyRecord(r),
      reduce(
        _curry(2, (acc: Option<Row>, f: { name: string; value: Expr } & A) =>
          _Option_flatMap(
            (r: Row) =>
              _Option_map(
                (t: Ty) => Types.RowExtend(f.name, t, false, r),
                _Map_get(spanKey(exprSpan(f.value)), tyAt),
              ),
            acc,
          ),
        ),
        Some(Types.RowEmpty) as Option<Row>,
        _Array_reverse(fields),
      ),
    ),
);
const unpatternTys$ = (e: Expr, tyAt: Map<number, Ty>): TypeAt[] => {
  const mine = ((_v) =>
    typeof _v === "object" &&
    _v._tag === "ELetBind" &&
    (({ monad, value, span: sp }) => monad === "Task")(_v)
      ? (({ monad, value, span: sp }) =>
          ((_v) =>
            typeof _v[0] === "object" &&
            _v[0]._tag === "Some" &&
            typeof _v[0].value === "object" &&
            _v[0].value._tag === "TyFn" &&
            typeof _v[0].value.to === "object" &&
            _v[0].value.to._tag === "TyCon" &&
            _v[0].value.to.args.length === 2 &&
            typeof _v[1] === "object" &&
            _v[1]._tag === "Some"
              ? (([
                  {
                    value: {
                      from: sg,
                      to: {
                        name: res,
                        args: [a, e],
                      },
                    },
                  },
                  { value: r },
                ]) =>
                  ((vt: Ty) =>
                    ((lam: Ty) => [
                      { span: synSpan(sp, 1), ty: Types.TyFn(lam, Types.TyFn(vt, r)), sym: None },
                      { span: synSpan(sp, 2), ty: lam, sym: None },
                    ])(Types.TyFn(a, r)))(Types.TyFn(sg, Types.TyCon(res, [a, e]))))(
                  _v as [
                    Extract<[Option<Ty>, Option<Ty>][0], { _tag: "Some" }> & {
                      value: Extract<
                        Extract<[Option<Ty>, Option<Ty>][0], { _tag: "Some" }>["value"],
                        { _tag: "TyFn" }
                      > & {
                        to: Extract<
                          Extract<
                            Extract<[Option<Ty>, Option<Ty>][0], { _tag: "Some" }>["value"],
                            { _tag: "TyFn" }
                          >["to"],
                          { _tag: "TyCon" }
                        >;
                      };
                    },
                    Extract<[Option<Ty>, Option<Ty>][1], { _tag: "Some" }>,
                  ],
                )
              : ([] as TypeAt[]))(
            _tuple(_Map_get(spanKey(exprSpan(value)), tyAt), _Map_get(spanKey(sp), tyAt)),
          ))(_v)
      : typeof _v === "object" &&
          _v._tag === "ECall" &&
          _v.args.length === 3 &&
          typeof _v.args[1] === "object" &&
          _v.args[1]._tag === "ERecord" &&
          typeof _v.args[1].spread === "object" &&
          _v.args[1].spread._tag === "None" &&
          typeof _v.origin === "object" &&
          _v.origin._tag === "Some" &&
          _v.origin.value === "jsx"
        ? (({ args: [, { fields }], span: sp }) =>
            _Option_mapOr(
              [] as TypeAt[],
              (ty: Ty) => [{ span: jsxPropsSpan(sp), ty: ty, sym: None }],
              propsTy(fields, tyAt),
            ))(
            _v as Extract<Expr, { _tag: "ECall" }> & {
              args: [
                Extract<Expr, { _tag: "ECall" }>["args"][number],
                Extract<Extract<Expr, { _tag: "ECall" }>["args"][number], { _tag: "ERecord" }> & {
                  spread: Extract<
                    Extract<
                      Extract<Expr, { _tag: "ECall" }>["args"][number],
                      { _tag: "ERecord" }
                    >["spread"],
                    { _tag: "None" }
                  >;
                },
                Extract<Expr, { _tag: "ECall" }>["args"][number],
              ];
              origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
            },
          )
        : ([] as TypeAt[]))(e);
  return concat(
    mine,
    _Array_flatMap((c: Expr) => unpatternTys$(c, tyAt) as TypeAt[], children(e)),
  );
};
/**
 * The types of the nodes that `unpattern` makes for `e`, before it runs:
 * `Task.andThen` and the lambda of a `let!`, from the types of the value and
 * the `let!`, and the props record of a JSX element.
 */
export const unpatternTys: _Curry<[e: Expr, tyAt: Map<number, Ty>], TypeAt[]> = _curry(
  2,
  unpatternTys$,
);
