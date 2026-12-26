// The order that `compare` gives to records and variants, on values that only the host
// can build: an optional field that is absent, keys in another order, and records with
// random keys. The laws of Map and Set are in `structural.spec.mochi`. This reads the
// runtime text, the one source of the JS and the typed TS backends.
import { expect, test } from "bun:test";
import { preludeJs } from "@mochi-lang/compiler/prelude";
import fc from "fast-check";

type Runtime = {
  eq: (a: unknown, b: unknown) => boolean;
  compare: (a: unknown, b: unknown) => number;
};

const rt = new Function(`${preludeJs}\nreturn { eq, compare };`)() as Runtime;
const { eq, compare } = rt;

// Same-schema, finite values: NaN, functions, cycles and identity-keyed host
// collections do not have the equality/order equivalence asserted here.
const rowFixture = fc.record(
  {
    a: fc.option(fc.integer(), { nil: undefined }),
    b: fc.array(fc.integer(), { maxLength: 6 }),
    child: fc.record({ z: fc.integer() }),
  },
  { requiredKeys: ["b", "child"], noNullPrototype: true },
);
const variantFixture = fc.oneof(
  // Null-prototype objects are `Dict`s (ADR 0150), never variants.
  fc.record({ _tag: fc.constant("Leaf"), _0: fc.integer() }, { noNullPrototype: true }),
  fc.record(
    { _tag: fc.constant("Branch"), left: rowFixture, right: rowFixture },
    { noNullPrototype: true },
  ),
);
const wideRecordFixture = fc.dictionary(fc.string({ maxLength: 10 }), fc.integer(), {
  minKeys: 17,
  maxKeys: 24,
});
const smallRecordFixture = fc.dictionary(fc.string({ maxLength: 10 }), fc.integer(), {
  minKeys: 2,
  maxKeys: 16,
});

test("structural ordering laws hold for finite records and variants", () => {
  for (const value of [rowFixture, variantFixture, smallRecordFixture, wideRecordFixture]) {
    fc.assert(
      fc.property(value, value, value, (a, b, c) => {
        const ab = compare(a, b),
          bc = compare(b, c),
          ac = compare(a, c);
        expect(Math.sign(ab) + Math.sign(compare(b, a))).toBe(0);
        if (ab <= 0 && bc <= 0) expect(ac).toBeLessThanOrEqual(0);
        expect(ab === 0).toBe(eq(a, b));
        const reversed = Object.fromEntries(Object.entries(a).reverse());
        expect(compare(a, reversed)).toBe(0);
        expect(compare(a, b)).toBe(compare(reversed, b));
      }),
      { numRuns: 500 },
    );
  }
});

// Each kind of value that a mixed union can hold (ADR 0328).
const mixedFixture = fc.oneof(
  fc.integer(),
  fc.boolean(),
  fc.constantFrom("2", "10", "", "x", "true"),
  fc.array(fc.integer(), { maxLength: 2 }),
  rowFixture,
  variantFixture,
);

test("compare is a total order on values of different kinds", () => {
  fc.assert(
    fc.property(mixedFixture, mixedFixture, mixedFixture, (a, b, c) => {
      expect(compare(a, b) === 0).toBe(eq(a, b));
      expect(Math.sign(compare(a, b)) + Math.sign(compare(b, a))).toBe(0);
      if (compare(a, b) <= 0 && compare(b, c) <= 0) expect(compare(a, c)).toBeLessThanOrEqual(0);
    }),
    { numRuns: 2000 },
  );
});
