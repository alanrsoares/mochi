// `f64.const` immediates must be the exact IEEE 754 bytes of the literal
// (ADR 0163): the Mochi encoder agrees with DataView on every double.
import { expect, test } from "bun:test";
import fc from "fast-check";

type CodeApi = { f64Bytes: (x: number) => number[] };
// tsc has no declarations for `.mochi`; Bun's test preload compiles it.
const { f64Bytes } = (await import("./code.mochi" as string)) as CodeApi;

const viaDataView = (x: number): number[] => {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x, true);
  return [...new Uint8Array(view.buffer)];
};

test("f64Bytes matches DataView for every double, NaN as the canonical quiet NaN", () => {
  fc.assert(
    fc.property(fc.double(), (x) => {
      expect(f64Bytes(x)).toEqual(viaDataView(Number.isNaN(x) ? Number.NaN : x));
    }),
    { numRuns: 2000 },
  );
});

test.each([0, -0, 5e-324, 2.2250738585072014e-308, 1.7976931348623157e308, -Infinity, 0.1])(
  "f64Bytes(%p) matches DataView",
  (x) => {
    expect(f64Bytes(x)).toEqual(viaDataView(x));
  },
);
