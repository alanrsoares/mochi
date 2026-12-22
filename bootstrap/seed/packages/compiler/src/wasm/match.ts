import type { PatField, Pattern } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { PErr } from "../parser/parser";
import type { WasmArr, WasmRec, WasmRep } from "./code";
import type { WasmCtor } from "./layout";
import type { WasmBind, WasmCtx, WasmPlan, WasmSlice } from "./context";

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Ok,
  Some,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _List_concat,
  _Map_get,
  _Option_flatMap,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _Result_flatMap,
  _Result_map,
  _curry,
  _keyOf,
  _list,
  _tuple,
  concat,
  eq,
  filter,
  length,
  map,
  reduce,
  sub,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Context from "./context";
import {
  RF64,
  RI32,
  RNever,
  RRef,
  RStr,
  arrCopy,
  arrGet,
  arrLen,
  arrNewDefault,
  f64Bytes,
  get,
  indexed,
  join,
  refCast,
  sleb,
  structGet,
  tee,
  uleb,
  unsupported,
  valType,
  vec,
} from "./code";
import { tupleFields } from "./keys";
import { allOk, andAll, arrOf, ctorAt, fieldOf, recOf, strConst } from "./context";
const patKind: (p: Pattern) => string = (p: Pattern) =>
  ((_v) =>
    _v._tag === "PUnit"
      ? "unit pattern"
      : _v._tag === "PStr"
        ? "string pattern"
        : _v._tag === "PTuple"
          ? "tuple pattern"
          : _v._tag === "PRecord"
            ? "record pattern"
            : _v._tag === "PArr"
              ? "array pattern"
              : _v._tag === "PList"
                ? "list pattern"
                : _v._tag === "PCtor" && _v.ns._tag === "Some"
                  ? "qualified constructor pattern"
                  : _v._tag === "PCtor" && _v.ns._tag === "None"
                    ? (({ ctor: name }) =>
                        `constructor pattern '${name}' (only on a variant of a known type)`)(
                        _v as Extract<Pattern, { _tag: "PCtor" }> & {
                          ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
                        },
                      )
                    : "pattern")(p);
const patSpan: (p: Pattern) => SpanAt = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PWild": {
      const { span: sp } = $match;
      return sp;
    }
    case "PUnit": {
      const { span: sp } = $match;
      return sp;
    }
    case "PBind": {
      const { span: sp } = $match;
      return sp;
    }
    case "PAs": {
      const { span: sp } = $match;
      return sp;
    }
    case "PLit": {
      const { span: sp } = $match;
      return sp;
    }
    case "PBool": {
      const { span: sp } = $match;
      return sp;
    }
    case "PStr": {
      const { span: sp } = $match;
      return sp;
    }
    case "PTuple": {
      const { span: sp } = $match;
      return sp;
    }
    case "PRecord": {
      const { span: sp } = $match;
      return sp;
    }
    case "PCtor": {
      const { span: sp } = $match;
      return sp;
    }
    case "PArr": {
      const { span: sp } = $match;
      return sp;
    }
    case "PList": {
      const { span: sp } = $match;
      return sp;
    }
    case "POr": {
      const { span: sp } = $match;
      return sp;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const orAll: (cs: number[][]) => number[] = (cs: number[][]) =>
  ((_v) =>
    _v.length === 0
      ? [65, 0]
      : _v.length === 1
        ? (([c]) => c)(_v)
        : _v.length >= 1
          ? (([c, ...rest]) => concat(concat(concat(c, [4, 127, 65, 1, 5]), orAll(rest)), [11]))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(cs);
const orPick = (plans: WasmPlan[], rep: WasmRep, code: (a: WasmPlan) => number[]): number[] =>
  ((_v) =>
    _v.length === 0
      ? [0]
      : _v.length === 1
        ? (([pl]) => code(pl))(_v)
        : _v.length >= 1
          ? (([pl, ...rest]) =>
              concat(
                concat(
                  concat(
                    concat(concat(concat(andAll(pl.checks), [4]), valType(rep)), code(pl)),
                    [5],
                  ),
                  orPick(rest, rep, code),
                ),
                [11],
              ))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(plans);
const orBinds: (plans: WasmPlan[]) => WasmBind[] = (plans: WasmPlan[]) => {
  const first: WasmBind[] = _Option_mapOr(
    [] as WasmBind[],
    (pl: WasmPlan) => pl.binds,
    _Array_head(plans),
  );
  return map((b: WasmBind) => {
    const at: (a: WasmPlan) => WasmBind = (pl: WasmPlan) =>
      _Option_unwrapOr(
        b,
        _Array_find((x: WasmBind) => x.name === b.name, pl.binds),
      );
    const rep: WasmRep = reduce(
      _curry(2, (r: WasmRep, pl: WasmPlan) => join(r, at(pl).rep)),
      RNever as WasmRep,
      plans,
    );
    return {
      name: b.name,
      path: orPick(plans, rep, (pl: WasmPlan) => at(pl).path),
      rep: rep,
      slice: _Option_map(
        (sl: WasmSlice) => ({
          arr: sl.arr,
          from: orPick(plans, RI32 as WasmRep, (pl: WasmPlan) =>
            _Option_mapOr([65, 0], (x: WasmSlice) => x.from, at(pl).slice),
          ),
        }),
        _Option_flatMap(
          (pl: WasmPlan) => at(pl).slice,
          _Array_find((pl: WasmPlan) => _Option_isSome(at(pl).slice), plans),
        ),
      ),
    };
  }, first);
};
const patPlan$ = (
  ctx: WasmCtx,
  p: Pattern,
  path: number[],
  rep: WasmRep,
): Result<WasmPlan, PErr[]> =>
  ((_v) =>
    _v._tag === "PTuple"
      ? (({ elems: ps, span: sp }) =>
          patPlan$(
            ctx,
            Ast.PRecord(
              map(
                (lq: [string, Pattern]) =>
                  (([l, q]: [string, Pattern]) => ({ label: l, labelSpan: sp, pat: q }))(lq),
                tupleFields(ps),
              ),
              sp,
            ),
            path,
            rep,
          ))(_v)
      : _v._tag === "PWild"
        ? (Ok({ checks: [] as number[][], binds: [] as WasmBind[] }) as Result<WasmPlan, PErr[]>)
        : _v._tag === "PBind"
          ? (({ name }) =>
              Ok({
                checks: [] as number[][],
                binds: [{ name: name, path: path, rep: rep, slice: None as Option<WasmSlice> }],
              }) as Result<WasmPlan, PErr[]>)(_v)
          : _v._tag === "PAs"
            ? (({ pat: inner, name }) =>
                _Result_map(
                  (pl: WasmPlan) => ({
                    ...pl,
                    binds: concat(pl.binds, [
                      { name: name, path: path, rep: rep, slice: None as Option<WasmSlice> },
                    ]),
                  }),
                  patPlan$(ctx, inner, path, rep),
                ))(_v)
            : _v._tag === "PLit" &&
                (({ value: v }) => rep._tag === "RF64" || rep._tag === "RNever")(_v)
              ? (({ value: v }) =>
                  Ok({
                    checks: [concat(concat(concat(path, [68]), f64Bytes(v)), [97])],
                    binds: [] as WasmBind[],
                  }) as Result<WasmPlan, PErr[]>)(_v)
              : _v._tag === "PBool" &&
                  (({ value: v }) => rep._tag === "RI32" || rep._tag === "RNever")(_v)
                ? (({ value: v }) =>
                    Ok({
                      checks: [v ? path : concat(path, [69])],
                      binds: [] as WasmBind[],
                    }) as Result<WasmPlan, PErr[]>)(_v)
                : _v._tag === "PStr" &&
                    (({ value: v, span: sp }) => rep._tag === "RStr" || rep._tag === "RNever")(_v)
                  ? (({ value: v, span: sp }) =>
                      ((_v) =>
                        _v[0]._tag === "Some" && _v[1]._tag === "Some"
                          ? (([{ value: c }, { value: i }]) =>
                              Ok({
                                checks: [concat(concat(concat(path, c), [16]), uleb(i))],
                                binds: [] as WasmBind[],
                              }) as Result<WasmPlan, PErr[]>)(
                              _v as [
                                Extract<[Option<number[]>, Option<number>][0], { _tag: "Some" }>,
                                Extract<[Option<number[]>, Option<number>][1], { _tag: "Some" }>,
                              ],
                            )
                          : (unsupported("string pattern (import missing)", sp) as Result<
                              WasmPlan,
                              PErr[]
                            >))(_tuple(strConst(ctx, v), _Map_get("equals", ctx.imports))))(_v)
                  : _v._tag === "PCtor" &&
                      _v.ns._tag === "None" &&
                      (({ args }) => rep._tag === "RNever")(
                        _v as Extract<Pattern, { _tag: "PCtor" }> & {
                          ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
                        },
                      )
                    ? (({ args }) =>
                        _Result_flatMap(
                          (subs) =>
                            Ok({
                              checks: [] as number[][],
                              binds: _Array_flatMap((pl: WasmPlan) => pl.binds, subs),
                            }) as Result<WasmPlan, PErr[]>,
                          allOk(
                            map((a: Pattern) => patPlan$(ctx, a, path, RNever as WasmRep), args),
                          ),
                        ))(
                        _v as Extract<Pattern, { _tag: "PCtor" }> & {
                          ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
                        },
                      )
                    : _v._tag === "PCtor" && _v.ns._tag === "None"
                      ? (({ ctor: name, args, span: sp }) =>
                          _Option_match(
                            ctorAt(ctx, name, rep),
                            () => unsupported(patKind(p), sp) as Result<WasmPlan, PErr[]>,
                            (c) => {
                              const field: number[] = concat(path, refCast(c.idx));
                              return _Result_flatMap(
                                (subs) =>
                                  Ok({
                                    checks: concat(
                                      [
                                        concat(
                                          concat(
                                            concat(concat(path, structGet(c.base, 0)), [65]),
                                            sleb(c.tag),
                                          ),
                                          [70],
                                        ),
                                      ],
                                      _Array_flatMap((pl: WasmPlan) => pl.checks, subs),
                                    ),
                                    binds: _Array_flatMap((pl: WasmPlan) => pl.binds, subs),
                                  }) as Result<WasmPlan, PErr[]>,
                                allOk(
                                  map(
                                    (ja: [number, Pattern]) =>
                                      (([j, a]: [number, Pattern]) =>
                                        patPlan$(
                                          ctx,
                                          a,
                                          concat(field, structGet(c.idx, j + 1)),
                                          _Option_unwrapOr(
                                            RF64 as WasmRep,
                                            _Array_get(j, c.fields),
                                          ),
                                        ))(ja),
                                    indexed(args),
                                  ),
                                ),
                              );
                            },
                          ))(
                          _v as Extract<Pattern, { _tag: "PCtor" }> & {
                            ns: Extract<
                              Extract<Pattern, { _tag: "PCtor" }>["ns"],
                              { _tag: "None" }
                            >;
                          },
                        )
                      : _v._tag === "PRecord"
                        ? (({ fields: pfs, span: sp }) =>
                            ((sub: (a: PatField) => Result<WasmPlan, PErr[]>) =>
                              _Result_flatMap(
                                (subs) =>
                                  Ok({
                                    checks: _Array_flatMap((pl: WasmPlan) => pl.checks, subs),
                                    binds: _Array_flatMap((pl: WasmPlan) => pl.binds, subs),
                                  }) as Result<WasmPlan, PErr[]>,
                                allOk(map(sub, pfs)),
                              ))((pf) =>
                              ((_v) =>
                                _v[0]._tag === "RNever"
                                  ? patPlan$(ctx, pf.pat, path, RNever as WasmRep)
                                  : _v[1]._tag === "Some"
                                    ? (([, { value: r }]) =>
                                        ((_v) =>
                                          _v._tag === "Some"
                                            ? (({ value: [j, frep] }) =>
                                                patPlan$(
                                                  ctx,
                                                  pf.pat,
                                                  concat(path, structGet(r.idx, j)),
                                                  frep,
                                                ))(
                                                _v as Extract<
                                                  Option<[number, WasmRep]>,
                                                  { _tag: "Some" }
                                                >,
                                              )
                                            : _v._tag === "None"
                                              ? (unsupported(
                                                  `record pattern field '${pf.label}'`,
                                                  pf.labelSpan,
                                                ) as Result<WasmPlan, PErr[]>)
                                              : (() => {
                                                  throw new Error("non-exhaustive match");
                                                })())(fieldOf(r, pf.label)))(
                                        _v as [
                                          [WasmRep, Option<WasmRec>][0],
                                          Extract<[WasmRep, Option<WasmRec>][1], { _tag: "Some" }>,
                                        ],
                                      )
                                    : (unsupported(patKind(p), sp) as Result<WasmPlan, PErr[]>))(
                                _tuple(rep, recOf(ctx, rep)),
                              ),
                            ))(_v)
                        : _v._tag === "PArr"
                          ? (({ elems, rest, span: sp }) =>
                              ((_v) =>
                                _v[0]._tag === "RNever"
                                  ? _Result_flatMap(
                                      (subs) =>
                                        _Result_flatMap(
                                          (restBinds) =>
                                            Ok({
                                              checks: [] as number[][],
                                              binds: concat(
                                                _Array_flatMap((pl: WasmPlan) => pl.binds, subs),
                                                restBinds,
                                              ),
                                            }) as Result<WasmPlan, PErr[]>,
                                          ((_v) =>
                                            _v._tag === "Some" && _v.value._tag === "PBind"
                                              ? (({ value: { name } }) =>
                                                  Ok([
                                                    {
                                                      name: name,
                                                      path: path,
                                                      rep: RNever as WasmRep,
                                                      slice: None as Option<WasmSlice>,
                                                    },
                                                  ]) as Result<WasmBind[], PErr[]>)(
                                                  _v as Extract<
                                                    Option<Pattern>,
                                                    { _tag: "Some" }
                                                  > & {
                                                    value: Extract<
                                                      Extract<
                                                        Option<Pattern>,
                                                        { _tag: "Some" }
                                                      >["value"],
                                                      { _tag: "PBind" }
                                                    >;
                                                  },
                                                )
                                              : _v._tag === "Some" && _v.value._tag === "PWild"
                                                ? (Ok([] as WasmBind[]) as Result<
                                                    WasmBind[],
                                                    PErr[]
                                                  >)
                                                : _v._tag === "None"
                                                  ? (Ok([] as WasmBind[]) as Result<
                                                      WasmBind[],
                                                      PErr[]
                                                    >)
                                                  : _v._tag === "Some"
                                                    ? (({ value: other }) =>
                                                        unsupported(
                                                          "array rest pattern",
                                                          patSpan(other),
                                                        ) as Result<WasmBind[], PErr[]>)(_v)
                                                    : (() => {
                                                        throw new Error("non-exhaustive match");
                                                      })())(rest),
                                        ),
                                      allOk(
                                        map(
                                          (e: Pattern) => patPlan$(ctx, e, path, RNever as WasmRep),
                                          elems,
                                        ),
                                      ),
                                    )
                                  : _v[1]._tag === "Some"
                                    ? (([, { value: a }]) =>
                                        ((n: number) =>
                                          _Result_flatMap(
                                            (subs) =>
                                              _Result_flatMap(
                                                (restBinds) =>
                                                  Ok({
                                                    checks: concat(
                                                      [
                                                        concat(
                                                          concat(
                                                            concat(concat(path, arrLen), [65]),
                                                            sleb(n),
                                                          ),
                                                          [_Option_isSome(rest) ? 79 : 70],
                                                        ),
                                                      ],
                                                      _Array_flatMap(
                                                        (pl: WasmPlan) => pl.checks,
                                                        subs,
                                                      ),
                                                    ),
                                                    binds: concat(
                                                      _Array_flatMap(
                                                        (pl: WasmPlan) => pl.binds,
                                                        subs,
                                                      ),
                                                      restBinds,
                                                    ),
                                                  }) as Result<WasmPlan, PErr[]>,
                                                ((_v) =>
                                                  _v._tag === "None"
                                                    ? (Ok([] as WasmBind[]) as Result<
                                                        WasmBind[],
                                                        PErr[]
                                                      >)
                                                    : _v._tag === "Some" &&
                                                        _v.value._tag === "PWild"
                                                      ? (Ok([] as WasmBind[]) as Result<
                                                          WasmBind[],
                                                          PErr[]
                                                        >)
                                                      : _v._tag === "Some" &&
                                                          _v.value._tag === "PBind"
                                                        ? (({ value: { name } }) =>
                                                            Ok([
                                                              {
                                                                name: name,
                                                                path: path,
                                                                rep: RRef(a.idx),
                                                                slice: Some({
                                                                  from: concat([65], sleb(n)),
                                                                  arr: a.idx,
                                                                }) as Option<WasmSlice>,
                                                              },
                                                            ]) as Result<WasmBind[], PErr[]>)(
                                                            _v as Extract<
                                                              Option<Pattern>,
                                                              { _tag: "Some" }
                                                            > & {
                                                              value: Extract<
                                                                Extract<
                                                                  Option<Pattern>,
                                                                  { _tag: "Some" }
                                                                >["value"],
                                                                { _tag: "PBind" }
                                                              >;
                                                            },
                                                          )
                                                        : _v._tag === "Some"
                                                          ? (({ value: other }) =>
                                                              unsupported(
                                                                "array rest pattern",
                                                                patSpan(other),
                                                              ) as Result<WasmBind[], PErr[]>)(_v)
                                                          : (() => {
                                                              throw new Error(
                                                                "non-exhaustive match",
                                                              );
                                                            })())(rest),
                                              ),
                                            allOk(
                                              map(
                                                (je: [number, Pattern]) =>
                                                  (([j, e]: [number, Pattern]) =>
                                                    patPlan$(
                                                      ctx,
                                                      e,
                                                      concat(
                                                        concat(concat(path, [65]), sleb(j)),
                                                        arrGet(a),
                                                      ),
                                                      a.elem,
                                                    ))(je),
                                                indexed(elems),
                                              ),
                                            ),
                                          ))(length(elems)))(
                                        _v as [
                                          [WasmRep, Option<WasmArr>][0],
                                          Extract<[WasmRep, Option<WasmArr>][1], { _tag: "Some" }>,
                                        ],
                                      )
                                    : (unsupported(patKind(p), sp) as Result<WasmPlan, PErr[]>))(
                                _tuple(rep, arrOf(ctx, rep)),
                              ))(_v)
                          : _v._tag === "POr"
                            ? (({ alts }) =>
                                _Result_flatMap(
                                  (plans) =>
                                    ((binds: WasmBind[]) =>
                                      length(
                                        filter((pl: WasmPlan) => length(pl.checks) === 0, plans),
                                      ) > 0
                                        ? (Ok({ checks: [] as number[][], binds: binds }) as Result<
                                            WasmPlan,
                                            PErr[]
                                          >)
                                        : (Ok({
                                            checks: [
                                              orAll(
                                                map((pl: WasmPlan) => andAll(pl.checks), plans),
                                              ),
                                            ],
                                            binds: binds,
                                          }) as Result<WasmPlan, PErr[]>))(orBinds(plans)),
                                  allOk(map((a: Pattern) => patPlan$(ctx, a, path, rep), alts)),
                                ))(_v)
                            : ((other) =>
                                unsupported(patKind(other), patSpan(other)) as Result<
                                  WasmPlan,
                                  PErr[]
                                >)(_v))(p);
export const patPlan: _Curry<
  [ctx: WasmCtx, p: Pattern, path: number[], rep: WasmRep],
  Result<WasmPlan, PErr[]>
> = _curry(4, patPlan$);
const canMatch = (ctx: WasmCtx, p: Pattern, rep: WasmRep, t: number): boolean => {
  let $ctx = ctx;
  let $p = p;
  let $rep = rep;
  let $t = t;
  while (true) {
    const ctx = $ctx,
      p = $p,
      rep = $rep,
      t = $t;
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PCtor") {
        const { ctor: name } = $loopMatch;
        return _Option_mapOr(false, (c: WasmCtor) => c.tag === t, ctorAt(ctx, name, rep));
      }
      if ($loopMatch._tag === "PWild") {
        return true;
      }
      if ($loopMatch._tag === "PBind") {
        return true;
      }
      if ($loopMatch._tag === "PAs") {
        const { pat: inner } = $loopMatch;
        const $recur0 = ctx;
        const $recur1 = inner;
        const $recur2 = rep;
        const $recur3 = t;
        $ctx = $recur0;
        $p = $recur1;
        $rep = $recur2;
        $t = $recur3;
        continue;
      }
      if ($loopMatch._tag === "POr") {
        const { alts } = $loopMatch;
        return length(filter((a: Pattern) => canMatch(ctx, a, rep, t), alts)) > 0;
      }
      return false;
    }
  }
};
const headCount = (ctx: WasmCtx, p: Pattern, rep: WasmRep): number[] => {
  let $ctx = ctx;
  let $p = p;
  let $rep = rep;
  while (true) {
    const ctx = $ctx,
      p = $p,
      rep = $rep;
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PCtor") {
        const { ctor: name } = $loopMatch;
        return _Option_mapOr([] as number[], (c: WasmCtor) => [c.siblings], ctorAt(ctx, name, rep));
      }
      if ($loopMatch._tag === "PAs") {
        const { pat: inner } = $loopMatch;
        const $recur0 = ctx;
        const $recur1 = inner;
        const $recur2 = rep;
        $ctx = $recur0;
        $p = $recur1;
        $rep = $recur2;
        continue;
      }
      if ($loopMatch._tag === "POr") {
        const { alts } = $loopMatch;
        return _Array_flatMap((a: Pattern) => headCount(ctx, a, rep), alts);
      }
      return [] as number[];
    }
  }
};
export const dispatch: <A>(
  ctx: WasmCtx,
  arms: ({ pattern: Pattern } & A)[],
  slot: number,
  srep: WasmRep,
  n: number,
) => number[] = _curry(
  5,
  <A>(ctx: WasmCtx, arms: ({ pattern: Pattern } & A)[], slot: number, srep: WasmRep, n: number) =>
    ((_v) =>
      _v[0]._tag === "RRef" && _v[1]._tag === "Some"
        ? (([{ base }, { value: count }]) =>
            ((firstArm: (a: number) => number) =>
              ((targets: number[][]) =>
                concat(
                  concat(
                    concat(concat(concat([32], uleb(slot)), structGet(base, 0)), [14]),
                    vec(targets),
                  ),
                  uleb(n),
                ))(
                (() => {
                  let t: number = 0;
                  let acc: number[][] = [] as number[][];
                  while (true) {
                    if (t === count) {
                      return acc;
                    } else {
                      const $recur0: number = t + 1;
                      const $recur1: number[][] = concat(acc, [uleb(firstArm(t))]);
                      t = $recur0;
                      acc = $recur1;
                      continue;
                    }
                  }
                })(),
              ))((t: number) => {
              let k: number = 0;
              while (true) {
                {
                  const $loopMatch = _Array_get(k, arms);
                  if ($loopMatch._tag === "Some") {
                    const { value: a } = $loopMatch;
                    if (canMatch(ctx, a.pattern, srep, t)) {
                      return k;
                    } else {
                      k = k + 1;
                      continue;
                    }
                  }
                  if ($loopMatch._tag === "None") {
                    return n;
                  }
                  throw new Error("non-exhaustive match");
                }
              }
            }))(
            _v as [
              Extract<[WasmRep, Option<number>][0], { _tag: "RRef" }>,
              Extract<[WasmRep, Option<number>][1], { _tag: "Some" }>,
            ],
          )
        : ([] as number[]))(
      _tuple(
        srep,
        _Array_head(
          _Array_flatMap((a: { pattern: Pattern } & A) => headCount(ctx, a.pattern, srep), arms),
        ),
      ),
    ),
);
const bindCode$ = (b: WasmBind, slot: number): number[] =>
  _Option_match(
    b.slice,
    () => concat(concat(b.path, [33]), uleb(slot)),
    (sl) =>
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  concat(
                    concat(
                      concat(concat(concat(b.path, arrLen), sl.from), [107]),
                      arrNewDefault(sl.arr),
                    ),
                    tee(slot),
                  ),
                  [65, 0],
                ),
                b.path,
              ),
              sl.from,
            ),
            get(slot),
          ),
          arrLen,
        ),
        arrCopy(sl.arr),
      ),
  );
export const bindCode: _Curry<[b: WasmBind, slot: number], number[]> = _curry(2, bindCode$);
