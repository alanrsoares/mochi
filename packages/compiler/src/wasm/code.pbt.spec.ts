// `f64.const` immediates must be the exact IEEE 754 bytes of the literal
// (ADR 0163): the Mochi encoder agrees with DataView on every double.
import { expect, test } from "bun:test";
import fc from "fast-check";

type CodeApi = {
  f64Bytes: (x: number) => number[];
  uleb: (n: number) => number[];
  sleb: (n: number) => number[];
};
// tsc has no declarations for `.mochi`; Bun's test preload compiles it.
const { f64Bytes, uleb, sleb } = (await import("./code.mochi" as string)) as CodeApi;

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

test("uleb is unsigned LEB128", () => {
  expect(uleb(0)).toEqual([0]);
  expect(uleb(127)).toEqual([127]);
  expect(uleb(128)).toEqual([128, 1]);
  expect(uleb(624485)).toEqual([0xe5, 0x8e, 0x26]);
});

// Decodes signed LEB128: the last byte's bit 6 is the sign. Every byte but the
// last has the continuation bit 7 set; the last has it clear.
const unsleb = (bytes: number[]): number => {
  expect(bytes.length).toBeGreaterThan(0);
  expect(bytes.slice(0, -1).every((b) => b & 0x80)).toBe(true);
  expect((bytes.at(-1) ?? 0) & 0x80).toBe(0);
  let n = 0;
  let scale = 1;
  for (const b of bytes) {
    n += (b & 0x7f) * scale;
    scale *= 128;
  }
  return (bytes.at(-1) ?? 0) & 0x40 ? n - scale : n;
};

test("sleb is signed LEB128 of a non-negative integer", () => {
  expect(sleb(63)).toEqual([63]);
  expect(sleb(64)).toEqual([0xc0, 0]);
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 2 ** 31 - 1 }), (n) => {
      expect(unsleb(sleb(n))).toBe(n);
    }),
  );
});
