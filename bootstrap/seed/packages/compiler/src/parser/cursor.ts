import type { LocTok, Tok } from "../lexer/lexer";
import type { Name, Span } from "../ast/ast";
import type { SpanAt } from "../infer/types";

export type PErr = { message: string; start: number; end: number };

import type { Option, Result, _Curry } from "@mochi/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_append,
  _Array_get,
  _Option_exists,
  _Option_match,
  _Option_unwrapOr,
  _Result_flatMap,
  _Str_codeAt,
  _curry,
  _keyOf,
  _tuple,
  eq,
  lt,
} from "@mochi/compiler/runtime";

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
  TEof,
} from "../lexer/lexer";

/**
 * The TS `t` tag of a token — error messages must match the TS parser's.
 */
export const tokName: (t: Tok) => string = (t: Tok) => {
  const $match = t;
  switch ($match._tag) {
    case "TLet": {
      return "let";
    }
    case "TType": {
      return "type";
    }
    case "TExtern": {
      return "extern";
    }
    case "TSwitch": {
      return "switch";
    }
    case "TLoop": {
      return "loop";
    }
    case "TRecur": {
      return "recur";
    }
    case "TDo": {
      return "do";
    }
    case "TImport": {
      return "import";
    }
    case "TExport": {
      return "export";
    }
    case "TEq": {
      return "eq";
    }
    case "TArrow": {
      return "arrow";
    }
    case "TTarrow": {
      return "tarrow";
    }
    case "TPipe": {
      return "pipe";
    }
    case "TConcat": {
      return "concat";
    }
    case "TBar": {
      return "bar";
    }
    case "TLparen": {
      return "lparen";
    }
    case "TRparen": {
      return "rparen";
    }
    case "TLbrace": {
      return "lbrace";
    }
    case "TRbrace": {
      return "rbrace";
    }
    case "TLbracket": {
      return "lbracket";
    }
    case "TRbracket": {
      return "rbracket";
    }
    case "TSpread": {
      return "spread";
    }
    case "TPlus": {
      return "plus";
    }
    case "TMinus": {
      return "minus";
    }
    case "TStar": {
      return "star";
    }
    case "TSlash": {
      return "slash";
    }
    case "TPercent": {
      return "percent";
    }
    case "TAt": {
      return "at";
    }
    case "THash": {
      return "hash";
    }
    case "TTilde": {
      return "tilde";
    }
    case "TDot": {
      return "dot";
    }
    case "TColon": {
      return "colon";
    }
    case "TQuestion": {
      return "question";
    }
    case "TEqeq": {
      return "eqeq";
    }
    case "TNeq": {
      return "neq";
    }
    case "TLte": {
      return "lte";
    }
    case "TGte": {
      return "gte";
    }
    case "TLt": {
      return "lt";
    }
    case "TGt": {
      return "gt";
    }
    case "TAndand": {
      return "andand";
    }
    case "TOror": {
      return "oror";
    }
    case "TBang": {
      return "bang";
    }
    case "TBacktick": {
      return "backtick";
    }
    case "TComma": {
      return "comma";
    }
    case "TSemi": {
      return "semi";
    }
    case "TNum": {
      return "num";
    }
    case "TBool": {
      return "bool";
    }
    case "TStr": {
      return "str";
    }
    case "TTmplStart": {
      return "tmplstart";
    }
    case "TTmplMid": {
      return "tmplmid";
    }
    case "TTmplEnd": {
      return "tmplend";
    }
    case "TId": {
      return "id";
    }
    case "TEof": {
      return "eof";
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
      return errAt(`expected id, got ${tokName(t)}`, lt) as Result<[Name, number], PErr>;
    }
  }
};
export const expectId: _Curry<[toks: LocTok[], pos: number], Result<[Name, number], PErr>> = _curry(
  2,
  expectId$,
);
/**
 * The word a keyword token was written as, or `None` if `t` is not a keyword.
 * Mirrors `lexer.ts`'s `keywordText` (ADR 0077). `TBool` stays out: it carries
 * a value rather than a spelling, so `true`/`false` are not labels.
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
    default: {
      return None as Option<string>;
    }
  }
};
const expectLabel$ = (toks: LocTok[], pos: number): Result<[Name, number], PErr> => {
  const lt = tokAt$(toks, pos);
  return _Option_match(
    keywordText(lt.tok),
    () => expectId$(toks, pos),
    (name) => Ok(_tuple({ name: name, span: spanOf(lt) }, pos + 1)) as Result<[Name, number], PErr>,
  );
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
      return errAt(`expected str, got ${tokName(t)}`, lt) as Result<[string, number], PErr>;
    }
  }
};
export const expectStr: _Curry<
  [toks: LocTok[], pos: number],
  Result<[string, number], PErr>
> = _curry(2, expectStr$);
const expectIn$ = (toks: LocTok[], pos: number): Result<number, PErr> =>
  _Result_flatMap(
    ([kw, p]) =>
      kw.name === "in"
        ? (Ok(p) as Result<number, PErr>)
        : (errAt(`expected 'in' after let binding, got '${kw.name}'`, tokAt$(toks, p)) as Result<
            number,
            PErr
          >),
    expectId$(toks, pos),
  );
/**
 * Consume the contextual `in` keyword after a let binding's value.
 */
export const expectIn: _Curry<[toks: LocTok[], pos: number], Result<number, PErr>> = _curry(
  2,
  expectIn$,
);
export const isUpper: (s: string) => boolean = (s: string) =>
  _Option_exists((n: number) => n >= 65 && n <= 90, _Str_codeAt(0, s));
/**
 * `item (, item)*` — at least one item; the caller peeks the closer for empty.
 */
export const sepBy: <B, C>(
  parseItem: (a: LocTok[], b: number) => Result<[B, number], C>,
  toks: LocTok[],
  pos: number,
  acc: B[],
) => Result<[B[], number], C> = _curry(
  4,
  <B, C>(
    parseItem: (a: LocTok[], b: number) => Result<[B, number], C>,
    toks: LocTok[],
    pos: number,
    acc: B[],
  ) =>
    _Result_flatMap(
      ([item, p]: [B, number]) => {
        const items = _Array_append(item, acc);
        return tokAt$(toks, p).tok._tag === "TComma"
          ? sepBy(parseItem, toks, p + 1, items)
          : (Ok(_tuple(items, p)) as Result<[B[], number], C>);
      },
      parseItem(toks, pos),
    ),
);
/**
 * Like `sepBy`, but `parseItem` takes `(toks, pos, hooks)` — used when the
 * item parser needs the plugin hook list (avoids a `_curry`-wrapped lambda
 * that would erase the element type under `tsc --strict`).
 */
export const sepByH: <B, C, D>(
  parseItem: (a: LocTok[], b: number, c: B) => Result<[C, number], D>,
  toks: LocTok[],
  pos: number,
  acc: C[],
  hooks: B,
) => Result<[C[], number], D> = _curry(
  5,
  <B, C, D>(
    parseItem: (a: LocTok[], b: number, c: B) => Result<[C, number], D>,
    toks: LocTok[],
    pos: number,
    acc: C[],
    hooks: B,
  ) =>
    _Result_flatMap(
      ([item, p]: [C, number]) => {
        const items = _Array_append(item, acc);
        return tokAt$(toks, p).tok._tag === "TComma"
          ? sepByH(parseItem, toks, p + 1, items, hooks)
          : (Ok(_tuple(items, p)) as Result<[C[], number], D>);
      },
      parseItem(toks, pos, hooks),
    ),
);
/**
 * A possibly-empty comma list ended by `close`; does NOT consume the closer.
 */
export const listUntil: <B, C>(
  close: Tok,
  parseItem: (a: LocTok[], b: number) => Result<[B, number], C>,
  toks: LocTok[],
  pos: number,
) => Result<[B[], number], C> = _curry(
  4,
  <B, C>(
    close: Tok,
    parseItem: (a: LocTok[], b: number) => Result<[B, number], C>,
    toks: LocTok[],
    pos: number,
  ) =>
    eq(tokAt$(toks, pos).tok, close)
      ? (Ok(_tuple([] as B[], pos)) as Result<[B[], number], C>)
      : sepBy(parseItem, toks, pos, [] as B[]),
);
export const listUntilH: <B, C, D>(
  close: Tok,
  parseItem: (a: LocTok[], b: number, c: B) => Result<[C, number], D>,
  toks: LocTok[],
  pos: number,
  hooks: B,
) => Result<[C[], number], D> = _curry(
  5,
  <B, C, D>(
    close: Tok,
    parseItem: (a: LocTok[], b: number, c: B) => Result<[C, number], D>,
    toks: LocTok[],
    pos: number,
    hooks: B,
  ) =>
    eq(tokAt$(toks, pos).tok, close)
      ? (Ok(_tuple([] as C[], pos)) as Result<[C[], number], D>)
      : sepByH(parseItem, toks, pos, [] as C[], hooks),
);
