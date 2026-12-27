import type { Stmt } from "../ast/ast";
import type { Row, SpanAt, Ty } from "../infer/types";
import type { Scheme } from "../infer/schemes";
import type { HookErr } from "../extensions/plugin";
import type { WasmArr, WasmRec, WasmRep } from "./code";
import type { WasmCtor, WasmSig } from "./layout";
import type { WasmExtern, WasmInline, WasmXPos } from "./context";
import type { WasmImport } from "./imports";
import type { WasmBnd } from "./boundary";

import type { Option, Result } from "@mochi-lang/compiler/runtime";

import {
  None,
  Ok,
  Some,
  _Array_contains,
  _Array_find,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_mapIndexed,
  _Array_range,
  _Map_fromEntries,
  _Map_get,
  _Option_flatMap,
  _Option_isNone,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_unwrapOr,
  _Set_fromArray,
  _Set_has,
  _curry,
  _tuple,
  concat,
  eq,
  map,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
import * as Types from "../infer/types";
import * as Schemes from "../infer/schemes";
import * as Layout from "./layout";
import * as Context from "./context";
import * as Boundary from "./boundary";
import { arrowArity, callbackArities, conventionOf, hostArity, wordedModule } from "../ast/externs";
import { freeRefs, paramBinds } from "../ast/names";
import {
  RI32,
  RStr,
  RRef,
  RNever,
  unsupported,
  valType,
  isRef,
  uleb,
  vec,
  utf8,
  f64Bytes,
  indexed,
  errsOf,
  structGet,
  arity,
} from "./code";
import { allSome, repOf, resultOf } from "./keys";
import { paramTys } from "./layout";
import { XRep, XUnit, XAny, InlineCall, helperStem, inlineCalls } from "./context";
import { hostCall, toJsVal, fromJsVal, bndReach, outerRep } from "./boundary";
const jsParam: (r: WasmRep) => WasmRep = (r: WasmRep) =>
  r._tag === "RI32" || isRef(r) ? (RStr as WasmRep) : r;
const xPos: <A>(t: Ty, tys: { bases: Map<string, number> } & A) => Option<WasmXPos> = _curry(
  2,
  <A>(t: Ty, tys: { bases: Map<string, number> } & A) => {
    const $match = t;
    if (typeof $match === "object" && $match._tag === "TyVar") {
      return Some(XAny as WasmXPos) as Option<WasmXPos>;
    }
    if (
      typeof $match === "object" &&
      $match._tag === "TyCon" &&
      $match.name === "unit" &&
      $match.args.length === 0
    ) {
      return Some(XUnit as WasmXPos) as Option<WasmXPos>;
    }
    return _Option_map((r: WasmRep) => XRep(r), repOf(t, tys.bases));
  },
);
const xSig = (ps: WasmXPos[], r: WasmXPos): WasmSig => {
  const repOfX: (a: WasmXPos) => WasmRep[] = (p: WasmXPos) => {
    const $match = p;
    switch ($match._tag) {
      case "XRep": {
        const { rep: x } = $match;
        return [x];
      }
      default: {
        return [] as WasmRep[];
      }
    }
  };
  return {
    params: _Array_flatMap(repOfX, ps),
    result: _Option_unwrapOr(RI32 as WasmRep, _Array_head(repOfX(r))),
  };
};
const recField: <A, B, C, D, E>(
  tys: { recs: Map<A, { fields: B[]; labels: C[] } & D>; names: Map<number, A> } & E,
  r: WasmRep,
  label: C,
  field: B,
) => Option<[number, number]> = _curry(
  4,
  <A, B, C, D, E>(
    tys: { recs: Map<A, { fields: B[]; labels: C[] } & D>; names: Map<number, A> } & E,
    r: WasmRep,
    label: C,
    field: B,
  ) => {
    const $match = r;
    switch ($match._tag) {
      case "RRef": {
        const { base: i } = $match;
        return _Option_flatMap(
          (rec: { fields: B[]; labels: C[] } & D) =>
            _Option_map(
              (jl: [number, C]) => {
                const [j, ,] = jl;
                return _tuple(i, j);
              },
              _Array_find((jl: [number, C]) => {
                const [j, l] = jl;
                return eq(l, label) && eq(_Array_get(j, rec.fields), Some(field) as Option<B>);
              }, indexed(rec.labels)),
            ),
          _Option_flatMap((k: A) => _Map_get(k, tys.recs), _Map_get(i, tys.names)),
        );
      }
      default: {
        return None as Option<[number, number]>;
      }
    }
  },
);
const inlineOp: <A, B, C>(
  modName: string,
  ps: WasmXPos[],
  r: WasmXPos,
  tys: { recs: Map<A, { fields: WasmRep[]; labels: string[] } & B>; names: Map<number, A> } & C,
) => Option<number[]> = _curry(
  4,
  <A, B, C>(
    modName: string,
    ps: WasmXPos[],
    r: WasmXPos,
    tys: { recs: Map<A, { fields: WasmRep[]; labels: string[] } & B>; names: Map<number, A> } & C,
  ) => {
    const $match = _tuple(conventionOf(modName), ps, r);
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "Some" &&
      $match[0].value.word === "get" &&
      $match[1].length === 1 &&
      typeof $match[1][0] === "object" &&
      $match[1][0]._tag === "XRep" &&
      typeof $match[2] === "object" &&
      $match[2]._tag === "XRep"
    ) {
      const [
        {
          value: { target },
        },
        [{ rep: rcv }],
        { rep: f },
      ] = $match as [
        Extract<
          [Option<{ word: string; target: string }>, WasmXPos[], WasmXPos][0],
          { _tag: "Some" }
        >,
        [
          Extract<
            [Option<{ word: string; target: string }>, WasmXPos[], WasmXPos][1][number],
            { _tag: "XRep" }
          >,
        ],
        Extract<
          [Option<{ word: string; target: string }>, WasmXPos[], WasmXPos][2],
          { _tag: "XRep" }
        >,
      ];
      return _Option_map(
        (ij: [number, number]) => {
          const [i, j] = ij;
          return structGet(i, j);
        },
        recField(tys, rcv, target, f),
      );
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "Some" &&
      $match[0].value.word === "set" &&
      $match[1].length === 2 &&
      typeof $match[1][0] === "object" &&
      $match[1][0]._tag === "XRep" &&
      typeof $match[1][1] === "object" &&
      $match[1][1]._tag === "XRep" &&
      typeof $match[2] === "object" &&
      $match[2]._tag === "XUnit"
    ) {
      const [
        {
          value: { target },
        },
        [{ rep: rcv }, { rep: f }],
      ] = $match as [
        Extract<
          [Option<{ word: string; target: string }>, WasmXPos[], WasmXPos][0],
          { _tag: "Some" }
        >,
        [
          Extract<
            [Option<{ word: string; target: string }>, WasmXPos[], WasmXPos][1][number],
            { _tag: "XRep" }
          >,
          Extract<
            [Option<{ word: string; target: string }>, WasmXPos[], WasmXPos][1][number],
            { _tag: "XRep" }
          >,
        ],
        Extract<
          [Option<{ word: string; target: string }>, WasmXPos[], WasmXPos][2],
          { _tag: "XUnit" }
        >,
      ];
      return _Option_map(
        (ij: [number, number]) => {
          const [i, j] = ij;
          return concat(concat([251, 5], uleb(i)), uleb(j));
        },
        recField(tys, rcv, target, f),
      );
    }
    return None as Option<number[]>;
  },
);
const genericField: <A>(words: A[], modName: string, ty: Ty) => Option<string> = _curry(
  3,
  <A>(words: A[], modName: string, ty: Ty) => {
    const $match = _tuple(conventionOf(modName), ty);
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "Some" &&
      typeof $match[1] === "object" &&
      $match[1]._tag === "TyFn" &&
      typeof $match[1].from === "object" &&
      $match[1].from._tag === "TyRecord"
    ) {
      const [
        {
          value: { word, target },
        },
        {
          from: { row },
        },
      ] = $match as [
        Extract<[Option<{ word: string; target: string }>, Ty][0], { _tag: "Some" }>,
        Extract<[Option<{ word: string; target: string }>, Ty][1], { _tag: "TyFn" }> & {
          from: Extract<
            Extract<[Option<{ word: string; target: string }>, Ty][1], { _tag: "TyFn" }>["from"],
            { _tag: "TyRecord" }
          >;
        },
      ];
      if (
        eq(words, [] as A[]) &&
        _Array_contains(word, ["get", "set"]) &&
        arity(ty) === (word === "get" ? 1 : 2) &&
        hasField(target, row)
      ) {
        return Some(target) as Option<string>;
      }
    }
    return None as Option<string>;
  },
);
const hasField = (label: string, row: Row): boolean => {
  while (true) {
    {
      const $loopMatch = row;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "RowExtend") {
        const { label: l, optional: opt, rest } = $loopMatch;
        if (l === label) {
          return !opt;
        } else {
          const $recur0 = label;
          const $recur1 = rest;
          label = $recur0;
          row = $recur1;
          continue;
        }
      }
      return false;
    }
  }
};
const writesCopy: <A>(words: A[], modName: string, ps: WasmXPos[]) => boolean = _curry(
  3,
  <A>(words: A[], modName: string, ps: WasmXPos[]) => {
    const $match = _tuple(conventionOf(modName), ps);
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "Some" &&
      $match[0].value.word === "set" &&
      $match[1].length >= 1 &&
      typeof $match[1][0] === "object" &&
      $match[1][0]._tag === "XRep" &&
      typeof $match[1][0].rep === "object" &&
      $match[1][0].rep._tag === "RRef"
    ) {
      return !eq(words, [] as A[]);
    }
    if (
      typeof $match[0] === "object" &&
      $match[0]._tag === "Some" &&
      $match[0].value.word === "set_index" &&
      $match[1].length >= 1 &&
      typeof $match[1][0] === "object" &&
      $match[1][0]._tag === "XRep" &&
      typeof $match[1][0].rep === "object" &&
      $match[1][0].rep._tag === "RRef"
    ) {
      return true;
    }
    return false;
  },
);
const externOf: <A, B, C>(
  name: string,
  hostModule: string,
  words: string[],
  imported: string,
  env: Map<string, Scheme>,
  tys: {
    bases: Map<string, number>;
    jsArrows: Map<number, { param: WasmRep; result: WasmRep } & B>;
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & C,
  callbacks: A,
  sp: SpanAt,
) => Result<
  {
    name: string;
    params: WasmXPos[];
    result: WasmXPos;
    sig: WasmSig;
    imp: Option<WasmImport>;
    op: number[];
    val: Option<WasmImport>;
    field: Option<string>;
    callbacks: A;
  },
  HookErr[]
> = _curry(
  8,
  <A, B, C>(
    name: string,
    hostModule: string,
    words: string[],
    imported: string,
    env: Map<string, Scheme>,
    tys: {
      bases: Map<string, number>;
      jsArrows: Map<number, { param: WasmRep; result: WasmRep } & B>;
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & C,
    callbacks: A,
    sp: SpanAt,
  ) => {
    const modName: string = wordedModule(words, hostModule);
    const n: number = _Option_mapOr(0, (sc: Scheme) => arity(sc.ty), _Map_get(name, env));
    const pos: Option<[WasmXPos[], WasmXPos]> = _Option_flatMap(
      (sc: Scheme) =>
        _Option_flatMap(
          (ps: WasmXPos[]) =>
            _Option_map((r: WasmXPos) => _tuple(ps, r), xPos(resultOf(sc.ty), tys)),
          _Option_flatMap(
            (ps: Ty[]) => allSome(map((p: Ty) => xPos(p, tys), ps)),
            paramTys(sc.ty, n),
          ),
        ),
      _Map_get(name, env),
    );
    const field: Option<string> = _Option_flatMap(
      (sc: Scheme) => genericField(words, hostModule, sc.ty),
      _Map_get(name, env),
    );
    const converts: (a: WasmSig) => boolean = (x: WasmSig) =>
      (!isRef(x.result) && _Option_isNone(_Array_find(isRef, x.params))) ||
      _Option_isSome(bndReach(tys, x));
    if (_Option_isNone(utf8(modName)) || _Option_isNone(utf8(imported))) {
      return unsupported(
        `extern '${name}' with a lone surrogate in its module or name`,
        sp,
      ) as Result<
        {
          name: string;
          params: WasmXPos[];
          result: WasmXPos;
          sig: WasmSig;
          imp: Option<WasmImport>;
          op: number[];
          val: Option<WasmImport>;
          field: Option<string>;
          callbacks: A;
        },
        HookErr[]
      >;
    } else {
      if (_Option_isNone(pos) && _Option_isSome(field)) {
        return Ok({
          name: name,
          params: map((_: number) => XUnit as WasmXPos, _Array_range(0, n)),
          result: XUnit as WasmXPos,
          sig: xSig([] as WasmXPos[], XUnit as WasmXPos),
          imp: None as Option<WasmImport>,
          op: [] as number[],
          val: None as Option<WasmImport>,
          field: field,
          callbacks: callbacks,
        }) as Result<
          {
            name: string;
            params: WasmXPos[];
            result: WasmXPos;
            sig: WasmSig;
            imp: Option<WasmImport>;
            op: number[];
            val: Option<WasmImport>;
            field: Option<string>;
            callbacks: A;
          },
          HookErr[]
        >;
      } else {
        const $match = pos;
        if (
          typeof $match === "object" &&
          $match._tag === "Some" &&
          $match.value[0].length === 0 &&
          typeof $match.value[1] === "object" &&
          $match.value[1]._tag === "XRep"
        ) {
          const {
            value: [, { rep: r }],
          } = $match as Extract<Option<[WasmXPos[], WasmXPos]>, { _tag: "Some" }> & {
            value: [
              Extract<Option<[WasmXPos[], WasmXPos]>, { _tag: "Some" }>["value"][0],
              Extract<
                Extract<Option<[WasmXPos[], WasmXPos]>, { _tag: "Some" }>["value"][1],
                { _tag: "XRep" }
              >,
            ];
          };
          if (r._tag !== "RNever" && converts(xSig([] as WasmXPos[], XRep(r)))) {
            return Ok({
              name: name,
              params: [] as WasmXPos[],
              result: XRep(r),
              sig: xSig([] as WasmXPos[], XRep(r)),
              imp: None as Option<WasmImport>,
              op: [] as number[],
              val: Some({
                name: imported,
                module: modName,
                ty: valType(jsParam(r)),
              }) as Option<WasmImport>,
              field: None as Option<string>,
              callbacks: callbacks,
            }) as Result<
              {
                name: string;
                params: WasmXPos[];
                result: WasmXPos;
                sig: WasmSig;
                imp: Option<WasmImport>;
                op: number[];
                val: Option<WasmImport>;
                field: Option<string>;
                callbacks: A;
              },
              HookErr[]
            >;
          }
        }
        if (typeof $match === "object" && $match._tag === "Some") {
          const {
            value: [ps, r],
          } = $match as Extract<Option<[WasmXPos[], WasmXPos]>, { _tag: "Some" }>;
          if (n > 0 && !eq(r, XRep(RNever as WasmRep))) {
            const $match$ = inlineOp(modName, ps, r, tys);
            if (typeof $match$ === "object" && $match$._tag === "Some") {
              const { value: op } = $match$;
              return Ok({
                name: name,
                params: ps,
                result: r,
                sig: xSig(ps, r),
                imp: None as Option<WasmImport>,
                op: op,
                val: None as Option<WasmImport>,
                field: None as Option<string>,
                callbacks: callbacks,
              }) as Result<
                {
                  name: string;
                  params: WasmXPos[];
                  result: WasmXPos;
                  sig: WasmSig;
                  imp: Option<WasmImport>;
                  op: number[];
                  val: Option<WasmImport>;
                  field: Option<string>;
                  callbacks: A;
                },
                HookErr[]
              >;
            }
            if (typeof $match$ === "object" && $match$._tag === "None") {
              if (writesCopy(words, hostModule, ps)) {
                return unsupported(
                  `extern '${name}' that sets a field of a record or an element of an array`,
                  sp,
                ) as Result<
                  {
                    name: string;
                    params: WasmXPos[];
                    result: WasmXPos;
                    sig: WasmSig;
                    imp: Option<WasmImport>;
                    op: number[];
                    val: Option<WasmImport>;
                    field: Option<string>;
                    callbacks: A;
                  },
                  HookErr[]
                >;
              }
            }
            if (typeof $match$ === "object" && $match$._tag === "None") {
              if (converts(xSig(ps, r))) {
                return Ok({
                  name: name,
                  params: ps,
                  result: r,
                  sig: xSig(ps, r),
                  imp: Some({
                    name: imported,
                    module: modName,
                    ty: concat(
                      concat(
                        [96],
                        vec(
                          _Array_flatMap((p: WasmXPos) => {
                            const $match$$ = p;
                            switch ($match$$._tag) {
                              case "XRep": {
                                const { rep: x } = $match$$;
                                return [valType(jsParam(x))];
                              }
                              case "XUnit": {
                                return [] as number[][];
                              }
                              case "XAny": {
                                return [[111]];
                              }
                              default: {
                                throw new Error("non-exhaustive match");
                              }
                            }
                          }, ps),
                        ),
                      ),
                      ((_v) =>
                        typeof _v === "object" && _v._tag === "XRep"
                          ? (({ rep: x }) => concat([1], valType(outerRep(x))))(_v)
                          : typeof _v === "object" && _v._tag === "XUnit"
                            ? [0]
                            : typeof _v === "object" && _v._tag === "XAny"
                              ? [1, 111]
                              : (() => {
                                  throw new Error("non-exhaustive match");
                                })())(r),
                    ),
                  }) as Option<WasmImport>,
                  op: [] as number[],
                  val: None as Option<WasmImport>,
                  field: None as Option<string>,
                  callbacks: callbacks,
                }) as Result<
                  {
                    name: string;
                    params: WasmXPos[];
                    result: WasmXPos;
                    sig: WasmSig;
                    imp: Option<WasmImport>;
                    op: number[];
                    val: Option<WasmImport>;
                    field: Option<string>;
                    callbacks: A;
                  },
                  HookErr[]
                >;
              }
            }
            if (typeof $match$ === "object" && $match$._tag === "None") {
              return unsupported(
                `type of extern '${name}' (a function whose records, variants, arrays and functions convert to JS values)`,
                sp,
              ) as Result<
                {
                  name: string;
                  params: WasmXPos[];
                  result: WasmXPos;
                  sig: WasmSig;
                  imp: Option<WasmImport>;
                  op: number[];
                  val: Option<WasmImport>;
                  field: Option<string>;
                  callbacks: A;
                },
                HookErr[]
              >;
            }
            throw new Error("non-exhaustive match");
          }
        }
        return unsupported(
          `type of extern '${name}' (a function whose records, variants, arrays and functions convert to JS values)`,
          sp,
        ) as Result<
          {
            name: string;
            params: WasmXPos[];
            result: WasmXPos;
            sig: WasmSig;
            imp: Option<WasmImport>;
            op: number[];
            val: Option<WasmImport>;
            field: Option<string>;
            callbacks: A;
          },
          HookErr[]
        >;
      }
    }
  },
);
export const mathOp: (name: string) => Option<number> = (name: string) => {
  const $match = name;
  if ($match === "floor") {
    return Some(156) as Option<number>;
  }
  if ($match === "ceil") {
    return Some(155) as Option<number>;
  }
  if ($match === "abs") {
    return Some(153) as Option<number>;
  }
  return None as Option<number>;
};
const isJsOnly: (modName: string) => boolean = (modName: string) => {
  const $match = conventionOf(modName);
  if (typeof $match === "object" && $match._tag === "Some" && $match.value.word === "meta") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "Some" && $match.value.word === "lazy") {
    return true;
  }
  return false;
};
/**
 * The externs that the program calls: `ok` the resolved ones, `failed` the
 * names of the others with their diagnostics in `errs`, and `tasks` whether a
 * call awaits a JS promise (ADR 0215).
 */
export const externsOf: <A, B, C, D, E>(
  stmts: Stmt[],
  low: {
    items: ({ stmt: Stmt } & A)[];
    declEnv: Map<string, Scheme>;
    lib: { env: Map<string, Scheme>; stmts: Stmt[] } & B;
  } & C,
  tys: {
    bases: Map<string, number>;
    jsArrows: Map<number, { param: WasmRep; result: WasmRep } & D>;
    arrs: Map<number, WasmArr>;
    names: Map<number, string>;
    recs: Map<string, WasmRec>;
    byBase: Map<number, WasmCtor[]>;
  } & E,
) => {
  ok: {
    name: string;
    params: WasmXPos[];
    result: WasmXPos;
    sig: WasmSig;
    imp: Option<WasmImport>;
    op: number[];
    val: Option<WasmImport>;
    field: Option<string>;
    callbacks: number[];
  }[];
  errs: HookErr[];
  failed: string[];
  tasks: boolean;
} = _curry(
  3,
  <A, B, C, D, E>(
    stmts: Stmt[],
    low: {
      items: ({ stmt: Stmt } & A)[];
      declEnv: Map<string, Scheme>;
      lib: { env: Map<string, Scheme>; stmts: Stmt[] } & B;
    } & C,
    tys: {
      bases: Map<string, number>;
      jsArrows: Map<number, { param: WasmRep; result: WasmRep } & D>;
      arrs: Map<number, WasmArr>;
      names: Map<number, string>;
      recs: Map<string, WasmRec>;
      byBase: Map<number, WasmCtor[]>;
    } & E,
  ) => {
    const called: Set<string> = _Set_fromArray(
      _Array_flatMap(
        (n: string) => {
          const $match = _Map_get(helperStem(n), inlineCalls);
          if (
            typeof $match === "object" &&
            $match._tag === "Some" &&
            typeof $match.value[1] === "object" &&
            $match.value[1]._tag === "InlineCall"
          ) {
            const {
              value: [, { to }],
            } = $match as Extract<Option<[number, WasmInline]>, { _tag: "Some" }> & {
              value: [
                Extract<Option<[number, WasmInline]>, { _tag: "Some" }>["value"][0],
                Extract<
                  Extract<Option<[number, WasmInline]>, { _tag: "Some" }>["value"][1],
                  { _tag: "InlineCall" }
                >,
              ];
            };
            return [n, to];
          }
          return [n];
        },
        _Array_flatMap((it: { stmt: Stmt } & A) => {
          const $match = it.stmt;
          if (
            typeof $match === "object" &&
            $match._tag === "SLet" &&
            typeof $match.value === "object" &&
            $match.value._tag === "ELambda"
          ) {
            const {
              value: { params, body },
            } = $match as Extract<Stmt, { _tag: "SLet" }> & {
              value: Extract<Extract<Stmt, { _tag: "SLet" }>["value"], { _tag: "ELambda" }>;
            };
            return map(
              (r: [string, SpanAt]) => {
                const [n, ,] = r;
                return n;
              },
              freeRefs(body, _Set_fromArray(_Array_flatMap(paramBinds, params))),
            );
          }
          if (typeof $match === "object" && $match._tag === "SLet") {
            const { value } = $match;
            return map(
              (r: [string, SpanAt]) => {
                const [n, ,] = r;
                return n;
              },
              freeRefs(value, new Set<string>()),
            );
          }
          return [] as string[];
        }, low.items),
      ),
    );
    const found: [
      string,
      Result<
        {
          name: string;
          params: WasmXPos[];
          result: WasmXPos;
          sig: WasmSig;
          imp: Option<WasmImport>;
          op: number[];
          val: Option<WasmImport>;
          field: Option<string>;
          callbacks: number[];
        },
        HookErr[]
      >,
    ][] = _Array_flatMap(
      (se: [Stmt, Map<string, Scheme>]) => {
        const [st, e] = se;
        const $match = st;
        if (typeof $match === "object" && $match._tag === "SExtern") {
          const {
            name,
            typeExpr: te,
            module: modName,
            imported,
            hostWords: words,
            span: sp,
          } = $match;
          if ((modName !== "wasm" || !eq(words, [] as string[])) && _Set_has(name, called)) {
            return [
              _tuple(
                name,
                isJsOnly(modName)
                  ? (unsupported(`meta or lazy extern '${name}'`, sp) as Result<
                      {
                        name: string;
                        params: WasmXPos[];
                        result: WasmXPos;
                        sig: WasmSig;
                        imp: Option<WasmImport>;
                        op: number[];
                        val: Option<WasmImport>;
                        field: Option<string>;
                        callbacks: number[];
                      },
                      HookErr[]
                    >)
                  : hostArity(modName, te) < arrowArity(te)
                    ? (unsupported(`extern '${name}' whose host returns a function`, sp) as Result<
                        {
                          name: string;
                          params: WasmXPos[];
                          result: WasmXPos;
                          sig: WasmSig;
                          imp: Option<WasmImport>;
                          op: number[];
                          val: Option<WasmImport>;
                          field: Option<string>;
                          callbacks: number[];
                        },
                        HookErr[]
                      >)
                    : externOf(
                        name,
                        modName,
                        words,
                        imported,
                        e,
                        tys,
                        _Array_contains("curried", words)
                          ? ([] as number[])
                          : callbackArities(te, arrowArity(te)),
                        sp,
                      ),
              ),
            ];
          }
        }
        return [] as [
          string,
          Result<
            {
              name: string;
              params: WasmXPos[];
              result: WasmXPos;
              sig: WasmSig;
              imp: Option<WasmImport>;
              op: number[];
              val: Option<WasmImport>;
              field: Option<string>;
              callbacks: number[];
            },
            HookErr[]
          >,
        ][];
      },
      concat(
        map((st: Stmt) => _tuple(st, low.declEnv), stmts),
        map((st: Stmt) => _tuple(st, low.lib.env), low.lib.stmts),
      ),
    );
    return {
      ok: _Array_flatMap(
        (
          nr: [
            string,
            Result<
              {
                name: string;
                params: WasmXPos[];
                result: WasmXPos;
                sig: WasmSig;
                imp: Option<WasmImport>;
                op: number[];
                val: Option<WasmImport>;
                field: Option<string>;
                callbacks: number[];
              },
              HookErr[]
            >,
          ],
        ) => {
          const [, r] = nr;
          const $match = r;
          switch ($match._tag) {
            case "Ok": {
              const { value: x } = $match;
              return [x];
            }
            case "Err": {
              return [] as {
                name: string;
                params: WasmXPos[];
                result: WasmXPos;
                sig: WasmSig;
                imp: Option<WasmImport>;
                op: number[];
                val: Option<WasmImport>;
                field: Option<string>;
                callbacks: number[];
              }[];
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        },
        found,
      ),
      errs: _Array_flatMap(
        (
          nr: [
            string,
            Result<
              {
                name: string;
                params: WasmXPos[];
                result: WasmXPos;
                sig: WasmSig;
                imp: Option<WasmImport>;
                op: number[];
                val: Option<WasmImport>;
                field: Option<string>;
                callbacks: number[];
              },
              HookErr[]
            >,
          ],
        ) => {
          const [, r] = nr;
          return errsOf(r);
        },
        found,
      ),
      failed: _Array_flatMap(
        (
          nr: [
            string,
            Result<
              {
                name: string;
                params: WasmXPos[];
                result: WasmXPos;
                sig: WasmSig;
                imp: Option<WasmImport>;
                op: number[];
                val: Option<WasmImport>;
                field: Option<string>;
                callbacks: number[];
              },
              HookErr[]
            >,
          ],
        ) => {
          const [n, r] = nr;
          const $match = r;
          switch ($match._tag) {
            case "Ok": {
              return [] as string[];
            }
            case "Err": {
              return [n];
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        },
        found,
      ),
      tasks: _Set_has("__wasm_jsTask", called),
    };
  },
);
/**
 * The imported functions, and the imported values, which are globals. Each
 * comes with its extern's name.
 */
export const externImports: <A, B, C>(xs: ({ name: A; imp: Option<B> } & C)[]) => [A, B][] = <
  A,
  B,
  C,
>(
  xs: ({ name: A; imp: Option<B> } & C)[],
) =>
  _Array_flatMap(
    (x: { name: A; imp: Option<B> } & C) =>
      _Option_mapOr([] as [A, B][], (i: B) => [_tuple(x.name, i)], x.imp),
    xs,
  );
export const externVals: <A, B, C>(xs: ({ name: A; val: Option<B> } & C)[]) => [A, B][] = <A, B, C>(
  xs: ({ name: A; val: Option<B> } & C)[],
) =>
  _Array_flatMap(
    (x: { name: A; val: Option<B> } & C) =>
      _Option_mapOr([] as [A, B][], (v: B) => [_tuple(x.name, v)], x.val),
    xs,
  );
const placeOf: <A, B>(name: A, first: number, entries: [A, B][]) => Option<number> = _curry(
  3,
  <A, B>(name: A, first: number, entries: [A, B][]) =>
    _Option_map(
      (je: [number, [A, B]]) => {
        const [j, ,] = je;
        return first + j;
      },
      _Array_find((je: [number, [A, B]]) => {
        const [, e] = je;
        const [n, ,] = e;
        return eq(n, name);
      }, indexed(entries)),
    ),
);
const hostFn = (given: number, bnd: WasmBnd): number[] =>
  given === 0 ? ([] as number[]) : concat(concat([68], f64Bytes(given)), hostCall(bnd, "hostFn"));
/**
 * How `gen` calls each extern, when its imported functions start at index
 * `firstFn` and its imported values at global `firstGlobal`.
 */
export const externCalls: <A, B, C, E>(
  xs: ({
    name: A;
    imp: Option<B>;
    val: Option<C>;
    result: WasmXPos;
    callbacks: number[];
    params: WasmXPos[];
    field: Option<string>;
    op: number[];
  } & E)[],
  bnd: WasmBnd,
  firstFn: number,
  firstGlobal: number,
) => Map<A, WasmExtern> = _curry(
  4,
  <A, B, C, E>(
    xs: ({
      name: A;
      imp: Option<B>;
      val: Option<C>;
      result: WasmXPos;
      callbacks: number[];
      params: WasmXPos[];
      field: Option<string>;
      op: number[];
    } & E)[],
    bnd: WasmBnd,
    firstFn: number,
    firstGlobal: number,
  ) => {
    const imps = externImports(xs);
    const vals = externVals(xs);
    return _Map_fromEntries(
      map(
        (
          x: {
            name: A;
            result: WasmXPos;
            callbacks: number[];
            params: WasmXPos[];
            field: Option<string>;
            op: number[];
            imp: Option<B>;
            val: Option<C>;
          } & E,
        ) => {
          const at: Option<number> = placeOf(x.name, firstFn, imps);
          const glob: Option<number> = placeOf(x.name, firstGlobal, vals);
          return _tuple(x.name, {
            call: ((_v) =>
              typeof _v[0] === "object" && _v[0]._tag === "Some"
                ? (([{ value: i }]) => concat([16], uleb(i)))(
                    _v as [
                      Extract<[Option<number>, Option<number>][0], { _tag: "Some" }>,
                      [Option<number>, Option<number>][1],
                    ],
                  )
                : typeof _v[1] === "object" && _v[1]._tag === "Some"
                  ? (([, { value: g }]) => concat([35], uleb(g)))(
                      _v as [
                        [Option<number>, Option<number>][0],
                        Extract<[Option<number>, Option<number>][1], { _tag: "Some" }>,
                      ],
                    )
                  : x.op)(_tuple(at, glob)),
            params: x.params,
            result: x.result,
            field: x.field,
            args: _Array_mapIndexed(
              _curry(2, (p: WasmXPos, i: number) => {
                const $match = p;
                if (typeof $match === "object" && $match._tag === "XRep") {
                  const { rep: r } = $match;
                  if (_Option_isSome(at) && !eq(jsParam(r), r)) {
                    return concat(
                      toJsVal(bnd, r, [] as number[]),
                      hostFn(_Option_unwrapOr(0, _Array_get(i, x.callbacks)), bnd),
                    );
                  }
                }
                return [] as number[];
              }),
              x.params,
            ),
            back: ((_v) =>
              typeof _v === "object" &&
              _v._tag === "XRep" &&
              typeof _v.rep === "object" &&
              _v.rep._tag === "RI32" &&
              _Option_isSome(glob)
                ? hostCall(bnd, "unboxBool")
                : typeof _v === "object" &&
                    _v._tag === "XRep" &&
                    (({ rep: r }) => (_Option_isSome(at) || _Option_isSome(glob)) && isRef(r))(_v)
                  ? (({ rep: r }) => fromJsVal(bnd, r, [] as number[]))(_v)
                  : ([] as number[]))(x.result),
          });
        },
        xs,
      ),
    );
  },
);
