import type { Pattern } from "../ast/ast";

import {
  _Str_chars,
  _Str_fromCode,
  _Str_join,
  _curry,
  _keyOf,
  eq,
  map,
} from "@mochi/compiler/runtime";

import * as Ast from "../ast/ast";
const cr: string = _Str_fromCode(13);
const escChar: (c: string) => string = (c: string) =>
  ((_v) =>
    _v === "\\"
      ? "\\\\"
      : _v === '"'
        ? '\\"'
        : _v === "\n"
          ? "\\n"
          : _v === "\t"
            ? "\\t"
            : eq(c, cr)
              ? "\\r"
              : c)(c);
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
