import type {
  AliasField,
  Ctor,
  CtorField,
  Expr,
  Field,
  InterpPart,
  LamParam,
  LoopParam,
  MapEntry,
  MatchArm,
  Name,
  PatField,
  Pattern,
  SeqElem,
  Stmt,
  TypeExpr,
} from "./ast";
import type { SpanAt } from "../infer/types";

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import { None, Some, _Option_map, _curry, map, mod } from "@mochi-lang/compiler/runtime";

import * as Ast from "./ast";
const shiftSpan$ = (sp: SpanAt, d: number): SpanAt => ({ start: sp.start + d, end: sp.end + d });
/**
 * A span moved by `d`.
 */
export const shiftSpan: _Curry<[sp: SpanAt, d: number], SpanAt> = _curry(2, shiftSpan$);
const shTy = (t: TypeExpr, d: number): TypeExpr => {
  const $match = t;
  switch ($match._tag) {
    case "TyName": {
      const { name: n, span: sp } = $match;
      return Ast.TyName(n, shiftSpan$(sp, d));
    }
    case "TyArrow": {
      const { from: a, to: b, span: sp } = $match;
      return Ast.TyArrow(shTy(a, d), shTy(b, d), shiftSpan$(sp, d));
    }
    case "TyApp": {
      const { ctor: c, args, span: sp } = $match;
      return Ast.TyApp(
        c,
        map((a: TypeExpr) => shTy(a, d), args),
        shiftSpan$(sp, d),
      );
    }
    case "TyTuple": {
      const { elems: ts, span: sp } = $match;
      return Ast.TyTuple(
        map((a: TypeExpr) => shTy(a, d), ts),
        shiftSpan$(sp, d),
      );
    }
    case "TyList": {
      const { elem: e, span: sp } = $match;
      return Ast.TyList(shTy(e, d), shiftSpan$(sp, d));
    }
    case "TySized": {
      const { elem: e, size, sizeSpan: nsp, span: sp } = $match;
      return Ast.TySized(shTy(e, d), size, shiftSpan$(nsp, d), shiftSpan$(sp, d));
    }
    case "TyQual": {
      const { alias: al, name: n, nameSpan: nsp, args, span: sp } = $match;
      return Ast.TyQual(
        al,
        n,
        shiftSpan$(nsp, d),
        map((a: TypeExpr) => shTy(a, d), args),
        shiftSpan$(sp, d),
      );
    }
    case "TyLit": {
      const { value: v, span: sp } = $match;
      return Ast.TyLit(v, shiftSpan$(sp, d));
    }
    case "TyUnion": {
      const { members: ts, span: sp } = $match;
      return Ast.TyUnion(
        map((a: TypeExpr) => shTy(a, d), ts),
        shiftSpan$(sp, d),
      );
    }
    case "TyFields": {
      const { fields: fs, span: sp } = $match;
      return Ast.TyFields(shFields(fs, d), shiftSpan$(sp, d));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const shFields = (fs: AliasField[], d: number): AliasField[] =>
  map(
    (f: AliasField) => ({
      ...f,
      nameSpan: shiftSpan$(f.nameSpan, d),
      fieldType: shTy(f.fieldType, d),
    }),
    fs,
  );
const shPat = (p: Pattern, d: number): Pattern => {
  const $match = p;
  switch ($match._tag) {
    case "PWild": {
      const { span: sp } = $match;
      return Ast.PWild(shiftSpan$(sp, d));
    }
    case "PUnit": {
      const { span: sp } = $match;
      return Ast.PUnit(shiftSpan$(sp, d));
    }
    case "PBind": {
      const { name: n, span: sp } = $match;
      return Ast.PBind(n, shiftSpan$(sp, d));
    }
    case "PAs": {
      const { pat: q, name: n, nameSpan: nsp, span: sp } = $match;
      return Ast.PAs(shPat(q, d), n, shiftSpan$(nsp, d), shiftSpan$(sp, d));
    }
    case "PLit": {
      const { value: v, raw, span: sp } = $match;
      return Ast.PLit(v, raw, shiftSpan$(sp, d));
    }
    case "PBool": {
      const { value: v, span: sp } = $match;
      return Ast.PBool(v, shiftSpan$(sp, d));
    }
    case "PStr": {
      const { value: v, span: sp } = $match;
      return Ast.PStr(v, shiftSpan$(sp, d));
    }
    case "PTuple": {
      const { elems: ps, span: sp } = $match;
      return Ast.PTuple(
        map((q: Pattern) => shPat(q, d), ps),
        shiftSpan$(sp, d),
      );
    }
    case "PRecord": {
      const { fields: fs, span: sp } = $match;
      return Ast.PRecord(
        map(
          (f: PatField) => ({
            label: f.label,
            labelSpan: shiftSpan$(f.labelSpan, d),
            pat: shPat(f.pat, d),
          }),
          fs,
        ),
        shiftSpan$(sp, d),
      );
    }
    case "PCtor": {
      const { ctor: c, args, ns, span: sp } = $match;
      return Ast.PCtor(
        c,
        map((q: Pattern) => shPat(q, d), args),
        ns,
        shiftSpan$(sp, d),
      );
    }
    case "PArr": {
      const { elems: ps, rest, span: sp } = $match;
      return Ast.PArr(
        map((q: Pattern) => shPat(q, d), ps),
        _Option_map((q: Pattern) => shPat(q, d), rest),
        shiftSpan$(sp, d),
      );
    }
    case "PList": {
      const { elems: ps, rest, span: sp } = $match;
      return Ast.PList(
        map((q: Pattern) => shPat(q, d), ps),
        _Option_map((q: Pattern) => shPat(q, d), rest),
        shiftSpan$(sp, d),
      );
    }
    case "POr": {
      const { alts: ps, span: sp } = $match;
      return Ast.POr(
        map((q: Pattern) => shPat(q, d), ps),
        shiftSpan$(sp, d),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const shParam = (p: LamParam, d: number): LamParam => {
  const $match = p;
  switch ($match._tag) {
    case "LPName": {
      const { name: n, annot } = $match;
      return Ast.LPName(
        n,
        _Option_map((t: TypeExpr) => shTy(t, d), annot),
      );
    }
    case "LPRecord": {
      const { fields: fs, annot } = $match;
      return Ast.LPRecord(
        fs,
        _Option_map((t: TypeExpr) => shTy(t, d), annot),
      );
    }
    case "LPTuple": {
      const { names: ns, annot } = $match;
      return Ast.LPTuple(
        ns,
        _Option_map((t: TypeExpr) => shTy(t, d), annot),
      );
    }
    case "LPLabeled": {
      const { name: n, annot, optional: opt, defaultValue: dv } = $match;
      return Ast.LPLabeled(
        n,
        _Option_map((t: TypeExpr) => shTy(t, d), annot),
        opt,
        _Option_map((e: Expr) => shExpr(e, d), dv),
      );
    }
    case "LPSpanned": {
      const { param: q, nameSpans: sps } = $match;
      return Ast.LPSpanned(
        shParam(q, d),
        map((sp: SpanAt) => shiftSpan$(sp, d), sps),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const shElem = (el: SeqElem, d: number): SeqElem => {
  const $match = el;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: e } = $match;
      return Ast.SEExpr(shExpr(e, d));
    }
    case "SESpread": {
      const { expr: e } = $match;
      return Ast.SESpread(shExpr(e, d));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const shExpr = (e: Expr, d: number): Expr => {
  const $match = e;
  switch ($match._tag) {
    case "ENum": {
      const { value: v, raw, span: sp } = $match;
      return Ast.ENum(v, raw, shiftSpan$(sp, d));
    }
    case "EUnit": {
      const { span: sp } = $match;
      return Ast.EUnit(shiftSpan$(sp, d));
    }
    case "EBool": {
      const { value: v, span: sp } = $match;
      return Ast.EBool(v, shiftSpan$(sp, d));
    }
    case "EStr": {
      const { value: v, span: sp } = $match;
      return Ast.EStr(v, shiftSpan$(sp, d));
    }
    case "ERef": {
      const { name: n, span: sp } = $match;
      return Ast.ERef(n, shiftSpan$(sp, d));
    }
    case "ECall": {
      const { fn: f, args, origin, span: sp } = $match;
      return Ast.ECall(
        shExpr(f, d),
        map((a: Expr) => shExpr(a, d), args),
        origin,
        shiftSpan$(sp, d),
      );
    }
    case "ELambda": {
      const { params: ps, body, span: sp } = $match;
      return Ast.ELambda(
        map((p: LamParam) => shParam(p, d), ps),
        shExpr(body, d),
        shiftSpan$(sp, d),
      );
    }
    case "ELetIn": {
      const { name: n, nameSpan: nsp, annot, value: v, body, span: sp } = $match;
      return Ast.ELetIn(
        n,
        shiftSpan$(nsp, d),
        _Option_map((t: TypeExpr) => shTy(t, d), annot),
        shExpr(v, d),
        shExpr(body, d),
        shiftSpan$(sp, d),
      );
    }
    case "ELetBind": {
      const { param: p, paramSpan: psp, monad, value: v, body, span: sp } = $match;
      return Ast.ELetBind(
        shParam(p, d),
        shiftSpan$(psp, d),
        monad,
        shExpr(v, d),
        shExpr(body, d),
        shiftSpan$(sp, d),
      );
    }
    case "EPipe": {
      const { left: l, right: r, fast, span: sp } = $match;
      return Ast.EPipe(shExpr(l, d), shExpr(r, d), fast, shiftSpan$(sp, d));
    }
    case "EDo": {
      const { exprs: es, span: sp } = $match;
      return Ast.EDo(
        map((x: Expr) => shExpr(x, d), es),
        shiftSpan$(sp, d),
      );
    }
    case "ETernary": {
      const { cond: c, thenE: t, elseE: f, span: sp } = $match;
      return Ast.ETernary(shExpr(c, d), shExpr(t, d), shExpr(f, d), shiftSpan$(sp, d));
    }
    case "EMatch": {
      const { scrutinee: s, arms, span: sp } = $match;
      return Ast.EMatch(
        shExpr(s, d),
        map(
          (a: MatchArm) => ({
            pattern: shPat(a.pattern, d),
            guard: _Option_map((g: Expr) => shExpr(g, d), a.guard),
            body: shExpr(a.body, d),
          }),
          arms,
        ),
        shiftSpan$(sp, d),
      );
    }
    case "ERecord": {
      const { fields: fs, spread, span: sp } = $match;
      return Ast.ERecord(
        map(
          (f: Field) => ({
            name: f.name,
            nameSpan: shiftSpan$(f.nameSpan, d),
            value: shExpr(f.value, d),
          }),
          fs,
        ),
        _Option_map((x: Expr) => shExpr(x, d), spread),
        shiftSpan$(sp, d),
      );
    }
    case "EField": {
      const { target: t, name: n, optional: opt, span: sp } = $match;
      return Ast.EField(shExpr(t, d), n, opt, shiftSpan$(sp, d));
    }
    case "ETuple": {
      const { elements: es, span: sp } = $match;
      return Ast.ETuple(
        map((x: Expr) => shExpr(x, d), es),
        shiftSpan$(sp, d),
      );
    }
    case "EArr": {
      const { elements: es, span: sp } = $match;
      return Ast.EArr(
        map((x: SeqElem) => shElem(x, d), es),
        shiftSpan$(sp, d),
      );
    }
    case "EList": {
      const { elements: es, span: sp } = $match;
      return Ast.EList(
        map((x: SeqElem) => shElem(x, d), es),
        shiftSpan$(sp, d),
      );
    }
    case "ESet": {
      const { elements: es, span: sp } = $match;
      return Ast.ESet(
        map((x: SeqElem) => shElem(x, d), es),
        shiftSpan$(sp, d),
      );
    }
    case "EMap": {
      const { entries: es, span: sp } = $match;
      return Ast.EMap(
        map((m: MapEntry) => ({ key: shExpr(m.key, d), value: shExpr(m.value, d) }), es),
        shiftSpan$(sp, d),
      );
    }
    case "ELoop": {
      const { params: ps, body, span: sp } = $match;
      return Ast.ELoop(
        map(
          (p: LoopParam) => ({
            name: p.name,
            nameSpan: shiftSpan$(p.nameSpan, d),
            init: shExpr(p.init, d),
          }),
          ps,
        ),
        shExpr(body, d),
        shiftSpan$(sp, d),
      );
    }
    case "ERecur": {
      const { args, span: sp } = $match;
      return Ast.ERecur(
        map((a: Expr) => shExpr(a, d), args),
        shiftSpan$(sp, d),
      );
    }
    case "EInterp": {
      const { parts, span: sp } = $match;
      return Ast.EInterp(
        map((p: InterpPart) => {
          const $match$ = p;
          switch ($match$._tag) {
            case "IPLit": {
              const { value: v } = $match$;
              return Ast.IPLit(v);
            }
            case "IPExpr": {
              const { expr: x } = $match$;
              return Ast.IPExpr(shExpr(x, d));
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }, parts),
        shiftSpan$(sp, d),
      );
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const shiftStmt$ = (s: Stmt, d: number): Stmt => {
  const $match = s;
  switch ($match._tag) {
    case "SLet": {
      const { name: n, nameSpan: nsp, annot, value: v, exported: ex, doc, span: sp } = $match;
      return Ast.SLet(
        n,
        shiftSpan$(nsp, d),
        _Option_map((t: TypeExpr) => shTy(t, d), annot),
        shExpr(v, d),
        ex,
        doc,
        shiftSpan$(sp, d),
      );
    }
    case "SType": {
      const {
        name: n,
        nameSpan: nsp,
        params: ps,
        ctors,
        alias,
        aliasType,
        exported: ex,
        doc,
        span: sp,
      } = $match;
      return Ast.SType(
        n,
        shiftSpan$(nsp, d),
        ps,
        map(
          (c: Ctor) => ({
            ...c,
            fields: map(
              (f: CtorField) => ({ name: f.name, fieldType: shTy(f.fieldType, d) }),
              c.fields,
            ),
            span: shiftSpan$(c.span, d),
          }),
          ctors,
        ),
        _Option_map((fs: AliasField[]) => shFields(fs, d), alias),
        _Option_map((t: TypeExpr) => shTy(t, d), aliasType),
        ex,
        doc,
        shiftSpan$(sp, d),
      );
    }
    case "SExtern": {
      const {
        name: n,
        nameSpan: nsp,
        params: ps,
        typeExpr: te,
        module: mod,
        imported: imp,
        hostWords: cur,
        exported: ex,
        doc,
        span: sp,
      } = $match;
      return Ast.SExtern(
        n,
        shiftSpan$(nsp, d),
        ps,
        shTy(te, d),
        mod,
        imp,
        cur,
        ex,
        doc,
        shiftSpan$(sp, d),
      );
    }
    case "SImport": {
      const { names, from, span: sp } = $match;
      return Ast.SImport(
        map((x: Name) => ({ name: x.name, span: shiftSpan$(x.span, d) }), names),
        from,
        shiftSpan$(sp, d),
      );
    }
    case "SImportNs": {
      const { alias: al, from, span: sp } = $match;
      return Ast.SImportNs(
        { name: al.name, span: shiftSpan$(al.span, d) },
        from,
        shiftSpan$(sp, d),
      );
    }
    case "SExpr": {
      const { value: v, span: sp } = $match;
      return Ast.SExpr(shExpr(v, d), shiftSpan$(sp, d));
    }
    case "SError": {
      const { span: sp } = $match;
      return Ast.SError(shiftSpan$(sp, d));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * A statement with every span in it moved by `d`.
 */
export const shiftStmt: _Curry<[s: Stmt, d: number], Stmt> = _curry(2, shiftStmt$);
