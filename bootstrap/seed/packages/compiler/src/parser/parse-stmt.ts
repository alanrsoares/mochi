import type { LocTok, Tok } from "../lexer/lexer";
import type { AliasField, Ctor, CtorField, Expr, Name, Stmt, TypeExpr } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { PErr } from "./cursor";

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Ok,
  Some,
  _Array_append,
  _Array_prepend,
  _Option_isSome,
  _Result_flatMap,
  _Result_map,
  _curry,
  _keyOf,
  _tuple,
  eq,
  length,
  lt,
  map,
  show,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { patSpan, typeSpan } from "../ast/spans";
import {
  tokAt,
  spanOf,
  spanning,
  toEnd,
  errAt,
  expectTok,
  expectId,
  expectLabel,
  expectStr,
  listUntil,
} from "./cursor";
import { parseExpr } from "./parse-expr";
import { parseTypeApp, parseTypeExpr } from "./parse-type";
import {
  TLet,
  TType,
  TExtern,
  TImport,
  TExport,
  TEq,
  TBar,
  TLparen,
  TRparen,
  TLbrace,
  TRbrace,
  TLbracket,
  TSpread,
  TStar,
  TAt,
  TColon,
  TQuestion,
  TLt,
  TGt,
  TSemi,
  TStr,
  TId,
} from "../lexer/lexer";
/**
 * `[a] -> r`: the one list parameter a `variadic` extern spreads (#166).
 */
const isSpreadSig: (te: TypeExpr) => boolean = (te: TypeExpr) =>
  ((_v) =>
    _v._tag === "TyArrow" && _v.from._tag === "TyList" && _v.to._tag === "TyArrow"
      ? false
      : _v._tag === "TyArrow" && _v.from._tag === "TyList"
        ? true
        : false)(te);
/**
 * Top-level arrow spine length (`a -> b -> c` → 2).
 */
const arrowArity: (te: TypeExpr) => number = (te: TypeExpr) => {
  const $match = te;
  switch ($match._tag) {
    case "TyArrow": {
      const { to } = $match;
      return 1 + arrowArity(to);
    }
    default: {
      return 0;
    }
  }
};
const parseCtorField$ = (toks: LocTok[], pos: number): Result<[CtorField, number], PErr> => {
  const isLabel: boolean = ((_v) =>
    _v._tag === "TId" ? tokAt(toks, pos + 1).tok._tag === "TColon" : false)(tokAt(toks, pos).tok);
  return isLabel
    ? _Result_flatMap(
        ([nm, p]) =>
          _Result_flatMap(
            ([t, p2]) =>
              Ok(_tuple({ name: Some(nm.name) as Option<string>, fieldType: t }, p2)) as Result<
                [CtorField, number],
                PErr
              >,
            parseTypeExpr(toks, p + 1),
          ),
        expectId(toks, pos),
      )
    : _Result_map(
        ([t, p]: [TypeExpr, number]) => _tuple({ name: None as Option<string>, fieldType: t }, p),
        parseTypeExpr(toks, pos),
      );
};
const parseCtorField: _Curry<
  [toks: LocTok[], pos: number],
  Result<[CtorField, number], PErr>
> = _curry(2, parseCtorField$);
const parseAttr = (name: string, toks: LocTok[], pos: number): Result<[string, number], PErr> =>
  _Result_flatMap(
    (p) =>
      _Result_flatMap(
        ([id, p1]) =>
          id.name !== name
            ? (errAt(`expected \`@${name}\`, found \`@${id.name}\``, tokAt(toks, p)) as Result<
                [string, number],
                PErr
              >)
            : _Result_flatMap(
                (p2) =>
                  _Result_flatMap(
                    ([lit, p3]) =>
                      _Result_flatMap(
                        (p4) => Ok(_tuple(lit, p4)) as Result<[string, number], PErr>,
                        expectTok(TRparen as Tok, toks, p3),
                      ),
                    expectStr(toks, p2),
                  ),
                expectTok(TLparen as Tok, toks, p1),
              ),
        expectId(toks, p),
      ),
    expectTok(TAt as Tok, toks, pos),
  );
const parseCtor = (toks: LocTok[], pos: number): Result<[Ctor, number], PErr> => {
  const tagged: boolean = tokAt(toks, pos).tok._tag === "TAt";
  return _Result_flatMap(
    ([lit, p0]) =>
      _Result_flatMap(
        ([nm, p]) =>
          ((tagLit: string) =>
            tokAt(toks, p).tok._tag === "TLparen"
              ? _Result_flatMap(
                  ([fields, p2]) =>
                    _Result_flatMap(
                      (p3) =>
                        Ok(
                          _tuple(
                            {
                              name: nm.name,
                              fields: fields,
                              tagKey: "_tag",
                              tagLit: tagLit,
                              span: toEnd(nm.span, toks, p3),
                            },
                            p3,
                          ),
                        ) as Result<[Ctor, number], PErr>,
                      expectTok(TRparen as Tok, toks, p2),
                    ),
                  listUntil(TRparen as Tok, parseCtorField, toks, p + 1),
                )
              : (Ok(
                  _tuple(
                    {
                      name: nm.name,
                      fields: [] as CtorField[],
                      tagKey: "_tag",
                      tagLit: tagLit,
                      span: nm.span,
                    },
                    p,
                  ),
                ) as Result<[Ctor, number], PErr>))(tagged ? lit : nm.name),
        expectId(toks, p0),
      ),
    tagged ? parseAttr("as", toks, pos) : (Ok(_tuple("", pos)) as Result<[string, number], PErr>),
  );
};
const ctorsLoop = (toks: LocTok[], pos: number, acc: Ctor[]): Result<[Ctor[], number], PErr> =>
  _Result_flatMap(
    ([c, p]) =>
      ((cs: Ctor[]) =>
        tokAt(toks, p).tok._tag === "TBar"
          ? ctorsLoop(toks, p + 1, cs)
          : (Ok(_tuple(cs, p)) as Result<[Ctor[], number], PErr>))(_Array_append(c, acc)),
    parseCtor(toks, pos),
  );
const parseAliasField$ = (toks: LocTok[], pos: number): Result<[AliasField, number], PErr> =>
  tokAt(toks, pos).tok._tag === "TSpread"
    ? _Result_flatMap(
        ([t, p]) =>
          Ok(
            _tuple(
              { name: "", nameSpan: typeSpan(t), fieldType: t, optional: false, spread: true },
              p,
            ),
          ) as Result<[AliasField, number], PErr>,
        parseTypeApp(toks, pos + 1),
      )
    : _Result_flatMap(
        ([nm, p]) =>
          ((optional: boolean) =>
            ((p1: number) =>
              _Result_flatMap(
                (p2) =>
                  _Result_flatMap(
                    ([t, p3]) =>
                      Ok(
                        _tuple(
                          {
                            name: nm.name,
                            nameSpan: nm.span,
                            fieldType: t,
                            optional: optional,
                            spread: false,
                          },
                          p3,
                        ),
                      ) as Result<[AliasField, number], PErr>,
                    parseTypeExpr(toks, p2),
                  ),
                expectTok(TColon as Tok, toks, p1),
              ))(optional ? p + 1 : p))(tokAt(toks, p).tok._tag === "TQuestion"),
        expectLabel(toks, pos),
      );
const parseAliasField: _Curry<
  [toks: LocTok[], pos: number],
  Result<[AliasField, number], PErr>
> = _curry(2, parseAliasField$);
const parseAliasBody = (toks: LocTok[], pos: number): Result<[AliasField[], number], PErr> =>
  _Result_flatMap(
    (p) =>
      _Result_flatMap(
        ([fields, p2]) =>
          _Result_flatMap(
            (p3) => Ok(_tuple(fields, p3)) as Result<[AliasField[], number], PErr>,
            expectTok(TRbrace as Tok, toks, p2),
          ),
        listUntil(TRbrace as Tok, parseAliasField, toks, p),
      ),
    expectTok(TLbrace as Tok, toks, pos),
  );
const typeParamsLoop: <B>(
  toks: LocTok[],
  pos: number,
  acc: string[],
) => Result<[string[], number], B> = _curry(3, <B>(toks: LocTok[], pos: number, acc: string[]) => {
  while (true) {
    {
      const $loopMatch = tokAt(toks, pos).tok;
      if ($loopMatch._tag === "TId") {
        const { value: name } = $loopMatch;
        const $recur0 = toks;
        const $recur1 = pos + 1;
        const $recur2 = _Array_append(name, acc);
        toks = $recur0;
        pos = $recur1;
        acc = $recur2;
        continue;
      }
      return Ok(_tuple(acc, pos)) as Result<[string[], number], B>;
    }
  }
});
const parseTypeParams = (toks: LocTok[], pos: number): Result<[string[], number], PErr> =>
  tokAt(toks, pos).tok._tag === "TLt"
    ? _Result_flatMap(
        ([names, p]) =>
          _Result_map(
            (p2: number) =>
              _tuple(
                map((n: Name) => n.name, names),
                p2,
              ),
            expectTok(TGt as Tok, toks, p),
          ),
        listUntil(TGt as Tok, expectId, toks, pos + 1),
      )
    : (typeParamsLoop(toks, pos, [] as string[]) as Result<[string[], number], PErr>);
const startsTypeSynonym: (t: Tok) => boolean = (t: Tok) => {
  const $match = t;
  switch ($match._tag) {
    case "TStr": {
      return true;
    }
    case "TLparen": {
      return true;
    }
    case "TLbracket": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const parseType = (toks: LocTok[], pos: number): Result<[Stmt, number], PErr> => {
  const start: SpanAt = spanOf(tokAt(toks, pos));
  return _Result_flatMap(
    (p) =>
      _Result_flatMap(
        ([nm, p1]) =>
          _Result_flatMap(
            ([params, p2]) =>
              _Result_flatMap(
                (p3) =>
                  tokAt(toks, p3).tok._tag === "TLbrace"
                    ? _Result_map(
                        ([alias, p4]: [AliasField[], number]) =>
                          _tuple(
                            Ast.SType(
                              nm.name,
                              nm.span,
                              params,
                              [] as Ctor[],
                              Some(alias) as Option<AliasField[]>,
                              None as Option<TypeExpr>,
                              false,
                              None as Option<string>,
                              toEnd(start, toks, p4),
                            ),
                            p4,
                          ),
                        parseAliasBody(toks, p3),
                      )
                    : startsTypeSynonym(tokAt(toks, p3).tok)
                      ? _Result_flatMap(
                          ([te, p4]) =>
                            Ok(
                              _tuple(
                                Ast.SType(
                                  nm.name,
                                  nm.span,
                                  params,
                                  [] as Ctor[],
                                  None as Option<AliasField[]>,
                                  Some(te) as Option<TypeExpr>,
                                  false,
                                  None as Option<string>,
                                  toEnd(start, toks, p4),
                                ),
                                p4,
                              ),
                            ) as Result<[Stmt, number], PErr>,
                          parseTypeExpr(toks, p3),
                        )
                      : ((afterBar: number) =>
                          _Result_map(
                            ([ctors, p4]: [Ctor[], number]) =>
                              _tuple(
                                Ast.SType(
                                  nm.name,
                                  nm.span,
                                  params,
                                  ctors,
                                  None as Option<AliasField[]>,
                                  None as Option<TypeExpr>,
                                  false,
                                  None as Option<string>,
                                  toEnd(start, toks, p4),
                                ),
                                p4,
                              ),
                            ctorsLoop(toks, afterBar, [] as Ctor[]),
                          ))(tokAt(toks, p3).tok._tag === "TBar" ? p3 + 1 : p3),
                expectTok(TEq as Tok, toks, p2),
              ),
            parseTypeParams(toks, p1),
          ),
        expectId(toks, p),
      ),
    expectTok(TType as Tok, toks, pos),
  );
};
const parseExtern = (toks: LocTok[], pos: number): Result<[Stmt, number], PErr> => {
  const start: SpanAt = spanOf(tokAt(toks, pos));
  return _Result_flatMap(
    (p) =>
      tokAt(toks, p).tok._tag === "TType"
        ? _Result_flatMap(
            (p1) =>
              _Result_flatMap(
                ([nm, p2]) =>
                  Ok(
                    _tuple(
                      Ast.SType(
                        nm.name,
                        nm.span,
                        [] as string[],
                        [] as Ctor[],
                        None as Option<AliasField[]>,
                        None as Option<TypeExpr>,
                        false,
                        None as Option<string>,
                        toEnd(start, toks, p2),
                      ),
                      p2,
                    ),
                  ) as Result<[Stmt, number], PErr>,
                expectId(toks, p1),
              ),
            expectTok(TType as Tok, toks, p),
          )
        : _Result_flatMap(
            ([nm, p1]) =>
              _Result_flatMap(
                ([params, p2]) =>
                  _Result_flatMap(
                    (p3) =>
                      _Result_flatMap(
                        ([t, p4]) =>
                          _Result_flatMap(
                            (p5) =>
                              ((isCurried: boolean) =>
                                ((pConv: number) =>
                                  ((nextTok: Tok) =>
                                    eq(nextTok, TId("global")) ||
                                    eq(nextTok, TId("send")) ||
                                    eq(nextTok, TId("get")) ||
                                    eq(nextTok, TId("set")) ||
                                    eq(nextTok, TId("new")) ||
                                    eq(nextTok, TId("variadic")) ||
                                    eq(nextTok, TId("get_index")) ||
                                    eq(nextTok, TId("set_index"))
                                      ? isCurried
                                        ? (errAt(
                                            "'curried' applies to a module extern, not a JS convention — give the host's module and export instead",
                                            tokAt(toks, pConv),
                                          ) as Result<[Stmt, number], PErr>)
                                        : eq(nextTok, TId("get_index")) && arrowArity(t) !== 2
                                          ? (errAt(
                                              "'get_index' needs a signature of two parameters, like Obj -> string -> number",
                                              tokAt(toks, pConv),
                                            ) as Result<[Stmt, number], PErr>)
                                          : eq(nextTok, TId("set_index")) && arrowArity(t) !== 3
                                            ? (errAt(
                                                "'set_index' needs a signature of three parameters, like Obj -> string -> number -> number",
                                                tokAt(toks, pConv),
                                              ) as Result<[Stmt, number], PErr>)
                                            : eq(nextTok, TId("variadic")) && !isSpreadSig(t)
                                              ? (errAt(
                                                  "'variadic' needs a signature of one list parameter, like [number] -> number",
                                                  tokAt(toks, pConv),
                                                ) as Result<[Stmt, number], PErr>)
                                              : _Result_flatMap(
                                                  ([convention, p6]) =>
                                                    ((isIndex: boolean) =>
                                                      _Result_flatMap(
                                                        ([first, p7]) =>
                                                          ((hasSecond: boolean) =>
                                                            _Result_flatMap(
                                                              ([second, p8]) =>
                                                                Ok(
                                                                  _tuple(
                                                                    Ast.SExtern(
                                                                      nm.name,
                                                                      nm.span,
                                                                      params,
                                                                      t,
                                                                      `mochi:${convention.name}:${first}`,
                                                                      second,
                                                                      false,
                                                                      false,
                                                                      None as Option<string>,
                                                                      toEnd(start, toks, p8),
                                                                    ),
                                                                    p8,
                                                                  ),
                                                                ) as Result<[Stmt, number], PErr>,
                                                              hasSecond
                                                                ? expectStr(toks, p7)
                                                                : (Ok(_tuple("", p7)) as Result<
                                                                    [string, number],
                                                                    PErr
                                                                  >),
                                                            ))(
                                                            ((_v) =>
                                                              _v._tag === "TStr"
                                                                ? convention.name === "global" ||
                                                                  convention.name === "new" ||
                                                                  convention.name === "variadic"
                                                                : false)(tokAt(toks, p7).tok),
                                                          ),
                                                        isIndex
                                                          ? (Ok(_tuple("", p6)) as Result<
                                                              [string, number],
                                                              PErr
                                                            >)
                                                          : expectStr(toks, p6),
                                                      ))(
                                                      convention.name === "get_index" ||
                                                        convention.name === "set_index",
                                                    ),
                                                  expectId(toks, pConv),
                                                )
                                      : _Result_flatMap(
                                          ([moduleName, p6]) =>
                                            _Result_flatMap(
                                              ([importedName, p7]) =>
                                                Ok(
                                                  _tuple(
                                                    Ast.SExtern(
                                                      nm.name,
                                                      nm.span,
                                                      params,
                                                      t,
                                                      moduleName,
                                                      importedName,
                                                      isCurried,
                                                      false,
                                                      None as Option<string>,
                                                      toEnd(start, toks, p7),
                                                    ),
                                                    p7,
                                                  ),
                                                ) as Result<[Stmt, number], PErr>,
                                              expectStr(toks, p6),
                                            ),
                                          expectStr(toks, pConv),
                                        ))(tokAt(toks, pConv).tok))(isCurried ? p5 + 1 : p5))(
                                eq(tokAt(toks, p5).tok, TId("curried")),
                              ),
                            expectTok(TEq as Tok, toks, p4),
                          ),
                        parseTypeExpr(toks, p3),
                      ),
                    expectTok(TColon as Tok, toks, p2),
                  ),
                tokAt(toks, p1).tok._tag === "TLt"
                  ? _Result_flatMap(
                      ([names, pParams]) =>
                        _Result_flatMap(
                          (pAfter) =>
                            Ok(
                              _tuple(
                                map((n: Name) => n.name, names),
                                pAfter,
                              ),
                            ) as Result<[string[], number], PErr>,
                          expectTok(TGt as Tok, toks, pParams),
                        ),
                      listUntil(TGt as Tok, expectId, toks, p1 + 1),
                    )
                  : (Ok(_tuple([] as string[], p1)) as Result<[string[], number], PErr>),
              ),
            expectId(toks, p),
          ),
    expectTok(TExtern as Tok, toks, pos),
  );
};
const parseImportNs: <B>(
  toks: LocTok[],
  start: { start: number } & B,
  pos: number,
) => Result<[Stmt, number], PErr> = _curry(
  3,
  <B>(toks: LocTok[], start: { start: number } & B, pos: number) =>
    _Result_flatMap(
      ([asKw, p1]) =>
        asKw.name === "as"
          ? _Result_flatMap(
              ([alias, p2]) =>
                _Result_flatMap(
                  ([kw, p3]) =>
                    kw.name === "from"
                      ? _Result_map(
                          ([path, p4]: [string, number]) =>
                            _tuple(Ast.SImportNs(alias, path, toEnd(start, toks, p4)), p4),
                          expectStr(toks, p3),
                        )
                      : (errAt(
                          `expected 'from' in import, got '${kw.name}'`,
                          tokAt(toks, p3),
                        ) as Result<[Stmt, number], PErr>),
                  expectId(toks, p2),
                ),
              expectId(toks, p1),
            )
          : (errAt(
              `expected 'as' in namespace import, got '${asKw.name}'`,
              tokAt(toks, p1),
            ) as Result<[Stmt, number], PErr>),
      expectId(toks, pos),
    ),
);
const parseImport = (toks: LocTok[], pos: number): Result<[Stmt, number], PErr> => {
  const start: SpanAt = spanOf(tokAt(toks, pos));
  return _Result_flatMap(
    (p) =>
      tokAt(toks, p).tok._tag === "TStar"
        ? _Result_flatMap((p1) => parseImportNs(toks, start, p1), expectTok(TStar as Tok, toks, p))
        : _Result_flatMap(
            (p1) =>
              _Result_flatMap(
                ([names, p2]) =>
                  _Result_flatMap(
                    (p3) =>
                      _Result_flatMap(
                        ([kw, p4]) =>
                          kw.name === "from"
                            ? _Result_map(
                                ([path, p5]: [string, number]) =>
                                  _tuple(Ast.SImport(names, path, toEnd(start, toks, p5)), p5),
                                expectStr(toks, p4),
                              )
                            : (errAt(
                                `expected 'from' in import, got '${kw.name}'`,
                                tokAt(toks, p4),
                              ) as Result<[Stmt, number], PErr>),
                        expectId(toks, p3),
                      ),
                    expectTok(TRbrace as Tok, toks, p2),
                  ),
                listUntil(TRbrace as Tok, expectId, toks, p1),
              ),
            expectTok(TLbrace as Tok, toks, p),
          ),
    expectTok(TImport as Tok, toks, pos),
  );
};
const parseRecordDestructure: <B>(
  toks: LocTok[],
  start: { start: number } & B,
  pos: number,
  tmp: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
) => Result<[Stmt[], number, number], PErr> = _curry(
  5,
  <B>(
    toks: LocTok[],
    start: { start: number } & B,
    pos: number,
    tmp: number,
    hooks: ((
      a: LocTok[],
      b: number,
      c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
    ) => Result<Option<[Expr, number]>, PErr>)[],
  ) => {
    const openSp: SpanAt = spanOf(tokAt(toks, pos));
    return _Result_flatMap(
      (p) =>
        _Result_flatMap(
          ([fields, p1]) =>
            ((closeSp: SpanAt) =>
              _Result_flatMap(
                (p2) =>
                  _Result_flatMap(
                    (p3) =>
                      _Result_flatMap(
                        ([value, p4]) =>
                          ((whole: SpanAt) =>
                            ((patSpan: SpanAt) =>
                              ((tmpName: string) =>
                                ((header: Stmt) =>
                                  ((access: (a: Name) => Stmt) =>
                                    Ok(
                                      _tuple(
                                        _Array_prepend(header, map(access, fields)),
                                        p4,
                                        tmp + 1,
                                      ),
                                    ) as Result<[Stmt[], number, number], PErr>)((f) =>
                                    Ast.SLet(
                                      f.name,
                                      f.span,
                                      None as Option<TypeExpr>,
                                      Ast.EField(Ast.ERef(tmpName, f.span), f.name, false, f.span),
                                      false,
                                      None as Option<string>,
                                      f.span,
                                    ),
                                  ))(
                                  Ast.SLet(
                                    tmpName,
                                    patSpan,
                                    None as Option<TypeExpr>,
                                    value,
                                    false,
                                    None as Option<string>,
                                    whole,
                                  ),
                                ))(`$d${show(tmp)}`))(spanning(openSp, closeSp)))(
                            toEnd(start, toks, p4),
                          ),
                        parseExpr(toks, p3, hooks),
                      ),
                    expectTok(TEq as Tok, toks, p2),
                  ),
                expectTok(TRbrace as Tok, toks, p1),
              ))(spanOf(tokAt(toks, p1))),
          listUntil(TRbrace as Tok, expectId, toks, p),
        ),
      expectTok(TLbrace as Tok, toks, pos),
    );
  },
);
const parseLet = (
  toks: LocTok[],
  pos: number,
  tmp: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Stmt[], number, number], PErr> => {
  const start: SpanAt = spanOf(tokAt(toks, pos));
  return _Result_flatMap(
    (p) =>
      tokAt(toks, p).tok._tag === "TLbrace"
        ? parseRecordDestructure(toks, start, p, tmp, hooks)
        : _Result_flatMap(
            ([nm, p1]) =>
              _Result_flatMap(
                ([annot, pA]) =>
                  _Result_flatMap(
                    (p2) =>
                      _Result_flatMap(
                        ([value, p3]) =>
                          Ok(
                            _tuple(
                              [
                                Ast.SLet(
                                  nm.name,
                                  nm.span,
                                  annot,
                                  value,
                                  false,
                                  None as Option<string>,
                                  toEnd(start, toks, p3),
                                ),
                              ],
                              p3,
                              tmp,
                            ),
                          ) as Result<[Stmt[], number, number], PErr>,
                        parseExpr(toks, p2, hooks),
                      ),
                    expectTok(TEq as Tok, toks, pA),
                  ),
                tokAt(toks, p1).tok._tag === "TColon"
                  ? _Result_map(
                      ([ty, p]: [TypeExpr, number]) => _tuple(Some(ty) as Option<TypeExpr>, p),
                      parseTypeExpr(toks, p1 + 1),
                    )
                  : (Ok(_tuple(None as Option<TypeExpr>, p1)) as Result<
                      [Option<TypeExpr>, number],
                      PErr
                    >),
              ),
            expectId(toks, p),
          ),
    expectTok(TLet as Tok, toks, pos),
  );
};
const setLetMeta$ = (exported: boolean, doc: Option<string>, s: Stmt): Stmt => {
  const $match = s;
  switch ($match._tag) {
    case "SLet": {
      const { name, nameSpan, annot, value, span } = $match;
      return Ast.SLet(name, nameSpan, annot, value, exported, doc, span);
    }
    default: {
      const other = $match;
      return other;
    }
  }
};
const setLetMeta: _Curry<[exported: boolean, doc: Option<string>, s: Stmt], Stmt> = _curry(
  3,
  setLetMeta$,
);
const setTypeMeta = (exported: boolean, doc: Option<string>, s: Stmt): Stmt => {
  const $match = s;
  switch ($match._tag) {
    case "SType": {
      const { name, nameSpan, params, ctors, alias, aliasType, span } = $match;
      return Ast.SType(name, nameSpan, params, ctors, alias, aliasType, exported, doc, span);
    }
    default: {
      const other = $match;
      return other;
    }
  }
};
const setExternMeta = (exported: boolean, doc: Option<string>, s: Stmt): Stmt => {
  const $match = s;
  switch ($match._tag) {
    case "SExtern": {
      const { name, nameSpan, params, typeExpr: t, module: m, imported: i, curried, span } = $match;
      return Ast.SExtern(name, nameSpan, params, t, m, i, curried, exported, doc, span);
    }
    case "SType": {
      const { name, nameSpan, params, ctors, alias, aliasType, span } = $match;
      return Ast.SType(name, nameSpan, params, ctors, alias, aliasType, exported, doc, span);
    }
    default: {
      const other = $match;
      return other;
    }
  }
};
const parseExprStmt: <B>(
  toks: LocTok[],
  pos: number,
  tmp: B,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
) => Result<[Stmt[], number, B], PErr> = _curry(
  4,
  <B>(
    toks: LocTok[],
    pos: number,
    tmp: B,
    hooks: ((
      a: LocTok[],
      b: number,
      c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
    ) => Result<Option<[Expr, number]>, PErr>)[],
  ) => {
    const start = tokAt(toks, pos);
    return _Result_flatMap(
      ([value, p]) =>
        ((p2: number) =>
          Ok(_tuple([Ast.SExpr(value, toEnd(spanOf(start), toks, p))], p2, tmp)) as Result<
            [Stmt[], number, B],
            PErr
          >)(tokAt(toks, p).tok._tag === "TSemi" ? p + 1 : p),
      parseExpr(toks, pos, hooks),
    );
  },
);
/**
 * Applies `@tag("key")` to the variant type it precedes (ADR 0156), growing the
 * statement to cover the attribute. Anything else after `@tag` is an error.
 */
const applyTag: <B>(
  key: string,
  doc: Option<string>,
  lt: { end: number; start: number } & B,
  stmts: Stmt[],
) => Result<Stmt[], PErr> = _curry(
  4,
  <B>(key: string, doc: Option<string>, lt: { end: number; start: number } & B, stmts: Stmt[]) =>
    ((_v) =>
      _v.length >= 1 && _v[0]._tag === "SType"
        ? (([
            { name, nameSpan, params, ctors, alias, aliasType, exported, doc: d, span },
            ...rest
          ]) =>
            length(ctors) === 0
              ? (errAt("`@tag` applies to a variant type", lt) as Result<Stmt[], PErr>)
              : (Ok(
                  _Array_prepend(
                    Ast.SType(
                      name,
                      nameSpan,
                      params,
                      map(
                        (c: Ctor) => ({
                          name: c.name,
                          fields: c.fields,
                          tagKey: key,
                          tagLit: c.tagLit,
                          span: c.span,
                        }),
                        ctors,
                      ),
                      alias,
                      aliasType,
                      exported,
                      _Option_isSome(doc) ? doc : d,
                      spanning(spanOf(lt), span),
                    ),
                    rest,
                  ),
                ) as Result<Stmt[], PErr>))(
            _v as [Extract<Stmt[][number], { _tag: "SType" }>, ...Stmt[]],
          )
        : (errAt("`@tag` must precede a variant type", lt) as Result<Stmt[], PErr>))(stmts),
);
const parseStmt$ = (
  toks: LocTok[],
  pos: number,
  tmp: number,
  hooks: ((
    a: LocTok[],
    b: number,
    c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ) => Result<Option<[Expr, number]>, PErr>)[],
): Result<[Stmt[], number, number], PErr> => {
  const lt: LocTok = tokAt(toks, pos);
  const doc: Option<string> = lt.doc;
  const $match = lt.tok;
  switch ($match._tag) {
    case "TImport": {
      return _Result_map(([s, p]: [Stmt, number]) => _tuple([s], p, tmp), parseImport(toks, pos));
    }
    case "TAt": {
      return ((_v) =>
        _v._tag === "TId" && _v.value === "tag"
          ? _Result_flatMap(
              ([key, p]) =>
                _Result_flatMap(
                  ([stmts, p2, tmp2]) =>
                    _Result_map(
                      (out: Stmt[]) => _tuple(out, p2, tmp2),
                      applyTag(key, doc, lt, stmts),
                    ),
                  parseStmt$(toks, p, tmp, hooks),
                ),
              parseAttr("tag", toks, pos),
            )
          : parseExprStmt(toks, pos, tmp, hooks))(tokAt(toks, pos + 1).tok);
    }
    case "TExport": {
      const exportSp: SpanAt = spanOf(lt);
      const $match$ = tokAt(toks, pos + 1).tok;
      switch ($match$._tag) {
        case "TType": {
          return _Result_map(
            ([s, p]: [Stmt, number]) =>
              _tuple([widenToExport(exportSp, setTypeMeta(true, doc, s))], p, tmp),
            parseType(toks, pos + 1),
          );
        }
        case "TExtern": {
          return _Result_map(
            ([s, p]: [Stmt, number]) =>
              _tuple([widenToExport(exportSp, setExternMeta(true, doc, s))], p, tmp),
            parseExtern(toks, pos + 1),
          );
        }
        case "TLet": {
          return _Result_map(
            ([stmts, p, tmp2]: [Stmt[], number, number]) =>
              _tuple(widenHeadToExport(exportSp, map(setLetMeta(true, doc), stmts)), p, tmp2),
            parseLet(toks, pos + 1, tmp, hooks),
          );
        }
        default: {
          return errAt(
            "`export` must precede let, type, or extern",
            tokAt(toks, pos + 1),
          ) as Result<[Stmt[], number, number], PErr>;
        }
      }
    }
    case "TType": {
      return _Result_map(
        ([s, p]: [Stmt, number]) => _tuple([setTypeMeta(false, doc, s)], p, tmp),
        parseType(toks, pos),
      );
    }
    case "TExtern": {
      return _Result_map(
        ([s, p]: [Stmt, number]) => _tuple([setExternMeta(false, doc, s)], p, tmp),
        parseExtern(toks, pos),
      );
    }
    case "TLet": {
      return _Result_map(
        ([stmts, p, tmp2]: [Stmt[], number, number]) =>
          _tuple(map(setLetMeta(false, doc), stmts), p, tmp2),
        parseLet(toks, pos, tmp, hooks),
      );
    }
    default: {
      return parseExprStmt(toks, pos, tmp, hooks);
    }
  }
};
export const parseStmt: _Curry<
  [
    toks: LocTok[],
    pos: number,
    tmp: number,
    hooks: ((
      a: LocTok[],
      b: number,
      c: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
    ) => Result<Option<[Expr, number]>, PErr>)[],
  ],
  Result<[Stmt[], number, number], PErr>
> = _curry(4, parseStmt$);
/**
 * `export` precedes the statement it modifies, so the keyword is outside the
 * span the inner parser built. Grow the statement to cover it. Only the FIRST
 * statement of a group: `export let { x, y } = e` desugars to a header plus one
 * field-access `let` per name, and those keep their own field spans.
 */
const widenToExport: <A>(start: { start: number } & A, s: Stmt) => Stmt = _curry(
  2,
  <A>(start: { start: number } & A, s: Stmt) => {
    const $match = s;
    switch ($match._tag) {
      case "SLet": {
        const { name, nameSpan, annot, value, exported, doc, span } = $match;
        return Ast.SLet(name, nameSpan, annot, value, exported, doc, spanning(start, span));
      }
      case "SType": {
        const { name, nameSpan, params, ctors, alias, aliasType, exported, doc, span } = $match;
        return Ast.SType(
          name,
          nameSpan,
          params,
          ctors,
          alias,
          aliasType,
          exported,
          doc,
          spanning(start, span),
        );
      }
      case "SExtern": {
        const { name, nameSpan, params, typeExpr, module, imported, curried, exported, doc, span } =
          $match;
        return Ast.SExtern(
          name,
          nameSpan,
          params,
          typeExpr,
          module,
          imported,
          curried,
          exported,
          doc,
          spanning(start, span),
        );
      }
      default: {
        const other = $match;
        return other;
      }
    }
  },
);
const widenHeadToExport: <A>(start: { start: number } & A, stmts: Stmt[]) => Stmt[] = _curry(
  2,
  <A>(start: { start: number } & A, stmts: Stmt[]) =>
    ((_v) =>
      _v.length >= 1
        ? (([head, ...rest]) => _Array_prepend(widenToExport(start, head), rest))(_v)
        : stmts)(stmts),
);
