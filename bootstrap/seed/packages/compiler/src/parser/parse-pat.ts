import type { LocTok, Tok } from "../lexer/lexer";
import type { PatField, Pattern } from "../ast/ast";
import type { SpanAt } from "../infer/types";
import type { PErr } from "./cursor";

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Ok,
  Some,
  _Array_append,
  _Result_flatMap,
  _Result_map,
  _curry,
  _keyOf,
  _tuple,
  eq,
  lt,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
import { patSpan } from "../ast/spans";
import {
  tokName,
  tokAt,
  spanOf,
  spanning,
  toEnd,
  errAt,
  expectTok,
  expectId,
  keywordText,
  expectLabel,
  isUpper,
  sepTo,
  listTo,
} from "./cursor";
import {
  TLparen,
  TRparen,
  TLbrace,
  TRbrace,
  TLbracket,
  TRbracket,
  TSpread,
  TAt,
  TDot,
  TColon,
  TComma,
  TNum,
  TBool,
  TStr,
  TId,
} from "../lexer/lexer";
const parseCtorArgs = (
  toks: LocTok[],
  ctor: string,
  ns: Option<string>,
  nameSpan: SpanAt,
  pos: number,
): Result<[Pattern, number], PErr> =>
  tokAt(toks, pos).tok._tag === "TLparen"
    ? _Result_flatMap(
        ([args, p]) =>
          Ok(_tuple(Ast.PCtor(ctor, args, ns, toEnd(nameSpan, toks, p)), p)) as Result<
            [Pattern, number],
            PErr
          >,
        listTo(TRparen as Tok, parsePattern, toks, pos + 1),
      )
    : (Ok(_tuple(Ast.PCtor(ctor, [] as Pattern[], ns, toEnd(nameSpan, toks, pos)), pos)) as Result<
        [Pattern, number],
        PErr
      >);
const parsePatternAtom = (toks: LocTok[], pos: number): Result<[Pattern, number], PErr> => {
  const lt = tokAt(toks, pos);
  const sp: SpanAt = spanOf(lt);
  return ((_v) =>
    _v._tag === "TNum"
      ? (({ value, raw }) =>
          Ok(_tuple(Ast.PLit(value, raw, sp), pos + 1)) as Result<[Pattern, number], PErr>)(_v)
      : _v._tag === "TBool"
        ? (({ value }) =>
            Ok(_tuple(Ast.PBool(value, sp), pos + 1)) as Result<[Pattern, number], PErr>)(_v)
        : _v._tag === "TStr"
          ? (({ value }) =>
              Ok(_tuple(Ast.PStr(value, sp), pos + 1)) as Result<[Pattern, number], PErr>)(_v)
          : _v._tag === "TLparen"
            ? tokAt(toks, pos + 1).tok._tag === "TRparen"
              ? (Ok(_tuple(Ast.PUnit(toEnd(sp, toks, pos + 2)), pos + 2)) as Result<
                  [Pattern, number],
                  PErr
                >)
              : _Result_flatMap(
                  ([elems, p]) =>
                    Ok(
                      ((_v) =>
                        _v.length === 1
                          ? (([single]) => _tuple(single, p))(_v)
                          : ((many) => _tuple(Ast.PTuple(many, toEnd(sp, toks, p)), p))(_v))(elems),
                    ) as Result<[Pattern, number], PErr>,
                  sepTo(TRparen as Tok, parsePattern, toks, pos + 1, [] as Pattern[]),
                )
            : _v._tag === "TLbrace"
              ? _Result_flatMap(
                  ([fields, p]) =>
                    Ok(_tuple(Ast.PRecord(fields, toEnd(sp, toks, p)), p)) as Result<
                      [Pattern, number],
                      PErr
                    >,
                  listTo(TRbrace as Tok, parsePatField, toks, pos + 1),
                )
              : _v._tag === "TLbracket"
                ? _Result_flatMap(
                    ([elems, rest, p]) =>
                      Ok(_tuple(Ast.PArr(elems, rest, toEnd(sp, toks, p)), p)) as Result<
                        [Pattern, number],
                        PErr
                      >,
                    parseSeqPattern(toks, pos + 1, TRbracket as Tok),
                  )
                : _v._tag === "TAt"
                  ? _Result_flatMap(
                      (open) =>
                        _Result_flatMap(
                          ([elems, rest, p]) =>
                            Ok(_tuple(Ast.PList(elems, rest, toEnd(sp, toks, p)), p)) as Result<
                              [Pattern, number],
                              PErr
                            >,
                          parseSeqPattern(toks, open, TRbrace as Tok),
                        ),
                      expectTok(TLbrace as Tok, toks, pos + 1),
                    )
                  : _v._tag === "TId" && _v.value === "_"
                    ? (Ok(_tuple(Ast.PWild(sp), pos + 1)) as Result<[Pattern, number], PErr>)
                    : _v._tag === "TId"
                      ? (({ value: name }) =>
                          tokAt(toks, pos + 1).tok._tag === "TDot"
                            ? _Result_flatMap(
                                ([c, p1]) =>
                                  isUpper(c.name)
                                    ? parseCtorArgs(
                                        toks,
                                        c.name,
                                        Some(name) as Option<string>,
                                        sp,
                                        p1,
                                      )
                                    : (errAt(
                                        `expected constructor after '${name}.', got '${c.name}'`,
                                        tokAt(toks, p1),
                                      ) as Result<[Pattern, number], PErr>),
                                expectId(toks, pos + 2),
                              )
                            : isUpper(name)
                              ? parseCtorArgs(toks, name, None as Option<string>, sp, pos + 1)
                              : (Ok(_tuple(Ast.PBind(name, sp), pos + 1)) as Result<
                                  [Pattern, number],
                                  PErr
                                >))(_v)
                      : ((t) =>
                          errAt(`unexpected token in pattern: ${tokName(t)}`, lt) as Result<
                            [Pattern, number],
                            PErr
                          >)(_v))(lt.tok);
};
const parsePattern$ = (toks: LocTok[], pos: number): Result<[Pattern, number], PErr> =>
  _Result_flatMap(
    ([pat, p]) =>
      ((_v) =>
        _v._tag === "TId" && _v.value === "as"
          ? _Result_flatMap(
              ([nm, p2]) =>
                Ok(
                  _tuple(Ast.PAs(pat, nm.name, nm.span, spanning(patSpan(pat), nm.span)), p2),
                ) as Result<[Pattern, number], PErr>,
              expectId(toks, p + 1),
            )
          : (Ok(_tuple(pat, p)) as Result<[Pattern, number], PErr>))(tokAt(toks, p).tok),
    parsePatternAtom(toks, pos),
  );
export const parsePattern: _Curry<
  [toks: LocTok[], pos: number],
  Result<[Pattern, number], PErr>
> = _curry(2, parsePattern$);
const restOk: (rest: Option<Pattern>) => boolean = (rest: Option<Pattern>) =>
  ((_v) =>
    _v._tag === "None"
      ? true
      : _v._tag === "Some" && _v.value._tag === "PBind"
        ? true
        : _v._tag === "Some" && _v.value._tag === "PWild"
          ? true
          : _v._tag === "Some"
            ? false
            : (() => {
                throw new Error("non-exhaustive match");
              })())(rest);
const patElemsLoop = (
  toks: LocTok[],
  pos: number,
  acc: Pattern[],
): Result<[Pattern[], Option<Pattern>, number], PErr> => {
  const $match = tokAt(toks, pos).tok;
  switch ($match._tag) {
    case "TSpread": {
      return _Result_flatMap(
        ([rest, p]) =>
          Ok(_tuple(acc, Some(rest) as Option<Pattern>, p)) as Result<
            [Pattern[], Option<Pattern>, number],
            PErr
          >,
        parsePattern$(toks, pos + 1),
      );
    }
    default: {
      return _Result_flatMap(
        ([pat, p]) =>
          ((elems: Pattern[]) =>
            tokAt(toks, p).tok._tag === "TComma"
              ? patElemsLoop(toks, p + 1, elems)
              : (Ok(_tuple(elems, None as Option<Pattern>, p)) as Result<
                  [Pattern[], Option<Pattern>, number],
                  PErr
                >))(_Array_append(pat, acc)),
        parsePattern$(toks, pos),
      );
    }
  }
};
/**
 * The elements after an opening bracket and the `...rest`, up to and with `close`.
 */
const parseSeqPattern = (
  toks: LocTok[],
  pos: number,
  close: Tok,
): Result<[Pattern[], Option<Pattern>, number], PErr> =>
  eq(tokAt(toks, pos).tok, close)
    ? (Ok(_tuple([] as Pattern[], None as Option<Pattern>, pos + 1)) as Result<
        [Pattern[], Option<Pattern>, number],
        PErr
      >)
    : _Result_flatMap(
        ([elems, rest, p]) =>
          restOk(rest)
            ? _Result_map((p2: number) => _tuple(elems, rest, p2), expectTok(close, toks, p))
            : (errAt("list `...` rest must bind a name or `_`", tokAt(toks, p)) as Result<
                [Pattern[], Option<Pattern>, number],
                PErr
              >),
        patElemsLoop(toks, pos, [] as Pattern[]),
      );
const parsePatField$ = (toks: LocTok[], pos: number): Result<[PatField, number], PErr> => {
  const lt = tokAt(toks, pos);
  return _Result_flatMap(
    ([nm, p]) =>
      tokAt(toks, p).tok._tag === "TColon"
        ? _Result_flatMap(
            ([pat, p2]) =>
              Ok(_tuple({ label: nm.name, labelSpan: nm.span, pat: pat }, p2)) as Result<
                [PatField, number],
                PErr
              >,
            parsePattern$(toks, p + 1),
          )
        : keywordText(lt.tok)._tag !== "None"
          ? (errAt(`'${nm.name}' is a keyword — write '${nm.name}: <pattern>'`, lt) as Result<
              [PatField, number],
              PErr
            >)
          : (Ok(
              _tuple({ label: nm.name, labelSpan: nm.span, pat: Ast.PBind(nm.name, nm.span) }, p),
            ) as Result<[PatField, number], PErr>),
    expectLabel(toks, pos),
  );
};
const parsePatField: _Curry<
  [toks: LocTok[], pos: number],
  Result<[PatField, number], PErr>
> = _curry(2, parsePatField$);
