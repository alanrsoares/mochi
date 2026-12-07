/**
 * Stage 0 differential check (#214): every program's WASM result must equal the
 * JS backend's (`showValue`, so `-0`/`NaN`/variant shapes count), unoptimized and
 * at -O2. Run with `bun run --filter @mochi/wasm-spike test:spike`.
 */
import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { emitWat } from "./emit.ts";
import { type SpikeValue, showValue } from "./host.ts";
import { DEEP, PROGRAMS, type Program } from "./programs.ts";
import { caseLabel, jsBindings, runJs, runWasm, showOutcome } from "./run.ts";
import { build, type SpikeInstance } from "./wasm.ts";

const wasmOf = (p: Program, optimize: boolean): SpikeInstance => {
  const emitted = emitWat(p.src);
  if (emitted._tag === "Err") throw new Error(JSON.stringify(emitted.error));
  const inst = build(emitted.value, { optimize });
  if (inst._tag === "Err") throw new Error(inst.error);
  return inst.value;
};

const program = (name: string): Program => PROGRAMS.find((x) => x.name === name) as Program;

/** `label: js / wasm` per case, so a mismatch names the case. */
const outcomes = (p: Program, wasm: SpikeInstance) => {
  const js = jsBindings(p);
  return p.cases.map(
    (c) => `${caseLabel(c)}: ${showOutcome(runJs(js, c))} / ${showOutcome(runWasm(wasm, c))}`,
  );
};
const expected = (p: Program) => {
  const js = jsBindings(p);
  return p.cases.map(
    (c) => `${caseLabel(c)}: ${showOutcome(runJs(js, c))} / ${showOutcome(runJs(js, c))}`,
  );
};

describe.each([false, true])("wasm == js (optimize=%p)", (optimize) => {
  for (const p of PROGRAMS) {
    const run = p.knownGap === undefined ? test : test.failing;
    run(p.name, () => {
      expect(outcomes(p, wasmOf(p, optimize))).toEqual(expected(p));
    });
  }
});

describe("tail calls past the JS stack", () => {
  test.each(DEEP.map((d) => [`${d.call}(${d.args.join(", ")})`, d] as const))("%s", (_, d) => {
    expect(runWasm(wasmOf(program(d.program), true), { call: d.call, args: d.args })).toEqual({
      ok: true,
      value: d.expect,
    });
  });
});

/** Random inputs on both backends; `showValue` keeps -0/NaN distinct. */
const agrees = (
  name: string,
  fn: string,
  arb: fc.Arbitrary<SpikeValue[]>,
  numRuns?: number,
): void => {
  test(`${name}: ${fn}`, () => {
    const p = program(name);
    const wasm = wasmOf(p, true);
    const js = jsBindings(p);
    fc.assert(
      fc.property(arb, (args) =>
        Object.is(
          showValue(wasm.call(fn, args)),
          showValue((js[fn] as (...xs: SpikeValue[]) => unknown)(...args)),
        ),
      ),
      { numRuns },
    );
  });
};

describe("properties: wasm agrees with JS on random inputs", () => {
  const int = fc.integer({ min: -1_000_000_000, max: 1_000_000_000 });
  agrees("integer-mod", "m", fc.tuple(int, int));
  const dbl = fc.double();
  for (const f of ["s1", "s2", "s3", "s4", "s5"])
    agrees("curry-shapes", f, fc.tuple(dbl, dbl, dbl));
  // Each run builds and folds lists of up to 300 cells on both sides.
  const n = fc.integer({ min: 0, max: 300 });
  agrees("list-fold", "sumSquaresOfOdds", fc.tuple(n), 50);
  agrees("list-fold", "hasMultipleOf", fc.tuple(fc.integer({ min: 1, max: 50 }), n), 50);
  agrees("variants", "calc", fc.tuple(dbl, dbl, dbl));
  // Records: key order through literal + update spread, open-row reads.
  for (const f of ["order", "reorder", "applyF"]) agrees("records", f, fc.tuple(dbl));
  agrees("records", "viaOpen", fc.tuple(dbl, dbl));
  // Strings: the number-to-string contract (host Number::toString) and UTF-16 index edges.
  agrees("strings", "fmt", fc.tuple(dbl));
  // Any code point, plus lone surrogates (JS strings are UTF-16 and allow them).
  const unit = fc.oneof(
    fc.constantFrom("\ud800", "\udfff"),
    fc.string({ unit: "binary", minLength: 1, maxLength: 1 }),
  );
  const str = fc.string({ unit, maxLength: 12 });
  const idx = fc.oneof(fc.integer({ min: -15, max: 15 }), dbl);
  agrees("strings", "slice", fc.tuple(idx, idx, str));
  agrees("strings", "codeAt", fc.tuple(idx, str));
  agrees("strings", "len", fc.tuple(str));
  agrees("strings", "quoted", fc.tuple(str));
  agrees("strings", "fromCode", fc.tuple(fc.oneof(fc.integer({ min: -70_000, max: 70_000 }), dbl)));
  agrees("strings", "same", fc.tuple(str, str));
});

describe("capability errors, not miscompiles", () => {
  test.each([
    ["string op outside the subset", "let f = (s: string) => Str.toUpper(s)", "Str.toUpper"],
    ["lone surrogate literal", `let s = "a${String.fromCharCode(0xd800)}"`, "lone surrogate"],
    ["show on a function", "let f = (a: number) => show(x => x + a)", "show on a function"],
    ["record pattern", "let f = r => switch r { | { x } => x }", "pattern PRecord"],
    ["record param pattern", "let f = ({ x }) => x + 1", "LPRecord"],
    ["record eq", "let f = (a: number) => { x: a } == { x: a }", "structural `eq`"],
    ["optional field", "type O = { x?: number }\nlet f = (o: O) => o.x", "optional"],
    ["tuple", "let t = (a: number) => (a, a)", "Stage 0 has"],
    ["polymorphic eq", "let same = (a, b) => a == b", "structural `eq`"],
    ["variant eq", "let isNone = (o: Option<number>) => o == None", "structural `eq`"],
    ["nullary lambda", "let one = () => 1", "nullary"],
    ["closure arity", "let f = (a, b, c, d, e, f, g) => a\nlet h = f", "closure of arity 7"],
    ["unknown prelude fn", "let f = (x: number) => clamp(0, 10, x)", "clamp"],
  ])("%s", (_, src, needle) => {
    const r = emitWat(src);
    expect(r._tag).toBe("Err");
    expect(JSON.stringify(r)).toContain(needle);
  });
});
