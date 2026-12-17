import { describe, expect, test } from "bun:test";
import { invalidModuleMessage, wasmValid } from "./validate.ts";

// A module with one import and two functions of type () -> i32. Function 2,
// named `bad_fn`, returns nothing, so it does not validate.
const invalid = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0,
  // type section: () -> i32
  1, 5, 1, 96, 0, 1, 127,
  // import section: m.f, a function of type 0
  2, 7, 1, 1, 109, 1, 102, 0, 0,
  // function section: two functions of type 0
  3, 3, 2, 0, 0,
  // code section: `i32.const 1`, then an empty body
  10, 9, 2, 4, 0, 65, 1, 11, 2, 0, 11,
  // name section: 1 -> "foo", 2 -> "bad_fn"
  0, 21, 4, 110, 97, 109, 101, 1, 14, 2, 1, 3, 102, 111, 111, 2, 6, 98, 97, 100, 95, 102, 110,
]);

describe("invalidModuleMessage (ADR 0199)", () => {
  test("names the function that fails and keeps the engine's message", () => {
    expect(wasmValid(invalid)).toBe(false);
    const message = invalidModuleMessage(invalid);
    expect(message).toStartWith(
      "wasm: emitted module failed validation in function 'bad_fn' (compiler bug): ",
    );
  });
});
