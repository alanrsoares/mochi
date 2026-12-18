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
} from "../ast/ast";

import type { Option } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Array_get,
  _Option_match,
  _PSet,
  _P_MIN,
  _Set_add,
  _Set_fromArray,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
  _pBits,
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
  _setAdd,
  add,
  eq,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
const addBinderNames: <A>(names: A[], out: Set<A>) => Set<A> = _curry(
  2,
  <A>(names: A[], out: Set<A>) =>
    ((_v) =>
      _v.length === 0
        ? out
        : _v.length >= 1
          ? (([n, ...rest]) => addBinderNames(rest, _Set_add(n, out)))(_v)
          : (() => {
              throw new Error("non-exhaustive match");
            })())(names),
);
const patternNamesOpt = (p: Option<Pattern>, out: Set<string>): Set<string> =>
  _Option_match(
    p,
    () => out,
    (pat) => patternNames(pat, out),
  );
const patternNamesAll = (pats: Pattern[], out: Set<string>): Set<string> =>
  ((_v) =>
    _v.length === 0
      ? out
      : _v.length >= 1
        ? (([p, ...rest]) => patternNamesAll(rest, patternNames(p, out)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(pats);
const patternNamesFields = (fields: PatField[], out: Set<string>): Set<string> =>
  ((_v) =>
    _v.length === 0
      ? out
      : _v.length >= 1
        ? (([f, ...rest]) => patternNamesFields(rest, patternNames(f.pat, out)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(fields);
const patternNames = (p: Pattern, out: Set<string>): Set<string> => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "PAs") {
        const { pat, name } = $loopMatch;
        const $recur0 = pat;
        const $recur1 = _Set_add(name, out);
        p = $recur0;
        out = $recur1;
        continue;
      }
      if ($loopMatch._tag === "PBind") {
        const { name } = $loopMatch;
        return _Set_add(name, out);
      }
      if ($loopMatch._tag === "PTuple") {
        const { elems } = $loopMatch;
        return patternNamesAll(elems, out);
      }
      if ($loopMatch._tag === "PRecord") {
        const { fields } = $loopMatch;
        return patternNamesFields(fields, out);
      }
      if ($loopMatch._tag === "PCtor") {
        const { args } = $loopMatch;
        return patternNamesAll(args, out);
      }
      if ($loopMatch._tag === "PArr") {
        const { elems, rest } = $loopMatch;
        return patternNamesOpt(rest, patternNamesAll(elems, out));
      }
      if ($loopMatch._tag === "PList") {
        const { elems, rest } = $loopMatch;
        return patternNamesOpt(rest, patternNamesAll(elems, out));
      }
      if ($loopMatch._tag === "POr") {
        const { alts } = $loopMatch;
        return patternNamesAll(alts, out);
      }
      if ($loopMatch._tag === "PWild") {
        return out;
      }
      if ($loopMatch._tag === "PUnit") {
        return out;
      }
      if ($loopMatch._tag === "PLit") {
        return out;
      }
      if ($loopMatch._tag === "PBool") {
        return out;
      }
      if ($loopMatch._tag === "PStr") {
        return out;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const exprNamesAll = (exprs: Expr[], out: Set<string>): Set<string> =>
  ((_v) =>
    _v.length === 0
      ? out
      : _v.length >= 1
        ? (([e, ...rest]) => exprNamesAll(rest, exprNames(e, out)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(exprs);
const exprNamesOpt = (e: Option<Expr>, out: Set<string>): Set<string> =>
  _Option_match(
    e,
    () => out,
    (ex) => exprNames(ex, out),
  );
const seqNames = (elems: SeqElem[], out: Set<string>): Set<string> =>
  ((_v) =>
    _v.length === 0
      ? out
      : _v.length >= 1 && _v[0]._tag === "SEExpr"
        ? (([{ expr: e }, ...rest]) => seqNames(rest, exprNames(e, out)))(
            _v as [Extract<SeqElem[][number], { _tag: "SEExpr" }>, ...SeqElem[]],
          )
        : _v.length >= 1 && _v[0]._tag === "SESpread"
          ? (([{ expr: e }, ...rest]) => seqNames(rest, exprNames(e, out)))(
              _v as [Extract<SeqElem[][number], { _tag: "SESpread" }>, ...SeqElem[]],
            )
          : (() => {
              throw new Error("non-exhaustive match");
            })())(elems);
const fieldNames = (fields: Field[], out: Set<string>): Set<string> =>
  ((_v) =>
    _v.length === 0
      ? out
      : _v.length >= 1
        ? (([f, ...rest]) => fieldNames(rest, exprNames(f.value, out)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(fields);
const entryNames = (entries: MapEntry[], out: Set<string>): Set<string> =>
  ((_v) =>
    _v.length === 0
      ? out
      : _v.length >= 1
        ? (([ent, ...rest]) => entryNames(rest, exprNames(ent.value, exprNames(ent.key, out))))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(entries);
const interpNames = (parts: InterpPart[], out: Set<string>): Set<string> =>
  ((_v) =>
    _v.length === 0
      ? out
      : _v.length >= 1 && _v[0]._tag === "IPLit"
        ? (([, ...rest]) => interpNames(rest, out))(
            _v as [Extract<InterpPart[][number], { _tag: "IPLit" }>, ...InterpPart[]],
          )
        : _v.length >= 1 && _v[0]._tag === "IPExpr"
          ? (([{ expr: e }, ...rest]) => interpNames(rest, exprNames(e, out)))(
              _v as [Extract<InterpPart[][number], { _tag: "IPExpr" }>, ...InterpPart[]],
            )
          : (() => {
              throw new Error("non-exhaustive match");
            })())(parts);
const armNames = (arms: MatchArm[], out: Set<string>): Set<string> =>
  ((_v) =>
    _v.length === 0
      ? out
      : _v.length >= 1
        ? (([arm, ...rest]) =>
            ((out1: Set<string>) =>
              ((out2: Set<string>) => armNames(rest, exprNames(arm.body, out2)))(
                exprNamesOpt(arm.guard, out1),
              ))(patternNames(arm.pattern, out)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(arms);
const loopBinderNames = (params: LoopParam[], out: Set<string>): Set<string> =>
  ((_v) =>
    _v.length === 0
      ? out
      : _v.length >= 1
        ? (([p, ...rest]) => loopBinderNames(rest, exprNames(p.init, _Set_add(p.name, out))))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(params);
const paramBinderNames = (p: LamParam, out: Set<string>): Set<string> => {
  while (true) {
    {
      const $loopMatch = p;
      if ($loopMatch._tag === "LPSpanned") {
        const { param: inner } = $loopMatch;
        const $recur0 = inner;
        const $recur1 = out;
        p = $recur0;
        out = $recur1;
        continue;
      }
      if ($loopMatch._tag === "LPName") {
        const { name } = $loopMatch;
        return _Set_add(name, out);
      }
      if ($loopMatch._tag === "LPTuple") {
        const { names } = $loopMatch;
        return addBinderNames(names, out);
      }
      if ($loopMatch._tag === "LPRecord") {
        const { fields } = $loopMatch;
        return addBinderNames(fields, out);
      }
      if ($loopMatch._tag === "LPLabeled") {
        const { name, defaultValue } = $loopMatch;
        return exprNamesOpt(defaultValue, _Set_add(name, out));
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const paramNamesAll = (params: LamParam[], out: Set<string>): Set<string> =>
  ((_v) =>
    _v.length === 0
      ? out
      : _v.length >= 1
        ? (([p, ...rest]) => paramNamesAll(rest, paramBinderNames(p, out)))(_v)
        : (() => {
            throw new Error("non-exhaustive match");
          })())(params);
const exprNames = (e: Expr, out: Set<string>): Set<string> => {
  while (true) {
    {
      const $loopMatch = e;
      if ($loopMatch._tag === "ENum") {
        return out;
      }
      if ($loopMatch._tag === "EUnit") {
        return out;
      }
      if ($loopMatch._tag === "EBool") {
        return out;
      }
      if ($loopMatch._tag === "EStr") {
        return out;
      }
      if ($loopMatch._tag === "ERef") {
        return out;
      }
      if ($loopMatch._tag === "EInterp") {
        const { parts } = $loopMatch;
        return interpNames(parts, out);
      }
      if ($loopMatch._tag === "ECall") {
        const { fn, args } = $loopMatch;
        return exprNamesAll(args, exprNames(fn, out));
      }
      if ($loopMatch._tag === "ELambda") {
        const { params, body } = $loopMatch;
        const $recur0 = body;
        const $recur1 = paramNamesAll(params, out);
        e = $recur0;
        out = $recur1;
        continue;
      }
      if ($loopMatch._tag === "ELetIn") {
        const { name, value, body } = $loopMatch;
        const $recur0 = body;
        const $recur1 = exprNames(value, _Set_add(name, out));
        e = $recur0;
        out = $recur1;
        continue;
      }
      if ($loopMatch._tag === "ELetBind") {
        const { param, value, body } = $loopMatch;
        const $recur0 = body;
        const $recur1 = paramBinderNames(param, exprNames(value, out));
        e = $recur0;
        out = $recur1;
        continue;
      }
      if ($loopMatch._tag === "EPipe") {
        const { left, right } = $loopMatch;
        const $recur0 = right;
        const $recur1 = exprNames(left, out);
        e = $recur0;
        out = $recur1;
        continue;
      }
      if ($loopMatch._tag === "EDo") {
        const { exprs } = $loopMatch;
        return exprNamesAll(exprs, out);
      }
      if ($loopMatch._tag === "ETernary") {
        const { cond, thenE, elseE } = $loopMatch;
        const $recur0 = elseE;
        const $recur1 = exprNames(thenE, exprNames(cond, out));
        e = $recur0;
        out = $recur1;
        continue;
      }
      if ($loopMatch._tag === "EMatch") {
        const { scrutinee, arms } = $loopMatch;
        return armNames(arms, exprNames(scrutinee, out));
      }
      if ($loopMatch._tag === "ERecord") {
        const { fields, spread } = $loopMatch;
        return fieldNames(fields, exprNamesOpt(spread, out));
      }
      if ($loopMatch._tag === "EField") {
        const { target } = $loopMatch;
        const $recur0 = target;
        const $recur1 = out;
        e = $recur0;
        out = $recur1;
        continue;
      }
      if ($loopMatch._tag === "ELoop") {
        const { params, body } = $loopMatch;
        const $recur0 = body;
        const $recur1 = loopBinderNames(params, out);
        e = $recur0;
        out = $recur1;
        continue;
      }
      if ($loopMatch._tag === "ERecur") {
        const { args } = $loopMatch;
        return exprNamesAll(args, out);
      }
      if ($loopMatch._tag === "ETuple") {
        const { elements } = $loopMatch;
        return exprNamesAll(elements, out);
      }
      if ($loopMatch._tag === "EArr") {
        const { elements } = $loopMatch;
        return seqNames(elements, out);
      }
      if ($loopMatch._tag === "EList") {
        const { elements } = $loopMatch;
        return seqNames(elements, out);
      }
      if ($loopMatch._tag === "ESet") {
        const { elements } = $loopMatch;
        return seqNames(elements, out);
      }
      if ($loopMatch._tag === "EMap") {
        const { entries } = $loopMatch;
        return entryNames(entries, out);
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const namesFromStmts = (stmts: Stmt[], i: number, out: Set<string>): Set<string> =>
  ((_v) =>
    _v._tag === "None"
      ? out
      : _v._tag === "Some" && _v.value._tag === "SLet"
        ? (({ value: { value } }) => namesFromStmts(stmts, i + 1, exprNames(value, out)))(
            _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
              value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SLet" }>;
            },
          )
        : _v._tag === "Some" && _v.value._tag === "SExpr"
          ? (({ value: { value } }) => namesFromStmts(stmts, i + 1, exprNames(value, out)))(
              _v as Extract<Option<Stmt>, { _tag: "Some" }> & {
                value: Extract<Extract<Option<Stmt>, { _tag: "Some" }>["value"], { _tag: "SExpr" }>;
              },
            )
          : _v._tag === "Some"
            ? namesFromStmts(stmts, i + 1, out)
            : (() => {
                throw new Error("non-exhaustive match");
              })())(_Array_get(i, stmts));
/**
 * Every local binder in `stmts`.
 */
export const localBinderNames: (stmts: Stmt[]) => Set<string> = (stmts: Stmt[]) =>
  namesFromStmts(stmts, 0, _Set_fromArray([] as string[]));
