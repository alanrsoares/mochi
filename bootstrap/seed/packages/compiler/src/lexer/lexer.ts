/**
 * Shared with parser.mochi and plugins/jsx.mochi — one declaration, not
 * three structurally-equal ones.
 */
export type Tok =
  | { _tag: "TLet" }
  | { _tag: "TType" }
  | { _tag: "TExtern" }
  | { _tag: "TSwitch" }
  | { _tag: "TLoop" }
  | { _tag: "TRecur" }
  | { _tag: "TDo" }
  | { _tag: "TImport" }
  | { _tag: "TExport" }
  | { _tag: "TEq" }
  | { _tag: "TArrow" }
  | { _tag: "TTarrow" }
  | { _tag: "TPipe" }
  | { _tag: "TConcat" }
  | { _tag: "TBar" }
  | { _tag: "TLparen" }
  | { _tag: "TRparen" }
  | { _tag: "TLbrace" }
  | { _tag: "TRbrace" }
  | { _tag: "TLbracket" }
  | { _tag: "TRbracket" }
  | { _tag: "TSpread" }
  | { _tag: "TPlus" }
  | { _tag: "TMinus" }
  | { _tag: "TStar" }
  | { _tag: "TSlash" }
  | { _tag: "TPercent" }
  | { _tag: "TAt" }
  | { _tag: "THash" }
  | { _tag: "TTilde" }
  | { _tag: "TDot" }
  | { _tag: "TColon" }
  | { _tag: "TQuestion" }
  | { _tag: "TEqeq" }
  | { _tag: "TNeq" }
  | { _tag: "TLte" }
  | { _tag: "TGte" }
  | { _tag: "TLt" }
  | { _tag: "TGt" }
  | { _tag: "TAndand" }
  | { _tag: "TOror" }
  | { _tag: "TBang" }
  | { _tag: "TBacktick" }
  | { _tag: "TComma" }
  | { _tag: "TSemi" }
  | { _tag: "TNum"; value: number; raw: string }
  | { _tag: "TBool"; value: boolean }
  | { _tag: "TStr"; value: string }
  | { _tag: "TTmplStart"; value: string }
  | { _tag: "TTmplMid"; value: string }
  | { _tag: "TTmplEnd"; value: string }
  | { _tag: "TId"; value: string }
  | { _tag: "TJsxText"; value: string }
  | { _tag: "TEof" };
export type Comment =
  | { _tag: "DocLine"; text: string; stop: number }
  | { _tag: "PlainOwn"; stop: number }
  | { _tag: "Trailing"; stop: number };
export type TPart = { _tag: "PLit"; value: string } | { _tag: "PHole"; start: number; end: number };
export type LocTok = { tok: Tok; start: number; end: number; doc: Option<string> };
export type Mode =
  | { _tag: "MCode" }
  | { _tag: "MTag"; rest: Mode }
  | { _tag: "MCloseTag"; rest: Mode }
  | { _tag: "MText"; rest: Mode }
  | { _tag: "MHole"; depth: number; rest: Mode };

import type { Option, Result } from "@mochi-lang/compiler/runtime";

import {
  Err,
  None,
  Ok,
  Some,
  _Array_append,
  _Array_concat,
  _Array_flatMap,
  _Array_get,
  _Array_head,
  _Array_tail,
  _Array_take,
  _Option_contains,
  _Option_exists,
  _Option_mapOr,
  _Option_unwrapOr,
  _Result_map,
  _Set_fromArray,
  _Set_has,
  _Str_fromCode,
  _Str_get,
  _Str_join,
  _Str_length,
  _Str_slice,
  _Str_split,
  _Str_toNumber,
  _curry,
  eq,
  length,
  lt,
} from "@mochi-lang/compiler/runtime";

import { findHoleEnd, skipLineCommentTo, skipStringLiteral } from "./str-scan";
export const TLet: Tok = { _tag: "TLet" };
export const TType: Tok = { _tag: "TType" };
export const TExtern: Tok = { _tag: "TExtern" };
export const TSwitch: Tok = { _tag: "TSwitch" };
export const TLoop: Tok = { _tag: "TLoop" };
export const TRecur: Tok = { _tag: "TRecur" };
export const TDo: Tok = { _tag: "TDo" };
export const TImport: Tok = { _tag: "TImport" };
export const TExport: Tok = { _tag: "TExport" };
export const TEq: Tok = { _tag: "TEq" };
export const TArrow: Tok = { _tag: "TArrow" };
export const TTarrow: Tok = { _tag: "TTarrow" };
export const TPipe: Tok = { _tag: "TPipe" };
export const TConcat: Tok = { _tag: "TConcat" };
export const TBar: Tok = { _tag: "TBar" };
export const TLparen: Tok = { _tag: "TLparen" };
export const TRparen: Tok = { _tag: "TRparen" };
export const TLbrace: Tok = { _tag: "TLbrace" };
export const TRbrace: Tok = { _tag: "TRbrace" };
export const TLbracket: Tok = { _tag: "TLbracket" };
export const TRbracket: Tok = { _tag: "TRbracket" };
export const TSpread: Tok = { _tag: "TSpread" };
export const TPlus: Tok = { _tag: "TPlus" };
export const TMinus: Tok = { _tag: "TMinus" };
export const TStar: Tok = { _tag: "TStar" };
export const TSlash: Tok = { _tag: "TSlash" };
export const TPercent: Tok = { _tag: "TPercent" };
export const TAt: Tok = { _tag: "TAt" };
export const THash: Tok = { _tag: "THash" };
export const TTilde: Tok = { _tag: "TTilde" };
export const TDot: Tok = { _tag: "TDot" };
export const TColon: Tok = { _tag: "TColon" };
export const TQuestion: Tok = { _tag: "TQuestion" };
export const TEqeq: Tok = { _tag: "TEqeq" };
export const TNeq: Tok = { _tag: "TNeq" };
export const TLte: Tok = { _tag: "TLte" };
export const TGte: Tok = { _tag: "TGte" };
export const TLt: Tok = { _tag: "TLt" };
export const TGt: Tok = { _tag: "TGt" };
export const TAndand: Tok = { _tag: "TAndand" };
export const TOror: Tok = { _tag: "TOror" };
export const TBang: Tok = { _tag: "TBang" };
export const TBacktick: Tok = { _tag: "TBacktick" };
export const TComma: Tok = { _tag: "TComma" };
export const TSemi: Tok = { _tag: "TSemi" };
export const TNum = _curry(2, (value, raw) => ({ _tag: "TNum", value, raw })) as (
  value: number,
  raw: string,
) => Tok;
export const TBool = (value: boolean): Tok => ({ _tag: "TBool", value });
export const TStr = (value: string): Tok => ({ _tag: "TStr", value });
export const TTmplStart = (value: string): Tok => ({ _tag: "TTmplStart", value });
export const TTmplMid = (value: string): Tok => ({ _tag: "TTmplMid", value });
export const TTmplEnd = (value: string): Tok => ({ _tag: "TTmplEnd", value });
export const TId = (value: string): Tok => ({ _tag: "TId", value });
export const TJsxText = (value: string): Tok => ({ _tag: "TJsxText", value });
export const TEof: Tok = { _tag: "TEof" };
const DocLine = _curry(2, (text, stop) => ({ _tag: "DocLine", text, stop })) as (
  text: string,
  stop: number,
) => Comment;
const PlainOwn = (stop: number): Comment => ({ _tag: "PlainOwn", stop });
const Trailing = (stop: number): Comment => ({ _tag: "Trailing", stop });
const cr: string = _Str_fromCode(13);
const isSpace: (c: string) => boolean = (c: string) =>
  c === " " || c === "\t" || c === "\n" || c === cr;
const isIndent: (c: string) => boolean = (c: string) => c === " " || c === "\t";
const digitChars: Set<string> = _Set_fromArray(_Str_split("", "0123456789"));
const idStartChars: Set<string> = _Set_fromArray(
  _Str_split("", "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_$"),
);
const isDigit: (c: string) => boolean = (c: string) => _Set_has(c, digitChars);
const isIdStart: (c: string) => boolean = (c: string) => _Set_has(c, idStartChars);
const isIdChar: (c: string) => boolean = (c: string) => isIdStart(c) || isDigit(c);
const isNumChar: (c: string) => boolean = (c: string) => isDigit(c) || c === ".";
const keywordTok: (word: string) => Option<Tok> = (word: string) => {
  const $match = word;
  if ($match === "let") {
    return Some(TLet as Tok) as Option<Tok>;
  }
  if ($match === "type") {
    return Some(TType as Tok) as Option<Tok>;
  }
  if ($match === "extern") {
    return Some(TExtern as Tok) as Option<Tok>;
  }
  if ($match === "switch") {
    return Some(TSwitch as Tok) as Option<Tok>;
  }
  if ($match === "loop") {
    return Some(TLoop as Tok) as Option<Tok>;
  }
  if ($match === "recur") {
    return Some(TRecur as Tok) as Option<Tok>;
  }
  if ($match === "do") {
    return Some(TDo as Tok) as Option<Tok>;
  }
  if ($match === "import") {
    return Some(TImport as Tok) as Option<Tok>;
  }
  if ($match === "export") {
    return Some(TExport as Tok) as Option<Tok>;
  }
  if ($match === "true") {
    return Some(TBool(true)) as Option<Tok>;
  }
  if ($match === "false") {
    return Some(TBool(false)) as Option<Tok>;
  }
  return None as Option<Tok>;
};
const identTok: (word: string) => Tok = (word: string) =>
  _Option_unwrapOr(TId(word), keywordTok(word));
const digraphTok: (two: string) => Option<Tok> = (two: string) => {
  const $match = two;
  if ($match === "|>") {
    return Some(TPipe as Tok) as Option<Tok>;
  }
  if ($match === "++") {
    return Some(TConcat as Tok) as Option<Tok>;
  }
  if ($match === "==") {
    return Some(TEqeq as Tok) as Option<Tok>;
  }
  if ($match === "!=") {
    return Some(TNeq as Tok) as Option<Tok>;
  }
  if ($match === "<=") {
    return Some(TLte as Tok) as Option<Tok>;
  }
  if ($match === ">=") {
    return Some(TGte as Tok) as Option<Tok>;
  }
  if ($match === "&&") {
    return Some(TAndand as Tok) as Option<Tok>;
  }
  if ($match === "||") {
    return Some(TOror as Tok) as Option<Tok>;
  }
  if ($match === "=>") {
    return Some(TArrow as Tok) as Option<Tok>;
  }
  if ($match === "->") {
    return Some(TTarrow as Tok) as Option<Tok>;
  }
  return None as Option<Tok>;
};
const punctTok: (c: string) => Option<Tok> = (c: string) => {
  const $match = c;
  if ($match === "|") {
    return Some(TBar as Tok) as Option<Tok>;
  }
  if ($match === "=") {
    return Some(TEq as Tok) as Option<Tok>;
  }
  if ($match === "(") {
    return Some(TLparen as Tok) as Option<Tok>;
  }
  if ($match === ")") {
    return Some(TRparen as Tok) as Option<Tok>;
  }
  if ($match === "{") {
    return Some(TLbrace as Tok) as Option<Tok>;
  }
  if ($match === "}") {
    return Some(TRbrace as Tok) as Option<Tok>;
  }
  if ($match === "[") {
    return Some(TLbracket as Tok) as Option<Tok>;
  }
  if ($match === "]") {
    return Some(TRbracket as Tok) as Option<Tok>;
  }
  if ($match === ",") {
    return Some(TComma as Tok) as Option<Tok>;
  }
  if ($match === ";") {
    return Some(TSemi as Tok) as Option<Tok>;
  }
  if ($match === ".") {
    return Some(TDot as Tok) as Option<Tok>;
  }
  if ($match === ":") {
    return Some(TColon as Tok) as Option<Tok>;
  }
  if ($match === "?") {
    return Some(TQuestion as Tok) as Option<Tok>;
  }
  if ($match === "@") {
    return Some(TAt as Tok) as Option<Tok>;
  }
  if ($match === "#") {
    return Some(THash as Tok) as Option<Tok>;
  }
  if ($match === "~") {
    return Some(TTilde as Tok) as Option<Tok>;
  }
  if ($match === "+") {
    return Some(TPlus as Tok) as Option<Tok>;
  }
  if ($match === "-") {
    return Some(TMinus as Tok) as Option<Tok>;
  }
  if ($match === "*") {
    return Some(TStar as Tok) as Option<Tok>;
  }
  if ($match === "/") {
    return Some(TSlash as Tok) as Option<Tok>;
  }
  if ($match === "%") {
    return Some(TPercent as Tok) as Option<Tok>;
  }
  if ($match === "!") {
    return Some(TBang as Tok) as Option<Tok>;
  }
  if ($match === "`") {
    return Some(TBacktick as Tok) as Option<Tok>;
  }
  if ($match === "<") {
    return Some(TLt as Tok) as Option<Tok>;
  }
  if ($match === ">") {
    return Some(TGt as Tok) as Option<Tok>;
  }
  return None as Option<Tok>;
};
const scanWhile = (pred: (a: string) => boolean, src: string, j: number): number => {
  while (true) {
    {
      const $loopMatch = Number.isInteger(j) && j >= 0 && j < src.length ? src.charAt(j) : "";
      {
        const c = $loopMatch;
        if (c > "" && pred(c)) {
          const $recur0 = pred;
          const $recur1 = src;
          const $recur2 = j + 1;
          pred = $recur0;
          src = $recur1;
          j = $recur2;
          continue;
        }
      }
      return j;
    }
  }
};
const escapes: Set<string> = _Set_fromArray(["n", "t", "r", "\\", '"', "$"]);
const escChar: (n: string) => string = (n: string) => {
  const $match = n;
  if ($match === "n") {
    return "\n";
  }
  if ($match === "t") {
    return "\t";
  }
  if ($match === "r") {
    return cr;
  }
  {
    const c = $match;
    return c;
  }
};
const PLit = (value: string): TPart => ({ _tag: "PLit", value });
const PHole = _curry(2, (start, end) => ({ _tag: "PHole", start, end })) as (
  start: number,
  end: number,
) => TPart;
const literalTok = (idx: number, total: number, value: string): Tok =>
  total === 1
    ? TStr(value)
    : idx === 0
      ? TTmplStart(value)
      : idx === total - 1
        ? TTmplEnd(value)
        : TTmplMid(value);
const scanTemplateLoop = (
  src: string,
  j0: number,
  value0: string,
  parts0: TPart[],
): Option<{ parts: TPart[]; end: number; badEscape: number }> => {
  let j: number = j0;
  let value: string = value0;
  let parts: TPart[] = parts0;
  let badEscape: number = -1;
  while (true) {
    {
      const $loopMatch = Number.isInteger(j) && j >= 0 && j < src.length ? src.charAt(j) : "";
      if ($loopMatch === "") {
        return None as Option<{ parts: TPart[]; end: number; badEscape: number }>;
      }
      if ($loopMatch === '"') {
        return Some({
          parts: _Array_append(PLit(value), parts),
          end: j + 1,
          badEscape: badEscape,
        }) as Option<{ parts: TPart[]; end: number; badEscape: number }>;
      }
      if ($loopMatch === "\\") {
        {
          const $loopMatch = _Str_get(j + 1, src);
          if (typeof $loopMatch === "object" && $loopMatch._tag === "Some") {
            const { value: n } = $loopMatch;
            const $recur0: number = j + 2;
            const $recur1: string = `${value}${escChar(n)}`;
            const $recur2: TPart[] = parts;
            const $recur3: number = badEscape < 0 && !_Set_has(n, escapes) ? j : badEscape;
            j = $recur0;
            value = $recur1;
            parts = $recur2;
            badEscape = $recur3;
            continue;
          }
          if (typeof $loopMatch === "object" && $loopMatch._tag === "None") {
            const $recur0: number = j + 1;
            const $recur1: string = `${value}\\`;
            const $recur2: TPart[] = parts;
            const $recur3: number = badEscape;
            j = $recur0;
            value = $recur1;
            parts = $recur2;
            badEscape = $recur3;
            continue;
          }
          throw new Error("non-exhaustive match");
        }
      }
      if ($loopMatch === "$") {
        if (_Option_contains("{", _Str_get(j + 1, src))) {
          {
            const $loopMatch = findHoleEnd(src, j + 2);
            if (typeof $loopMatch === "object" && $loopMatch._tag === "None") {
              return None as Option<{ parts: TPart[]; end: number; badEscape: number }>;
            }
            if (typeof $loopMatch === "object" && $loopMatch._tag === "Some") {
              const { value: holeEnd } = $loopMatch;
              {
                const withLit: TPart[] = _Array_append(PLit(value), parts);
                {
                  const withHole: TPart[] = _Array_append(PHole(j + 2, holeEnd - 1), withLit);
                  const $recur0: number = holeEnd;
                  const $recur1: string = "";
                  const $recur2: TPart[] = withHole;
                  const $recur3: number = badEscape;
                  j = $recur0;
                  value = $recur1;
                  parts = $recur2;
                  badEscape = $recur3;
                  continue;
                }
              }
            }
            throw new Error("non-exhaustive match");
          }
        }
      }
      {
        const c = $loopMatch;
        const $recur0: number = j + 1;
        const $recur1: string = `${value}${c}`;
        const $recur2: TPart[] = parts;
        const $recur3: number = badEscape;
        j = $recur0;
        value = $recur1;
        parts = $recur2;
        badEscape = $recur3;
        continue;
      }
    }
  }
};
const scanTemplate = (
  src: string,
  i: number,
): Option<{ parts: TPart[]; end: number; badEscape: number }> =>
  scanTemplateLoop(src, i + 1, "", [] as TPart[]);
const notNewline: (c: string) => boolean = (c: string) => c !== "\n";
const scanComment = (src: string, start: number, lineTok: boolean): Comment => {
  const stop: number = scanWhile(notNewline, src, start);
  if (lineTok) {
    return Trailing(stop);
  } else {
    if (_Option_contains("/", _Str_get(start + 2, src))) {
      const textStart: number = _Option_contains(" ", _Str_get(start + 3, src))
        ? start + 4
        : start + 3;
      return DocLine(_Str_slice(textStart, stop, src), stop);
    } else {
      return PlainOwn(stop);
    }
  }
};
const mkTok = (tok: Tok, start: number, stop: number, doc: string[]): LocTok => {
  const $match = doc;
  if ($match.length === 0) {
    return { tok: tok, start: start, end: stop, doc: None as Option<string> };
  }
  {
    const lines = $match;
    return {
      tok: tok,
      start: start,
      end: stop,
      doc: Some(_Str_join("\n", lines)) as Option<string>,
    };
  }
};

const pushRun = (run: LocTok[], buf: LocTok[][]): LocTok[][] => {
  while (true) {
    {
      const n: number = length(buf);
      {
        const $loopMatch = _Array_get(n - 1, buf);
        if (typeof $loopMatch === "object" && $loopMatch._tag === "Some") {
          const { value: top } = $loopMatch;
          if (length(top) <= length(run)) {
            const $recur0 = _Array_concat(top, run);
            const $recur1 = _Array_take(n - 1, buf);
            run = $recur0;
            buf = $recur1;
            continue;
          }
        }
        return _Array_append(run, buf);
      }
    }
  }
};
const pushTok = (t: LocTok, buf: LocTok[][]): LocTok[][] => pushRun([t], buf);
const bufToks: (buf: LocTok[][]) => LocTok[] = (buf: LocTok[][]) =>
  _Array_flatMap((run: LocTok[]) => run, buf);
const lexError: <A, B, C, D>(
  message: A,
  start: B,
  stop: C,
) => Result<D, { message: A; start: B; end: C }> = _curry(
  3,
  <A, B, C, D>(message: A, start: B, stop: C) =>
    Err({ message: message, start: start, end: stop }) as Result<
      D,
      { message: A; start: B; end: C }
    >,
);
const numValue: (raw: string) => number = (raw: string) =>
  _Option_unwrapOr(0 / 0, _Str_toNumber(raw));
const numStart = (src: string, i: number, c: string): boolean =>
  isDigit(c) || (c === "-" && _Option_exists(isDigit, _Str_get(i + 1, src)));
const offsetLocTok: <C>(
  lt: { doc: Option<string>; end: number; start: number; tok: Tok } & C,
  by: number,
) => LocTok = _curry(
  2,
  <C>(lt: { doc: Option<string>; end: number; start: number; tok: Tok } & C, by: number) => ({
    tok: lt.tok,
    start: lt.start + by,
    end: lt.end + by,
    doc: lt.doc,
  }),
);
const spliceHoleToks: <A>(
  holeToks: ({ tok: Tok; doc: Option<string>; end: number; start: number } & A)[],
  by: number,
  toks: LocTok[][],
) => LocTok[][] = _curry(
  3,
  <A>(
    holeToks: ({ tok: Tok; doc: Option<string>; end: number; start: number } & A)[],
    by: number,
    toks: LocTok[][],
  ) => {
    while (true) {
      {
        const $loopMatch = _Array_head(holeToks);
        if (typeof $loopMatch === "object" && $loopMatch._tag === "None") {
          return toks;
        }
        if (typeof $loopMatch === "object" && $loopMatch._tag === "Some") {
          const { value: ht } = $loopMatch;
          {
            const toks2: LocTok[][] =
              ht.tok._tag === "TEof" ? toks : pushTok(offsetLocTok(ht, by), toks);
            const $recur0 = _Array_tail(holeToks);
            const $recur1 = by;
            const $recur2 = toks2;
            holeToks = $recur0;
            by = $recur1;
            toks = $recur2;
            continue;
          }
        }
        throw new Error("non-exhaustive match");
      }
    }
  },
);
const spliceHole = (
  src: string,
  start: number,
  stop: number,
  toks: LocTok[][],
): Result<LocTok[][], { message: string; start: number; end: number }> => {
  const $match = lex(_Str_slice(start, stop, src));
  switch ($match._tag) {
    case "Ok": {
      const { value: holeToks } = $match;
      return Ok(spliceHoleToks(holeToks, start, toks)) as Result<
        LocTok[][],
        { message: string; start: number; end: number }
      >;
    }
    case "Err": {
      const { error: e } = $match;
      return Err({ message: e.message, start: e.start + start, end: e.end + start }) as Result<
        LocTok[][],
        { message: string; start: number; end: number }
      >;
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const lexParts = (
  src: string,
  parts: TPart[],
  idx: number,
  total: number,
  wholeStart: number,
  wholeEnd: number,
  doc: string[],
  toks: LocTok[][],
): Result<LocTok[][], { message: string; start: number; end: number }> => {
  while (true) {
    {
      const $loopMatch = _Array_head(parts);
      if (typeof $loopMatch === "object" && $loopMatch._tag === "None") {
        return Ok(toks) as Result<LocTok[][], { message: string; start: number; end: number }>;
      }
      if (typeof $loopMatch === "object" && $loopMatch._tag === "Some") {
        const { value: part } = $loopMatch;
        {
          const $loopMatch = part;
          if (typeof $loopMatch === "object" && $loopMatch._tag === "PLit") {
            const { value } = $loopMatch;
            {
              const t: LocTok = mkTok(literalTok(idx, total, value), wholeStart, wholeEnd, doc);
              const $recur0 = src;
              const $recur1 = _Array_tail(parts);
              const $recur2 = idx + 1;
              const $recur3 = total;
              const $recur4 = wholeStart;
              const $recur5 = wholeEnd;
              const $recur6 = [] as string[];
              const $recur7 = pushTok(t, toks);
              src = $recur0;
              parts = $recur1;
              idx = $recur2;
              total = $recur3;
              wholeStart = $recur4;
              wholeEnd = $recur5;
              doc = $recur6;
              toks = $recur7;
              continue;
            }
          }
          if (typeof $loopMatch === "object" && $loopMatch._tag === "PHole") {
            const { start: hs, end: he } = $loopMatch;
            {
              const $loopMatch = spliceHole(src, hs, he, toks);
              if (typeof $loopMatch === "object" && $loopMatch._tag === "Err") {
                const { error: e } = $loopMatch;
                return Err(e) as Result<
                  LocTok[][],
                  { message: string; start: number; end: number }
                >;
              }
              if (typeof $loopMatch === "object" && $loopMatch._tag === "Ok") {
                const { value: toks2 } = $loopMatch;
                const $recur0 = src;
                const $recur1 = _Array_tail(parts);
                const $recur2 = idx + 1;
                const $recur3 = total;
                const $recur4 = wholeStart;
                const $recur5 = wholeEnd;
                const $recur6 = doc;
                const $recur7 = toks2;
                src = $recur0;
                parts = $recur1;
                idx = $recur2;
                total = $recur3;
                wholeStart = $recur4;
                wholeEnd = $recur5;
                doc = $recur6;
                toks = $recur7;
                continue;
              }
              throw new Error("non-exhaustive match");
            }
          }
          throw new Error("non-exhaustive match");
        }
      }
      throw new Error("non-exhaustive match");
    }
  }
};
const lexString = (
  src: string,
  i: number,
  doc: string[],
  toks: LocTok[][],
): Result<{ toks: LocTok[][]; stop: number }, { message: string; start: number; end: number }> => {
  const $match = scanTemplate(src, i);
  if (typeof $match === "object" && $match._tag === "None") {
    return lexError("unterminated string literal", i, _Str_length(src)) as Result<
      { toks: LocTok[][]; stop: number },
      { message: string; start: number; end: number }
    >;
  }
  if (typeof $match === "object" && $match._tag === "Some") {
    const {
      value: { badEscape },
    } = $match as Extract<
      Option<{ parts: TPart[]; end: number; badEscape: number }>,
      { _tag: "Some" }
    >;
    if (badEscape >= 0) {
      return lexError(
        `unknown escape '${_Str_slice(badEscape, badEscape + 2, src)}' in a string: write \`\\\\\` for a backslash`,
        badEscape,
        badEscape + 2,
      ) as Result<
        { toks: LocTok[][]; stop: number },
        { message: string; start: number; end: number }
      >;
    }
  }
  if (typeof $match === "object" && $match._tag === "Some") {
    const { value: scanned } = $match;
    return _Result_map(
      (toks2: LocTok[][]) => ({ toks: toks2, stop: scanned.end }),
      lexParts(src, scanned.parts, 0, length(scanned.parts), i, scanned.end, doc, toks),
    );
  }
  throw new Error("non-exhaustive match");
};
const tokAt = (
  tok: Tok,
  start: number,
  stop: number,
  doc: string[],
  toks: LocTok[][],
): LocTok[][] => pushTok(mkTok(tok, start, stop, doc), toks);
const MCode: Mode = { _tag: "MCode" };
const MTag = (rest: Mode): Mode => ({ _tag: "MTag", rest });
const MCloseTag = (rest: Mode): Mode => ({ _tag: "MCloseTag", rest });
const MText = (rest: Mode): Mode => ({ _tag: "MText", rest });
const MHole = _curry(2, (depth, rest) => ({ _tag: "MHole", depth, rest })) as (
  depth: number,
  rest: Mode,
) => Mode;
const recentTok = (back: number, buf: LocTok[][]): Tok => {
  let n: number = length(buf) - 1;
  let k: number = back;
  while (true) {
    if (Number.isInteger(n) && n >= 0 && n < buf.length) {
      {
        const $loopMatch = buf[n];
        {
          const run = $loopMatch;
          if (k < length(run)) {
            return _Option_mapOr(
              TEof as Tok,
              (t: LocTok) => t.tok,
              _Array_get(length(run) - 1 - k, run),
            );
          } else {
            const $recur0: number = n - 1;
            const $recur1: number = k - length(run);
            n = $recur0;
            k = $recur1;
            continue;
          }
        }
      }
    } else {
      return TEof as Tok;
    }
  }
};
const isDot: (t: Tok) => boolean = (t: Tok) => {
  const $match = t;
  switch ($match._tag) {
    case "TDot": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const isLparen: (t: Tok) => boolean = (t: Tok) => {
  const $match = t;
  switch ($match._tag) {
    case "TLparen": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const isSlash: (t: Tok) => boolean = (t: Tok) => {
  const $match = t;
  switch ($match._tag) {
    case "TSlash": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const endsExpr: (t: Tok) => boolean = (t: Tok) => {
  const $match = t;
  switch ($match._tag) {
    case "TId": {
      const { value: name } = $match;
      return name !== "in";
    }
    case "TNum": {
      return true;
    }
    case "TBool": {
      return true;
    }
    case "TStr": {
      return true;
    }
    case "TTmplEnd": {
      return true;
    }
    case "TRparen": {
      return true;
    }
    case "TRbrace": {
      return true;
    }
    case "TRbracket": {
      return true;
    }
    case "TLet": {
      return true;
    }
    case "TType": {
      return true;
    }
    case "TExtern": {
      return true;
    }
    case "TLoop": {
      return true;
    }
    case "TRecur": {
      return true;
    }
    case "TDo": {
      return true;
    }
    case "TImport": {
      return true;
    }
    case "TExport": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const opensTag = (src: string, i: number): boolean =>
  _Option_exists((c: string) => c === ">" || isIdStart(c), _Str_get(i + 1, src));
const tagInParens = (src: string, i: number): boolean => {
  const nameEnd: number = scanWhile((c: string) => isIdChar(c) || c === ".", src, i + 1);
  const next: number = scanWhile(isSpace, src, nameEnd);
  const $match = keywordTok(_Str_slice(i + 1, nameEnd, src));
  switch ($match._tag) {
    case "Some": {
      return false;
    }
    case "None": {
      const $match$ = _Str_get(next, src);
      if (typeof $match$ === "object" && $match$._tag === "Some" && $match$.value === "/") {
        return eq(_Str_get(next + 1, src), Some(">") as Option<string>);
      }
      if (typeof $match$ === "object" && $match$._tag === "Some") {
        const { value: c } = $match$;
        return c === ">" || c === "{" || isIdStart(c);
      }
      if (typeof $match$ === "object" && $match$._tag === "None") {
        return false;
      }
      throw new Error("non-exhaustive match");
    }
    default: {
      throw new Error("non-exhaustive match");
    }
  }
};
const startsJsx = (src: string, i: number, toks: LocTok[][]): boolean => {
  const ends: (a: number) => boolean = (back: number) =>
    endsExpr(recentTok(back, toks)) || isDot(recentTok(back + 1, toks));
  const inParens: boolean = isLparen(recentTok(0, toks)) && !ends(1);
  return opensTag(src, i) && !ends(0) && (!inParens || tagInParens(src, i));
};
const modeAfter = (tok: Tok, src: string, i: number, toks: LocTok[][], mode: Mode): Mode => {
  const $match = tok;
  switch ($match._tag) {
    case "TLt": {
      return startsJsx(src, i, toks) ? MTag(mode) : mode;
    }
    case "TGt": {
      const $match$ = mode;
      switch ($match$._tag) {
        case "MTag": {
          const { rest } = $match$;
          return isSlash(recentTok(0, toks)) ? rest : MText(rest);
        }
        case "MCloseTag": {
          const { rest } = $match$;
          return rest;
        }
        default: {
          return mode;
        }
      }
    }
    case "TLbrace": {
      const $match$ = mode;
      switch ($match$._tag) {
        case "MTag": {
          return MHole(0, mode);
        }
        case "MHole": {
          const { depth, rest } = $match$;
          return MHole(depth + 1, rest);
        }
        default: {
          return mode;
        }
      }
    }
    case "TRbrace": {
      const $match$ = mode;
      switch ($match$._tag) {
        case "MHole": {
          const { depth, rest } = $match$;
          return depth === 0 ? rest : MHole(depth - 1, rest);
        }
        default: {
          return mode;
        }
      }
    }
    default: {
      return mode;
    }
  }
};
const isTextChar: (c: string) => boolean = (c: string) =>
  c !== "<" && c !== ">" && c !== "{" && c !== "}";
const declAt = (src: string, i: number): boolean =>
  (i === 0 || _Option_contains("\n", _Str_get(i - 1, src))) &&
  ((_v) =>
    _v === "let"
      ? true
      : _v === "type"
        ? true
        : _v === "extern"
          ? true
          : _v === "import"
            ? true
            : _v === "export"
              ? true
              : false)(_Str_slice(i, scanWhile(isIdChar, src, i), src));
const textEnd = (src: string, i0: number, recovering: number): number => {
  let i: number = i0;
  while (true) {
    {
      const $loopMatch = Number.isInteger(i) && i >= 0 && i < src.length ? src.charAt(i) : "";
      {
        const c = $loopMatch;
        if (c > "" && isTextChar(c)) {
          if (recovering === 1 && declAt(src, i)) {
            return i;
          } else {
            i = i + 1;
            continue;
          }
        }
      }
      return i;
    }
  }
};
const inElement: (mode: Mode) => boolean = (mode: Mode) => {
  const $match = mode;
  switch ($match._tag) {
    case "MCode": {
      return false;
    }
    default: {
      return true;
    }
  }
};
const isText: (mode: Mode) => boolean = (mode: Mode) => {
  const $match = mode;
  switch ($match._tag) {
    case "MText": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const outside: (mode: Mode) => Mode = (mode: Mode) => {
  const $match = mode;
  switch ($match._tag) {
    case "MText": {
      const { rest } = $match;
      return rest;
    }
    default: {
      return mode;
    }
  }
};
const rereads = (recovering: number, mode: Mode): boolean => recovering === 0 && inElement(mode);
const textTok = (
  src: string,
  i: number,
  c: string,
  recovering: number,
  mode: Mode,
): { tok: Tok; stop: number; mode: Mode } => {
  const $match = c;
  if ($match === "<") {
    return {
      tok: TLt as Tok,
      stop: i + 1,
      mode: _Option_contains("/", _Str_get(i + 1, src))
        ? MCloseTag(outside(mode))
        : opensTag(src, i)
          ? MTag(mode)
          : mode,
    };
  }
  if ($match === "{") {
    return { tok: TLbrace as Tok, stop: i + 1, mode: MHole(0, mode) };
  }
  if ($match === "}") {
    return { tok: TRbrace as Tok, stop: i + 1, mode: mode };
  }
  if ($match === ">") {
    return { tok: TGt as Tok, stop: i + 1, mode: mode };
  }
  {
    const stop: number = textEnd(src, i, recovering);
    return { tok: TJsxText(_Str_slice(i, stop, src)), stop: stop, mode: mode };
  }
};
const inTag: (mode: Mode) => boolean = (mode: Mode) => {
  const $match = mode;
  switch ($match._tag) {
    case "MTag": {
      return true;
    }
    case "MCloseTag": {
      return true;
    }
    default: {
      return false;
    }
  }
};
const go = (
  src: string,
  recovering: number,
  i0: number,
  doc0: string[],
  nlRun0: number,
  lineTok0: boolean,
  toks0: LocTok[][],
): Result<LocTok[], { end: number; start: number; message: string }> => {
  let i: number = i0;
  let doc: string[] = doc0;
  let nlRun: number = nlRun0;
  let lineTok: boolean = lineTok0;
  let toks: LocTok[][] = toks0;
  let enclosing: Mode = MCode as Mode;
  while (true) {
    {
      const mode: Mode =
        recovering === 1 && inElement(enclosing) && declAt(src, i) ? (MCode as Mode) : enclosing;
      {
        const $loopMatch = Number.isInteger(i) && i >= 0 && i < src.length ? src.charAt(i) : "";
        if ($loopMatch === "") {
          return rereads(recovering, mode)
            ? lexWith(src, 1)
            : (Ok(bufToks(pushTok(mkTok(TEof as Tok, i, i, doc), toks))) as Result<
                LocTok[],
                { end: number; start: number; message: string }
              >);
        }
        {
          const c = $loopMatch;
          if (isText(mode)) {
            {
              const next: { tok: Tok; stop: number; mode: Mode } = textTok(
                src,
                i,
                c,
                recovering,
                mode,
              );
              const $recur0: number = next.stop;
              const $recur1: string[] = [] as string[];
              const $recur2: number = 0;
              const $recur3: boolean = true;
              const $recur4: LocTok[][] = tokAt(next.tok, i, next.stop, doc, toks);
              const $recur5: Mode = next.mode;
              i = $recur0;
              doc = $recur1;
              nlRun = $recur2;
              lineTok = $recur3;
              toks = $recur4;
              enclosing = $recur5;
              continue;
            }
          }
        }
        {
          const c = $loopMatch;
          if (isSpace(c)) {
            if (c === "\n") {
              const $recur0: number = i + 1;
              const $recur1: string[] = nlRun + 1 < 2 ? doc : ([] as string[]);
              const $recur2: number = nlRun + 1;
              const $recur3: boolean = false;
              const $recur4: LocTok[][] = toks;
              const $recur5: Mode = mode;
              i = $recur0;
              doc = $recur1;
              nlRun = $recur2;
              lineTok = $recur3;
              toks = $recur4;
              enclosing = $recur5;
              continue;
            } else {
              const $recur0: number = scanWhile(isIndent, src, i + 1);
              const $recur1: string[] = doc;
              const $recur2: number = nlRun;
              const $recur3: boolean = lineTok;
              const $recur4: LocTok[][] = toks;
              const $recur5: Mode = mode;
              i = $recur0;
              doc = $recur1;
              nlRun = $recur2;
              lineTok = $recur3;
              toks = $recur4;
              enclosing = $recur5;
              continue;
            }
          }
        }
        if ($loopMatch === "/") {
          if (_Option_contains("/", _Str_get(i + 1, src))) {
            {
              const $loopMatch = scanComment(src, i, lineTok);
              if (typeof $loopMatch === "object" && $loopMatch._tag === "Trailing") {
                const { stop } = $loopMatch;
                const $recur0: number = stop;
                const $recur1: string[] = doc;
                const $recur2: number = nlRun;
                const $recur3: boolean = lineTok;
                const $recur4: LocTok[][] = toks;
                const $recur5: Mode = mode;
                i = $recur0;
                doc = $recur1;
                nlRun = $recur2;
                lineTok = $recur3;
                toks = $recur4;
                enclosing = $recur5;
                continue;
              }
              if (typeof $loopMatch === "object" && $loopMatch._tag === "PlainOwn") {
                const { stop } = $loopMatch;
                const $recur0: number = stop;
                const $recur1: string[] = [] as string[];
                const $recur2: number = 0;
                const $recur3: boolean = lineTok;
                const $recur4: LocTok[][] = toks;
                const $recur5: Mode = mode;
                i = $recur0;
                doc = $recur1;
                nlRun = $recur2;
                lineTok = $recur3;
                toks = $recur4;
                enclosing = $recur5;
                continue;
              }
              if (typeof $loopMatch === "object" && $loopMatch._tag === "DocLine") {
                const { text, stop } = $loopMatch;
                const $recur0: number = stop;
                const $recur1: string[] = _Array_append(text, doc);
                const $recur2: number = 0;
                const $recur3: boolean = lineTok;
                const $recur4: LocTok[][] = toks;
                const $recur5: Mode = mode;
                i = $recur0;
                doc = $recur1;
                nlRun = $recur2;
                lineTok = $recur3;
                toks = $recur4;
                enclosing = $recur5;
                continue;
              }
              throw new Error("non-exhaustive match");
            }
          }
        }
        if ($loopMatch === '"') {
          {
            const $loopMatch = lexString(src, i, doc, toks);
            if (typeof $loopMatch === "object" && $loopMatch._tag === "Err") {
              const { error: e } = $loopMatch;
              return rereads(recovering, mode)
                ? lexWith(src, 1)
                : (Err(e) as Result<LocTok[], { end: number; start: number; message: string }>);
            }
            if (typeof $loopMatch === "object" && $loopMatch._tag === "Ok") {
              const { value: next } = $loopMatch;
              const $recur0: number = next.stop;
              const $recur1: string[] = [] as string[];
              const $recur2: number = 0;
              const $recur3: boolean = true;
              const $recur4: LocTok[][] = next.toks;
              const $recur5: Mode = mode;
              i = $recur0;
              doc = $recur1;
              nlRun = $recur2;
              lineTok = $recur3;
              toks = $recur4;
              enclosing = $recur5;
              continue;
            }
            throw new Error("non-exhaustive match");
          }
        }
        if ($loopMatch === ">") {
          if (inTag(mode)) {
            const $recur0: number = i + 1;
            const $recur1: string[] = [] as string[];
            const $recur2: number = 0;
            const $recur3: boolean = true;
            const $recur4: LocTok[][] = tokAt(TGt as Tok, i, i + 1, doc, toks);
            const $recur5: Mode = modeAfter(TGt as Tok, src, i, toks, mode);
            i = $recur0;
            doc = $recur1;
            nlRun = $recur2;
            lineTok = $recur3;
            toks = $recur4;
            enclosing = $recur5;
            continue;
          }
        }
        {
          const c = $loopMatch;
          {
            const $loopMatch = nextTok(src, i, c);
            if (typeof $loopMatch === "object" && $loopMatch._tag === "Err") {
              const { error: e } = $loopMatch;
              return rereads(recovering, mode)
                ? lexWith(src, 1)
                : (Err(e) as Result<LocTok[], { message: string; start: number; end: number }>);
            }
            if (typeof $loopMatch === "object" && $loopMatch._tag === "Ok") {
              const { value: next } = $loopMatch;
              const $recur0: number = next.stop;
              const $recur1: string[] = [] as string[];
              const $recur2: number = 0;
              const $recur3: boolean = true;
              const $recur4: LocTok[][] = tokAt(next.tok, i, next.stop, doc, toks);
              const $recur5: Mode = modeAfter(next.tok, src, i, toks, mode);
              i = $recur0;
              doc = $recur1;
              nlRun = $recur2;
              lineTok = $recur3;
              toks = $recur4;
              enclosing = $recur5;
              continue;
            }
            throw new Error("non-exhaustive match");
          }
        }
      }
    }
  }
};
const nextTok = (
  src: string,
  i: number,
  c: string,
): Result<{ tok: Tok; stop: number }, { message: string; start: number; end: number }> => {
  if (_Str_slice(i, i + 3, src) === "...") {
    return Ok({ tok: TSpread as Tok, stop: i + 3 }) as Result<
      { tok: Tok; stop: number },
      { message: string; start: number; end: number }
    >;
  } else {
    const $match = digraphTok(_Str_slice(i, i + 2, src));
    switch ($match._tag) {
      case "Some": {
        const { value: t } = $match;
        return Ok({ tok: t, stop: i + 2 }) as Result<
          { tok: Tok; stop: number },
          { message: string; start: number; end: number }
        >;
      }
      case "None": {
        if (numStart(src, i, c)) {
          const j: number = scanWhile(isNumChar, src, i + 1);
          const raw: string = _Str_slice(i, j, src);
          return Ok({ tok: TNum(numValue(raw), raw), stop: j }) as Result<
            { tok: Tok; stop: number },
            { message: string; start: number; end: number }
          >;
        } else {
          const $match$ = punctTok(c);
          switch ($match$._tag) {
            case "Some": {
              const { value: t } = $match$;
              return Ok({ tok: t, stop: i + 1 }) as Result<
                { tok: Tok; stop: number },
                { message: string; start: number; end: number }
              >;
            }
            case "None": {
              if (isIdStart(c)) {
                const j: number = scanWhile(isIdChar, src, i + 1);
                return Ok({ tok: identTok(_Str_slice(i, j, src)), stop: j }) as Result<
                  { tok: Tok; stop: number },
                  { message: string; start: number; end: number }
                >;
              } else {
                return lexError(`unexpected char '${c}'`, i, i + 1) as Result<
                  { tok: Tok; stop: number },
                  { message: string; start: number; end: number }
                >;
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
};
const lexWith = (
  src: string,
  recovering: number,
): Result<LocTok[], { end: number; start: number; message: string }> =>
  go(src, recovering, 0, [] as string[], 0, false, [] as LocTok[][]);
export const lex: (
  src: string,
) => Result<LocTok[], { end: number; start: number; message: string }> = (src: string) =>
  lexWith(src, 0);
