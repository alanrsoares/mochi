import type { Option, Result } from "@mochi-lang/compiler/runtime";

import { _Str_join, _curry } from "@mochi-lang/compiler/runtime";

/**
 * The string helpers' source. A function here may use only the wasm slice.
 */
export const stringsSrc = _Str_join("\n", [
  'extern __wasm_strLen : string -> number = "wasm" "strLen"',
  'extern __wasm_strCode : string -> number -> number = "wasm" "strCode"',
  'extern __wasm_strSub : string -> number -> number -> string = "wasm" "strSub"',
  'extern __wasm_strFrom : number -> string = "wasm" "strFrom"',
  'extern __wasm_hostShowNumber : number -> string = "mochi:host" "showNumber"',
  'extern __wasm_hostShowString : string -> string = "mochi:host" "showString"',
  'extern __wasm_hostShowAny<A> : A -> string = "mochi:host" "show"',
  'extern __wasm_hostToUpper : string -> string = "mochi:host" "toUpper"',
  'extern __wasm_hostToLower : string -> string = "mochi:host" "toLower"',
  'extern __wasm_hostTrim : string -> string = "mochi:host" "trim"',
  'extern __wasm_hostIndexOf : string -> string -> number -> number = "mochi:host" "indexOf"',
  'extern __wasm_hostReplace : string -> string -> string -> string = "mochi:host" "replaceAll"',
  'extern __wasm_hostToNumber : string -> number = "mochi:host" "toNumber"',
  'extern __wasm_hostRegexMake : string -> string -> Regex = "mochi:host" "regexMake"',
  'extern __wasm_hostRegexParse : string -> string -> Result<Regex, HostError> = "mochi:host" "regexParse"',
  'extern __wasm_hostRegexTest : Regex -> string -> bool = "mochi:host" "regexTest"',
  'extern __wasm_hostRegexFind : Regex -> string -> Option<{ text: string, index: number, groups: [Option<string>] }> = "mochi:host" "regexFind"',
  'extern __wasm_hostRegexFindAll : Regex -> string -> [{ text: string, index: number, groups: [Option<string>] }] = "mochi:host" "regexFindAll"',
  'extern __wasm_hostRegexReplace : Regex -> string -> string -> string = "mochi:host" "regexReplace"',
  'extern __wasm_hostRegexReplaceWith : Regex -> ({ text: string, index: number, groups: [Option<string>] } -> string) -> string -> string = "mochi:host" "regexReplaceWith"',
  "let __wasm_Str_length = s => __wasm_strLen(s)",
  "let __wasm_Str_codeAt = (i, s) => i >= 0 && i < __wasm_strLen(s) && floor(i) == i ? Some(__wasm_strCode(s, i)) : None",
  "let __wasm_Str_get = (i, s) => i >= 0 && i < __wasm_strLen(s) && floor(i) == i ? Some(__wasm_strSub(s, i, i + 1)) : None",
  "let __wasm_Str_slice = (a, b, s) =>",
  "  let n = __wasm_strLen(s) in",
  "  let from = __wasm_cut(a, n) in",
  "  let to = __wasm_cut(b, n) in __wasm_strSub(s, from, to > from ? to : from)",
  "let __wasm_Str_fromCode = n => __wasm_strFrom((n != n || n - n != 0 ? 0 : n < 0 ? ceil(n) : floor(n)) % 65536)",
  "let __wasm_Str_concat = (a, b) => a ++ b",
  "let __wasm_Str_toUpper = s => __wasm_hostToUpper(s)",
  "let __wasm_Str_toLower = s => __wasm_hostToLower(s)",
  "let __wasm_Str_trim = s => __wasm_hostTrim(s)",
  "let __wasm_Str_replace = (find, repl, s) => __wasm_hostReplace(s, find, repl)",
  "let __wasm_Str_contains = (p, s) => __wasm_hostIndexOf(s, p, 0) >= 0",
  "let __wasm_Str_startsWith = (p, s) => let k = __wasm_strLen(p) in k <= __wasm_strLen(s) && __wasm_strSub(s, 0, k) == p",
  "let __wasm_Str_endsWith = (p, s) =>",
  "  let k = __wasm_strLen(p) in",
  "  let n = __wasm_strLen(s) in k <= n && __wasm_strSub(s, n - k, n) == p",
  "let __wasm_Str_toNumber = s => let n = __wasm_hostToNumber(s) in n != n ? None : Some(n)",
  "let __wasm_Str_join = (sep, xs) =>",
  "  let n = __wasm_len(xs) in",
  '    n == 0 ? "" : loop (i = 1, acc = __wasm_at(xs, 0)) { i == n ? acc : recur(i + 1, acc ++ sep ++ __wasm_at(xs, i)) }',
  "let __wasm_Str_split = (sep, s) =>",
  "  let n = __wasm_strLen(s) in",
  "  let k = __wasm_strLen(sep) in",
  "    k == 0",
  "      ? loop (i = 0, out = __wasm_new(n)) { i == n ? out : recur(i + 1, __wasm_set(out, i, __wasm_strSub(s, i, i + 1))) }",
  "      : loop (at = 0, i = 0, buf = __wasm_new(8)) {",
  "          let j = __wasm_hostIndexOf(s, sep, at) in",
  "          let out = i < __wasm_len(buf) ? buf : __wasm_copy(__wasm_new(i * 2), 0, buf, 0, i) in",
  "            j < 0",
  "              ? __wasm_slice(0, i + 1, __wasm_set(out, i, __wasm_strSub(s, at, n)))",
  "              : recur(j + k, i + 1, __wasm_set(out, i, __wasm_strSub(s, at, j)))",
  "        }",
  "let __wasm_cpEnd = (s, i, n) =>",
  "  let c = __wasm_strCode(s, i) in",
  "    c >= 55296 && c <= 56319 && i + 1 < n",
  "      ? let d = __wasm_strCode(s, i + 1) in d >= 56320 && d <= 57343 ? i + 2 : i + 1",
  "      : i + 1",
  "let __wasm_Str_chars = s =>",
  "  let n = __wasm_strLen(s) in",
  "  let count = loop (i = 0, c = 0) { i >= n ? c : recur(__wasm_cpEnd(s, i, n), c + 1) } in",
  "    loop (i = 0, j = 0, out = __wasm_new(count)) {",
  "      i >= n ? out : let e = __wasm_cpEnd(s, i, n) in recur(e, j + 1, __wasm_set(out, j, __wasm_strSub(s, i, e)))",
  "    }",
  "let __wasm_Regex_make = (p, f) => __wasm_hostRegexMake(p, f)",
  "let __wasm_Regex_parse = (p, f) => __wasm_hostRegexParse(p, f)",
  "let __wasm_Regex_test = (r, s) => __wasm_hostRegexTest(r, s)",
  "let __wasm_Regex_find = (r, s) => __wasm_hostRegexFind(r, s)",
  "let __wasm_Regex_findAll = (r, s) => __wasm_hostRegexFindAll(r, s)",
  "let __wasm_Regex_replace = (r, t, s) => __wasm_hostRegexReplace(r, t, s)",
  "let __wasm_Regex_replaceWith = (r, f, s) => __wasm_hostRegexReplaceWith(r, f, s)",
  "let __wasm_capitalize = (s: string) => let n = __wasm_strLen(s) in n == 0 ? s : __wasm_hostToUpper(__wasm_strSub(s, 0, 1)) ++ __wasm_strSub(s, 1, n)",
  "let __wasm_show_number = n => __wasm_hostShowNumber(n)",
  "let __wasm_show_string = s => __wasm_hostShowString(s)",
  "let __wasm_show_host = v => __wasm_hostShowAny(v)",
  'let __wasm_show_bool = b => b ? "true" : "false"',
  'let __wasm_show_unit = (u: ()) => "undefined"',
]);
/**
 * The `Str.x` names that resolve to helper `__wasm_Str_x`: all of `Str`.
 */
export const members = [
  "length",
  "codeAt",
  "get",
  "slice",
  "fromCode",
  "concat",
  "toUpper",
  "toLower",
  "trim",
  "replace",
  "contains",
  "startsWith",
  "endsWith",
  "toNumber",
  "join",
  "split",
  "chars",
];
/**
 * The `Regex.x` names that resolve to helper `__wasm_Regex_x`: all of `Regex`. Each
 * runs the runtime's function on the host, where a `Regex` is a `RegExp`.
 */
export const regexMembers = ["make", "parse", "test", "find", "findAll", "replace", "replaceWith"];
/**
 * The types `show` takes, each with helper `__wasm_show_<type>`.
 */
export const shown = ["number", "string", "bool", "unit"];
