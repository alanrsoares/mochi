import type { PatField, Pattern } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { HookErr } from "../extensions/plugin";
import type { WasmArr, WasmRec, WasmRep } from "./code";
import type { WasmCtor } from "./layout";
import type { WasmBind, WasmCtx, WasmPlan, WasmSlice } from "./context";

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Ok,
  Some,
  _Array_every,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_some,
  _Map_get,
  _Option_flatMap,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_orElse,
  _Option_unwrapOr,
  _Result_flatMap,
  _curry,
  _tuple,
  concat,
  eq,
  length,
  map,
  reduce,
  sub,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import { patSpan } from "../ast/spans";
import * as Context from "./context";
import {
  RF64,
  RI32,
  RStr,
  RRef,
  RNever,
  unsupported,
  sleb,
  valType,
  join,
  uleb,
  f64Bytes,
  vec,
  indexed,
  structGet,
  refCast,
  arrNewDefault,
  arrGet,
  arrLen,
  arrCopy,
  get,
  tee,
} from "./code";
import { tupleFields } from "./keys";
import { arrOf, strConst, ctorAt, recOf, fieldOf, allOk, andAll, repAt } from "./context";
const patKind: (p: Pattern) => string = (p: Pattern) => {
  const $match = p;
  if (typeof $match === "object" && $match._tag === "PUnit") {
    return "unit pattern";
  }
  if (typeof $match === "object" && $match._tag === "PStr") {
    return "string pattern";
  }
  if (typeof $match === "object" && $match._tag === "PTuple") {
    return "tuple pattern";
  }
  if (typeof $match === "object" && $match._tag === "PRecord") {
    return "record pattern";
  }
  if (typeof $match === "object" && $match._tag === "PArr") {
    return "array pattern";
  }
  if (typeof $match === "object" && $match._tag === "PList") {
    return "list pattern";
  }
  if (
    typeof $match === "object" &&
    $match._tag === "PCtor" &&
    typeof $match.ns === "object" &&
    $match.ns._tag === "Some"
  ) {
    return "qualified constructor pattern";
  }
  if (
    typeof $match === "object" &&
    $match._tag === "PCtor" &&
    typeof $match.ns === "object" &&
    $match.ns._tag === "None"
  ) {
    const { ctor: name } = $match as Extract<Pattern, { _tag: "PCtor" }> & {
      ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
    };
    return `constructor pattern '${name}' (only on a variant of a known type)`;
  }
  return "pattern";
};
const orAll: (cs: number[][]) => number[] = (cs: number[][]) => {
  const $match = cs;
  if ($match.length === 0) {
    return [65, 0];
  }
  if ($match.length === 1) {
    const [c] = $match;
    return c;
  }
  if ($match.length >= 1) {
    const [c, ...rest] = $match;
    return concat(concat(concat(c, [4, 127, 65, 1, 5]), orAll(rest)), [11]);
  }
  throw new Error("non-exhaustive match");
};
const orPick = (plans: WasmPlan[], rep: WasmRep, code: (a: WasmPlan) => number[]): number[] => {
  const $match = plans;
  if ($match.length === 0) {
    return [0];
  }
  if ($match.length === 1) {
    const [pl] = $match;
    return code(pl);
  }
  if ($match.length >= 1) {
    const [pl, ...rest] = $match;
    return concat(
      concat(
        concat(concat(concat(concat(andAll(pl.checks), [4]), valType(rep)), code(pl)), [5]),
        orPick(rest, rep, code),
      ),
      [11],
    );
  }
  throw new Error("non-exhaustive match");
};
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
const unionLit = (
  ctx: WasmCtx,
  path: number[],
  lit: number[],
  box: string,
  sp: SpanAt,
): Result<WasmPlan, HookErr[]> => {
  const $match = _tuple(_Map_get(box, ctx.imports), _Map_get("eqAny", ctx.imports));
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "Some" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "Some"
  ) {
    const [{ value: b }, { value: i }] = $match as [
      Extract<[Option<number>, Option<number>][0], { _tag: "Some" }>,
      Extract<[Option<number>, Option<number>][1], { _tag: "Some" }>,
    ];
    return Ok({
      checks: [concat(concat(concat(concat(concat(path, lit), [16]), uleb(b)), [16]), uleb(i))],
      binds: [] as {
        name: string;
        path: number[];
        rep: WasmRep;
        slice: Option<{ arr: number; from: number[] }>;
      }[],
    }) as Result<WasmPlan, HookErr[]>;
  }
  return unsupported("literal pattern on a union (import missing)", sp) as Result<
    WasmPlan,
    HookErr[]
  >;
};
const litValue = (
  ctx: WasmCtx,
  p: Pattern,
  path: number[],
  sp: SpanAt,
): Result<{ path: number[]; rep: WasmRep }, HookErr[]> => {
  const unbox: (a: string, b: WasmRep) => Result<{ path: number[]; rep: WasmRep }, HookErr[]> = (
    name: string,
    rep,
  ) => {
    const $match = _Map_get(name, ctx.imports);
    switch ($match._tag) {
      case "Some": {
        const { value: i } = $match;
        return Ok({ path: concat(concat(path, [16]), uleb(i)), rep: rep });
      }
      case "None": {
        return unsupported("literal pattern on a union (import missing)", sp);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  };
  const $match = p;
  if (typeof $match === "object" && $match._tag === "PLit") {
    return unbox("unboxNum", RF64 as WasmRep);
  }
  if (typeof $match === "object" && $match._tag === "PBool") {
    return unbox("unboxBool", RI32 as WasmRep);
  }
  if (typeof $match === "object" && $match._tag === "PAs") {
    const { pat: inner } = $match;
    return litValue(ctx, inner, path, sp);
  }
  if (typeof $match === "object" && $match._tag === "POr" && $match.alts.length >= 1) {
    const {
      alts: [first],
    } = $match as Extract<Pattern, { _tag: "POr" }>;
    return litValue(ctx, first, path, sp);
  }
  return Ok({ path: path, rep: RStr as WasmRep }) as Result<
    { path: number[]; rep: WasmRep },
    HookErr[]
  >;
};
const partValue: <A>(
  path: A,
  rep: WasmRep,
  want: WasmRep,
  sp: SpanAt,
) => Result<{ path: A; rep: WasmRep }, HookErr[]> = _curry(
  4,
  <A>(path: A, rep: WasmRep, want: WasmRep, sp: SpanAt) => {
    const $match = _tuple(rep, want);
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "RRef" &&
      typeof $match[1] === "object" &&
      $match[1]._tag === "RRef"
    ) {
      const [{ base: i }, { base: j }] = $match as [
        Extract<[WasmRep, WasmRep][0], { _tag: "RRef" }>,
        Extract<[WasmRep, WasmRep][1], { _tag: "RRef" }>,
      ];
      if (i !== j) {
        return unsupported(
          "name for a pattern with a number or bool of a union in it",
          sp,
        ) as Result<{ path: A; rep: WasmRep }, HookErr[]>;
      }
    }
    return Ok({ path: path, rep: rep }) as Result<{ path: A; rep: WasmRep }, HookErr[]>;
  },
);
const sameReps = (plans: WasmPlan[], binds: WasmBind[]): boolean =>
  _Array_every(
    (b: WasmBind) =>
      _Array_every(
        (x: WasmBind) => x.name !== b.name || x.rep._tag === "RNever" || eq(x.rep, b.rep),
        _Array_flatMap((pl: WasmPlan) => pl.binds, plans),
      ),
    binds,
  );
const patPlan$ = (
  ctx: WasmCtx,
  p: Pattern,
  path: number[],
  rep: WasmRep,
): Result<WasmPlan, HookErr[]> => {
  const $match = p;
  if (typeof $match === "object" && $match._tag === "PTuple") {
    const { elems: ps, span: sp } = $match;
    return patPlan$(
      ctx,
      Ast.PRecord(
        map((lq: [string, Pattern]) => {
          const [l, q] = lq;
          return { label: l, labelSpan: sp, pat: q };
        }, tupleFields(ps)),
        sp,
      ),
      path,
      rep,
    );
  }
  if (typeof $match === "object" && $match._tag === "PWild") {
    return Ok({ checks: [] as number[][], binds: [] as WasmBind[] }) as Result<WasmPlan, HookErr[]>;
  }
  if (typeof $match === "object" && $match._tag === "PBind") {
    const { name } = $match;
    return Ok({
      checks: [] as number[][],
      binds: [{ name: name, path: path, rep: rep, slice: None as Option<WasmSlice> }],
    }) as Result<WasmPlan, HookErr[]>;
  }
  if (typeof $match === "object" && $match._tag === "PAs") {
    const { pat: inner, name, nameSpan, span: sp } = $match;
    return _Result_flatMap(
      (pl: WasmPlan) =>
        _Result_flatMap(
          (own: { path: number[]; rep: WasmRep }) =>
            Ok({
              ...pl,
              binds: concat(pl.binds, [{ ...own, name: name, slice: None as Option<WasmSlice> }]),
            }) as Result<WasmPlan, HookErr[]>,
          rep._tag === "RStr"
            ? litValue(ctx, inner, path, sp)
            : partValue(path, rep, repAt(ctx, nameSpan), sp),
        ),
      patPlan$(ctx, inner, path, rep),
    );
  }
  if (typeof $match === "object" && $match._tag === "PLit") {
    const { value: v } = $match;
    if (rep._tag === "RF64" || rep._tag === "RNever") {
      return Ok({
        checks: [concat(concat(concat(path, [68]), f64Bytes(v)), [97])],
        binds: [] as WasmBind[],
      }) as Result<WasmPlan, HookErr[]>;
    }
  }
  if (typeof $match === "object" && $match._tag === "PBool") {
    const { value: v } = $match;
    if (rep._tag === "RI32" || rep._tag === "RNever") {
      return Ok({ checks: [v ? path : concat(path, [69])], binds: [] as WasmBind[] }) as Result<
        WasmPlan,
        HookErr[]
      >;
    }
  }
  if (typeof $match === "object" && $match._tag === "PLit") {
    const { value: v, span: sp } = $match;
    if (rep._tag === "RStr") {
      return unionLit(ctx, path, concat([68], f64Bytes(v)), "boxNum", sp) as Result<
        WasmPlan,
        HookErr[]
      >;
    }
  }
  if (typeof $match === "object" && $match._tag === "PBool") {
    const { value: v, span: sp } = $match;
    if (rep._tag === "RStr") {
      return unionLit(ctx, path, [65, v ? 1 : 0], "boxBool", sp) as Result<WasmPlan, HookErr[]>;
    }
  }
  if (typeof $match === "object" && $match._tag === "PStr") {
    const { value: v, span: sp } = $match;
    if (rep._tag === "RStr" || rep._tag === "RNever") {
      const $match$ = _tuple(
        strConst(ctx, v),
        _Option_orElse(_Map_get("equals", ctx.imports), _Map_get("eqAny", ctx.imports)),
      );
      if (
        typeof $match$[0] === "object" &&
        $match$[0]._tag === "Some" &&
        typeof $match$[1] === "object" &&
        $match$[1]._tag === "Some"
      ) {
        const [{ value: c }, { value: i }] = $match$ as [
          Extract<[Option<number[]>, Option<number>][0], { _tag: "Some" }>,
          Extract<[Option<number[]>, Option<number>][1], { _tag: "Some" }>,
        ];
        return Ok({
          checks: [concat(concat(concat(path, c), [16]), uleb(i))],
          binds: [] as WasmBind[],
        }) as Result<WasmPlan, HookErr[]>;
      }
      return unsupported("string pattern (import missing)", sp) as Result<WasmPlan, HookErr[]>;
    }
  }
  if (
    typeof $match === "object" &&
    $match._tag === "PCtor" &&
    typeof $match.ns === "object" &&
    $match.ns._tag === "None"
  ) {
    const { args } = $match as Extract<Pattern, { _tag: "PCtor" }> & {
      ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
    };
    if (rep._tag === "RNever") {
      return _Result_flatMap(
        (subs: WasmPlan[]) =>
          Ok({
            checks: [] as number[][],
            binds: _Array_flatMap((pl: WasmPlan) => pl.binds, subs),
          }) as Result<WasmPlan, HookErr[]>,
        allOk(map((a: Pattern) => patPlan$(ctx, a, path, RNever as WasmRep), args)),
      );
    }
  }
  if (
    typeof $match === "object" &&
    $match._tag === "PCtor" &&
    typeof $match.ns === "object" &&
    $match.ns._tag === "None"
  ) {
    const {
      ctor: name,
      args,
      span: sp,
    } = $match as Extract<Pattern, { _tag: "PCtor" }> & {
      ns: Extract<Extract<Pattern, { _tag: "PCtor" }>["ns"], { _tag: "None" }>;
    };
    const $match$ = ctorAt(ctx, name, rep);
    switch ($match$._tag) {
      case "Some": {
        const { value: c } = $match$;
        const field: number[] = concat(path, refCast(c.idx));
        return _Result_flatMap(
          (subs: WasmPlan[]) =>
            Ok({
              checks: concat(
                [
                  concat(
                    concat(concat(concat(path, structGet(c.base, 0)), [65]), sleb(c.tag)),
                    [70],
                  ),
                ],
                _Array_flatMap((pl: WasmPlan) => pl.checks, subs),
              ),
              binds: _Array_flatMap((pl: WasmPlan) => pl.binds, subs),
            }) as Result<WasmPlan, HookErr[]>,
          allOk(
            map((ja: [number, Pattern]) => {
              const [j, a] = ja;
              return patPlan$(
                ctx,
                a,
                concat(field, structGet(c.idx, j + 1)),
                _Option_unwrapOr(RF64 as WasmRep, _Array_get(j, c.fields)),
              );
            }, indexed(args)),
          ),
        );
      }
      case "None": {
        return unsupported(patKind(p), sp) as Result<WasmPlan, HookErr[]>;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  }
  if (typeof $match === "object" && $match._tag === "PRecord") {
    const { fields: pfs, span: sp } = $match;
    const sub: (a: PatField) => Result<WasmPlan, HookErr[]> = (pf) => {
      const $match$ = _tuple(rep, recOf(ctx, rep));
      if (typeof $match$[0] === "object" && $match$[0]._tag === "RNever") {
        return patPlan$(ctx, pf.pat, path, RNever as WasmRep);
      }
      if (typeof $match$[1] === "object" && $match$[1]._tag === "Some") {
        const [, { value: r }] = $match$ as [
          [WasmRep, Option<WasmRec>][0],
          Extract<[WasmRep, Option<WasmRec>][1], { _tag: "Some" }>,
        ];
        const $match$$ = fieldOf(r, pf.label);
        if (typeof $match$$ === "object" && $match$$._tag === "Some") {
          const {
            value: [j, frep],
          } = $match$$ as Extract<Option<[number, WasmRep]>, { _tag: "Some" }>;
          return patPlan$(ctx, pf.pat, concat(path, structGet(r.idx, j)), frep);
        }
        if (typeof $match$$ === "object" && $match$$._tag === "None") {
          return unsupported(`record pattern field '${pf.label}'`, pf.labelSpan) as Result<
            WasmPlan,
            HookErr[]
          >;
        }
        throw new Error("non-exhaustive match");
      }
      return unsupported(patKind(p), sp) as Result<WasmPlan, HookErr[]>;
    };
    return _Result_flatMap(
      (subs: WasmPlan[]) =>
        Ok({
          checks: _Array_flatMap((pl: WasmPlan) => pl.checks, subs),
          binds: _Array_flatMap((pl: WasmPlan) => pl.binds, subs),
        }) as Result<WasmPlan, HookErr[]>,
      allOk(map(sub, pfs)),
    );
  }
  if (typeof $match === "object" && $match._tag === "PArr") {
    const { elems, rest, span: sp } = $match;
    const $match$ = _tuple(rep, arrOf(ctx, rep));
    if (typeof $match$[0] === "object" && $match$[0]._tag === "RNever") {
      return _Result_flatMap(
        (subs: WasmPlan[]) =>
          _Result_flatMap(
            (restBinds: WasmBind[]) =>
              Ok({
                checks: [] as number[][],
                binds: concat(
                  _Array_flatMap((pl: WasmPlan) => pl.binds, subs),
                  restBinds,
                ),
              }) as Result<WasmPlan, HookErr[]>,
            ((_v) =>
              typeof _v === "object" &&
              _v._tag === "Some" &&
              typeof _v.value === "object" &&
              _v.value._tag === "PBind"
                ? (({ value: { name } }) =>
                    Ok([
                      {
                        name: name,
                        path: path,
                        rep: RNever as WasmRep,
                        slice: None as Option<WasmSlice>,
                      },
                    ]) as Result<WasmBind[], HookErr[]>)(
                    _v as Extract<Option<Pattern>, { _tag: "Some" }> & {
                      value: Extract<
                        Extract<Option<Pattern>, { _tag: "Some" }>["value"],
                        { _tag: "PBind" }
                      >;
                    },
                  )
                : typeof _v === "object" &&
                    _v._tag === "Some" &&
                    typeof _v.value === "object" &&
                    _v.value._tag === "PWild"
                  ? (Ok([] as WasmBind[]) as Result<WasmBind[], HookErr[]>)
                  : typeof _v === "object" && _v._tag === "None"
                    ? (Ok([] as WasmBind[]) as Result<WasmBind[], HookErr[]>)
                    : typeof _v === "object" && _v._tag === "Some"
                      ? (({ value: other }) =>
                          unsupported("array rest pattern", patSpan(other)) as Result<
                            WasmBind[],
                            HookErr[]
                          >)(_v)
                      : (() => {
                          throw new Error("non-exhaustive match");
                        })())(rest),
          ),
        allOk(map((e: Pattern) => patPlan$(ctx, e, path, RNever as WasmRep), elems)),
      );
    }
    if (typeof $match$[1] === "object" && $match$[1]._tag === "Some") {
      const [, { value: a }] = $match$ as [
        [WasmRep, Option<WasmArr>][0],
        Extract<[WasmRep, Option<WasmArr>][1], { _tag: "Some" }>,
      ];
      const n: number = length(elems);
      return _Result_flatMap(
        (subs: WasmPlan[]) =>
          _Result_flatMap(
            (restBinds: WasmBind[]) =>
              Ok({
                checks: concat(
                  [
                    concat(concat(concat(concat(path, arrLen), [65]), sleb(n)), [
                      _Option_isSome(rest) ? 79 : 70,
                    ]),
                  ],
                  _Array_flatMap((pl: WasmPlan) => pl.checks, subs),
                ),
                binds: concat(
                  _Array_flatMap((pl: WasmPlan) => pl.binds, subs),
                  restBinds,
                ),
              }) as Result<WasmPlan, HookErr[]>,
            ((_v) =>
              typeof _v === "object" && _v._tag === "None"
                ? (Ok([] as WasmBind[]) as Result<WasmBind[], HookErr[]>)
                : typeof _v === "object" &&
                    _v._tag === "Some" &&
                    typeof _v.value === "object" &&
                    _v.value._tag === "PWild"
                  ? (Ok([] as WasmBind[]) as Result<WasmBind[], HookErr[]>)
                  : typeof _v === "object" &&
                      _v._tag === "Some" &&
                      typeof _v.value === "object" &&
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
                        ]) as Result<WasmBind[], HookErr[]>)(
                        _v as Extract<Option<Pattern>, { _tag: "Some" }> & {
                          value: Extract<
                            Extract<Option<Pattern>, { _tag: "Some" }>["value"],
                            { _tag: "PBind" }
                          >;
                        },
                      )
                    : typeof _v === "object" && _v._tag === "Some"
                      ? (({ value: other }) =>
                          unsupported("array rest pattern", patSpan(other)) as Result<
                            WasmBind[],
                            HookErr[]
                          >)(_v)
                      : (() => {
                          throw new Error("non-exhaustive match");
                        })())(rest),
          ),
        allOk(
          map((je: [number, Pattern]) => {
            const [j, e] = je;
            return patPlan$(ctx, e, concat(concat(concat(path, [65]), sleb(j)), arrGet(a)), a.elem);
          }, indexed(elems)),
        ),
      );
    }
    return unsupported(patKind(p), sp) as Result<WasmPlan, HookErr[]>;
  }
  if (typeof $match === "object" && $match._tag === "POr") {
    const { alts, span: sp } = $match;
    return _Result_flatMap(
      (plans: WasmPlan[]) =>
        ((binds: WasmBind[]) =>
          !sameReps(plans, binds)
            ? (unsupported("name with a type of its own in each alternative", sp) as Result<
                WasmPlan,
                HookErr[]
              >)
            : _Array_some((pl: WasmPlan) => length(pl.checks) === 0, plans)
              ? (Ok({ checks: [] as number[][], binds: binds }) as Result<WasmPlan, HookErr[]>)
              : (Ok({
                  checks: [orAll(map((pl: WasmPlan) => andAll(pl.checks), plans))],
                  binds: binds,
                }) as Result<WasmPlan, HookErr[]>))(orBinds(plans)),
      allOk(map((a: Pattern) => patPlan$(ctx, a, path, rep), alts)),
    );
  }
  {
    const other = $match;
    return unsupported(patKind(other), patSpan(other)) as Result<WasmPlan, HookErr[]>;
  }
};
export const patPlan: _Curry<
  [ctx: WasmCtx, p: Pattern, path: number[], rep: WasmRep],
  Result<WasmPlan, HookErr[]>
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PCtor") {
        const { ctor: name } = $loopMatch;
        return _Option_mapOr(false, (c: WasmCtor) => c.tag === t, ctorAt(ctx, name, rep));
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PWild") {
        return true;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PBind") {
        return true;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PAs") {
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "POr") {
        const { alts } = $loopMatch;
        return _Array_some((a: Pattern) => canMatch(ctx, a, rep, t), alts);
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
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PCtor") {
        const { ctor: name } = $loopMatch;
        return _Option_mapOr([] as number[], (c: WasmCtor) => [c.siblings], ctorAt(ctx, name, rep));
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "PAs") {
        const { pat: inner } = $loopMatch;
        const $recur0 = ctx;
        const $recur1 = inner;
        const $recur2 = rep;
        $ctx = $recur0;
        $p = $recur1;
        $rep = $recur2;
        continue;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "POr") {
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
  <A>(ctx: WasmCtx, arms: ({ pattern: Pattern } & A)[], slot: number, srep: WasmRep, n: number) => {
    const $match = _tuple(
      srep,
      _Array_head(
        _Array_flatMap((a: { pattern: Pattern } & A) => headCount(ctx, a.pattern, srep), arms),
      ),
    );
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "RRef" &&
      typeof $match[1] === "object" &&
      $match[1]._tag === "Some"
    ) {
      const [{ base }, { value: count }] = $match as [
        Extract<[WasmRep, Option<number>][0], { _tag: "RRef" }>,
        Extract<[WasmRep, Option<number>][1], { _tag: "Some" }>,
      ];
      const firstArm: (a: number) => number = (t: number) => {
        let k: number = 0;
        while (true) {
          if (Number.isInteger(k) && k >= 0 && k < arms.length) {
            {
              const $loopMatch = arms[k];
              {
                const a = $loopMatch;
                if (canMatch(ctx, a.pattern, srep, t)) {
                  return k;
                } else {
                  k = k + 1;
                  continue;
                }
              }
            }
          } else {
            return n;
          }
        }
      };
      const targets: number[][] = (() => {
        let t: number = 0;
        const acc: number[][] = [] as number[][];
        while (true) {
          if (t === count) {
            return acc;
          } else {
            const $recur0: number = t + 1;
            acc.push(uleb(firstArm(t)));
            t = $recur0;
            continue;
          }
        }
      })();
      return concat(
        concat(concat(concat(concat([32], uleb(slot)), structGet(base, 0)), [14]), vec(targets)),
        uleb(n),
      );
    }
    return [] as number[];
  },
);
const bindCode$ = (b: WasmBind, slot: number): number[] => {
  const $match = b.slice;
  switch ($match._tag) {
    case "None": {
      return concat(concat(b.path, [33]), uleb(slot));
    }
    case "Some": {
      const { value: sl } = $match;
      return concat(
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
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
export const bindCode: _Curry<[b: WasmBind, slot: number], number[]> = _curry(2, bindCode$);
