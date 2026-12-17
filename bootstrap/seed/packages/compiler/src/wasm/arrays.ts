import type { Option, Result } from "@mochi/compiler/runtime";

import { _Str_join, _curry } from "@mochi/compiler/runtime";

/**
 * The array helpers' source. A function here may use only the wasm slice.
 */
export const arraysSrc = _Str_join("\n", [
  'extern __wasm_len : [a] -> number = "wasm" "len"',
  'extern __wasm_at : [a] -> number -> a = "wasm" "get"',
  'extern __wasm_new : number -> [a] = "wasm" "new"',
  'extern __wasm_set : [a] -> number -> a -> [a] = "wasm" "set"',
  'extern __wasm_copy : [a] -> number -> [a] -> number -> number -> [a] = "wasm" "copy"',
  'extern __wasm_setOf : [a] -> Set<a> = "wasm" "setOf"',
  'extern __wasm_setElems : Set<a> -> [a] = "wasm" "setElems"',
  'extern __wasm_setKey : a -> a = "wasm" "setKey"',
  'extern __wasm_mapOf : [(k, v)] -> Map<k, v> = "wasm" "mapOf"',
  'extern __wasm_mapEntries : Map<k, v> -> [(k, v)] = "wasm" "mapEntries"',
  "let __wasm_length = xs => __wasm_len(xs)",
  "let __wasm_slice = (from, to, xs) => let n = to > from ? to - from : 0 in __wasm_copy(__wasm_new(n), 0, xs, from, n)",
  "let __wasm_cut = (k, n) => let t = k != k ? 0 : k < 0 ? ceil(k) : floor(k) in t < 0 ? (n + t < 0 ? 0 : n + t) : (t > n ? n : t)",
  "let __wasm_map = (f, xs) =>",
  "  let n = __wasm_len(xs) in",
  "    loop (i = 0, out = __wasm_new(n)) { i == n ? out : recur(i + 1, __wasm_set(out, i, f(__wasm_at(xs, i)))) }",
  "let __wasm_filter = (p, xs) =>",
  "  let n = __wasm_len(xs) in",
  "    loop (i = 0, j = 0, out = __wasm_new(n)) {",
  "      i == n",
  "        ? __wasm_slice(0, j, out)",
  "        : let x = __wasm_at(xs, i) in p(x) ? recur(i + 1, j + 1, __wasm_set(out, j, x)) : recur(i + 1, j, out)",
  "    }",
  "let __wasm_reduce = (f, init, xs) =>",
  "  let n = __wasm_len(xs) in",
  "    loop (i = 0, acc = init) { i == n ? acc : recur(i + 1, f(acc, __wasm_at(xs, i))) }",
  "let __wasm_concat = (xs, ys) =>",
  "  let m = __wasm_len(xs) in",
  "  let n = __wasm_len(ys) in",
  "    __wasm_copy(__wasm_copy(__wasm_new(m + n), 0, xs, 0, m), m, ys, 0, n)",
  "let __wasm_flatMap = (f, xs) =>",
  "  let parts = __wasm_map(f, xs) in",
  "  let n = __wasm_len(parts) in",
  "  let total = loop (i = 0, t = 0) { i == n ? t : recur(i + 1, t + __wasm_len(__wasm_at(parts, i))) } in",
  "    loop (i = 0, at = 0, out = __wasm_new(total)) {",
  "      i == n",
  "        ? out",
  "        : let p = __wasm_at(parts, i) in",
  "          let k = __wasm_len(p) in recur(i + 1, at + k, __wasm_copy(out, at, p, 0, k))",
  "    }",
  "let __wasm_reverse = xs =>",
  "  let n = __wasm_len(xs) in",
  "    loop (i = 0, out = __wasm_new(n)) { i == n ? out : recur(i + 1, __wasm_set(out, i, __wasm_at(xs, n - 1 - i))) }",
  "let __wasm_append = (x, xs) => let n = __wasm_len(xs) in __wasm_set(__wasm_copy(__wasm_new(n + 1), 0, xs, 0, n), n, x)",
  "let __wasm_prepend = (x, xs) => let n = __wasm_len(xs) in __wasm_set(__wasm_copy(__wasm_new(n + 1), 1, xs, 0, n), 0, x)",
  "let __wasm_take = (k, xs) => let n = __wasm_len(xs) in __wasm_slice(0, __wasm_cut(k, n), xs)",
  "let __wasm_drop = (k, xs) => let n = __wasm_len(xs) in __wasm_slice(__wasm_cut(k, n), n, xs)",
  "let __wasm_tail = xs => let n = __wasm_len(xs) in __wasm_slice(n == 0 ? 0 : 1, n, xs)",
  "let __wasm_head = xs => __wasm_len(xs) > 0 ? Some(__wasm_at(xs, 0)) : None",
  "let __wasm_find = (p, xs) =>",
  "  let n = __wasm_len(xs) in",
  "    loop (i = 0) { i == n ? None : let x = __wasm_at(xs, i) in p(x) ? Some(x) : recur(i + 1) }",
  "let __wasm_get = (i, xs) => i >= 0 && i < __wasm_len(xs) ? Some(__wasm_at(xs, i)) : None",
  "let __wasm_memberOf = (x, xs, n) =>",
  "  x != x",
  "    ? loop (i = 0) { i == n ? false : let y = __wasm_at(xs, i) in y != y ? true : recur(i + 1) }",
  "    : loop (i = 0) { i == n ? false : __wasm_at(xs, i) == x ? true : recur(i + 1) }",
  "let __wasm_distinct = xs =>",
  "  let n = __wasm_len(xs) in",
  "    loop (i = 0, j = 0, out = __wasm_new(n)) {",
  "      i == n",
  "        ? __wasm_setOf(__wasm_slice(0, j, out))",
  "        : let x = __wasm_at(xs, i) in __wasm_memberOf(x, out, j) ? recur(i + 1, j, out) : recur(i + 1, j + 1, __wasm_set(out, j, __wasm_setKey(x)))",
  "    }",
  "let __wasm_Set_has = (x, s) => let xs = __wasm_setElems(s) in __wasm_memberOf(x, xs, __wasm_len(xs))",
  "let __wasm_Set_fromArray = xs => __wasm_distinct(xs)",
  "let __wasm_Set_toArray = s => __wasm_setElems(s)",
  "let __wasm_Set_size = s => __wasm_len(__wasm_setElems(s))",
  "let __wasm_Set_add = (x, s) => __wasm_Set_has(x, s) ? s : __wasm_setOf(__wasm_append(__wasm_setKey(x), __wasm_setElems(s)))",
  "let __wasm_Set_delete = (x, s) => __wasm_setOf(__wasm_filter(y => !(y == x || (y != y && x != x)), __wasm_setElems(s)))",
  "let __wasm_Set_union = (a, b) => __wasm_distinct(__wasm_concat(__wasm_setElems(a), __wasm_setElems(b)))",
  "let __wasm_Set_intersect = (a, b) => __wasm_setOf(__wasm_filter(x => __wasm_Set_has(x, b), __wasm_setElems(a)))",
  "let __wasm_Set_diff = (a, b) => __wasm_setOf(__wasm_filter(x => !__wasm_Set_has(x, b), __wasm_setElems(a)))",
  "let __wasm_fst = e => switch e { | (k, _) => k }",
  "let __wasm_snd = e => switch e { | (_, v) => v }",
  "let __wasm_mapIndex = (k, es) =>",
  "  let n = __wasm_len(es) in",
  "    loop (i = 0) { i == n ? -1 : let x = __wasm_fst(__wasm_at(es, i)) in x == k || (x != x && k != k) ? i : recur(i + 1) }",
  "let __wasm_Map_has = (k, m) => __wasm_mapIndex(k, __wasm_mapEntries(m)) >= 0",
  "let __wasm_Map_get = (k, m) =>",
  "  let es = __wasm_mapEntries(m) in",
  "  let i = __wasm_mapIndex(k, es) in i < 0 ? None : Some(__wasm_snd(__wasm_at(es, i)))",
  "let __wasm_Map_getOr = (d, k, m) => switch __wasm_Map_get(k, m) { | Some(v) => v | None => d }",
  "let __wasm_Map_set = (k, v, m) =>",
  "  let es = __wasm_mapEntries(m) in",
  "  let n = __wasm_len(es) in",
  "  let i = __wasm_mapIndex(k, es) in",
  "    __wasm_mapOf(i < 0 ? __wasm_append((__wasm_setKey(k), v), es) : __wasm_set(__wasm_slice(0, n, es), i, (__wasm_fst(__wasm_at(es, i)), v)))",
  "let __wasm_Map_delete = (k, m) =>",
  "  let es = __wasm_mapEntries(m) in",
  "  let i = __wasm_mapIndex(k, es) in",
  "    i < 0 ? m : __wasm_mapOf(__wasm_concat(__wasm_slice(0, i, es), __wasm_slice(i + 1, __wasm_len(es), es)))",
  "let __wasm_Map_size = m => __wasm_len(__wasm_mapEntries(m))",
  "let __wasm_Map_keys = m => __wasm_map(e => __wasm_fst(e), __wasm_mapEntries(m))",
  "let __wasm_Map_values = m => __wasm_map(e => __wasm_snd(e), __wasm_mapEntries(m))",
  "let __wasm_Map_fromEntries = es => __wasm_reduce((m, e) => __wasm_Map_set(__wasm_fst(e), __wasm_snd(e), m), __wasm_mapOf(__wasm_new(0)), es)",
  "let __wasm_Option_map = (f, o) => switch o { | Some(x) => Some(f(x)) | None => None }",
  "let __wasm_Option_flatMap = (f, o) => switch o { | Some(x) => f(x) | None => None }",
  "let __wasm_Option_mapOr = (d, f, o) => switch o { | Some(x) => f(x) | None => d }",
  "let __wasm_Option_exists = (p, o) => switch o { | Some(x) => p(x) | None => false }",
  "let __wasm_Option_contains = (v, o) => switch o { | Some(x) => x == v | None => false }",
  "let __wasm_Option_unwrapOr = (d, o) => switch o { | Some(x) => x | None => d }",
  "let __wasm_Option_orElse = (fb, o) => switch o { | Some(_) => o | None => fb }",
  "let __wasm_Option_isSome = o => switch o { | Some(_) => true | None => false }",
  "let __wasm_Option_isNone = o => switch o { | Some(_) => false | None => true }",
  "let __wasm_Result_map = (f, r) => switch r { | Ok(x) => Ok(f(x)) | Err(e) => Err(e) }",
  "let __wasm_Result_mapErr = (f, r) => switch r { | Ok(x) => Ok(x) | Err(e) => Err(f(e)) }",
  "let __wasm_Result_flatMap = (f, r) => switch r { | Ok(x) => f(x) | Err(e) => Err(e) }",
  "let __wasm_Result_unwrapOr = (d, r) => switch r { | Ok(x) => x | Err(_) => d }",
  "let __wasm_Result_isOk = r => switch r { | Ok(_) => true | Err(_) => false }",
  "let __wasm_Result_isErr = r => switch r { | Ok(_) => false | Err(_) => true }",
]);
/**
 * The unqualified prelude globals that resolve to a helper here.
 */
export const globals = ["map", "filter", "reduce", "length"];
/**
 * The `Array.x` names that resolve to helper `__wasm_x`.
 */
export const members = [
  "map",
  "filter",
  "reduce",
  "length",
  "concat",
  "flatMap",
  "reverse",
  "append",
  "prepend",
  "take",
  "drop",
  "tail",
  "head",
  "find",
  "get",
];
/**
 * The `Set.x` names that resolve to helper `__wasm_Set_x`: every function
 * of `Set`. `Set.empty` is a value, which the slice does not have.
 */
export const setMembers = [
  "has",
  "fromArray",
  "toArray",
  "size",
  "add",
  "delete",
  "union",
  "intersect",
  "diff",
];
/**
 * The `Map.x` names that resolve to helper `__wasm_Map_x`: every function
 * of `Map`. `Map.empty` is a value, which the slice does not have; `#{}` is
 * the empty map.
 */
export const mapMembers = [
  "has",
  "get",
  "getOr",
  "set",
  "delete",
  "size",
  "keys",
  "values",
  "fromEntries",
];
/**
 * The `Option.x` names that resolve to helper `__wasm_Option_x`: all of
 * `Option`.
 */
export const optionMembers = [
  "map",
  "flatMap",
  "mapOr",
  "exists",
  "contains",
  "unwrapOr",
  "orElse",
  "isSome",
  "isNone",
];
/**
 * The `Result.x` names that resolve to helper `__wasm_Result_x`: all of
 * `Result`.
 */
export const resultMembers = ["map", "mapErr", "flatMap", "unwrapOr", "isOk", "isErr"];
