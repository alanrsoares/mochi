import { _Str_join, _curry } from "@mochi/compiler/runtime";

/**
 * The string helpers' source. A function here may use only the wasm slice.
 */
export const stringsSrc = _Str_join("\n", [
  'extern __wasm_strLen : string -> number = "wasm" "strLen"',
  'extern __wasm_strCode : string -> number -> number = "wasm" "strCode"',
  'extern __wasm_strSub : string -> number -> number -> string = "wasm" "strSub"',
  'extern __wasm_strFrom : number -> string = "wasm" "strFrom"',
  "let __wasm_Str_length = s => __wasm_strLen(s)",
  "let __wasm_Str_codeAt = (i, s) => i >= 0 && i < __wasm_strLen(s) ? Some(__wasm_strCode(s, i)) : None",
  "let __wasm_Str_slice = (a, b, s) =>",
  "  let n = __wasm_strLen(s) in",
  "  let from = __wasm_cut(a, n) in",
  "  let to = __wasm_cut(b, n) in __wasm_strSub(s, from, to > from ? to : from)",
  "let __wasm_Str_fromCode = n => __wasm_strFrom((n != n || n - n != 0 ? 0 : n < 0 ? ceil(n) : floor(n)) % 65536)",
]);
/**
 * The `Str.x` names that resolve to helper `__wasm_Str_x`.
 */
export const members = ["length", "codeAt", "slice", "fromCode"];
