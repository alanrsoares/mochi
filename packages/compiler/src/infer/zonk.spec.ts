import { expect, test } from "bun:test";
import { type St, type Ty, tArrow, tCon, tNumber, zonk } from "./host-types";

/** A substitution that binds variable 0 to `number` and counts its lookups. */
class CountingMap extends Map<number, Ty> {
  lookups = 0;
  override get(id: number): Ty | undefined {
    this.lookups++;
    return super.get(id);
  }
}

const lookupsFor = (wrap: (t: Ty) => Ty, depth: number): number => {
  const chunk = new CountingMap([[0, tNumber]]);
  const st = { tv: new Map([[0, chunk]]), rv: new Map() } as unknown as St;
  let t: Ty = { _tag: "TyVar", id: 0 };
  for (let i = 0; i < depth; i++) t = wrap(t);
  zonk(t, st);
  return chunk.lookups;
};

const free: Ty = { _tag: "TyVar", id: 1 };

// A walk that starts again at each level above a solved variable costs depth
// times size: 50 levels then give about 1,400 lookups.
test.each([
  ["function results", (t: Ty) => tArrow(free, t)],
  ["type arguments", (t: Ty) => tCon("Map", [free, t])],
] as const)("zonk looks at each variable a fixed number of times: %s", (_, wrap) => {
  expect(lookupsFor(wrap, 50)).toBeLessThanOrEqual(4 * 51);
});
