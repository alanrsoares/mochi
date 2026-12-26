import { _Str_join, _curry } from "@mochi-lang/compiler/runtime";

/**
 * The runtime helpers' source. A function here may use only the wasm slice.
 */
export const runtimeSrc = _Str_join("\n", [
  "let scaleTo = (y, r) => loop (t = y) { t * 2 <= r ? recur(t * 2) : t }",
  "let fmodSteps = (r0, t0, y) => loop (r = r0, t = t0) { t < y ? r : recur(r >= t ? r - t : r, t / 2) }",
  "let fmod = (x, y) =>",
  "  let ax = x < 0 ? -x : x in",
  "  let ay = y < 0 ? -y : y in",
  "    x != x || y != y || ay == 0 || ax - ax != 0",
  "      ? 0 / 0",
  "      : ay - ay != 0 || ax < ay",
  "      ? x",
  "      : let r = fmodSteps(ax, scaleTo(ay, ax), ay) in x < 0 ? -r : r",
  "let isSafeInt = x => floor(x) == x && abs(x) <= 4503599627370496",
  "let floorMod = (a, b) =>",
  "  isSafeInt(a) && isSafeInt(b) && b != 0",
  "    ? let r = a - b * floor(a / b) in r == 0 ? (b < 0 ? -0 : 0) : r",
  "    : fmod(fmod(a, b) + b, b)",
]);
