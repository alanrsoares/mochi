import type { LocTok, Tok } from "../lexer/lexer";
import type { Name, Span } from "../ast/ast";
import type { SpanAt } from "../infer/types";

export type PErr = { message: string; start: number; end: number };

import type { Option, Result, _Curry } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_append,
  _Array_get,
  _Option_exists,
  _Option_unwrapOr,
  _Result_flatMap,
  _Result_map,
  _Str_codeAt,
  _curry,
  _tuple,
  eq,
  lt,
  show,
} from "@mochi-lang/compiler/runtime";

import {
  TLet,
  TType,
  TExtern,
  TSwitch,
  TLoop,
  TRecur,
  TDo,
  TImport,
  TExport,
  TEq,
  TArrow,
  TTarrow,
  TPipe,
  TConcat,
  TBar,
  TLparen,
  TRparen,
  TLbrace,
  TRbrace,
  TLbracket,
  TRbracket,
  TSpread,
  TPlus,
  TMinus,
  TStar,
  TSlash,
  TPercent,
  TAt,
  THash,
  TTilde,
  TDot,
  TColon,
  TQuestion,
  TEqeq,
  TNeq,
  TLte,
  TGte,
  TLt,
  TGt,
  TAndand,
  TOror,
  TBang,
  TBacktick,
  TComma,
  TSemi,
  TNum,
  TBool,
  TStr,
  TTmplStart,
  TTmplMid,
  TTmplEnd,
  TId,
  TJsxText,
  TEof,
} from "../lexer/lexer";

/**
 * A token as an error message names it: its text in the source, or its kind.
 */
export const tokName: (t: Tok) => string = (t: Tok) => {
  const $match = t;
  switch ($match._tag) {
    case "TLet": {
      return "'let'";
    }
    case "TType": {
      return "'type'";
    }
    case "TExtern": {
      return "'extern'";
    }
    case "TSwitch": {
      return "'switch'";
    }
    case "TLoop": {
      return "'loop'";
    }
    case "TRecur": {
      return "'recur'";
    }
    case "TDo": {
      return "'do'";
    }
    case "TImport": {
      return "'import'";
    }
    case "TExport": {
      return "'export'";
    }
    case "TEq": {
      return "'='";
    }
    case "TArrow": {
      return "'=>'";
    }
    case "TTarrow": {
      return "'->'";
    }
    case "TPipe": {
      return "'|>'";
    }
    case "TConcat": {
      return "'++'";
    }
    case "TBar": {
      return "'|'";
    }
    case "TLparen": {
      return "'('";
    }
    case "TRparen": {
      return "')'";
    }
    case "TLbrace": {
      return "'{'";
    }
    case "TRbrace": {
      return "'}'";
    }
    case "TLbracket": {
      return "'['";
    }
    case "TRbracket": {
      return "']'";
    }
    case "TSpread": {
      return "'...'";
    }
    case "TPlus": {
      return "'+'";
    }
    case "TMinus": {
      return "'-'";
    }
    case "TStar": {
      return "'*'";
    }
    case "TSlash": {
      return "'/'";
    }
    case "TPercent": {
      return "'%'";
    }
    case "TAt": {
      return "'@'";
    }
    case "THash": {
      return "'#'";
    }
    case "TTilde": {
      return "'~'";
    }
    case "TDot": {
      return "'.'";
    }
    case "TColon": {
      return "':'";
    }
    case "TQuestion": {
      return "'?'";
    }
    case "TEqeq": {
      return "'=='";
    }
    case "TNeq": {
      return "'!='";
    }
    case "TLte": {
      return "'<='";
    }
    case "TGte": {
      return "'>='";
    }
    case "TLt": {
      return "'<'";
    }
    case "TGt": {
      return "'>'";
    }
    case "TAndand": {
      return "'&&'";
    }
    case "TOror": {
      return "'||'";
    }
    case "TBang": {
      return "'!'";
    }
    case "TBacktick": {
      return "'`'";
    }
    case "TComma": {
      return "','";
    }
    case "TSemi": {
      return "';'";
    }
    case "TNum": {
      const { raw } = $match;
      return `'${raw}'`;
    }
    case "TBool": {
      const { value } = $match;
      return `'${show(value)}'`;
    }
    case "TStr": {
      return "string";
    }
    case "TTmplStart": {
      return "template string";
    }
    case "TTmplMid": {
      return "'}'";
    }
    case "TTmplEnd": {
      return "'}'";
    }
    case "TId": {
      const { value: name } = $match;
      return `'${name}'`;
    }
    case "TJsxText": {
      return "text";
    }
    case "TEof": {
      return "end of file";
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * The stream is TEof-terminated, so the fallback is unreachable in practice.
 */
const eofTok = { tok: TEof as Tok, start: 0, end: 0, doc: None };
const tokAt$ = (toks: LocTok[], i: number): LocTok => _Option_unwrapOr(eofTok, _Array_get(i, toks));
export const tokAt: _Curry<[toks: LocTok[], i: number], LocTok> = _curry(2, tokAt$);
export const spanOf: <C>(lt: { end: number; start: number } & C) => SpanAt = <C>(
  lt: { end: number; start: number } & C,
) => ({ start: lt.start, end: lt.end });
export const spanning: <C, D>(a: { start: number } & C, b: { end: number } & D) => SpanAt = _curry(
  2,
  <C, D>(a: { start: number } & C, b: { end: number } & D) => ({ start: a.start, end: b.end }),
);
/**
 * Span from a start marker to the last consumed token (TS `to(start)`).
 */
export const toEnd: <C>(start: { start: number } & C, toks: LocTok[], pos: number) => SpanAt =
  _curry(3, <C>(start: { start: number } & C, toks: LocTok[], pos: number) => ({
    start: start.start,
    end: tokAt$(toks, pos - 1).end,
  }));
export const errAt: <D, E>(
  message: string,
  lt: { end: number; start: number } & E,
) => Result<D, PErr> = _curry(
  2,
  <D, E>(message: string, lt: { end: number; start: number } & E) =>
    Err({ message: message, start: lt.start, end: lt.end }) as Result<D, PErr>,
);
const expectTok$ = (t: Tok, toks: LocTok[], pos: number): Result<number, PErr> => {
  const lt = tokAt$(toks, pos);
  return eq(lt.tok, t)
    ? (Ok(pos + 1) as Result<number, PErr>)
    : (errAt(`expected ${tokName(t)}, got ${tokName(lt.tok)}`, lt) as Result<number, PErr>);
};
export const expectTok: _Curry<
  [t: Tok, toks: LocTok[], pos: number],
  Result<number, PErr>
> = _curry(3, expectTok$);
const expectLetName$ = (toks: LocTok[], pos: number): Result<[Name, number], PErr> =>
  tokAt$(toks, pos).tok._tag === "TLbracket"
    ? (errAt(
        "an array can have another length, so `let` takes no array pattern: write `switch xs { | [a, b] => … | _ => … }`",
        tokAt$(toks, pos),
      ) as Result<[Name, number], PErr>)
    : expectId$(toks, pos);
/**
 * The name after `let`. An array can be shorter than a pattern, so none fits here.
 */
export const expectLetName: _Curry<
  [toks: LocTok[], pos: number],
  Result<[Name, number], PErr>
> = _curry(2, expectLetName$);
const expectId$ = (toks: LocTok[], pos: number): Result<[Name, number], PErr> => {
  const lt = tokAt$(toks, pos);
  const $match = lt.tok;
  switch ($match._tag) {
    case "TId": {
      const { value: name } = $match;
      return Ok(_tuple({ name: name, span: spanOf(lt) }, pos + 1)) as Result<[Name, number], PErr>;
    }
    default: {
      const t = $match;
      return errAt(`expected a name, got ${tokName(t)}`, lt) as Result<[Name, number], PErr>;
    }
  }
};
export const expectId: _Curry<[toks: LocTok[], pos: number], Result<[Name, number], PErr>> = _curry(
  2,
  expectId$,
);
/**
 * The word a keyword token was written as, or `None` if `t` is not a keyword.
 * Mirrors `lexer.ts`'s `keywordText` (ADR 0077). `true` and `false` are here
 * too: a styled-cva variant has them as keys.
 */
export const keywordText: (t: Tok) => Option<string> = (t: Tok) => {
  const $match = t;
  switch ($match._tag) {
    case "TLet": {
      return Some("let") as Option<string>;
    }
    case "TType": {
      return Some("type") as Option<string>;
    }
    case "TExtern": {
      return Some("extern") as Option<string>;
    }
    case "TSwitch": {
      return Some("switch") as Option<string>;
    }
    case "TLoop": {
      return Some("loop") as Option<string>;
    }
    case "TRecur": {
      return Some("recur") as Option<string>;
    }
    case "TDo": {
      return Some("do") as Option<string>;
    }
    case "TImport": {
      return Some("import") as Option<string>;
    }
    case "TExport": {
      return Some("export") as Option<string>;
    }
    case "TBool": {
      const { value } = $match;
      return Some(value ? "true" : "false") as Option<string>;
    }
    default: {
      return None as Option<string>;
    }
  }
};
const expectLabel$ = (toks: LocTok[], pos: number): Result<[Name, number], PErr> => {
  const lt = tokAt$(toks, pos);
  const $match = keywordText(lt.tok);
  switch ($match._tag) {
    case "Some": {
      const { value: name } = $match;
      return Ok(_tuple({ name: name, span: spanOf(lt) }, pos + 1)) as Result<[Name, number], PErr>;
    }
    case "None": {
      return expectId$(toks, pos);
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
/**
 * Label in JSX attrs / record fields / `.field` projection: `tone` or `$tone`
 * (styled-cva). Since ADR 0047 `$` is an ordinary identifier char, so a plain
 * label is just an id — the name survives as a seam because `parser.ts` exposes
 * it to plugins. A keyword is also a label (ADR 0077): nothing here can start a
 * statement or an expression, so `{ type: 1 }` and `x.type` are unambiguous.
 */
export const expectLabel: _Curry<
  [toks: LocTok[], pos: number],
  Result<[Name, number], PErr>
> = _curry(2, expectLabel$);
const expectStr$ = (toks: LocTok[], pos: number): Result<[string, number], PErr> => {
  const lt = tokAt$(toks, pos);
  const $match = lt.tok;
  switch ($match._tag) {
    case "TStr": {
      const { value } = $match;
      return Ok(_tuple(value, pos + 1)) as Result<[string, number], PErr>;
    }
    default: {
      const t = $match;
      return errAt(`expected a string, got ${tokName(t)}`, lt) as Result<[string, number], PErr>;
    }
  }
};
export const expectStr: _Curry<
  [toks: LocTok[], pos: number],
  Result<[string, number], PErr>
> = _curry(2, expectStr$);
const expectWord$ = (
  word: string,
  where: string,
  toks: LocTok[],
  pos: number,
): Result<number, PErr> =>
  _Result_flatMap(
    ([kw, p]) =>
      kw.name === word
        ? (Ok(p) as Result<number, PErr>)
        : (errAt(`expected '${word}' ${where}, got '${kw.name}'`, tokAt$(toks, p)) as Result<
            number,
            PErr
          >),
    expectId$(toks, pos),
  );
/**
 * Consume a contextual keyword, such as `in` or `from`. It lexes as an
 * identifier; `where` completes the message.
 */
export const expectWord: _Curry<
  [word: string, where: string, toks: LocTok[], pos: number],
  Result<number, PErr>
> = _curry(4, expectWord$);
export const isUpper: (s: string) => boolean = (s: string) =>
  _Option_exists((n: number) => n >= 65 && n <= 90, _Str_codeAt(0, s));
/**
 * `item (, item)*` and then `close`, which it consumes. `acc` holds the items
 * the caller has already read.
 */
export const sepTo: <B>(
  close: Tok,
  parseItem: (a: LocTok[], b: number) => Result<[B, number], PErr>,
  toks: LocTok[],
  pos: number,
  acc: B[],
) => Result<[B[], number], PErr> = _curry(
  5,
  <B>(
    close: Tok,
    parseItem: (a: LocTok[], b: number) => Result<[B, number], PErr>,
    toks: LocTok[],
    pos: number,
    acc: B[],
  ) =>
    _Result_flatMap(
      ([item, p]) =>
        ((items) =>
          tokAt$(toks, p).tok._tag === "TComma"
            ? sepTo(close, parseItem, toks, p + 1, items)
            : _Result_map((p2: number) => _tuple(items, p2), expectTok$(close, toks, p)))(
          _Array_append(item, acc),
        ),
      parseItem(toks, pos),
    ),
);
/**
 * Like `sepTo`, but the list may be empty.
 */
export const listTo: <B>(
  close: Tok,
  parseItem: (a: LocTok[], b: number) => Result<[B, number], PErr>,
  toks: LocTok[],
  pos: number,
) => Result<[B[], number], PErr> = _curry(
  4,
  <B>(
    close: Tok,
    parseItem: (a: LocTok[], b: number) => Result<[B, number], PErr>,
    toks: LocTok[],
    pos: number,
  ) =>
    eq(tokAt$(toks, pos).tok, close)
      ? (Ok(_tuple([] as B[], pos + 1)) as Result<[B[], number], PErr>)
      : sepTo(close, parseItem, toks, pos, [] as B[]),
);
/**
 * An item parser that also needs the plugin hooks, for `sepTo` and `listTo`.
 * A lambda in its place would lose the item type in the emitted TypeScript.
 */
export const hooked: <A, B, C, D>(
  parseItem: (a: A, b: B, c: C) => D,
  hooks: C,
) => (toks: A, pos: B) => D = _curry(
  4,
  <A, B, C, D>(parseItem: (a: A, b: B, c: C) => D, hooks: C, toks: A, pos: B) =>
    parseItem(toks, pos, hooks),
);
