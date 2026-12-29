import type { LocTok, Tok } from "../lexer/lexer";
import type { AliasField, TypeExpr } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { PErr } from "./cursor";

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Ok,
  Some,
  _Array_append,
  _Option_match,
  _Result_flatMap,
  _Result_map,
  _Str_contains,
  _curry,
  _tuple,
  lt,
  show,
} from "@mochi-lang/compiler/runtime";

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
  expectLabel,
  isUpper,
  sepTo,
  listTo,
} from "./cursor";
import {
  TTarrow,
  TBar,
  TLparen,
  TRparen,
  TLbracket,
  TLbrace,
  TRbrace,
  TSpread,
  TQuestion,
  TRbracket,
  TDot,
  TColon,
  TLt,
  TGt,
  TComma,
  TSemi,
  TNum,
  TStr,
  TId,
} from "../lexer/lexer";
/**
 * The size in `[T; n]`. Its text must be the digits of the number, so `10.0` and
 * `010` are errors too.
 */
const arraySize: <C>(lt: { tok: Tok; end: number; start: number } & C) => Result<number, PErr> = <
  C,
>(
  lt: { tok: Tok; end: number; start: number } & C,
) => {
  const $match = lt.tok;
  if ($match._tag === "TNum") {
    const { value: n, raw } = $match;
    if (n >= 1 && show(n) === raw && !_Str_contains(".", raw)) {
      return Ok(n) as Result<number, PErr>;
    }
  }
  return errAt(
    "the size of an array must be a whole number from 1, as in '[Vec3; 10]'",
    lt,
  ) as Result<number, PErr>;
};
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
                      Ok(_tuple(Ast.TyTuple(elems, toEnd(sp, toks, p2)), p2)) as Result<
                        [TypeExpr, number],
                        PErr
                      >,
                    sepTo(TRparen as Tok, parseTypeExpr, toks, p + 1, [inner]),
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
          tokAt(toks, p).tok._tag === "TSemi"
            ? _Result_flatMap(
                (size: number) =>
                  _Result_flatMap(
                    (p2: number) =>
                      ((sizeSpan: SpanAt) =>
                        Ok(
                          _tuple(Ast.TySized(elem, size, sizeSpan, toEnd(sp, toks, p2)), p2),
                        ) as Result<[TypeExpr, number], PErr>)(spanOf(tokAt(toks, p + 1))),
                    expectTok(TRbracket as Tok, toks, p + 2),
                  ),
                arraySize(tokAt(toks, p + 1)),
              )
            : _Result_flatMap(
                (p2: number) =>
                  Ok(_tuple(Ast.TyList(elem, toEnd(sp, toks, p2)), p2)) as Result<
                    [TypeExpr, number],
                    PErr
                  >,
                expectTok(TRbracket as Tok, toks, p),
              ),
        parseTypeExpr$(toks, pos + 1),
      );
    }
    case "TLbrace": {
      return _Result_flatMap(
        ([fields, p]) =>
          Ok(_tuple(Ast.TyFields(fields, toEnd(sp, toks, p)), p)) as Result<
            [TypeExpr, number],
            PErr
          >,
        listTo(TRbrace as Tok, parseAliasField, toks, pos + 1),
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
/**
 * The arguments after `head`, whose span is `sp`. `build` makes the applied
 * type from them and its whole span; without arguments the type is `head`.
 * `last`: a type that ends its statement, so the next token can start another one. Only a
 * `<` that touches the name is then a part of the type.
 */
const applied = (
  toks: LocTok[],
  pos: number,
  last: boolean,
  head: TypeExpr,
  sp: SpanAt,
  build: (a: TypeExpr[], b: SpanAt) => TypeExpr,
): Result<[TypeExpr, number], PErr> =>
  last && (tokAt(toks, pos).tok._tag !== "TLt" || tokAt(toks, pos).start > sp.end)
    ? (Ok(_tuple(head, pos)) as Result<[TypeExpr, number], PErr>)
    : tokAt(toks, pos).tok._tag === "TLt"
      ? _Result_flatMap(
          ([args, p]) =>
            Ok(_tuple(build(args, toEnd(sp, toks, p)), p)) as Result<[TypeExpr, number], PErr>,
          listTo(TGt as Tok, parseTypeExpr, toks, pos + 1),
        )
      : _Result_flatMap(
          ([args, lastSp, p]) =>
            Ok(
              _Option_match(
                lastSp,
                () => _tuple(head, p),
                (ls) => _tuple(build(args, spanning(sp, ls)), p),
              ),
            ) as Result<[TypeExpr, number], PErr>,
          legacyTypeArgsLoop(toks, pos, [] as TypeExpr[], None as Option<SpanAt>),
        );
const parseTypeApp$ = (toks: LocTok[], pos: number): Result<[TypeExpr, number], PErr> =>
  typeApp(toks, pos, false);
export const parseTypeApp: _Curry<
  [toks: LocTok[], pos: number],
  Result<[TypeExpr, number], PErr>
> = _curry(2, parseTypeApp$);
const typeApp = (toks: LocTok[], pos: number, last: boolean): Result<[TypeExpr, number], PErr> =>
  _Result_flatMap(
    ([head, p]) => {
      const $match = head;
      if ($match._tag === "TyName") {
        const { name, span: sp } = $match;
        if (isUpper(name)) {
          return applied(
            toks,
            p,
            last,
            head,
            sp,
            _curry(2, (args: TypeExpr[], whole: SpanAt) => Ast.TyApp(name, args, whole)),
          );
        }
      }
      if ($match._tag === "TyQual") {
        const { alias, name: nm, nameSpan, span: sp } = $match;
        return applied(
          toks,
          p,
          last,
          head,
          sp,
          _curry(2, (args: TypeExpr[], whole: SpanAt) =>
            Ast.TyQual(alias, nm, nameSpan, args, whole),
          ),
        );
      }
      return Ok(_tuple(head, p)) as Result<[TypeExpr, number], PErr>;
    },
    parseTypeAtom(toks, pos),
  );
const parseTypeUnionRest = (
  toks: LocTok[],
  pos: number,
  last: boolean,
  acc: TypeExpr[],
  lastSp: SpanAt,
): Result<[TypeExpr[], SpanAt, number], PErr> =>
  tokAt(toks, pos).tok._tag === "TBar"
    ? _Result_flatMap(
        ([m, p]) => parseTypeUnionRest(toks, p, last, _Array_append(m, acc), typeSpan(m)),
        typeApp(toks, pos + 1, last),
      )
    : (Ok(_tuple(acc, lastSp, pos)) as Result<[TypeExpr[], SpanAt, number], PErr>);
const parseTypeUnion = (
  toks: LocTok[],
  pos: number,
  last: boolean,
): Result<[TypeExpr, number], PErr> =>
  _Result_flatMap(
    ([first, p]) =>
      tokAt(toks, p).tok._tag === "TBar"
        ? _Result_flatMap(
            ([members, lastSp, p2]) =>
              Ok(_tuple(Ast.TyUnion(members, spanning(typeSpan(first), lastSp)), p2)) as Result<
                [TypeExpr, number],
                PErr
              >,
            parseTypeUnionRest(toks, p, last, [first], typeSpan(first)),
          )
        : (Ok(_tuple(first, p)) as Result<[TypeExpr, number], PErr>),
    typeApp(toks, pos, last),
  );
const typeExpr = (toks: LocTok[], pos: number, last: boolean): Result<[TypeExpr, number], PErr> =>
  _Result_flatMap(
    ([from, p]) =>
      tokAt(toks, p).tok._tag === "TTarrow"
        ? _Result_flatMap(
            ([to, p2]) =>
              Ok(
                _tuple(Ast.TyArrow(from, to, spanning(typeSpan(from), typeSpan(to))), p2),
              ) as Result<[TypeExpr, number], PErr>,
            typeExpr(toks, p + 1, last),
          )
        : (Ok(_tuple(from, p)) as Result<[TypeExpr, number], PErr>),
    parseTypeUnion(toks, pos, last),
  );
const parseTypeExpr$ = (toks: LocTok[], pos: number): Result<[TypeExpr, number], PErr> =>
  typeExpr(toks, pos, false);
export const parseTypeExpr: _Curry<
  [toks: LocTok[], pos: number],
  Result<[TypeExpr, number], PErr>
> = _curry(2, parseTypeExpr$);
const parseLastType$ = (toks: LocTok[], pos: number): Result<[TypeExpr, number], PErr> =>
  typeExpr(toks, pos, true);
/**
 * The type after the `=` of a declaration. The next statement follows it.
 */
export const parseLastType: _Curry<
  [toks: LocTok[], pos: number],
  Result<[TypeExpr, number], PErr>
> = _curry(2, parseLastType$);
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
        parseTypeApp$(toks, pos + 1),
      )
    : _Result_flatMap(
        ([nm, p]) =>
          ((optional: boolean) =>
            ((p1: number) =>
              _Result_flatMap(
                (p2: number) =>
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
                    parseTypeExpr$(toks, p2),
                  ),
                expectTok(TColon as Tok, toks, p1),
              ))(optional ? p + 1 : p))(tokAt(toks, p).tok._tag === "TQuestion"),
        expectLabel(toks, pos),
      );
export const parseAliasField: _Curry<
  [toks: LocTok[], pos: number],
  Result<[AliasField, number], PErr>
> = _curry(2, parseAliasField$);
const parseAnnot$ = (toks: LocTok[], pos: number): Result<[Option<TypeExpr>, number], PErr> =>
  tokAt(toks, pos).tok._tag === "TColon"
    ? _Result_map(
        ([t, p]: [TypeExpr, number]) => _tuple(Some(t) as Option<TypeExpr>, p),
        parseTypeExpr$(toks, pos + 1),
      )
    : (Ok(_tuple(None as Option<TypeExpr>, pos)) as Result<[Option<TypeExpr>, number], PErr>);
/**
 * An optional `: T` after a binding or parameter name (ADR 0044).
 */
export const parseAnnot: _Curry<
  [toks: LocTok[], pos: number],
  Result<[Option<TypeExpr>, number], PErr>
> = _curry(2, parseAnnot$);
