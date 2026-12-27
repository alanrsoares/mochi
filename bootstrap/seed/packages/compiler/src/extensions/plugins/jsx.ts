import type { LocTok, Tok } from "../../lexer/lexer";
import type { Expr, Field, Name, SeqElem } from "../../ast/ast";
import type { Row, SpanAt, St, Ty } from "../../infer/types";
import type { Doc } from "../../doc/doc";
import type { FormatApi } from "../../format/format-api";
import type { PErr } from "../../parser/cursor";
import type { Ctx } from "../../infer/infer-ctx";

export type Hint = { title: string; start: number; end: number; replaceWith: string };
export type BoundErr = {
  message: string;
  start: number;
  end: number;
  help: Option<string>;
  suggestions: Hint[];
};
export type JsxShape = { tag: Expr; fields: Field[]; spread: Option<Expr>; children: SeqElem[] };
/**
 * What a line break at one end of a child does. After a `Blank` it would remove
 * the blank. At a `Tight` end it changes nothing, but the source had none, as in
 * `{name}!`, so it is only for a line that is too long.
 */
export type Edge = { _tag: "Blank" } | { _tag: "Tight" } | { _tag: "Open" };
/**
 * A child as it prints, and its two ends.
 */
export type JsxChild = { doc: Doc; lead: Edge; trail: Edge };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_append,
  _Array_concat,
  _Array_every,
  _Array_flatMap,
  _Array_get,
  _Array_range,
  _Array_some,
  _Map_get,
  _Map_keys,
  _Option_contains,
  _Option_exists,
  _Option_isSome,
  _Option_map,
  _Option_mapOr,
  _Option_match,
  _Option_unwrapOr,
  _Result_flatMap,
  _Result_map,
  _Str_chars,
  _Str_codeAt,
  _Str_contains,
  _Str_fromCode,
  _Str_get,
  _Str_join,
  _Str_length,
  _Str_slice,
  _Str_split,
  _Str_startsWith,
  _curry,
  _tuple,
  eq,
  filter,
  length,
  lt,
  map,
  reduce,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../../ast/ast";
import { exprSpan } from "../../ast/spans";
import {
  recordBinder,
  zonk,
  tPrim,
  tRecord,
  tLit,
  tUnion,
  rExtend,
  TyFn,
  TyVar,
  TyCon,
  TyOneOf,
  TySingleton,
  TyRecord,
  RowExtend,
  RowEmpty,
  RowVar,
} from "../../infer/types";
import { settledType } from "../../infer/schemes";
import { closestName } from "../../errors/suggest";
import * as Fmt from "../../format/format-api";
import * as Layout from "../../doc/doc";
import {
  cat,
  endsInSuffix,
  group,
  hardline,
  indent,
  line,
  softline,
  softWrap,
  txt,
  wrap,
} from "../../doc/doc";
import { intrinsicElements } from "./jsx-schema.gen";
import {
  tokAt,
  spanOf,
  toEnd,
  errAt,
  expectTok,
  expectId,
  expectLabel,
  isUpper,
} from "../../parser/cursor";
import * as Lexer from "../../lexer/lexer";
import {
  TEq,
  TLbrace,
  TRbrace,
  TSpread,
  TMinus,
  TSlash,
  TDot,
  TLt,
  TGt,
  TStr,
  TJsxText,
  TEof,
} from "../../lexer/lexer";
/**
 * Attribute names may contain hyphens (`data-testid`, `aria-label`). The lexer
 * splits those into label/minus/label, so glue the parts back together — but
 * only while the tokens are ADJACENT, or `<div id - x="1">` would silently
 * become `id-x`.
 */
const jxAttrNameFrom = (toks: LocTok[], pos: number, acc: Name): [Name, number] => {
  const minusTok = tokAt(toks, pos);
  const partTok = tokAt(toks, pos + 1);
  if (
    minusTok.tok._tag === "TMinus" &&
    minusTok.start === acc.span.end &&
    partTok.start === minusTok.end
  ) {
    const $match = expectLabel(toks, pos + 1);
    if (typeof $match === "object" && $match._tag === "Ok") {
      const {
        value: [part, p1],
      } = $match as Extract<Result<[Name, number], PErr>, { _tag: "Ok" }>;
      return jxAttrNameFrom(toks, p1, {
        name: `${acc.name}-${part.name}`,
        span: { start: acc.span.start, end: part.span.end },
      });
    }
    if (typeof $match === "object" && $match._tag === "Err") {
      return _tuple(acc, pos);
    }
    throw new Error("non-exhaustive match");
  } else {
    return _tuple(acc, pos);
  }
};
/**
 * `expectLabel` plus any adjacent `-part` continuations.
 */
const jxExpectAttrName = (toks: LocTok[], pos: number): Result<[Name, number], PErr> =>
  _Result_map(
    ([head, p1]: [Name, number]) => jxAttrNameFrom(toks, p1, head),
    expectLabel(toks, pos),
  );
const makeJsxCall: <B>(
  tagExpr: Expr,
  fields: Field[],
  spreadOpt: Option<Expr>,
  children: SeqElem[],
  startTok: { end: number; start: number } & B,
  toks: LocTok[],
  endPos: number,
) => Expr = _curry(
  7,
  <B>(
    tagExpr: Expr,
    fields: Field[],
    spreadOpt: Option<Expr>,
    children: SeqElem[],
    startTok: { end: number; start: number } & B,
    toks: LocTok[],
    endPos: number,
  ) => {
    const fullSpan: SpanAt = toEnd(spanOf(startTok), toks, endPos);
    const pragmaRef: Expr = Ast.ERef("h", spanOf(startTok));
    const propsRecord: Expr = Ast.ERecord(fields, spreadOpt, fullSpan);
    const childrenArr: Expr = Ast.EArr(children, fullSpan);
    return Ast.ECall(
      pragmaRef,
      [tagExpr, propsRecord, childrenArr],
      Some("jsx") as Option<string>,
      fullSpan,
    );
  },
);
const tagMembers = (
  toks: LocTok[],
  pos: number,
  name: string,
  tag: Expr,
): Result<[{ name: string; tag: Expr }, number], PErr> =>
  tokAt(toks, pos).tok._tag === "TDot"
    ? _Result_flatMap(
        ([member, p]) =>
          tagMembers(
            toks,
            p,
            `${name}.${member.name}`,
            Ast.EField(tag, member.name, false, {
              start: exprSpan(tag).start,
              end: member.span.end,
            }),
          ),
        expectLabel(toks, pos + 1),
      )
    : (Ok(_tuple({ name: name, tag: tag }, pos)) as Result<
        [{ name: string; tag: Expr }, number],
        PErr
      >);
/**
 * The name of a tag as it is written, and its expression: a string for an
 * element, and a reference for a component.
 */
const parseTagName = (
  toks: LocTok[],
  pos: number,
): Result<[{ name: string; tag: Expr }, number], PErr> =>
  _Result_flatMap(
    ([id, p]) =>
      isUpper(id.name) || tokAt(toks, p).tok._tag === "TDot"
        ? tagMembers(toks, p, id.name, Ast.ERef(id.name, id.span))
        : (Ok(_tuple({ name: id.name, tag: Ast.EStr(id.name, id.span) }, p)) as Result<
            [{ name: string; tag: Expr }, number],
            PErr
          >),
    expectId(toks, pos),
  );
/**
 * The value after `=`: a string, or an expression in braces.
 */
const jsxAttrValue = (
  toks: LocTok[],
  pos: number,
  name: string,
  parseExpr: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
): Result<[Expr, number], PErr> => {
  const lt = tokAt(toks, pos);
  const $match = lt.tok;
  switch ($match._tag) {
    case "TStr": {
      const { value: v } = $match;
      return Ok(_tuple(Ast.EStr(v, spanOf(lt)), pos + 1)) as Result<[Expr, number], PErr>;
    }
    case "TLbrace": {
      return _Result_flatMap(
        ([value, p]) =>
          _Result_flatMap(
            (p1: number) => Ok(_tuple(value, p1)) as Result<[Expr, number], PErr>,
            expectTok(TRbrace as Tok, toks, p),
          ),
        parseExpr(toks, pos + 1),
      );
    }
    default: {
      return errAt(
        `the value of JSX attribute '${name}' must be a string or an expression in braces, like ${name}={value}`,
        lt,
      ) as Result<[Expr, number], PErr>;
    }
  }
};
const parseJsxAttributes = (
  toks: LocTok[],
  pos: number,
  fieldsAcc: Field[],
  spreadAcc: Option<Expr>,
  parseExpr: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
): Result<[Field[], Option<Expr>, number], PErr> => {
  const tk: Tok = tokAt(toks, pos).tok;
  const nxt: Tok = tokAt(toks, pos + 1).tok;
  return tk._tag === "TGt" || (tk._tag === "TSlash" && nxt._tag === "TGt")
    ? (Ok(_tuple(fieldsAcc, spreadAcc, pos)) as Result<[Field[], Option<Expr>, number], PErr>)
    : tk._tag === "TLbrace"
      ? _Result_flatMap(
          (p1: number) =>
            _Result_flatMap(
              ([spExpr, p2]: [Expr, number]) =>
                _Result_flatMap(
                  (p3: number) =>
                    parseJsxAttributes(
                      toks,
                      p3,
                      fieldsAcc,
                      Some(spExpr) as Option<Expr>,
                      parseExpr,
                    ),
                  expectTok(TRbrace as Tok, toks, p2),
                ),
              parseExpr(toks, p1),
            ),
          expectTok(TSpread as Tok, toks, pos + 1),
        )
      : _Result_flatMap(
          ([attrId, p1]) =>
            _Result_flatMap(
              ([valExpr, p2]) =>
                ((field: Field) =>
                  parseJsxAttributes(
                    toks,
                    p2,
                    _Array_append(field, fieldsAcc),
                    spreadAcc,
                    parseExpr,
                  ))({ name: attrId.name, nameSpan: attrId.span, value: valExpr }),
              tokAt(toks, p1).tok._tag === "TEq"
                ? jsxAttrValue(toks, p1 + 1, attrId.name, parseExpr)
                : (Ok(_tuple(Ast.EBool(true, attrId.span), p1)) as Result<[Expr, number], PErr>),
            ),
          jxExpectAttrName(toks, pos),
        );
};
const isBlank: (c: string) => boolean = (c: string) => c === " " || c === "\t" || c === "\r";
const pastBlanks = (s: string, start: number, step: number): number => {
  let i: number = start;
  while (true) {
    if (_Option_exists(isBlank, _Str_get(i, s))) {
      i = i + step;
      continue;
    } else {
      return i;
    }
  }
};
const trimLine = (s: string, isFirst: boolean, isLast: boolean): string => {
  const from: number = isFirst ? 0 : pastBlanks(s, 0, 1);
  const to: number = isLast ? _Str_length(s) : pastBlanks(s, _Str_length(s) - 1, -1) + 1;
  return from < to ? _Str_slice(from, to, s) : "";
};
/**
 * The text that JSX reads between two tags or holes. A line break and the
 * blanks around it are layout: they join two lines of text with one space, and
 * have no meaning next to a tag or a hole. All other spaces stay.
 */
const joinLines: (raw: string) => string = (raw: string) => {
  const lines: string[] = _Str_split("\n", raw);
  const last: number = length(lines) - 1;
  return _Str_join(
    " ",
    filter(
      (l: string) => l !== "",
      map(
        (i: number) => trimLine(_Option_unwrapOr("", _Array_get(i, lines)), i === 0, i === last),
        _Array_range(0, last + 1),
      ),
    ),
  );
};
const entityChar: (name: string) => Option<string> = (name: string) => {
  const $match = name;
  if ($match === "amp") {
    return Some("&") as Option<string>;
  }
  if ($match === "lt") {
    return Some("<") as Option<string>;
  }
  if ($match === "gt") {
    return Some(">") as Option<string>;
  }
  if ($match === "quot") {
    return Some('"') as Option<string>;
  }
  if ($match === "apos") {
    return Some("'") as Option<string>;
  }
  if ($match === "nbsp") {
    return Some(_Str_fromCode(160)) as Option<string>;
  }
  return None as Option<string>;
};
const isAlnum: (c: string) => boolean = (c: string) =>
  _Option_exists(
    (n: number) => (n >= 48 && n <= 57) || (n >= 65 && n <= 90) || (n >= 97 && n <= 122),
    _Str_codeAt(0, c),
  );
const isEntityName: (name: string) => boolean = (name: string) => {
  const chars: string[] = _Str_chars(
    _Str_startsWith("#", name) ? _Str_slice(1, _Str_length(name), name) : name,
  );
  return length(chars) > 0 && _Array_every((c: string) => isAlnum(c), chars);
};
/**
 * `text` with its entities decoded, or the name of one that is not known. An
 * `&` that starts no entity is itself.
 */
const decodeText: (text: string) => Result<string, string> = (text: string) => {
  const $match = _Str_split("&", text);
  if ($match.length === 0) {
    return Ok("") as Result<string, string>;
  }
  if ($match.length >= 1) {
    const [head, ...rest] = $match;
    return reduce(
      _curry(2, (acc: Result<string, string>, part: string) =>
        _Result_flatMap((done: string) => {
          const $match$ = _Str_split(";", part);
          if ($match$.length >= 2) {
            const [name, next, ...more] = $match$;
            if (isEntityName(name)) {
              const $match$$ = entityChar(name);
              switch ($match$$._tag) {
                case "Some": {
                  const { value: c } = $match$$;
                  return Ok(`${done}${c}${_Str_join(";", [next, ...more])}`) as Result<
                    string,
                    string
                  >;
                }
                case "None": {
                  return Err(name) as Result<string, string>;
                }
                default: {
                  throw new Error("non-exhaustive match");
                }
              }
            }
          }
          return Ok(`${done}&${part}`) as Result<string, string>;
        }, acc),
      ),
      Ok(head) as Result<string, string>,
      rest,
    );
  }
  throw new Error("non-exhaustive match");
};
/**
 * One token between two tags that is no tag and no hole. `None` is text that
 * is only layout.
 */
const jsxTextChild: <A>(
  lt: { tok: Tok; end: number; start: number } & A,
  expectedTag: string,
) => Result<Option<SeqElem>, PErr> = _curry(
  2,
  <A>(lt: { tok: Tok; end: number; start: number } & A, expectedTag: string) => {
    const $match = lt.tok;
    switch ($match._tag) {
      case "TJsxText": {
        const { value: raw } = $match;
        const $match$ = joinLines(raw);
        if ($match$ === "") {
          return Ok(None as Option<SeqElem>) as Result<Option<SeqElem>, PErr>;
        }
        {
          const text = $match$;
          const $match$$ = decodeText(text);
          switch ($match$$._tag) {
            case "Ok": {
              const { value } = $match$$;
              return Ok(Some(Ast.SEExpr(Ast.EStr(value, spanOf(lt)))) as Option<SeqElem>) as Result<
                Option<SeqElem>,
                PErr
              >;
            }
            case "Err": {
              const { error: name } = $match$$;
              return errAt(
                `unknown entity '&${name};' in JSX text; write the character itself`,
                lt,
              ) as Result<Option<SeqElem>, PErr>;
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }
      }
      case "TLt": {
        return strayChar("<", lt) as Result<Option<SeqElem>, PErr>;
      }
      case "TGt": {
        return strayChar(">", lt) as Result<Option<SeqElem>, PErr>;
      }
      case "TRbrace": {
        return strayChar("}", lt) as Result<Option<SeqElem>, PErr>;
      }
      default: {
        return errAt(
          expectedTag === "" ? "unclosed JSX fragment" : "unclosed JSX tag",
          lt,
        ) as Result<Option<SeqElem>, PErr>;
      }
    }
  },
);
const strayChar: <C, D>(c: string, lt: { end: number; start: number } & D) => Result<C, PErr> =
  _curry(
    2,
    <C, D>(c: string, lt: { end: number; start: number } & D) =>
      errAt(`a '${c}' in JSX text must be a string in braces, like {"${c}"}`, lt) as Result<
        C,
        PErr
      >,
  );
const isTextNext: (t: Tok) => boolean = (t: Tok) => {
  const $match = t;
  switch ($match._tag) {
    case "TJsxText": {
      return true;
    }
    case "TLbrace": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const parseJsxChildren = (
  expectedTag: string,
  toks: LocTok[],
  pos: number,
  acc: SeqElem[],
  parseExpr: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
): Result<[SeqElem[], number], PErr> => {
  const lt = tokAt(toks, pos);
  const nxt = tokAt(toks, pos + 1);
  return lt.tok._tag === "TLt" && nxt.tok._tag === "TSlash"
    ? expectedTag === ""
      ? _Result_flatMap(
          (p1: number) => Ok(_tuple(acc, p1)) as Result<[SeqElem[], number], PErr>,
          expectTok(TGt as Tok, toks, pos + 2),
        )
      : _Result_flatMap(
          ([closing, p1]) =>
            _Result_flatMap(
              (p2: number) =>
                closing.name === expectedTag
                  ? (Ok(_tuple(acc, p2)) as Result<[SeqElem[], number], PErr>)
                  : (errAt("mismatched JSX closing tag", lt) as Result<[SeqElem[], number], PErr>),
              expectTok(TGt as Tok, toks, p1),
            ),
          parseTagName(toks, pos + 2),
        )
    : lt.tok._tag === "TLt" && !isTextNext(nxt.tok)
      ? _Result_flatMap(
          ([childJsx, p1]: [Expr, number]) =>
            parseJsxChildren(
              expectedTag,
              toks,
              p1,
              _Array_append(Ast.SEExpr(childJsx), acc),
              parseExpr,
            ),
          parseJsx(toks, pos, parseExpr),
        )
      : lt.tok._tag === "TLbrace"
        ? nxt.tok._tag === "TSpread"
          ? _Result_flatMap(
              ([spChild, p1]: [Expr, number]) =>
                _Result_flatMap(
                  (p2: number) =>
                    parseJsxChildren(
                      expectedTag,
                      toks,
                      p2,
                      _Array_append(Ast.SESpread(spChild), acc),
                      parseExpr,
                    ),
                  expectTok(TRbrace as Tok, toks, p1),
                ),
              parseExpr(toks, pos + 2),
            )
          : _Result_flatMap(
              ([childExpr, p1]: [Expr, number]) =>
                _Result_flatMap(
                  (p2: number) =>
                    parseJsxChildren(
                      expectedTag,
                      toks,
                      p2,
                      _Array_append(Ast.SEExpr(childExpr), acc),
                      parseExpr,
                    ),
                  expectTok(TRbrace as Tok, toks, p1),
                ),
              parseExpr(toks, pos + 1),
            )
        : _Result_flatMap(
            (child: Option<SeqElem>) =>
              parseJsxChildren(
                expectedTag,
                toks,
                pos + 1,
                _Option_mapOr(acc, (c: SeqElem) => _Array_append(c, acc), child),
                parseExpr,
              ),
            jsxTextChild(lt, expectedTag),
          );
};
const parseJsx = (
  toks: LocTok[],
  pos: number,
  parseExpr: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
): Result<[Expr, number], PErr> => {
  const startTok = tokAt(toks, pos);
  const nxt = tokAt(toks, pos + 1);
  return nxt.tok._tag === "TGt"
    ? _Result_flatMap(
        ([children, p1]: [SeqElem[], number]) =>
          Ok(
            _tuple(
              makeJsxCall(
                Ast.EStr("Fragment", spanOf(startTok)),
                [] as Field[],
                None as Option<Expr>,
                children,
                startTok,
                toks,
                p1,
              ),
              p1,
            ),
          ) as Result<[Expr, number], PErr>,
        parseJsxChildren("", toks, pos + 2, [] as SeqElem[], parseExpr),
      )
    : _Result_flatMap(
        ([opening, p1]) =>
          _Result_flatMap(
            ([fields, spreadOpt, p2]: [Field[], Option<Expr>, number]) => {
              const isSelfClosing: boolean = tokAt(toks, p2).tok._tag === "TSlash";
              return _Result_flatMap(
                (p3: number) =>
                  isSelfClosing
                    ? (Ok(
                        _tuple(
                          makeJsxCall(
                            opening.tag,
                            fields,
                            spreadOpt,
                            [] as SeqElem[],
                            startTok,
                            toks,
                            p3,
                          ),
                          p3,
                        ),
                      ) as Result<[Expr, number], PErr>)
                    : _Result_flatMap(
                        ([children, p4]: [SeqElem[], number]) =>
                          Ok(
                            _tuple(
                              makeJsxCall(
                                opening.tag,
                                fields,
                                spreadOpt,
                                children,
                                startTok,
                                toks,
                                p4,
                              ),
                              p4,
                            ),
                          ) as Result<[Expr, number], PErr>,
                        parseJsxChildren(opening.name, toks, p3, [] as SeqElem[], parseExpr),
                      ),
                isSelfClosing
                  ? expectTok(TGt as Tok, toks, p2 + 1)
                  : expectTok(TGt as Tok, toks, p2),
              );
            },
            parseJsxAttributes(toks, p1, [] as Field[], None as Option<Expr>, parseExpr),
          ),
        parseTagName(toks, pos + 1),
      );
};
const parseJsxAtom$ = (
  toks: LocTok[],
  pos: number,
  parseExpr: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
): Result<Option<[Expr, number]>, PErr> =>
  tokAt(toks, pos).tok._tag === "TLt"
    ? _Result_map(
        (claim: [Expr, number]) => Some(claim) as Option<[Expr, number]>,
        parseJsx(toks, pos, parseExpr),
      )
    : (Ok(None as Option<[Expr, number]>) as Result<Option<[Expr, number]>, PErr>);
/**
 * Parse hook: claim a leading `<…>`; otherwise Ok(None) fall-through.
 */
const parseJsxAtom: _Curry<
  [
    toks: LocTok[],
    pos: number,
    parseExpr: (a: LocTok[], b: number) => Result<[Expr, number], PErr>,
  ],
  Result<Option<[Expr, number]>, PErr>
> = _curry(3, parseJsxAtom$);
const isChildType: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "string" &&
    $match.args.length === 0
  ) {
    return true;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "number" &&
    $match.args.length === 0
  ) {
    return true;
  }
  if (
    typeof $match === "object" &&
    $match._tag === "TyCon" &&
    $match.name === "VNode" &&
    $match.args.length === 0
  ) {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "TySingleton") {
    return true;
  }
  if (typeof $match === "object" && $match._tag === "TyOneOf") {
    const { members } = $match;
    return _Array_every(isChildType, members);
  }
  return false;
};
const inferJsxArrElems: <A, B, C, D>(
  elements: SeqElem[],
  st: A,
  api: {
    inferMixed: (a: Expr, b: (a: Ty) => boolean, c: A) => Result<[B, A], C>;
    inferExpr: (a: Expr, b: A) => Result<[B, A], C>;
  } & D,
) => Result<A, C> = _curry(
  3,
  <A, B, C, D>(
    elements: SeqElem[],
    st: A,
    api: {
      inferMixed: (a: Expr, b: (a: Ty) => boolean, c: A) => Result<[B, A], C>;
      inferExpr: (a: Expr, b: A) => Result<[B, A], C>;
    } & D,
  ) => {
    const $match = elements;
    if ($match.length === 0) {
      return Ok(st) as Result<A, C>;
    }
    if ($match.length >= 1) {
      const [el, ...rest] = $match;
      const typed = ((_v) =>
        typeof _v === "object" && _v._tag === "SEExpr"
          ? (({ expr: child }) => api.inferMixed(child, isChildType, st))(_v)
          : typeof _v === "object" && _v._tag === "SESpread"
            ? (({ expr: items }) => api.inferExpr(items, st))(_v)
            : (() => {
                throw new Error("non-exhaustive match");
              })())(el);
      return _Result_flatMap(([, st1]: [B, A]) => inferJsxArrElems(rest, st1, api), typed);
    }
    throw new Error("non-exhaustive match");
  },
);
const inferJsxChildren: <A, B, C, D>(
  children: Expr[],
  st: A,
  api: {
    inferMixed: (a: Expr, b: (a: Ty) => boolean, c: A) => Result<[B, A], C>;
    inferExpr: (a: Expr, b: A) => Result<[B, A], C>;
  } & D,
) => Result<A, C> = _curry(
  3,
  <A, B, C, D>(
    children: Expr[],
    st: A,
    api: {
      inferMixed: (a: Expr, b: (a: Ty) => boolean, c: A) => Result<[B, A], C>;
      inferExpr: (a: Expr, b: A) => Result<[B, A], C>;
    } & D,
  ) => {
    const $match = children;
    if ($match.length === 0) {
      return Ok(st) as Result<A, C>;
    }
    if ($match.length >= 1 && typeof $match[0] === "object" && $match[0]._tag === "EArr") {
      const [{ elements }, ...rest] = $match as [
        Extract<Expr[][number], { _tag: "EArr" }>,
        ...Expr[],
      ];
      return _Result_flatMap(
        (st1: A) => inferJsxChildren(rest, st1, api),
        inferJsxArrElems(elements, st, api),
      );
    }
    if ($match.length >= 1) {
      const [child, ...rest] = $match;
      return _Result_flatMap(
        ([, st1]: [B, A]) => inferJsxChildren(rest, st1, api),
        api.inferExpr(child, st),
      );
    }
    throw new Error("non-exhaustive match");
  },
);
/**
 * Walk a row for `label`; open tails / missing labels → None.
 */
const rowField = (row: Row, label: string): Option<Ty> => {
  while (true) {
    {
      const $loopMatch = row;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "RowExtend") {
        const { label: l, fieldType, rest } = $loopMatch;
        if (l === label) {
          return Some(fieldType) as Option<Ty>;
        } else {
          const $recur0 = rest;
          const $recur1 = label;
          row = $recur0;
          label = $recur1;
          continue;
        }
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "RowEmpty") {
        return None as Option<Ty>;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "RowVar") {
        return None as Option<Ty>;
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const fieldNamed: <A, B>(label: A, fields: ({ name: A } & B)[]) => boolean = _curry(
  2,
  <A, B>(label: A, fields: ({ name: A } & B)[]) => {
    const $match = fields;
    if ($match.length === 0) {
      return false;
    }
    if ($match.length >= 1) {
      const [f, ...rest] = $match;
      return eq(f.name, label) || fieldNamed(label, rest);
    }
    throw new Error("non-exhaustive match");
  },
);
const recordHasAttr = (expr: Expr, label: string): boolean => {
  const $match = expr;
  switch ($match._tag) {
    case "ERecord": {
      const { fields } = $match;
      return fieldNamed(label, fields);
    }
    default: {
      return false;
    }
  }
};
const jsxChildCount: (restArgs: Expr[]) => number = (restArgs: Expr[]) => {
  const $match = restArgs;
  if ($match.length >= 1 && typeof $match[0] === "object" && $match[0]._tag === "EArr") {
    const [{ elements }] = $match as [Extract<Expr[][number], { _tag: "EArr" }>, ...Expr[]];
    return length(elements);
  }
  return 0;
};
/**
 * Runtime hosts fold h's 3rd arg into props.children. When the component
 * expects that field and the JSX body supplied kids, synthesize it onto the
 * attrs type before unify (mirrors TS `jsxPropsWithSynthesizedChildren`).
 */
const jsxPropsWithSynthesizedChildren = (
  propsT: Ty,
  propsExpr: Expr,
  expectedRow: Row,
  restArgs: Expr[],
): Ty => {
  const $match = rowField(expectedRow, "children");
  switch ($match._tag) {
    case "None": {
      return propsT;
    }
    case "Some": {
      const { value: expectedChildren } = $match;
      const $match$ = propsT;
      switch ($match$._tag) {
        case "TyRecord": {
          const { row: prow } = $match$;
          return recordHasAttr(propsExpr, "children") || jsxChildCount(restArgs) === 0
            ? propsT
            : tRecord(rExtend("children", expectedChildren, prow));
        }
        default: {
          return propsT;
        }
      }
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * A kind string from the generated schema as an HM type. `event` and `any` are
 * SHAPE checks rather than unifications, so they carry no expected type here.
 */
export const attrKindType: (kind: string) => Option<Ty> = (kind: string) =>
  kind === "string"
    ? (Some(tPrim("string")) as Option<Ty>)
    : kind === "number"
      ? (Some(tPrim("number")) as Option<Ty>)
      : kind === "bool"
        ? (Some(tPrim("bool")) as Option<Ty>)
        : kind === "string|number"
          ? (Some(tUnion([tPrim("string"), tPrim("number")])) as Option<Ty>)
          : kind === "string|bool"
            ? (Some(tUnion([tPrim("string"), tPrim("bool")])) as Option<Ty>)
            : _Str_startsWith("enum:", kind)
              ? (Some(
                  tUnion(map(tLit, _Str_split(",", _Str_slice(5, _Str_length(kind), kind)))),
                ) as Option<Ty>)
              : (None as Option<Ty>);
const mismatchHint: (name: string) => Option<string> = (name: string) => {
  const $match = name;
  if ($match === "class") {
    return Some("In JSX, use 'className' instead of 'class'.") as Option<string>;
  }
  if ($match === "for") {
    return Some("In JSX, use 'htmlFor' instead of 'for'.") as Option<string>;
  }
  if ($match === "tabindex") {
    return Some("In JSX, use 'tabIndex' instead of 'tabindex'.") as Option<string>;
  }
  if ($match === "autofocus") {
    return Some("In JSX, use 'autoFocus' instead of 'autofocus'.") as Option<string>;
  }
  if ($match === "autocomplete") {
    return Some("In JSX, use 'autoComplete' instead of 'autocomplete'.") as Option<string>;
  }
  if ($match === "readonly") {
    return Some("In JSX, use 'readOnly' instead of 'readonly'.") as Option<string>;
  }
  if ($match === "maxlength") {
    return Some("In JSX, use 'maxLength' instead of 'maxlength'.") as Option<string>;
  }
  if ($match === "minlength") {
    return Some("In JSX, use 'minLength' instead of 'minlength'.") as Option<string>;
  }
  if ($match === "spellcheck") {
    return Some("In JSX, use 'spellCheck' instead of 'spellcheck'.") as Option<string>;
  }
  if ($match === "contenteditable") {
    return Some("In JSX, use 'contentEditable' instead of 'contenteditable'.") as Option<string>;
  }
  if ($match === "viewbox") {
    return Some("In JSX, use 'viewBox' instead of 'viewbox'.") as Option<string>;
  }
  if ($match === "strokewidth") {
    return Some("In JSX, use 'strokeWidth' instead of 'strokewidth'.") as Option<string>;
  }
  if ($match === "strokelinecap") {
    return Some("In JSX, use 'strokeLinecap' instead of 'strokelinecap'.") as Option<string>;
  }
  if ($match === "strokelinejoin") {
    return Some("In JSX, use 'strokeLinejoin' instead of 'strokelinejoin'.") as Option<string>;
  }
  if ($match === "onclick") {
    return Some(
      "In JSX, event handlers are camelCase: use 'onClick' instead of 'onclick'.",
    ) as Option<string>;
  }
  if ($match === "onchange") {
    return Some(
      "In JSX, event handlers are camelCase: use 'onChange' instead of 'onchange'.",
    ) as Option<string>;
  }
  if ($match === "oninput") {
    return Some(
      "In JSX, event handlers are camelCase: use 'onInput' instead of 'oninput'.",
    ) as Option<string>;
  }
  if ($match === "onkeydown") {
    return Some(
      "In JSX, event handlers are camelCase: use 'onKeyDown' instead of 'onkeydown'.",
    ) as Option<string>;
  }
  if ($match === "onkeyup") {
    return Some(
      "In JSX, event handlers are camelCase: use 'onKeyUp' instead of 'onkeyup'.",
    ) as Option<string>;
  }
  if ($match === "onsubmit") {
    return Some(
      "In JSX, event handlers are camelCase: use 'onSubmit' instead of 'onsubmit'.",
    ) as Option<string>;
  }
  if ($match === "onfocus") {
    return Some(
      "In JSX, event handlers are camelCase: use 'onFocus' instead of 'onfocus'.",
    ) as Option<string>;
  }
  if ($match === "onblur") {
    return Some(
      "In JSX, event handlers are camelCase: use 'onBlur' instead of 'onblur'.",
    ) as Option<string>;
  }
  return None as Option<string>;
};

const noJxSuggestions: Hint[] = [] as Hint[];
const jxTypeErr: <A>(message: string, sp: SpanAt) => Result<A, BoundErr> = _curry(
  2,
  <A>(message: string, sp: SpanAt) =>
    Err({
      message: message,
      start: sp.start,
      end: sp.end,
      help: None as Option<string>,
      suggestions: noJxSuggestions,
    }) as Result<A, BoundErr>,
);
const isHandlerName: (name: string) => boolean = (name: string) =>
  _Str_startsWith("on", name) && _Str_length(name) > 2 && isUpper(_Str_slice(2, 3, name));
const isFnOrOpen: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyFn": {
      return true;
    }
    case "TyVar": {
      return true;
    }
    case "TyCon": {
      const { name } = $match;
      return name === "any";
    }
    default: {
      return false;
    }
  }
};
const checkHandler: <A, B, C>(
  name: string,
  value: Expr,
  st: A,
  api: { inferExpr: (a: Expr, b: A) => Result<[Ty, St], BoundErr> } & C,
  cont: (a: St) => Result<B, BoundErr>,
) => Result<B, BoundErr> = _curry(
  5,
  <A, B, C>(
    name: string,
    value: Expr,
    st: A,
    api: { inferExpr: (a: Expr, b: A) => Result<[Ty, St], BoundErr> } & C,
    cont: (a: St) => Result<B, BoundErr>,
  ) =>
    _Result_flatMap(
      ([valT, st1]) =>
        isFnOrOpen(settledType(valT, st1))
          ? cont(st1)
          : (jxTypeErr(`Expected function for event handler '${name}'`, exprSpan(value)) as Result<
              B,
              BoundErr
            >),
      api.inferExpr(value, st),
    ),
);
const unknownProp: <A, B>(
  tag: string,
  name: string,
  value: Expr,
  schema: Map<string, A>,
) => Result<B, BoundErr> = _curry(
  4,
  <A, B>(tag: string, name: string, value: Expr, schema: Map<string, A>) => {
    const hint: Option<string> = closestName(name, _Map_keys(schema));
    const did: string = _Option_match(
      hint,
      () => "",
      (s) => ` Did you mean '${s}'?`,
    );
    return jxTypeErr(
      `Property '${name}' does not exist on '<${tag}>'.${did}`,
      exprSpan(value),
    ) as Result<B, BoundErr>;
  },
);
/**
 * The prop type an attribute's name hovers with, as `(property) name: T`.
 */
const noteProp = (f: Field, t: Ty, st: St): St =>
  recordBinder(f.nameSpan, t, "property", f.name, None as Option<string>, st);
const handlerType: Ty = TyFn(tPrim("Event"), tPrim("unit"));
const inferIntrinsicFields: <A>(
  tag: string,
  fields: Field[],
  st: St,
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], BoundErr>;
    passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, BoundErr>;
  } & A,
  schema: Option<Map<string, string>>,
) => Result<St, BoundErr> = _curry(
  5,
  <A>(
    tag: string,
    fields: Field[],
    st: St,
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], BoundErr>;
      passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, BoundErr>;
    } & A,
    schema: Option<Map<string, string>>,
  ) => {
    const $match = fields;
    if ($match.length === 0) {
      return Ok(st) as Result<St, BoundErr>;
    }
    if ($match.length >= 1) {
      const [f, ...rest] = $match;
      const cont: (a: St) => Result<St, BoundErr> = (st1: St) =>
        inferIntrinsicFields(tag, rest, st1, api, schema);
      const $match$ = mismatchHint(f.name);
      switch ($match$._tag) {
        case "Some": {
          const { value: msg } = $match$;
          return jxTypeErr(msg, exprSpan(f.value)) as Result<St, BoundErr>;
        }
        case "None": {
          if (_Str_startsWith("data-", f.name) || _Str_startsWith("aria-", f.name)) {
            return _Result_flatMap(
              ([valT, st1]) => cont(noteProp(f, valT, st1)),
              api.inferExpr(f.value, st),
            );
          } else {
            const $match$$ = schema;
            switch ($match$$._tag) {
              case "None": {
                return _Result_flatMap(
                  ([valT, st1]) => cont(noteProp(f, valT, st1)),
                  api.inferExpr(f.value, st),
                );
              }
              case "Some": {
                const { value: m } = $match$$;
                const expected: Option<string> = _Option_match(
                  _Map_get(f.name, m),
                  () =>
                    isHandlerName(f.name)
                      ? (Some("event") as Option<string>)
                      : (None as Option<string>),
                  (k) => Some(k) as Option<string>,
                );
                const $match$$$ = expected;
                switch ($match$$$._tag) {
                  case "None": {
                    return unknownProp(tag, f.name, f.value, m) as Result<St, BoundErr>;
                  }
                  case "Some": {
                    const { value: kind } = $match$$$;
                    if (kind === "event") {
                      return checkHandler(f.name, f.value, st, api, (st1: St) =>
                        cont(noteProp(f, handlerType, st1)),
                      );
                    } else {
                      if (kind === "any") {
                        return _Result_flatMap(
                          ([, st1]) => cont(noteProp(f, tPrim("any"), st1)),
                          api.inferExpr(f.value, st),
                        );
                      } else {
                        const $match$$$$ = attrKindType(kind);
                        switch ($match$$$$._tag) {
                          case "Some": {
                            const { value: expectedT } = $match$$$$;
                            return _Result_flatMap(
                              ([valT, st1]) =>
                                _Result_flatMap(
                                  (st2: St) => cont(noteProp(f, expectedT, st2)),
                                  api.passTo(valT, expectedT, st1, exprSpan(f.value)),
                                ),
                              api.inferExpr(f.value, st),
                            );
                          }
                          case "None": {
                            return _Result_flatMap(
                              ([, st1]) => cont(st1),
                              api.inferExpr(f.value, st),
                            );
                          }
                          default: {
                            throw new Error("non-exhaustive match");
                          }
                        }
                      }
                    }
                  }
                  default: {
                    throw new Error("non-exhaustive match");
                  }
                }
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          }
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    throw new Error("non-exhaustive match");
  },
);
const inferFragmentFields: <A, B, C, D>(
  fields: ({ name: string; value: Expr } & C)[],
  st: A,
  api: { inferExpr: (a: Expr, b: A) => Result<[B, A], BoundErr> } & D,
) => Result<A, BoundErr> = _curry(
  3,
  <A, B, C, D>(
    fields: ({ name: string; value: Expr } & C)[],
    st: A,
    api: { inferExpr: (a: Expr, b: A) => Result<[B, A], BoundErr> } & D,
  ) => {
    const $match = fields;
    if ($match.length === 0) {
      return Ok(st) as Result<A, BoundErr>;
    }
    if ($match.length >= 1) {
      const [f, ...rest] = $match;
      return f.name === "key"
        ? _Result_flatMap(
            ([, st1]) => inferFragmentFields(rest, st1, api),
            api.inferExpr(f.value, st),
          )
        : (jxTypeErr(
            `JSX fragments only accept the 'key' prop, got '${f.name}'`,
            exprSpan(f.value),
          ) as Result<A, BoundErr>);
    }
    throw new Error("non-exhaustive match");
  },
);
const unknownTagErr: <A>(tagName: string, sp: SpanAt) => Result<A, BoundErr> = _curry(
  2,
  <A>(tagName: string, sp: SpanAt) => {
    const hint: Option<string> = closestName(tagName, _Map_keys(intrinsicElements));
    const did: string = _Option_match(
      hint,
      () => "",
      (s) => ` Did you mean '<${s}>'?`,
    );
    return jxTypeErr(`Unknown JSX element '<${tagName}>'.${did}`, sp) as Result<A, BoundErr>;
  },
);
const inferStringTag: <A>(
  tagName: string,
  tagExpr: Expr,
  fields: Field[],
  st: St,
  api: {
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], BoundErr>;
    passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, BoundErr>;
  } & A,
) => Result<St, BoundErr> = _curry(
  5,
  <A>(
    tagName: string,
    tagExpr: Expr,
    fields: Field[],
    st: St,
    api: {
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], BoundErr>;
      passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, BoundErr>;
    } & A,
  ) => {
    if (tagName === "Fragment") {
      return inferFragmentFields(fields, st, api);
    } else {
      const $match = _Map_get(tagName, intrinsicElements);
      switch ($match._tag) {
        case "Some": {
          const { value: schema } = $match;
          return inferIntrinsicFields(
            tagName,
            fields,
            st,
            api,
            Some(schema) as Option<Map<string, string>>,
          );
        }
        case "None": {
          return _Str_contains("-", tagName)
            ? inferIntrinsicFields(tagName, fields, st, api, None as Option<Map<string, string>>)
            : (unknownTagErr(tagName, exprSpan(tagExpr)) as Result<St, BoundErr>);
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
  },
);
/**
 * Each attribute of a component tag hovers with the prop type it fills.
 */
const noteComponentProps = (propsExpr: Expr, expectedRow: Row, st: St): St => {
  const $match = propsExpr;
  switch ($match._tag) {
    case "ERecord": {
      const { fields } = $match;
      return reduce(
        _curry(2, (acc: St, f: Field) => {
          const $match$ = rowField(expectedRow, f.name);
          switch ($match$._tag) {
            case "Some": {
              const { value: t } = $match$;
              return noteProp(f, zonk(t, acc), acc);
            }
            case "None": {
              return acc;
            }
            default: {
              throw new Error("non-exhaustive match");
            }
          }
        }),
        st,
        fields,
      );
    }
    default: {
      return st;
    }
  }
};
const inferJsxCall: <A>(
  tagExpr: Expr,
  propsExpr: Expr,
  restArgs: Expr[],
  st: St,
  api: {
    passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, BoundErr>;
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], BoundErr>;
    inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], BoundErr>;
  } & A,
) => Result<[Ty, St], BoundErr> = _curry(
  5,
  <A>(
    tagExpr: Expr,
    propsExpr: Expr,
    restArgs: Expr[],
    st: St,
    api: {
      passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, BoundErr>;
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], BoundErr>;
      inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], BoundErr>;
    } & A,
  ) =>
    _Result_flatMap(
      ([tagT, st1]: [Ty, St]) =>
        _Result_flatMap(
          ([propsT, st2]: [Ty, St]) =>
            _Result_flatMap(
              (st3: St) => {
                const zonkedTag: Ty = zonk(tagT, st3);
                const $match = zonkedTag;
                switch ($match._tag) {
                  case "TyFn": {
                    const { from, to } = $match;
                    const $match$ = from;
                    switch ($match$._tag) {
                      case "TyRecord": {
                        const { row: expectedRow } = $match$;
                        const propsForCheck: Ty = jsxPropsWithSynthesizedChildren(
                          propsT,
                          propsExpr,
                          expectedRow,
                          restArgs,
                        );
                        return _Result_map(
                          (st4: St) =>
                            _tuple(zonk(to, st4), noteComponentProps(propsExpr, expectedRow, st4)),
                          api.passTo(propsForCheck, from, st3, exprSpan(propsExpr)),
                        );
                      }
                      default: {
                        return Ok(_tuple(tPrim("VNode"), st3)) as Result<[Ty, St], BoundErr>;
                      }
                    }
                  }
                  default: {
                    const $match$ = tagExpr;
                    switch ($match$._tag) {
                      case "EStr": {
                        const { value: tagName } = $match$;
                        const $match$$ = propsExpr;
                        switch ($match$$._tag) {
                          case "ERecord": {
                            const { fields } = $match$$;
                            return _Result_map(
                              (st4: St) => _tuple(tPrim("VNode"), st4),
                              inferStringTag(tagName, tagExpr, fields, st3, api),
                            );
                          }
                          default: {
                            return Ok(_tuple(tPrim("VNode"), st3)) as Result<[Ty, St], BoundErr>;
                          }
                        }
                      }
                      default: {
                        return Ok(_tuple(tPrim("VNode"), st3)) as Result<[Ty, St], BoundErr>;
                      }
                    }
                  }
                }
              },
              inferJsxChildren(restArgs, st2, api),
            ),
          api.inferExpr(propsExpr, st1),
        ),
      api.inferExpr(tagExpr, st),
    ),
);
/**
 * Infer-call hook: claim `origin == Some("jsx")`; otherwise Ok(None).
 * `api.inferExpr` is `(expr, st) -> Result` — closes over Ctx so hooks stay
 * free of a recursive Ctx type (occurs-check).
 */
const inferJsxCallHook: <A, B>(
  _fn: A,
  args: Expr[],
  origin: Option<string>,
  st: St,
  api: {
    passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, BoundErr>;
    inferExpr: (a: Expr, b: St) => Result<[Ty, St], BoundErr>;
    inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], BoundErr>;
  } & B,
) => Result<Option<[Ty, St]>, BoundErr> = _curry(
  5,
  <A, B>(
    _fn: A,
    args: Expr[],
    origin: Option<string>,
    st: St,
    api: {
      passTo: (a: Ty, b: Ty, c: St, d: SpanAt) => Result<St, BoundErr>;
      inferExpr: (a: Expr, b: St) => Result<[Ty, St], BoundErr>;
      inferMixed: (a: Expr, b: (a: Ty) => boolean, c: St) => Result<[Ty, St], BoundErr>;
    } & B,
  ) => {
    const $match = origin;
    switch ($match._tag) {
      case "Some": {
        const { value: o } = $match;
        if (o === "jsx") {
          const $match$ = args;
          if ($match$.length >= 2) {
            const [tagExpr, propsExpr, ...rest] = $match$;
            return _Result_map(
              (r: [Ty, St]) => Some(r) as Option<[Ty, St]>,
              inferJsxCall(tagExpr, propsExpr, rest, st, api),
            );
          }
          return Ok(None as Option<[Ty, St]>) as Result<Option<[Ty, St]>, BoundErr>;
        } else {
          return Ok(None as Option<[Ty, St]>) as Result<Option<[Ty, St]>, BoundErr>;
        }
      }
      case "None": {
        return Ok(None as Option<[Ty, St]>) as Result<Option<[Ty, St]>, BoundErr>;
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const vnodeTs: <A>(api: { tsType: (a: Ty) => string } & A) => string = <A>(
  api: { tsType: (a: Ty) => string } & A,
) => {
  const printed: string = api.tsType(TyCon("VNode", [] as Ty[]));
  return printed === "VNode" ? "any" : printed;
};
/**
 * The final return of an arrow is `VNode`.
 */
const returnsVNode: (t: Ty) => boolean = (t: Ty) => {
  while (true) {
    {
      const $loopMatch = t;
      if (typeof $loopMatch === "object" && $loopMatch._tag === "TyFn") {
        const { to: toT } = $loopMatch;
        t = toT;
        continue;
      }
      if (
        typeof $loopMatch === "object" &&
        $loopMatch._tag === "TyCon" &&
        $loopMatch.name === "VNode"
      ) {
        return true;
      }
      return false;
    }
  }
};
const isComponentType: (t: Ty) => boolean = (t: Ty) => {
  const $match = t;
  switch ($match._tag) {
    case "TyFn": {
      const { to: toT } = $match;
      return returnsVNode(toT);
    }
    default: {
      return false;
    }
  }
};
/**
 * A lambda whose body is parser-synthesized JSX (ADR 0011 §5), for a binding
 * whose return has not pinned to `VNode` yet.
 */
const jsxBodied: (body: Expr) => boolean = (body: Expr) => {
  const $match = body;
  if (typeof $match === "object" && $match._tag === "ELambda") {
    const { body: inner } = $match;
    return jsxBodied(inner);
  }
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "Some" &&
    $match.origin.value === "jsx"
  ) {
    return true;
  }
  return false;
};
const isJsxComponentLambda: (value: Expr) => boolean = (value: Expr) => {
  const $match = value;
  switch ($match._tag) {
    case "ELambda": {
      const { body } = $match;
      return jsxBodied(body);
    }
    default: {
      return false;
    }
  }
};
const isHandlerLabel: (label: string) => boolean = (label: string) => {
  const third: boolean = _Option_exists((n: number) => n >= 65 && n <= 90, _Str_codeAt(2, label));
  return _Str_startsWith("on", label) && third;
};
const componentPropFieldTs: <A>(
  label: string,
  t: Ty,
  api: { tsType: (a: Ty) => string } & A,
) => string = _curry(3, <A>(label: string, t: Ty, api: { tsType: (a: Ty) => string } & A) => {
  const $match = t;
  if (typeof $match === "object" && $match._tag === "TyVar") {
    return isHandlerLabel(label) ? "() => void" : "unknown";
  }
  if (typeof $match === "object" && $match._tag === "TyCon" && $match.name === "VNode") {
    return vnodeTs(api);
  }
  return api.tsType(t);
});
const propFieldsFrom: <A>(
  row: Row,
  api: { tsType: (a: Ty) => string } & A,
  acc: string[],
) => [string[], boolean] = _curry(
  3,
  <A>(row: Row, api: { tsType: (a: Ty) => string } & A, acc: string[]) => {
    while (true) {
      {
        const $loopMatch = row;
        if (typeof $loopMatch === "object" && $loopMatch._tag === "RowExtend") {
          const { label, fieldType, optional, rest } = $loopMatch;
          const $recur0 = rest;
          const $recur1 = api;
          acc.push(
            `${label}${optional ? "?" : ""}: ${componentPropFieldTs(label, fieldType, api)}`,
          );
          row = $recur0;
          api = $recur1;
          continue;
        }
        if (typeof $loopMatch === "object" && $loopMatch._tag === "RowVar") {
          return _tuple(acc, true);
        }
        return _tuple(acc, false);
      }
    }
  },
);
const hasField = (fields: string[], name: string): boolean =>
  _Array_some(
    (f: string) => _Str_startsWith(`${name}:`, f) || _Str_startsWith(`${name}?:`, f),
    fields,
  );
/**
 * An open prop row takes the conventional host extras rather than an index
 * signature, which would fight `onX: () => void` under `--strict`.
 */
const componentPropsTs: <A>(row: Row, api: { tsType: (a: Ty) => string } & A) => string = _curry(
  2,
  <A>(row: Row, api: { tsType: (a: Ty) => string } & A) => {
    const [fields0, open] = propFieldsFrom(row, api, [] as string[]);
    const fields1: string[] =
      open && !hasField(fields0, "children") ? _Array_append("children?: any", fields0) : fields0;
    const fields: string[] =
      open && !hasField(fields1, "className")
        ? _Array_append("className?: string", fields1)
        : fields1;
    return length(fields) === 0 ? "{}" : `{ ${_Str_join("; ", fields)} }`;
  },
);
const componentPropsParamTs: <A>(
  t: Ty,
  api: { aliasOf: (a: Row) => Option<string>; tsType: (a: Ty) => string } & A,
) => string = _curry(
  2,
  <A>(t: Ty, api: { aliasOf: (a: Row) => Option<string>; tsType: (a: Ty) => string } & A) => {
    const $match = t;
    switch ($match._tag) {
      case "TyRecord": {
        const { row } = $match;
        const $match$ = api.aliasOf(row);
        switch ($match$._tag) {
          case "Some": {
            const { value: name } = $match$;
            return name;
          }
          case "None": {
            return componentPropsTs(row, api);
          }
          default: {
            throw new Error("non-exhaustive match");
          }
        }
      }
      case "TyVar": {
        return "Record<string, unknown>";
      }
      default: {
        return api.tsType(t);
      }
    }
  },
);
const extraParamTs: <A>(t: Ty, api: { tsType: (a: Ty) => string } & A) => string = _curry(
  2,
  <A>(t: Ty, api: { tsType: (a: Ty) => string } & A) => {
    const $match = t;
    if (typeof $match === "object" && $match._tag === "TyVar") {
      return "unknown";
    }
    if (typeof $match === "object" && $match._tag === "TyCon" && $match.name === "VNode") {
      return vnodeTs(api);
    }
    return api.tsType(t);
  },
);
/**
 * Params after `props`, for a component that takes more than one.
 */
const extraParamsFrom: <A>(
  t: Ty,
  api: { tsType: (a: Ty) => string } & A,
  i: number,
  acc: string[],
) => string[] = _curry(
  4,
  <A>(t: Ty, api: { tsType: (a: Ty) => string } & A, i: number, acc: string[]) => {
    while (true) {
      {
        const $loopMatch = t;
        if (typeof $loopMatch === "object" && $loopMatch._tag === "TyFn") {
          const { from: fromT, to: toT } = $loopMatch;
          const $recur0 = toT;
          const $recur1 = api;
          const $recur2 = i + 1;
          acc.push(`_${show(i)}: ${extraParamTs(fromT, api)}`);
          t = $recur0;
          api = $recur1;
          i = $recur2;
          continue;
        }
        return acc;
      }
    }
  },
);
/**
 * A multi-param component is `_curry`'d like any other function, so it takes
 * the core's `_Curry` form (ADR 0093), with the host's VNode spelling when set.
 */
const componentSig: <A>(
  t: Ty,
  api: { aliasOf: (a: Row) => Option<string>; tsType: (a: Ty) => string } & A,
) => string = _curry(
  2,
  <A>(t: Ty, api: { aliasOf: (a: Row) => Option<string>; tsType: (a: Ty) => string } & A) => {
    const $match = t;
    switch ($match._tag) {
      case "TyFn": {
        const { from: fromT, to: toT } = $match;
        const props: string = `props: ${componentPropsParamTs(fromT, api)}`;
        const extras: string[] = extraParamsFrom(toT, api, 1, [] as string[]);
        return length(extras) === 0
          ? `(${props}) => ${vnodeTs(api)}`
          : `_Curry<[${_Str_join(", ", _Array_concat([props], extras))}], ${vnodeTs(api)}>`;
      }
      default: {
        return `(props: Record<string, unknown>) => ${vnodeTs(api)}`;
      }
    }
  },
);
const componentBindingTs: <A>(
  value: Expr,
  t: Ty,
  api: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & A,
) => Option<string> = _curry(
  3,
  <A>(
    value: Expr,
    t: Ty,
    api: { tsType: (a: Ty) => string; aliasOf: (a: Row) => Option<string> } & A,
  ) => {
    const $match = t;
    if (
      typeof $match === "object" &&
      $match._tag === "TyCon" &&
      $match.name === "VNode" &&
      $match.args.length === 0
    ) {
      return Some(vnodeTs(api)) as Option<string>;
    }
    return isComponentType(t) || isJsxComponentLambda(value)
      ? (Some(componentSig(t, api)) as Option<string>)
      : (None as Option<string>);
  },
);

/**
 * The exact call shape the parser emits; anything else prints as a plain call.
 */
const jsxShape: (e: Expr) => Option<JsxShape> = (e: Expr) => {
  const $match = e;
  if (
    typeof $match === "object" &&
    $match._tag === "ECall" &&
    typeof $match.fn === "object" &&
    $match.fn._tag === "ERef" &&
    $match.fn.name === "h" &&
    $match.args.length === 3 &&
    typeof $match.args[1] === "object" &&
    $match.args[1]._tag === "ERecord" &&
    typeof $match.args[2] === "object" &&
    $match.args[2]._tag === "EArr" &&
    typeof $match.origin === "object" &&
    $match.origin._tag === "Some" &&
    $match.origin.value === "jsx"
  ) {
    const {
      args: [tag, { fields, spread }, { elements: children }],
    } = $match as Extract<Expr, { _tag: "ECall" }> & {
      fn: Extract<Extract<Expr, { _tag: "ECall" }>["fn"], { _tag: "ERef" }>;
      args: [
        Extract<Expr, { _tag: "ECall" }>["args"][number],
        Extract<Extract<Expr, { _tag: "ECall" }>["args"][number], { _tag: "ERecord" }>,
        Extract<Extract<Expr, { _tag: "ECall" }>["args"][number], { _tag: "EArr" }>,
      ];
      origin: Extract<Extract<Expr, { _tag: "ECall" }>["origin"], { _tag: "Some" }>;
    };
    return Some({
      tag: tag,
      fields: fields,
      spread: spread,
      children: children,
    }) as Option<JsxShape>;
  }
  return None as Option<JsxShape>;
};
const isFragment: (tag: Expr) => boolean = (tag: Expr) => {
  const $match = tag;
  if (typeof $match === "object" && $match._tag === "EStr" && $match.value === "Fragment") {
    return true;
  }
  return false;
};
const jsxTag = (tag: Expr, api: FormatApi): string => {
  const $match = tag;
  switch ($match._tag) {
    case "EStr": {
      const { value } = $match;
      return value;
    }
    default: {
      return api.flat(api.memberD(tag));
    }
  }
};
const jsxHoleD = (open: string, e: Expr, api: FormatApi): Doc =>
  cat([txt(open), api.exprD(e), txt("}")]);
/**
 * A valueless attribute parses to `true` spanning its own name, so the name
 * still reads back from the source; an explicit `={true}` does not.
 */
const jsxAttrD = (name: string, value: Expr, api: FormatApi): Doc => {
  const $match = value;
  if (typeof $match === "object" && $match._tag === "EBool" && $match.value === true) {
    const { span: sp } = $match;
    return api.sourceText(sp.start, sp.end) === name
      ? txt(name)
      : jsxHoleD(`${name}={`, value, api);
  }
  if (typeof $match === "object" && $match._tag === "EStr") {
    const { value: v } = $match;
    return txt(`${name}=${api.strLit(v)}`);
  }
  return jsxHoleD(`${name}={`, value, api);
};
const jsxOpenD = (tag: string, attrs: Doc[], selfClosing: boolean): Doc =>
  length(attrs) === 0
    ? txt(selfClosing ? `<${tag} />` : `<${tag}>`)
    : group(
        cat([
          txt(`<${tag}`),
          indent(cat(map((attr: Doc) => cat([line, attr]), attrs))),
          selfClosing ? line : softline,
          txt(selfClosing ? "/>" : ">"),
        ]),
      );
/**
 * A hole between two tags. A comment stays inside it, also one that is on a part
 * of `e`: outside, it is text.
 */
const jsxChildHoleD = (open: string, e: Expr, api: FormatApi): Doc => {
  const doc: Doc = api.exprD(e);
  return api.commented(e) || endsInSuffix(doc)
    ? cat([txt(open), indent(cat([hardline, doc])), hardline, txt("}")])
    : cat([txt(open), doc, txt("}")]);
};
const Blank: Edge = { _tag: "Blank" };
const Tight: Edge = { _tag: "Tight" };
const Open: Edge = { _tag: "Open" };

const solidChild: (doc: Doc) => JsxChild = (doc: Doc) => ({
  doc: doc,
  lead: Open as Edge,
  trail: Open as Edge,
});
/**
 * The source of a text child. A string in a hole is the same node, but only
 * text comes directly after the end of a tag or of a hole.
 */
const jsxTextSource = (e: Expr, api: FormatApi): Option<string> => {
  const $match = e;
  switch ($match._tag) {
    case "EStr": {
      const { span: sp } = $match;
      const $match$ = api.sourceText(sp.start - 1, sp.start);
      if ($match$ === ">") {
        return Some(api.sourceText(sp.start, sp.end)) as Option<string>;
      }
      if ($match$ === "}") {
        return Some(api.sourceText(sp.start, sp.end)) as Option<string>;
      }
      return None as Option<string>;
    }
    default: {
      return None as Option<string>;
    }
  }
};
const blankAt = (i: number, s: string): boolean => _Option_exists(isBlank, _Str_get(i, s));
/**
 * The end of a text that `text` has at `i`, and `raw` at `j`.
 */
const edgeAt = (text: string, i: number, raw: string, j: number): Edge =>
  blankAt(i, text)
    ? (Blank as Edge)
    : _Option_contains("\n", _Str_get(j, raw))
      ? (Open as Edge)
      : (Tight as Edge);
/**
 * Text wraps only at a single space between two words: a line break there reads
 * back as that space.
 */
const jsxTextD: (raw: string) => JsxChild = (raw: string) => {
  const text: string = joinLines(raw);
  const words: string[] = _Str_split(" ", text);
  const solid: (a: number) => boolean = (i: number) =>
    _Option_exists(
      (w: string) => w !== "" && !blankAt(0, w) && !blankAt(_Str_length(w) - 1, w),
      _Array_get(i, words),
    );
  return {
    doc: cat(
      _Array_flatMap(
        (i: number) => {
          const word: Doc = txt(_Option_unwrapOr("", _Array_get(i, words)));
          return i === 0 ? [word] : [solid(i - 1) && solid(i) ? wrap : txt(" "), word];
        },
        _Array_range(0, length(words)),
      ),
    ),
    lead: edgeAt(text, 0, raw, pastBlanks(raw, 0, 1)),
    trail: edgeAt(text, _Str_length(text) - 1, raw, pastBlanks(raw, _Str_length(raw) - 1, -1)),
  };
};
const jsxChildD = (child: SeqElem, api: FormatApi): JsxChild => {
  const $match = child;
  switch ($match._tag) {
    case "SEExpr": {
      const { expr: e } = $match;
      const $match$ = jsxTextSource(e, api);
      switch ($match$._tag) {
        case "Some": {
          const { value: raw } = $match$;
          return jsxTextD(raw);
        }
        case "None": {
          return solidChild(
            _Option_isSome(jsxShape(e)) && !api.commented(e)
              ? api.exprD(e)
              : jsxChildHoleD("{", e, api),
          );
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    }
    case "SESpread": {
      const { expr: e } = $match;
      return solidChild(jsxChildHoleD("{...", e, api));
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * The break between two ends that meet.
 */
const jsxBreakD = (before: Edge, after: Edge): Doc => {
  const $match = _tuple(before, after);
  if (typeof $match[0] === "object" && $match[0]._tag === "Blank") {
    return txt("");
  }
  if (typeof $match[1] === "object" && $match[1]._tag === "Blank") {
    return txt("");
  }
  if (
    typeof $match[0] === "object" &&
    $match[0]._tag === "Open" &&
    typeof $match[1] === "object" &&
    $match[1]._tag === "Open"
  ) {
    return softline;
  }
  return softWrap;
};
/**
 * The break next to the tag around the children: a text there takes a line of
 * its own.
 */
const jsxOuterBreakD: (edge: Edge) => Doc = (edge: Edge) => {
  const $match = edge;
  switch ($match._tag) {
    case "Blank": {
      return txt("");
    }
    default: {
      return softline;
    }
  }
};
const jsxChildrenD: (children: JsxChild[]) => Doc = (children: JsxChild[]) => {
  const at: (a: number) => Option<JsxChild> = (i: number) => _Array_get(i, children);
  const trailAt: (a: number) => Option<Edge> = (i: number) =>
    _Option_map((c: JsxChild) => c.trail, at(i));
  const breakBefore: (a: number, b: JsxChild) => Doc = (i: number, child: JsxChild) => {
    const $match = trailAt(i - 1);
    switch ($match._tag) {
      case "Some": {
        const { value: edge } = $match;
        return jsxBreakD(edge, child.lead);
      }
      case "None": {
        return jsxOuterBreakD(child.lead);
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  };
  const last: Edge = _Option_unwrapOr(Open as Edge, trailAt(length(children) - 1));
  return cat([
    indent(
      cat(
        _Array_flatMap(
          (i: number) => {
            const $match = at(i);
            switch ($match._tag) {
              case "Some": {
                const { value: child } = $match;
                return [breakBefore(i, child), child.doc];
              }
              case "None": {
                return [] as Doc[];
              }
              default: {
                throw new Error("non-exhaustive match");
              }
            }
          },
          _Array_range(0, length(children)),
        ),
      ),
    ),
    jsxOuterBreakD(last),
  ]);
};
const jsxAttrsD = (shape: JsxShape, api: FormatApi): Doc[] => {
  const spreadD: Doc[] = _Option_match(
    shape.spread,
    () => [] as Doc[],
    (sp) => [jsxHoleD("{...", sp, api)],
  );
  return _Array_concat(
    spreadD,
    map((f: Field) => jsxAttrD(f.name, f.value, api), shape.fields),
  );
};
const formatJsx$ = (e: Expr, api: FormatApi): Option<Doc> => {
  const $match = jsxShape(e);
  switch ($match._tag) {
    case "None": {
      return None as Option<Doc>;
    }
    case "Some": {
      const { value: shape } = $match;
      const fragment: boolean = isFragment(shape.tag);
      const tag: string = fragment ? "" : jsxTag(shape.tag, api);
      const attrs: Doc[] = jsxAttrsD(shape, api);
      return length(shape.children) === 0 && !fragment
        ? (Some(jsxOpenD(tag, attrs, true)) as Option<Doc>)
        : (Some(
            group(
              cat([
                fragment ? txt("<>") : jsxOpenD(tag, attrs, false),
                jsxChildrenD(map((c: SeqElem) => jsxChildD(c, api), shape.children)),
                txt(fragment ? "</>" : `</${tag}>`),
              ]),
            ),
          ) as Option<Doc>);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Re-fold a parser-produced `h(tag, props, children)` into a tag; a
 * hand-written `h(...)` has no `jsx` origin and keeps call formatting.
 */
const formatJsx: _Curry<[e: Expr, api: FormatApi], Option<Doc>> = _curry(2, formatJsx$);
export const jsxPlugin = {
  name: "jsx",
  parse: Some(parseJsxAtom),
  inferCall: Some(inferJsxCallHook),
  format: None,
  formatDoc: Some(formatJsx) as Option<(a: Expr, b: FormatApi) => Option<Doc>>,
  dtsBinding: None,
  bindingType: Some(componentBindingTs),
  typeNames: [_tuple("VNode", "any")],
};
