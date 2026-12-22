import type { LocTok, Tok } from "../lexer/lexer";
import type { TypeExpr } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { PErr } from "./cursor";

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Ok,
  Some,
  _Array_append,
  _Option_match,
  _Result_flatMap,
  _Result_map,
  _curry,
  _tuple,
  lt,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { typeSpan } from "../ast/spans";
import {
  tokAt,
  spanOf,
  spanning,
  toEnd,
  errAt,
  expectTok,
  expectId,
  isUpper,
  sepBy,
  listUntil,
} from "./cursor";
import {
  TTarrow,
  TBar,
  TLparen,
  TRparen,
  TLbracket,
  TRbracket,
  TDot,
  TLt,
  TGt,
  TComma,
  TStr,
  TId,
} from "../lexer/lexer";
const parseTypeAtom = (toks: LocTok[], pos: number): Result<[TypeExpr, number], PErr> => {
  const lt = tokAt(toks, pos);
  const sp: SpanAt = spanOf(lt);
  const $match = lt.tok;
  switch ($match._tag) {
    case "TLparen": {
      return tokAt(toks, pos + 1).tok._tag === "TRparen"
        ? (Ok(_tuple(Ast.TyName("unit", toEnd(sp, toks, pos + 2)), pos + 2)) as Result<
            [TypeExpr, number],
            PErr
          >)
        : _Result_flatMap(
            ([inner, p]) =>
              tokAt(toks, p).tok._tag === "TComma"
                ? _Result_flatMap(
                    ([elems, p2]) =>
                      _Result_flatMap(
                        (p3) =>
                          Ok(_tuple(Ast.TyTuple(elems, toEnd(sp, toks, p3)), p3)) as Result<
                            [TypeExpr, number],
                            PErr
                          >,
                        expectTok(TRparen as Tok, toks, p2),
                      ),
                    sepBy(parseTypeExpr, toks, p + 1, [inner]),
                  )
                : _Result_map(
                    (p2: number) => _tuple(inner, p2),
                    expectTok(TRparen as Tok, toks, p),
                  ),
            parseTypeExpr$(toks, pos + 1),
          );
    }
    case "TLbracket": {
      return _Result_flatMap(
        ([elem, p]) =>
          _Result_flatMap(
            (p2) =>
              Ok(_tuple(Ast.TyList(elem, toEnd(sp, toks, p2)), p2)) as Result<
                [TypeExpr, number],
                PErr
              >,
            expectTok(TRbracket as Tok, toks, p),
          ),
        parseTypeExpr$(toks, pos + 1),
      );
    }
    case "TStr": {
      const { value } = $match;
      return Ok(_tuple(Ast.TyLit(value, sp), pos + 1)) as Result<[TypeExpr, number], PErr>;
    }
    default: {
      return _Result_flatMap(
        ([nm, p]) =>
          isUpper(nm.name) && tokAt(toks, p).tok._tag === "TDot"
            ? _Result_flatMap(
                ([q, p2]) =>
                  isUpper(q.name)
                    ? (Ok(
                        _tuple(
                          Ast.TyQual(
                            nm.name,
                            q.name,
                            q.span,
                            [] as TypeExpr[],
                            spanning(nm.span, q.span),
                          ),
                          p2,
                        ),
                      ) as Result<[TypeExpr, number], PErr>)
                    : (errAt(
                        `a type variable cannot be qualified; expected a constructor after '${nm.name}.', got '${q.name}'`,
                        tokAt(toks, p2),
                      ) as Result<[TypeExpr, number], PErr>),
                expectId(toks, p + 1),
              )
            : (Ok(_tuple(Ast.TyName(nm.name, nm.span), p)) as Result<[TypeExpr, number], PErr>),
        expectId(toks, pos),
      );
    }
  }
};
const startsTypeAtom: (t: Tok) => boolean = (t: Tok) => {
  const $match = t;
  switch ($match._tag) {
    case "TId": {
      return true;
    }
    case "TLparen": {
      return true;
    }
    case "TLbracket": {
      return true;
    }
    case "TStr": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const legacyTypeArgsLoop = (
  toks: LocTok[],
  pos: number,
  acc: TypeExpr[],
  lastSp: Option<SpanAt>,
): Result<[TypeExpr[], Option<SpanAt>, number], PErr> =>
  startsTypeAtom(tokAt(toks, pos).tok)
    ? _Result_flatMap(
        ([a, p]) =>
          legacyTypeArgsLoop(toks, p, _Array_append(a, acc), Some(typeSpan(a)) as Option<SpanAt>),
        parseTypeAtom(toks, pos),
      )
    : (Ok(_tuple(acc, lastSp, pos)) as Result<[TypeExpr[], Option<SpanAt>, number], PErr>);
const parseTypeApp$ = (toks: LocTok[], pos: number): Result<[TypeExpr, number], PErr> =>
  _Result_flatMap(
    ([head, p]) =>
      ((_v) =>
        _v._tag === "TyName" && (({ name, span: sp }) => isUpper(name))(_v)
          ? (({ name, span: sp }) =>
              tokAt(toks, p).tok._tag === "TLt"
                ? _Result_flatMap(
                    ([args, p1]) =>
                      _Result_flatMap(
                        (p2) =>
                          Ok(_tuple(Ast.TyApp(name, args, toEnd(sp, toks, p2)), p2)) as Result<
                            [TypeExpr, number],
                            PErr
                          >,
                        expectTok(TGt as Tok, toks, p1),
                      ),
                    listUntil(TGt as Tok, parseTypeExpr, toks, p + 1),
                  )
                : _Result_flatMap(
                    ([args, lastSp, p2]) =>
                      Ok(
                        _Option_match(
                          lastSp,
                          () => _tuple(head, p2),
                          (ls) => _tuple(Ast.TyApp(name, args, spanning(sp, ls)), p2),
                        ),
                      ) as Result<[TypeExpr, number], PErr>,
                    legacyTypeArgsLoop(toks, p, [] as TypeExpr[], None as Option<SpanAt>),
                  ))(_v)
          : _v._tag === "TyQual"
            ? (({ alias, name: nm, nameSpan, span: sp }) =>
                tokAt(toks, p).tok._tag === "TLt"
                  ? _Result_flatMap(
                      ([args, p1]) =>
                        _Result_flatMap(
                          (p2) =>
                            Ok(
                              _tuple(
                                Ast.TyQual(alias, nm, nameSpan, args, toEnd(sp, toks, p2)),
                                p2,
                              ),
                            ) as Result<[TypeExpr, number], PErr>,
                          expectTok(TGt as Tok, toks, p1),
                        ),
                      listUntil(TGt as Tok, parseTypeExpr, toks, p + 1),
                    )
                  : _Result_flatMap(
                      ([args, lastSp, p2]) =>
                        Ok(
                          _Option_match(
                            lastSp,
                            () => _tuple(head, p2),
                            (ls) =>
                              _tuple(Ast.TyQual(alias, nm, nameSpan, args, spanning(sp, ls)), p2),
                          ),
                        ) as Result<[TypeExpr, number], PErr>,
                      legacyTypeArgsLoop(toks, p, [] as TypeExpr[], None as Option<SpanAt>),
                    ))(_v)
            : (Ok(_tuple(head, p)) as Result<[TypeExpr, number], PErr>))(head),
    parseTypeAtom(toks, pos),
  );
export const parseTypeApp: _Curry<
  [toks: LocTok[], pos: number],
  Result<[TypeExpr, number], PErr>
> = _curry(2, parseTypeApp$);
const parseTypeUnionRest = (
  toks: LocTok[],
  pos: number,
  acc: TypeExpr[],
  lastSp: SpanAt,
): Result<[TypeExpr[], SpanAt, number], PErr> =>
  tokAt(toks, pos).tok._tag === "TBar"
    ? _Result_flatMap(
        ([m, p]) => parseTypeUnionRest(toks, p, _Array_append(m, acc), typeSpan(m)),
        parseTypeApp$(toks, pos + 1),
      )
    : (Ok(_tuple(acc, lastSp, pos)) as Result<[TypeExpr[], SpanAt, number], PErr>);
const parseTypeUnion = (toks: LocTok[], pos: number): Result<[TypeExpr, number], PErr> =>
  _Result_flatMap(
    ([first, p]) =>
      tokAt(toks, p).tok._tag === "TBar"
        ? _Result_flatMap(
            ([members, lastSp, p2]) =>
              Ok(_tuple(Ast.TyUnion(members, spanning(typeSpan(first), lastSp)), p2)) as Result<
                [TypeExpr, number],
                PErr
              >,
            parseTypeUnionRest(toks, p, [first], typeSpan(first)),
          )
        : (Ok(_tuple(first, p)) as Result<[TypeExpr, number], PErr>),
    parseTypeApp$(toks, pos),
  );
const parseTypeExpr$ = (toks: LocTok[], pos: number): Result<[TypeExpr, number], PErr> =>
  _Result_flatMap(
    ([from, p]) =>
      tokAt(toks, p).tok._tag === "TTarrow"
        ? _Result_flatMap(
            ([to, p2]) =>
              Ok(
                _tuple(Ast.TyArrow(from, to, spanning(typeSpan(from), typeSpan(to))), p2),
              ) as Result<[TypeExpr, number], PErr>,
            parseTypeExpr$(toks, p + 1),
          )
        : (Ok(_tuple(from, p)) as Result<[TypeExpr, number], PErr>),
    parseTypeUnion(toks, pos),
  );
export const parseTypeExpr: _Curry<
  [toks: LocTok[], pos: number],
  Result<[TypeExpr, number], PErr>
> = _curry(2, parseTypeExpr$);
