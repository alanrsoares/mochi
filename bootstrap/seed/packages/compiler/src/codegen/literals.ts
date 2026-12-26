import type { Pattern } from "../ast/ast";

import {
  _Str_chars,
  _Str_fromCode,
  _Str_join,
  _curry,
  _keyOf,
  map,
} from "@mochi-lang/compiler/runtime";

import * as Ast from "../ast/ast";
const cr: string = _Str_fromCode(13);
const escChar: (c: string) => string = (c: string) => {
  const $match = c;
  if ($match === "\\") {
    return "\\\\";
  }
  if ($match === '"') {
    return '\\"';
  }
  if ($match === "\n") {
    return "\\n";
  }
  if ($match === "\t") {
    return "\\t";
  }
  {
    if (c === cr) {
      return "\\r";
    }
  }
  return c;
};
export const jsStringLit: (s: string) => string = (s: string) =>
  `"${_Str_join("", map(escChar, _Str_chars(s)))}"`;
export const litValue: (p: Pattern) => string = (p: Pattern) => {
  const $match = p;
  switch ($match._tag) {
    case "PStr": {
      const { value: v } = $match;
      return jsStringLit(v);
    }
    case "PLit": {
      const { raw } = $match;
      return raw;
    }
    case "PBool": {
      const { value: v } = $match;
      return v ? "true" : "false";
    }
    default: {
      return "";
    }
  }
};
