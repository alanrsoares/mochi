import type {
  Expr,
  LamParam,
  LoopParam,
  MatchArm,
  Name,
  PatField,
  Pattern,
  Span,
  Stmt,
  TypeExpr,
} from "./ast";

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_drop,
  _Array_flatMap,
  _Array_head,
  _Array_some,
  _Map_delete,
  _Map_get,
  _Map_set,
  _Option_isNone,
  _Option_isSome,
  _Option_mapOr,
  _Option_unwrapOr,
  _Set_add,
  _Set_fromArray,
  _Set_has,
  _Set_union,
  _Str_join,
  _Str_startsWith,
  _curry,
  _done,
  _recur,
  _tuple,
  concat,
  filter,
  length,
  map,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "./ast";
import { children, labelOf, paramDefaults, withChildren } from "./walk";
/**
 * The type names that a module declares.
 */
export const declaredTypeNames: (stmts: Stmt[]) => Set<string> = (stmts: Stmt[]) =>
  _Set_fromArray(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SType": {
          const { name } = $match;
          return [name];
        }
        default: {
          return [] as string[];
        }
      }
    }, stmts),
  );
/**
 * The names that can be a type from a module: each declared type, and each name that an
 * import gets. An import does not say if a name is a type.
 */
export const ownTypeNames: (stmts: Stmt[]) => Set<string> = (stmts: Stmt[]) =>
  _Set_union(
    declaredTypeNames(stmts),
    _Set_fromArray(
      _Array_flatMap((s: Stmt) => {
        const $match = s;
        switch ($match._tag) {
          case "SImport": {
            const { names } = $match;
            return map((n: Name) => n.name, names);
          }
          default: {
            return [] as string[];
          }
        }
      }, stmts),
    ),
  );
/**
 * Every name a parameter binds.
 */
export const paramBinds: (p: LamParam) => string[] = (p: LamParam) => {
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
/**
 * A pattern without its `as` names, and those names.
 */
export const splitAs: (p: Pattern) => [Pattern, { name: string; nameSpan: Span }[]] = (
  p: Pattern,
) => {
  const $match = p;
  switch ($match._tag) {
    case "PAs": {
      const { pat, name, nameSpan } = $match;
      const [inner, names] = splitAs(pat);
      return _tuple(inner, [{ name: name, nameSpan: nameSpan }, ...names]);
    }
    default: {
      return _tuple(p, [] as { name: string; nameSpan: Span }[]);
    }
  }
};
const bindsAt = (names: string[], spans: Span[], at: Span): Pattern[] => {
  const $match = names;
  if ($match.length === 0) {
    return [] as Pattern[];
  }
  if ($match.length >= 1) {
    const [name, ...rest] = $match;
    return [
      name === "_" ? Ast.PWild(at) : Ast.PBind(name, _Option_unwrapOr(at, _Array_head(spans))),
      ...bindsAt(rest, _Array_drop(1, spans), at),
    ];
  }
  throw new Error("non-exhaustive match");
};
const patternAt = (p: LamParam, spans: Span[], at: Span): Option<Pattern> => {
  let $p = p;
  let $spans = spans;
  let $at = at;
  while (true) {
    const p = $p,
      spans = $spans,
      at = $at;
    {
      const binds: (a: string[]) => Pattern[] = (names: string[]) =>
        bindsAt(names, spans, { start: at.start, end: at.start });
      {
        const $loopMatch = p;
        if ($loopMatch._tag === "LPSpanned") {
          const { param: inner, nameSpans: own } = $loopMatch;
          const $recur0 = inner;
          const $recur1 = own;
          const $recur2 = at;
          $p = $recur0;
          $spans = $recur1;
          $at = $recur2;
          continue;
        }
        if ($loopMatch._tag === "LPTuple") {
          const { names } = $loopMatch;
          return Some(Ast.PTuple(binds(names), at)) as Option<Pattern>;
        }
        if ($loopMatch._tag === "LPRecord") {
          const { fields: names } = $loopMatch;
          return Some(
            Ast.PRecord(
              _Array_flatMap((pat: Pattern) => {
                const $match = pat;
                switch ($match._tag) {
                  case "PBind": {
                    const { name: label, span: labelSpan } = $match;
                    return [{ label: label, labelSpan: labelSpan, pat: pat }];
                  }
                  default: {
                    return [] as PatField[];
                  }
                }
              }, binds(names)),
              at,
            ),
          ) as Option<Pattern>;
        }
        return None as Option<Pattern>;
      }
    }
  }
};
const paramPattern$ = (p: LamParam, at: Span): Option<Pattern> => patternAt(p, [] as Span[], at);
/**
 * A record or tuple parameter as a pattern, with each name at its span. `at` is the span of
 * the pattern.
 */
export const paramPattern: _Curry<[p: LamParam, at: Span], Option<Pattern>> = _curry(
  2,
  paramPattern$,
);
/**
 * `let (a, b) = v in body` and `let { a, b } = v in body`: the parser writes them as a
 * call of a lambda with one parameter. `(parameter, value, body)`.
 */
export const patternLet: (e: Expr) => Option<[LamParam, Expr, Expr]> = (e: Expr) => {
  const $match = e;
  if (
    $match._tag === "ECall" &&
    $match.fn._tag === "ELambda" &&
    $match.fn.params.length === 1 &&
    $match.args.length === 1
  ) {
    const {
      fn: {
        params: [p],
        body,
      },
      args: [value],
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ELambda" }>;
    };
    return isPatternParam(p)
      ? (Some(_tuple(p, value, body)) as Option<[LamParam, Expr, Expr]>)
      : (None as Option<[LamParam, Expr, Expr]>);
  }
  return None as Option<[LamParam, Expr, Expr]>;
};
/**
 * The start of each name that the compiler makes up. The source cannot write it, so such a
 * name never takes the place of one in the program (ADR 0321).
 */
export const innerMark: string = "$·";
/**
 * Whether the compiler made `name` up.
 */
export const isInner: (name: string) => boolean = (name: string) =>
  _Str_startsWith(innerMark, name);
/**
 * The start of a made-up name for a value. `innerName` never gives one, so a name of a
 * pattern in a tuple is not the same as one of these.
 */
export const tempMark: string = concat(innerMark, "·");
/**
 * The parameter of an operator section, `(+ 1)`, and the one of `f >> g`.
 */
export const sectionName = concat(tempMark, "s");
export const composeName = concat(tempMark, "x");
/**
 * The name that holds the value of a pattern in a tuple (ADR 0309), from the names in the
 * pattern and its place in the source. Two patterns with no names have different places.
 */
export const innerName: <A>(names: string[], start: A) => string = _curry(
  2,
  <A>(names: string[], start: A) => {
    const known: string[] = filter((name: string) => name !== "_", names);
    return concat(innerMark, length(known) === 0 ? show(start) : _Str_join("·", known));
  },
);
/**
 * A pattern that the parser took out of a tuple: `(name, pattern, body)`.
 */
export const innerPattern: (e: Expr) => Option<[string, LamParam, Expr]> = (e: Expr) => {
  const $match = patternLet(e);
  if ($match._tag === "Some" && $match.value[1]._tag === "ERef") {
    const {
      value: [p, { name }, body],
    } = $match as Extract<Option<[LamParam, Expr, Expr]>, { _tag: "Some" }> & {
      value: [
        Extract<Option<[LamParam, Expr, Expr]>, { _tag: "Some" }>["value"][0],
        Extract<
          Extract<Option<[LamParam, Expr, Expr]>, { _tag: "Some" }>["value"][1],
          { _tag: "ERef" }
        >,
        Extract<Option<[LamParam, Expr, Expr]>, { _tag: "Some" }>["value"][2],
      ];
    };
    if (isInner(name) && !_Str_startsWith(tempMark, name)) {
      return Some(_tuple(name, p, body)) as Option<[string, LamParam, Expr]>;
    }
  }
  return None as Option<[string, LamParam, Expr]>;
};
/**
 * The patterns that the parser took out of the parameters of a lambda with this body.
 */
export const innerParams: (body: Expr) => LamParam[] = (body: Expr) => {
  const $match = innerPattern(body);
  if ($match._tag === "Some") {
    const {
      value: [, p, rest],
    } = $match as Extract<Option<[string, LamParam, Expr]>, { _tag: "Some" }>;
    return [p, ...innerParams(rest)];
  }
  if ($match._tag === "None") {
    return [] as LamParam[];
  }
  throw new Error("non-exhaustive match");
};
/**
 * Does `p` take its value apart?
 */
export const isPatternParam: (p: LamParam) => boolean = (p: LamParam) => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        p = inner;
        continue;
      }
      if ($loopMatch._tag === "LPTuple") {
        return true;
      }
      if ($loopMatch._tag === "LPRecord") {
        return true;
      }
      return false;
    }
  }
};
/**
 * The names a pattern binds. An or-pattern's alternatives bind the same names.
 */
export const patBinds: (p: Pattern) => string[] = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PBind": {
      const { name } = $match;
      return [name];
    }
    case "PAs": {
      const { pat: inner, name } = $match;
      return concat([name], patBinds(inner));
    }
    case "PTuple": {
      const { elems: ps } = $match;
      return _Array_flatMap(patBinds, ps);
    }
    case "PRecord": {
      const { fields: fs } = $match;
      return _Array_flatMap((f: PatField) => patBinds(f.pat), fs);
    }
    case "PCtor": {
      const { args: ps } = $match;
      return _Array_flatMap(patBinds, ps);
    }
    case "PArr": {
      const { elems: ps, rest } = $match;
      return concat(_Array_flatMap(patBinds, ps), _Option_mapOr([] as string[], patBinds, rest));
    }
    case "PList": {
      const { elems: ps, rest } = $match;
      return concat(_Array_flatMap(patBinds, ps), _Option_mapOr([] as string[], patBinds, rest));
    }
    case "POr": {
      const { alts } = $match;
      return _Option_mapOr([] as string[], patBinds, _Array_head(alts));
    }
    default: {
      return [] as string[];
    }
  }
};
/**
 * Every name that a binder in `e` binds.
 */
export const binders: (e: Expr) => string[] = (e: Expr) => {
  const own: string[] = ((_v) =>
    _v._tag === "ELambda"
      ? (({ params }) => _Array_flatMap(paramBinds, params))(_v)
      : _v._tag === "ELetIn"
        ? (({ name: n }) => [n])(_v)
        : _v._tag === "ELetBind"
          ? (({ param }) => paramBinds(param))(_v)
          : _v._tag === "EMatch"
            ? (({ arms }) => _Array_flatMap((a: MatchArm) => patBinds(a.pattern), arms))(_v)
            : _v._tag === "ELoop"
              ? (({ params }) => map((p: LoopParam) => p.name, params))(_v)
              : ([] as string[]))(e);
  return concat(own, _Array_flatMap(binders, children(e)));
};
/**
 * Every local binder in a program. A top-level `let` is not one.
 */
export const localBinderNames: (stmts: Stmt[]) => Set<string> = (stmts: Stmt[]) =>
  _Set_fromArray(
    _Array_flatMap((s: Stmt) => {
      const $match = s;
      switch ($match._tag) {
        case "SLet": {
          const { value } = $match;
          return binders(value);
        }
        case "SExpr": {
          const { value } = $match;
          return binders(value);
        }
        default: {
          return [] as string[];
        }
      }
    }, stmts),
  );
/**
 * A lambda's positional parameters, and its trailing labeled group.
 */
export const splitParams: (params: LamParam[]) => [LamParam[], LamParam[]] = (params: LamParam[]) =>
  _tuple(
    filter((p: LamParam) => _Option_isNone(labelOf(p)), params),
    filter((p: LamParam) => _Option_isSome(labelOf(p)), params),
  );
/**
 * Adjacent local lambdas, which may call each other (ADR 0067), and the
 * expression after them. A lambda whose name is already in the group starts
 * the next group (ADR 0197): each name in a group means one lambda.
 */
export const localGroup: (e: Expr) => [
  {
    name: string;
    ns: Span;
    annot: Option<TypeExpr>;
    fn: { params: LamParam[]; body: Expr; sp: Span };
    sp: Span;
  }[],
  Expr,
] = (e: Expr) => {
  let cur: Expr = e;
  let acc: {
    name: string;
    ns: Span;
    annot: Option<TypeExpr>;
    fn: { params: LamParam[]; body: Expr; sp: Span };
    sp: Span;
  }[] = [] as {
    name: string;
    ns: Span;
    annot: Option<TypeExpr>;
    fn: { params: LamParam[]; body: Expr; sp: Span };
    sp: Span;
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
            _Array_some(
              (g: {
                name: string;
                ns: Span;
                annot: Option<TypeExpr>;
                fn: { params: LamParam[]; body: Expr; sp: Span };
                sp: Span;
              }) => g.name === name,
              acc,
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
/**
 * A group member's lambda.
 */
export const groupLambda: <A, B>(
  g: { fn: { params: LamParam[]; body: Expr; sp: Span } & A } & B,
) => Expr = <A, B>(g: { fn: { params: LamParam[]; body: Expr; sp: Span } & A } & B) =>
  Ast.ELambda(g.fn.params, g.fn.body, g.fn.sp);
/**
 * `set` with `names` added.
 */
export const bindAll: <A>(names: A[], set: Set<A>) => Set<A> = _curry(
  2,
  <A>(names: A[], set: Set<A>) =>
    reduce(
      _curry(2, (acc: Set<A>, n: A) => _Set_add(n, acc)),
      set,
      names,
    ),
);
const unbindAll$ = (names: string[], scope: Map<string, string>): Map<string, string> =>
  reduce(
    _curry(2, (acc: Map<string, string>, n: string) => _Map_delete(n, acc)),
    scope,
    names,
  );
/**
 * `scope` without `names`.
 */
export const unbindAll: _Curry<
  [names: string[], scope: Map<string, string>],
  Map<string, string>
> = _curry(2, unbindAll$);
/**
 * A `localGroup` with `values` in place of its lambdas, around `rest`.
 */
export const withGroup: <A>(
  group: ({ name: string; ns: Span; annot: Option<TypeExpr>; sp: Span } & A)[],
  values: Expr[],
  rest: Expr,
) => Expr = _curry(
  3,
  <A>(
    group: ({ name: string; ns: Span; annot: Option<TypeExpr>; sp: Span } & A)[],
    values: Expr[],
    rest: Expr,
  ) => {
    const $match = _tuple(group, values);
    if ($match[0].length >= 1 && $match[1].length >= 1) {
      const [[g, ...gs], [v, ...vs]] = $match;
      return Ast.ELetIn(g.name, g.ns, g.annot, v, withGroup(gs, vs, rest), g.sp);
    }
    return rest;
  },
);
/**
 * Each of an expression's `children`, with the names that the expression binds
 * in it. A local lambda also sees its adjacent group, which spans more than
 * one expression: take a `let` of a lambda apart with `localGroup` first.
 */
export const scopedChildren: (e: Expr) => { expr: Expr; names: string[] }[] = (e: Expr) => {
  const $match = e;
  switch ($match._tag) {
    case "ELambda": {
      const { params, body } = $match;
      const [positional, ,] = splitParams(params);
      const names: string[] = _Array_flatMap(paramBinds, positional);
      return concat(
        map((expr: Expr) => ({ expr: expr, names: names }), paramDefaults(params)),
        [{ expr: body, names: _Array_flatMap(paramBinds, params) }],
      );
    }
    case "ELetIn": {
      const { name, value, body } = $match;
      return [
        { expr: value, names: [] as string[] },
        { expr: body, names: [name] },
      ];
    }
    case "ELetBind": {
      const { param, value, body } = $match;
      return [
        { expr: value, names: [] as string[] },
        { expr: body, names: paramBinds(param) },
      ];
    }
    case "EMatch": {
      const { scrutinee: scrut, arms } = $match;
      return concat(
        [{ expr: scrut, names: [] as string[] }],
        _Array_flatMap((arm: MatchArm) => {
          const names: string[] = patBinds(arm.pattern);
          return concat(
            _Option_mapOr(
              [] as { expr: Expr; names: string[] }[],
              (expr: Expr) => [{ expr: expr, names: names }],
              arm.guard,
            ),
            [{ expr: arm.body, names: names }],
          );
        }, arms),
      );
    }
    case "ELoop": {
      const { params, body } = $match;
      return concat(
        map((p: LoopParam) => ({ expr: p.init, names: [] as string[] }), params),
        [{ expr: body, names: map((p: LoopParam) => p.name, params) }],
      );
    }
    default: {
      return map((expr: Expr) => ({ expr: expr, names: [] as string[] }), children(e));
    }
  }
};
const mapScoped$ = (e: Expr, f: (a: Expr, b: string[]) => Expr): Expr =>
  withChildren(
    e,
    map((c: { expr: Expr; names: string[] }) => f(c.expr, c.names), scopedChildren(e)),
  );
/**
 * `e` with `f` applied to each of its `children` and the names that `e` binds
 * in it.
 */
export const mapScoped: _Curry<[e: Expr, f: (a: Expr, b: string[]) => Expr], Expr> = _curry(
  2,
  mapScoped$,
);
const freeRefs$ = (e: Expr, bound: Set<string>): [string, Span][] => {
  const $match = e;
  if ($match._tag === "ERef") {
    const { name, span: sp } = $match;
    return _Set_has(name, bound) ? ([] as [string, Span][]) : [_tuple(name, sp)];
  }
  if ($match._tag === "ELetIn" && $match.value._tag === "ELambda") {
    const [group, rest] = localGroup(e);
    const inner: Set<string> = bindAll(
      map(
        (g: {
          name: string;
          ns: Span;
          annot: Option<TypeExpr>;
          fn: { params: LamParam[]; body: Expr; sp: Span };
          sp: Span;
        }) => g.name,
        group,
      ),
      bound,
    );
    return concat(
      _Array_flatMap(
        (g: {
          fn: { params: LamParam[]; body: Expr; sp: Span };
          name: string;
          ns: Span;
          annot: Option<TypeExpr>;
          sp: Span;
        }) => freeRefs$(groupLambda(g), inner),
        group,
      ),
      freeRefs$(rest, inner),
    );
  }
  if ($match._tag === "EField" && $match.target._tag === "ERef") {
    const {
      target: { name: ns, span: nsp },
      name,
      span: sp,
    } = $match as Extract<Expr, { _tag: "EField" }> & {
      target: Extract<Extract<Expr, { _tag: "EField" }>["target"], { _tag: "ERef" }>;
    };
    return _Set_has(ns, bound)
      ? ([] as [string, Span][])
      : [_tuple(ns, nsp), _tuple(`${ns}.${name}`, sp)];
  }
  return _Array_flatMap(
    (c: { expr: Expr; names: string[] }) => freeRefs$(c.expr, bindAll(c.names, bound)),
    scopedChildren(e),
  );
};
/**
 * Every reference to a name outside `bound`, with its span, in source order.
 * An operator's callee is the prelude's, never a local. `Ns.member` is also a
 * reference to the name `Ns.member`.
 */
export const freeRefs: _Curry<[e: Expr, bound: Set<string>], [string, Span][]> = _curry(
  2,
  freeRefs$,
);
const uniqueLocals$ = (e: Expr, scope: Map<string, string>): Expr => {
  const $match = e;
  if ($match._tag === "ERef") {
    const { name: n, span: sp } = $match;
    return _Option_mapOr(e, (u: string) => Ast.ERef(u, sp), _Map_get(n, scope));
  }
  if ($match._tag === "ELetIn" && $match.value._tag === "ELambda") {
    const [group, rest] = localGroup(e);
    const inner: Map<string, string> = reduce(
      _curry(
        2,
        (
          m: Map<string, string>,
          g: {
            name: string;
            ns: Span;
            annot: Option<TypeExpr>;
            fn: { params: LamParam[]; body: Expr; sp: Span };
            sp: Span;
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
          ns: Span;
          annot: Option<TypeExpr>;
          fn: { params: LamParam[]; body: Expr; sp: Span };
          sp: Span;
        }) => ({ ...g, name: uniqueName(g.name, g.ns) }),
        group,
      ),
      map(
        (g: {
          fn: { params: LamParam[]; body: Expr; sp: Span };
          name: string;
          ns: Span;
          annot: Option<TypeExpr>;
          sp: Span;
        }) => uniqueLocals$(groupLambda(g), inner),
        group,
      ),
      uniqueLocals$(rest, inner),
    );
  }
  if ($match._tag === "ELetIn") {
    const { name, nameSpan: ns, annot, value, body, span: sp } = $match;
    return Ast.ELetIn(
      uniqueName(name, ns),
      ns,
      annot,
      uniqueLocals$(value, scope),
      uniqueLocals$(body, _Map_set(name, uniqueName(name, ns), scope)),
      sp,
    );
  }
  return mapScoped$(
    e,
    _curry(2, (x: Expr, names: string[]) => uniqueLocals$(x, unbindAll$(names, scope))),
  );
};
/**
 * `e` with each `let … in` binder and its references renamed to
 * `name$<binder start>`, which no other binder has. A parameter, pattern or
 * loop name hides an outer local. After this, a rewrite that moves a group
 * boundary (eta-expansion, hoisting) cannot change what a name means.
 */
export const uniqueLocals: _Curry<[e: Expr, scope: Map<string, string>], Expr> = _curry(
  2,
  uniqueLocals$,
);
const uniqueName = (name: string, ns: Span): string => concat(concat(name, "$"), show(ns.start));
