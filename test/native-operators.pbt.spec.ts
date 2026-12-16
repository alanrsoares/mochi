// ADR 0171: `==` / `!=` on operands inference proves are strings, numbers or
// bools emit JavaScript's `===` / `!==`. The fold must agree with the
// structural `eq` that a polymorphic comparison still calls.
import { expect, test } from "bun:test";
import { compileAndEval, compileJs } from "@mochi/test-support";
import fc from "fast-check";

type Cmp = (a: unknown, b: unknown) => boolean;

const pairOf = (ty: string): { typed: Cmp; typedNe: Cmp; poly: Cmp } => {
  const src = `let typed = (a: ${ty}, b: ${ty}) => a == b
let typedNe = (a: ${ty}, b: ${ty}) => a != b
let poly = (a, b) => a == b`;
  return compileAndEval(src, "{ typed, typedNe, poly }") as {
    typed: Cmp;
    typedNe: Cmp;
    poly: Cmp;
  };
};

test.each([
  ["number", fc.double()],
  ["string", fc.string()],
  ["bool", fc.boolean()],
] as const)("folded == on %s agrees with structural eq", (ty, arb) => {
  const f = pairOf(ty);
  fc.assert(
    fc.property(arb, arb, (a, b) => {
      expect(f.typed(a, b)).toBe(f.poly(a, b));
      expect(f.typedNe(a, b)).toBe(!f.poly(a, b));
    }),
  );
  // Equal operands, which random pairs rarely draw.
  fc.assert(fc.property(arb, (a) => expect(f.typed(a, a)).toBe(f.poly(a, a))));
});

test.each([
  ["let f = (a: number, b: number) => a == b", "(a === b)"],
  ["let f = (a: string, b: string) => a != b", "(a !== b)"],
  ["let f = (a: number, b: number) => a + b * a", "(a + (b * a))"],
  ["let f = (a: number, b: number) => a <= b", "(a <= b)"],
])("%p emits a native operator", (src, want) => {
  expect(compileJs(src)).toContain(want);
});

test.each([
  ["a type variable", "let f = (a, b) => a == b"],
  ["an array", "let f = (a: [number], b: [number]) => a == b"],
  ["a record", "type P = { x: number }\nlet f = (a: P, b: P) => a == b"],
])("== on %s stays structural", (_, src) => {
  expect(compileJs(src)).toContain("eq(a, b)");
});

test("a ctor name a parameter shadows keeps structural eq", () => {
  const src =
    "type Flag = Off | On\nlet cmp = (Off: Flag, x: Flag) => x == Off\nlet ne = (Off: Flag, x: Flag) => x != Off\nlet r = [cmp(On, On), ne(On, On), cmp(Off, On)]";
  expect(compileAndEval(src, "r")).toEqual([true, false, false]);
});
