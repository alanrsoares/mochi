// A fold with a lambda (the native method, ADR 0287) against the same fold with a
// named callback (the helper). TypeScript, because the host logs, throws and makes
// holes.
import { expect, test } from "bun:test";
import { compileAndEval } from "@mochi-lang/test-support";

type Step = (acc: unknown) => (x: unknown) => unknown;
type Fold = (step: Step, init: () => unknown, source: () => readonly unknown[]) => unknown;

const folds = compileAndEval(
  `let named = (step, init, source) => Array.reduce(step, init(), source())
let lambda = (step, init, source) => Array.reduce((acc, x) => step(acc)(x), init(), source())
let start = (step, init, source) => let xs = source() in Array.reduce((acc, x) => step(acc)(x), init(), xs)
let still = (step, init, source) => let first = init() in source() |> Array.reduce((acc, x) => step(acc)(x), first)`,
  "{ named, lambda, start, still }",
) as Record<"named" | "lambda" | "start" | "still", Fold>;

const maps = compileAndEval(
  `let named = (f, xs) => Array.mapIndexed(f, xs)
let lambda = (f, xs) => Array.mapIndexed((x, i) => f(x)(i), xs)`,
  "{ named, lambda }",
) as Record<"named" | "lambda", (f: Step, xs: readonly unknown[]) => unknown>;

const outcome = (run: () => unknown): unknown => {
  try {
    return { value: run() };
  } catch (e) {
    return { thrown: String(e) };
  }
};

const text = (xs: readonly unknown[]): string =>
  xs.map((x) => (Object.is(x, -0) ? "-0" : String(x))).join();

// biome-ignore lint/suspicious/noSparseArray: a host array can have a hole.
const holed = [1, , 3];

const inputs: readonly (readonly unknown[])[] = [
  [],
  [1, 2, 3],
  [Number.NaN, -0, 0],
  holed,
  [undefined, null],
];

const steps: Record<string, Step> = {
  log: (acc) => (x) => `${acc}|${text([x])}`,
  last: () => (x) => x,
  throws: (acc) => (x) => {
    if (x === 2) throw new Error(`at ${acc}`);
    return x;
  },
};

test.each(Object.keys(steps))("a lambda gives the value of a named callback: %s", (name) => {
  const step = steps[name] as Step;
  for (const xs of inputs) {
    const runs = Object.values(folds).map((fold) =>
      outcome(() =>
        fold(
          step,
          () => -0,
          () => xs,
        ),
      ),
    );
    for (const run of runs) expect(run).toEqual(runs[0]);
    expect(outcome(() => maps.lambda(step, xs))).toEqual(outcome(() => maps.named(step, xs)));
  }
});

test("a hole stays a hole", () => {
  const out = maps.lambda((x) => (i) => [x, i], holed) as readonly unknown[];
  expect(1 in out).toBe(false);
  expect(out[2]).toEqual([3, 2]);
});

test("an empty array gives the start value itself", () => {
  const start = {};
  expect(
    folds.start(
      steps.log as Step,
      () => start,
      () => [],
    ),
  ).toBe(start);
});

test("the start value runs before the array when both have an effect", () => {
  const order = (fold: Fold): string => {
    const seen: string[] = [];
    fold(
      (acc) => (x) => {
        seen.push(`step ${x}`);
        return acc;
      },
      () => {
        seen.push("init");
        return 0;
      },
      () => {
        seen.push("source");
        return [1, 2];
      },
    );
    return seen.join();
  };
  expect(order(folds.lambda)).toBe("init,source,step 1,step 2");
  expect(order(folds.named)).toBe(order(folds.lambda));
  expect(order(folds.still)).toBe(order(folds.lambda));
  expect(order(folds.start)).toBe("source,init,step 1,step 2");
});

test("a write to the array in a step does as in the helper", () => {
  const grow = (fold: Fold): unknown => {
    const xs = [1, 2, 3];
    const sum = fold(
      (acc) => (x) => {
        xs.push(10);
        xs[2] = 7;
        return (acc as number) + (x as number);
      },
      () => 0,
      () => xs,
    );
    return [sum, xs];
  };
  expect(grow(folds.start)).toEqual(grow(folds.named));
});

test("a spread copies its array after the effects before it", () => {
  type Sources = (xs: number[], effect: () => unknown) => unknown;
  const copies = compileAndEval(
    `let fold = (xs, init) => Array.reduce((acc, x) => acc + x, init(), [...xs])
let start = (xs, source) => Array.reduce((acc, x) => [...acc, x], [...xs], source())
let record = (r, source) => Array.reduce((acc, x) => { ...acc, last: x }, { ...r, last: 0 }, source())`,
    "{ fold, start, record }",
  ) as { fold: Sources; start: Sources; record: (r: object, effect: () => unknown) => unknown };
  const grows = (run: Sources, result: unknown): unknown => {
    const xs = [1];
    return run(xs, () => {
      xs.push(2);
      return result;
    });
  };
  expect(grows(copies.fold, 0)).toBe(3);
  expect(grows(copies.start, [9])).toEqual([1, 9]);
  const r = { size: 1 };
  const changed = copies.record(r, () => {
    r.size = 2;
    return [9];
  });
  expect(changed).toEqual({ size: 1, last: 9 });
});
