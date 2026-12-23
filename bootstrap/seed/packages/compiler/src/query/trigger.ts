/**
 * `receiver.prefix` ending at the cursor. `recvStart` and `dotStart` are offsets.
 */
export type MemberTrigger = {
  receiver: string;
  prefix: string;
  recvStart: number;
  dotStart: number;
};
/**
 * The cursor is in an open tag that starts at `tagStart`: on an attribute's
 * name, or inside its string value.
 */
export type AttrTrigger =
  | { _tag: "AttrName"; tag: string; prefix: string; tagStart: number }
  | { _tag: "AttrValue"; tag: string; attr: string; prefix: string; tagStart: number };

import type { Option, _Curry } from "@mochi/compiler/runtime";

import {
  None,
  Some,
  _Option_contains,
  _Option_exists,
  _Option_map,
  _Option_match,
  _Str_codeAt,
  _Str_endsWith,
  _Str_get,
  _Str_length,
  _Str_slice,
  _Str_trim,
  _curry,
  _keyOf,
  _tuple,
  eq,
} from "@mochi/compiler/runtime";

export const AttrName = _curry(3, (tag, prefix, tagStart) => ({
  _tag: "AttrName",
  tag,
  prefix,
  tagStart,
})) as (tag: string, prefix: string, tagStart: number) => AttrTrigger;
export const AttrValue = _curry(4, (tag, attr, prefix, tagStart) => ({
  _tag: "AttrValue",
  tag,
  attr,
  prefix,
  tagStart,
})) as (tag: string, attr: string, prefix: string, tagStart: number) => AttrTrigger;
const isDigit: (c: number) => boolean = (c: number) => c >= 48 && c <= 57;
const isLetter: (c: number) => boolean = (c: number) =>
  (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
const isWord: (c: number) => boolean = (c: number) => isLetter(c) || isDigit(c);
const codeIs = (test: (a: number) => boolean, i: number, s: string): boolean =>
  _Option_exists(test, _Str_codeAt(i, s));
const charIs = (c: string, i: number, s: string): boolean => _Option_contains(c, _Str_get(i, s));
const isSpaceAt = (i: number, s: string): boolean =>
  _Option_exists((c: string) => _Str_trim(c) === "", _Str_get(i, s));
const wordStart = (s: string, end: number): number => {
  let i: number = end;
  while (true) {
    if (codeIs(isWord, i - 1, s)) {
      i = i - 1;
      continue;
    } else {
      return i;
    }
  }
};
const skipDigits = (s: string, start: number): number => {
  let i: number = start;
  while (true) {
    if (codeIs(isDigit, i, s)) {
      i = i + 1;
      continue;
    } else {
      return i;
    }
  }
};
const identStart = (s: string, end: number): number => skipDigits(s, wordStart(s, end));
const skipSpaceBack = (s: string, end: number): number => {
  let i: number = end;
  while (true) {
    if (isSpaceAt(i - 1, s)) {
      i = i - 1;
      continue;
    } else {
      return i;
    }
  }
};
const withDollar = (s: string, start: number): number =>
  charIs("$", start - 1, s) ? start - 1 : start;
const lastIndexOf = (c: string, s: string): number => {
  let i: number = _Str_length(s) - 1;
  while (true) {
    if (i < 0 || charIs(c, i, s)) {
      return i;
    } else {
      i = i - 1;
      continue;
    }
  }
};
const identPrefixAt$ = (src: string, offset: number): string => {
  const text: string = _Str_slice(0, offset, src);
  const end: number = _Str_length(text);
  return _Str_slice(identStart(text, end), end, text);
};
/**
 * The identifier being typed at `offset`, or "".
 */
export const identPrefixAt: _Curry<[src: string, offset: number], string> = _curry(
  2,
  identPrefixAt$,
);
const memberTriggerAt$ = (src: string, offset: number): Option<MemberTrigger> => {
  const text: string = _Str_slice(0, offset, src);
  const end: number = _Str_length(text);
  const dotStart: number = wordStart(text, end) - 1;
  const recvStart: number = identStart(text, dotStart);
  return charIs(".", dotStart, text) && recvStart < dotStart
    ? (Some({
        receiver: _Str_slice(recvStart, dotStart, text),
        prefix: _Str_slice(dotStart + 1, end, text),
        recvStart: recvStart,
        dotStart: dotStart,
      }) as Option<MemberTrigger>)
    : (None as Option<MemberTrigger>);
};
export const memberTriggerAt: _Curry<[src: string, offset: number], Option<MemberTrigger>> = _curry(
  2,
  memberTriggerAt$,
);
const openTagStart: (s: string) => number = (s: string) => {
  let i: number = _Str_length(s) - 1;
  while (true) {
    if (i < 0 || charIs(">", i, s)) {
      return -1;
    } else {
      if (charIs("<", i, s)) {
        return i;
      } else {
        i = i - 1;
        continue;
      }
    }
  }
};
const wordEnd = (s: string, start: number): number => {
  let i: number = start;
  while (true) {
    if (codeIs(isWord, i, s)) {
      i = i + 1;
      continue;
    } else {
      return i;
    }
  }
};
const tagNameEnd = (s: string, start: number): number => {
  while (true) {
    {
      const end: number = wordEnd(s, start);
      if (charIs(".", end, s)) {
        const $recur0 = s;
        const $recur1 = end + 1;
        s = $recur0;
        start = $recur1;
        continue;
      } else {
        return end;
      }
    }
  }
};
const trimBlanks: (s: string) => string = (s: string) => {
  const end: number = (() => {
    let i: number = _Str_length(s);
    while (true) {
      if (charIs(" ", i - 1, s) || charIs("\t", i - 1, s)) {
        i = i - 1;
        continue;
      } else {
        return i;
      }
    }
  })();
  return _Str_slice(0, end, s);
};
const valueAfter = (quote: string, attrs: string): Option<[string, string]> => {
  const q: number = lastIndexOf(quote, attrs);
  const eq: number = skipSpaceBack(attrs, q) - 1;
  const nameEnd: number = skipSpaceBack(attrs, eq);
  const start: number = identStart(attrs, nameEnd);
  return q >= 0 && charIs("=", eq, attrs) && start < nameEnd
    ? (Some(
        _tuple(
          _Str_slice(withDollar(attrs, start), nameEnd, attrs),
          _Str_slice(q + 1, _Str_length(attrs), attrs),
        ),
      ) as Option<[string, string]>)
    : (None as Option<[string, string]>);
};
const startsName = (attrs: string, i: number): boolean =>
  i === 0 || isSpaceAt(i - 1, attrs) || charIs("/", i - 1, attrs);
const nameAtEnd: (attrs: string) => Option<string> = (attrs: string) => {
  const end: number = _Str_length(attrs);
  const word: number = wordStart(attrs, end);
  const start: number = withDollar(attrs, word);
  return word === end
    ? startsName(attrs, end)
      ? (Some("") as Option<string>)
      : (None as Option<string>)
    : startsName(attrs, start) && codeIs(isLetter, word, attrs)
      ? (Some(_Str_slice(start, end, attrs)) as Option<string>)
      : (None as Option<string>);
};
const afterEquals: (attrs: string) => boolean = (attrs: string) =>
  charIs("=", skipSpaceBack(attrs, _Str_length(attrs)) - 1, attrs);
const attrTriggerAt$ = (src: string, offset: number): Option<AttrTrigger> => {
  const text: string = _Str_slice(0, offset, src);
  const tagStart: number = openTagStart(text);
  const tagEnd: number = tagNameEnd(text, tagStart + 1);
  return tagStart < 0 || !codeIs(isLetter, tagStart + 1, text)
    ? (None as Option<AttrTrigger>)
    : ((tag: string) =>
        ((rest: string) =>
          ((attrs: string) =>
            ((value: Option<[string, string]>) =>
              ((_v) =>
                _v._tag === "Some"
                  ? (({ value: [attr, prefix] }) =>
                      Some(AttrValue(tag, attr, prefix, tagStart)) as Option<AttrTrigger>)(
                      _v as Extract<Option<[string, string]>, { _tag: "Some" }>,
                    )
                  : _v._tag === "None"
                    ? afterEquals(attrs)
                      ? (None as Option<AttrTrigger>)
                      : _Option_map(
                          (prefix: string) => AttrName(tag, prefix, tagStart),
                          nameAtEnd(attrs),
                        )
                    : (() => {
                        throw new Error("non-exhaustive match");
                      })())(value))(
              _Option_match(
                valueAfter('"', attrs),
                () => valueAfter("'", attrs),
                (v) => Some(v) as Option<[string, string]>,
              ),
            ))(_Str_endsWith("\n", rest) ? _Str_slice(0, _Str_length(rest) - 1, rest) : rest))(
          trimBlanks(_Str_slice(tagEnd, _Str_length(text), text)),
        ))(_Str_slice(tagStart + 1, tagEnd, text));
};
/**
 * The attribute under a cursor inside an unclosed JSX open tag: its name
 * (`<Tag $to`) or its string value (`<Tag $tone="ro`).
 */
export const attrTriggerAt: _Curry<[src: string, offset: number], Option<AttrTrigger>> = _curry(
  2,
  attrTriggerAt$,
);
