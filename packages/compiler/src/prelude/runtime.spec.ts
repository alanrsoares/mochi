// The generated typed runtime (src/runtime.ts, ADR 0026) must not just
// type-check — its bodies must behave identically to the JS backend's inlined
// preamble, since both are meant to be the same prelude. Spot-check the shapes
// that matter: currying, structural eq, collection ops, Option ctors.
import { expect, test } from "bun:test";
import {
  _Array_contains,
  _Array_dedupe,
  _Array_dedupeBy,
  _built,
  _curry,
  _Dict_empty,
  _Dict_entries,
  _Dict_fromEntries,
  _Dict_get,
  _Dict_remove,
  _Dict_set,
  _Dict_size,
  _Map_delete,
  _Map_fromEntries,
  _Map_get,
  _Map_getOr,
  _Map_set,
  _Option_match,
  _PMap,
  _PSet,
  _Result_match,
  _Set_add,
  _Set_delete,
  _Set_diff,
  _Set_fromArray,
  _Set_has,
  _Set_intersect,
  _Set_size,
  _Set_union,
  _Task_all,
  _Task_delay,
  _Task_of,
  _Task_race,
  add,
  compare,
  eq,
  map,
  None,
  Some,
  show,
} from "@mochi-lang/compiler/runtime";
import fc from "fast-check";

test("_curry supports grouped and one-at-a-time application", () => {
  expect(add(2, 3)).toBe(5);
  // Curried application works at runtime (via _curry); the static type is flat.
  const add2 = (add as unknown as (a: number) => (b: number) => number)(2);
  expect(add2(3)).toBe(5);
  expect(_curry(2, (a: number, b: number) => a + b)(4)(5)).toBe(9);
});

test("eq is structural", () => {
  expect(eq([1, 2], [1, 2])).toBe(true);
  expect(eq({ a: 1 }, { a: 2 })).toBe(false);
});

test("record equality requires matching own enumerable keys", () => {
  const same = (left: Record<string, unknown>, right: Record<string, unknown>): boolean =>
    eq(left, right);
  expect(same({ a: undefined }, { b: undefined })).toBe(false);
  expect(same({ a: undefined }, {})).toBe(false);
  expect(same({ a: undefined }, { a: undefined })).toBe(true);
  const inherited = Object.assign(Object.create({ a: 1 }), { b: 2 });
  expect(same({ a: 1 }, inherited)).toBe(false);
  expect(same(inherited, { a: 1 })).toBe(false);
  expect(same({ a: 1 }, Object.defineProperty({ b: 2 }, "a", { value: 1 }))).toBe(false);
  expect(same({ child: { a: undefined } }, { child: { b: undefined } })).toBe(false);
});

test("record equality ignores prototypes and non-enumerable properties", () => {
  const plain = { a: 1, b: 2 };
  const withoutPrototype = Object.assign(Object.create(null), { b: 2, a: 1 });
  expect(eq(plain, withoutPrototype)).toBe(true);
  expect(eq(plain, Object.assign(Object.create({ inherited: 3 }), { a: 1, b: 2 }))).toBe(true);
  expect(eq(plain, Object.defineProperty({ a: 1, b: 2 }, "hidden", { value: 3 }))).toBe(true);
  expect(eq({ hasOwnProperty: 1 }, { hasOwnProperty: 1 })).toBe(true);
  expect(eq({ propertyIsEnumerable: 1 }, { propertyIsEnumerable: 1 })).toBe(true);
});

test("record equality compares shared fields before key counts", () => {
  // Pinned order: fields are walked first, so a mismatched shape still reaches
  // a differing shared field (false) and reads each getter at most once.
  let reads = 0;
  const probe = {
    get a() {
      reads += 1;
      return 1;
    },
  };
  const same = (left: Record<string, unknown>, right: Record<string, unknown>): boolean =>
    eq(left, right);
  expect(same(probe, { a: 2, b: 3 })).toBe(false);
  expect(reads).toBe(1);
  expect(same({ a: 1, b: 2 }, { a: 1 })).toBe(false);
  expect(same({ a: 1 }, { a: 1, b: 2 })).toBe(false);
});

test("map is curried and immutable", () => {
  expect(map((x: number) => x * 2, [1, 2, 3])).toEqual([2, 4, 6]);
});

test("record ordering is numeric, recursive, and independent of field insertion", () => {
  expect(compare({ a: 10 }, { a: 2 })).toBe(1);
  expect(compare({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(0);
  expect(compare({ child: { value: -10 } }, { child: { value: -2 } })).toBe(-1);
  // Different key sets walk the sorted union of the keys: an absent key orders
  // before a present one, as an absent optional field is `None` (ADR 0199).
  expect(compare({ a: undefined }, { b: undefined })).toBe(1);
  expect(compare({ b: 5 }, { a: 1, b: 5 })).toBe(-1);
  expect(compare({ a: 9, b: 1 }, { b: 0 })).toBe(1);
  expect(compare({}, { a: undefined })).toBe(-1);
  expect(compare({ value: undefined }, { value: null })).toBe(-1);
  expect(compare({ value: null }, { value: 0 })).toBe(-1);
  expect(compare({ value: 0 }, { value: undefined })).toBe(1);
  expect(compare({ value: 0 }, { value: null })).toBe(1);
  expect(compare({ value: NaN }, { value: 2 })).toBe(0);
  expect(compare({ value: -0 }, { value: 0 })).toBe(0);
  expect(compare({ "2": 1, "10": 9 }, { "10": 0, "2": 2 })).toBe(1);
});

test("record ordering ignores inherited and hidden fields and does not call toJSON", () => {
  const plain = { a: 1, b: 2 };
  expect(compare(plain, Object.assign(Object.create(null), { b: 2, a: 1 }))).toBe(0);
  expect(compare(plain, Object.assign(Object.create({ inherited: 3 }), plain))).toBe(0);
  expect(compare(plain, Object.defineProperty({ ...plain }, "hidden", { value: 3 }))).toBe(0);
  expect(compare({ a: 1 }, Object.assign(Object.create({ a: 1 }), { b: 2 }))).toBe(1);
  const withJSON = Object.defineProperty({ ...plain }, "toJSON", {
    value: () => {
      throw new Error("must not serialize");
    },
  });
  expect(compare(plain, withJSON)).toBe(0);
  expect(compare(plain, Object.assign(Object.create({ _tag: "A" }), plain))).toBe(0);
  expect(compare(plain, Object.defineProperty({ ...plain }, "_tag", { value: "A" }))).toBe(0);
});

test("variant ordering compares tags first, then positional and named payloads", () => {
  expect(compare({ z: 0, _tag: "A" }, { a: 0, _tag: "B" })).toBe(-1);
  expect(compare({ _tag: "N", _0: 10 }, { _0: 2, _tag: "N" })).toBe(1);
  expect(compare({ _tag: "N", _2: 1, _10: 9 }, { _tag: "N", _10: 0, _2: 2 })).toBe(-1);
  expect(compare({ _tag: "N", z: 9, a: 1 }, { a: 2, z: 0, _tag: "N" })).toBe(-1);
  expect(compare({ _tag: "N" }, {})).toBe(-1);
  expect(compare({}, { _tag: "N" })).toBe(1);
  expect(compare({ _tag: "N", value: { n: 10 } }, { _tag: "N", value: { n: 2 } })).toBe(1);
  expect(compare({ _tag: "N", _2: 1 }, { _tag: "N", _10: 1 })).toBe(1);
  expect(compare({ _tag: "N", _0: 1 }, { _tag: "N", a: 1 })).toBe(1);
  expect(
    compare({ named: 1, _tag: "N", _10: 2, _2: 3 }, { _2: 3, _10: 2, _tag: "N", named: 1 }),
  ).toBe(0);
});

test("structural comparison refuses reached lazy Lists without pulling them", () => {
  let pulls = 0;
  const list = () => ({
    *[Symbol.iterator]() {
      pulls += 1;
      yield 1;
    },
  });
  const a = list(),
    b = list();
  expect(() => compare({ values: a }, { values: b })).toThrow("compare on List");
  expect(() => compare({ _tag: "Box", value: a }, { _tag: "Box", value: b })).toThrow(
    "compare on List",
  );
  expect(() => compare({ values: {} }, { values: b })).toThrow("compare on List");
  // A value of another kind does not hide the List (ADR 0328).
  expect(() => compare({ values: a }, { values: 1 })).toThrow("compare on List");
  expect(() => compare({ values: "a" }, { values: b })).toThrow("compare on List");
  expect(compare<unknown>(new Map([[1, 2]]), "a")).toBe(-1);
  expect(compare({ a: 1, values: a }, { a: 2, values: b })).toBe(-1);
  expect(compare({ values: a }, { values: a })).toBe(0);
  expect(pulls).toBe(0);
});

test("variant ordering reads tags once and only reaches selected payload fields", () => {
  const events: string[] = [];
  const item = (side: string, tag: string) => ({
    get _tag() {
      events.push(`${side}:tag`);
      return tag;
    },
    get value() {
      events.push(`${side}:value`);
      return 1;
    },
  });
  expect(compare(item("left", "A"), item("right", "B"))).toBe(-1);
  expect(events).toEqual(["left:tag", "right:tag"]);
  events.length = 0;
  expect(compare(item("left", "A"), item("right", "A"))).toBe(0);
  expect(events).toEqual(["left:tag", "right:tag", "left:value", "right:value"]);
});

test("record ordering reads the first field once when later fields decide", () => {
  const events: string[] = [];
  const item = (side: string, later: number) => ({
    get z() {
      events.push(`${side}:z`);
      return later;
    },
    get a() {
      events.push(`${side}:a`);
      return 1;
    },
  });
  expect(compare(item("left", 10), item("right", 2))).toBe(1);
  expect(events).toEqual(["left:a", "right:a", "left:z", "right:z"]);
});

test("Option ctors match the runtime tag shape", () => {
  expect(Some(1)).toEqual({ _tag: "Some", value: 1 });
  expect(None).toEqual({ _tag: "None" });
});

test("builtin match helpers dispatch only the selected callback and payload", () => {
  const events: string[] = [];
  const failure = (e: string) => {
    events.push(`error:${e}`);
    return 1;
  };
  const success = (n: number) => {
    events.push(`value:${n}`);
    return "success";
  };
  expect(_Result_match({ _tag: "Err", error: "oops" }, failure, success)).toBe(1);
  expect(_Result_match({ _tag: "Ok", value: 2 }, failure, success)).toBe("success");
  expect(
    _Option_match(
      None,
      () => {
        events.push("none");
        return 0;
      },
      success,
    ),
  ).toBe(0);
  expect(_Option_match(Some(3), () => 0, success)).toBe("success");
  expect(events).toEqual(["error:oops", "value:2", "none", "value:3"]);
});

test("contains agrees with an eq scan, with holes and values of any type", () => {
  const f = () => 1;
  const special = [undefined, null, NaN, -0, 0, "", "0", "a", false, 1n, f, Symbol.iterator];
  const leaf = fc.oneof(fc.constantFrom<unknown>(...special), fc.jsonValue());
  const value = fc.oneof(leaf, fc.array(leaf, { maxLength: 2 }), fc.record({ a: leaf }));
  fc.assert(
    fc.property(fc.array(value, { maxLength: 12 }), fc.nat(12), value, (xs, hole, other) => {
      delete xs[hole];
      for (const x of [...xs, ...special, other]) {
        expect(_Array_contains(x, xs)).toBe(xs.some((y) => eq(x, y)));
      }
    }),
    { numRuns: 300 },
  );
});

test("contains uses === for an item that is no object", () => {
  expect(_Array_contains(1, [])).toBe(false);
  expect(_Array_contains(NaN, [NaN])).toBe(false);
  expect(_Array_contains(-0, [0])).toBe(true);
  expect(_Array_contains<unknown>("1", [1])).toBe(false);
  expect(_Array_contains(undefined, new Array(1))).toBe(false);
  expect(_Array_contains(undefined, [undefined])).toBe(true);
  expect(_Array_contains<unknown>(undefined, [null])).toBe(false);
  expect(_Array_contains<unknown>(null, [undefined])).toBe(false);
  expect(_Array_contains(null, [null])).toBe(true);
  const f = () => 1;
  expect(_Array_contains(f, [() => 1, f])).toBe(true);
  expect(_Array_contains(f, [() => 1])).toBe(false);
});

test("contains compares objects by structure and stops at the first match", () => {
  const boom = {
    get id(): number {
      throw new Error("read");
    },
  };
  expect(_Array_contains({ id: 2 }, [{ id: 1 }, { id: 2 }, boom])).toBe(true);
  expect(() => _Array_contains({ id: 2 }, [{ id: 1 }, boom])).toThrow("read");
  // No field is read when the item is no object.
  expect(_Array_contains<unknown>(2, [boom])).toBe(false);
});

test("dedupeBy preserves the previous equality model for mixed keys", () => {
  const key = fc.oneof(fc.jsonValue(), fc.constant(undefined), fc.constant(NaN), fc.constant(-0));
  fc.assert(
    fc.property(fc.array(key, { maxLength: 30 }), (keys) => {
      const seen: unknown[] = [];
      const expected = keys.filter((k) => {
        if (seen.some((s) => eq(s, k))) return false;
        seen.push(k);
        return true;
      });
      const actual = _Array_dedupeBy((k) => k, keys);
      expect(actual.length).toBe(expected.length);
      actual.forEach((k, i) => {
        expect(Object.is(k, expected[i])).toBe(true);
      });
    }),
    { numRuns: 200 },
  );
});

test("dedupe keeps the elements the quadratic definition keeps", () => {
  const value = fc.oneof(fc.jsonValue(), fc.constant(undefined), fc.constant(NaN), fc.constant(-0));
  const withNaN = fc.oneof(value, fc.array(value, { maxLength: 3 }), fc.record({ a: value }));
  fc.assert(
    fc.property(fc.array(withNaN, { maxLength: 30 }), (xs) => {
      const expected = xs.filter((x, i) => xs.findIndex((y) => eq(x, y)) === i);
      const actual = _Array_dedupe(xs);
      expect(actual.length).toBe(expected.length);
      actual.forEach((x, i) => {
        expect(Object.is(x, expected[i])).toBe(true);
      });
    }),
    { numRuns: 300 },
  );
});

test("dedupeBy keeps NaNs and the first signed-zero representative", () => {
  const result = _Array_dedupeBy((x) => x, [NaN, -0, NaN, 0, -0]);
  expect(result.length).toBe(3);
  expect(Number.isNaN(result[0])).toBe(true);
  expect(Object.is(result[1], -0)).toBe(true);
  expect(Number.isNaN(result[2])).toBe(true);
  const f = () => 1;
  const g = () => 1;
  expect(_Array_dedupeBy((x) => x, [f, f, g])).toEqual([f, g]);
  const symbol = Symbol("key");
  expect(_Array_dedupeBy((x) => x, [symbol, symbol])).toEqual([symbol]);
  expect(_Array_dedupeBy((x) => x, [1n, 1n, 2n])).toEqual([1n, 2n]);
});

test("dedupeBy preserves projection and structural getter order", () => {
  const events: string[] = [];
  const keys = [
    0,
    {
      get value() {
        events.push("left");
        return 1;
      },
    },
    "key",
    {
      get value() {
        events.push("right");
        return 1;
      },
    },
  ];
  const result = _Array_dedupeBy(
    (i) => {
      events.push(`project:${i}`);
      return keys[i];
    },
    [0, 1, 2, 3],
  );
  expect(result).toEqual([0, 1, 2]);
  expect(events).toEqual(["project:0", "project:1", "project:2", "project:3", "left", "right"]);
});

test("dedupeBy hashing agrees with the eq scan on nested, mixed and unhashable keys", () => {
  const leaf = fc.oneof(
    fc.jsonValue(),
    fc.constant(undefined),
    fc.constant(NaN),
    fc.constant(-0),
    fc.constant(0),
    fc.bigInt(),
  );
  const key = fc.oneof(
    leaf,
    fc.array(leaf, { maxLength: 4 }),
    fc.dictionary(fc.constantFrom("a", "b", "c"), fc.oneof(leaf, fc.array(leaf, { maxLength: 3 }))),
    fc.constant(new Map([[1, 2]])),
    fc.constant(Object.assign(new Array(2), { 1: 1 })),
  );
  fc.assert(
    fc.property(fc.array(key, { maxLength: 24 }), (keys) => {
      const seen: unknown[] = [];
      const expected = keys.filter((k) => {
        if (seen.some((s) => eq(s, k))) return false;
        seen.push(k);
        return true;
      });
      const actual = _Array_dedupeBy((k) => k, keys);
      expect(actual.length).toBe(expected.length);
      actual.forEach((k, i) => {
        expect(Object.is(k, expected[i])).toBe(true);
      });
    }),
    { numRuns: 300 },
  );
});

test("dedupeBy keeps the eq scan's getter reads for unhashable keys beside hashed ones", () => {
  const events: string[] = [];
  const getter = (name: string, value: number) => ({
    get v() {
      events.push(name);
      return value;
    },
  });
  const keys: unknown[] = [{ v: 1 }, getter("g1", 1), { v: 2 }, getter("g2", 2), { v: 1 }];
  const result = _Array_dedupeBy((i: number) => keys[i], [0, 1, 2, 3, 4]);
  expect(result).toEqual([0, 2]);
  // Replays the plain scan: each getter key is read while compared against the
  // earlier retained keys, and the final {v:1} stops at its first match.
  const seen: unknown[] = [];
  const expectedEvents: string[] = [];
  events.length = 0;
  keys.forEach((k) => {
    if (!seen.some((s) => eq(s, k))) seen.push(k);
  });
  expectedEvents.push(...events);
  events.length = 0;
  _Array_dedupeBy((i: number) => keys[i], [0, 1, 2, 3, 4]);
  expect(events).toEqual(expectedEvents);
});

test("dedupeBy visits present slots once and observes projection mutations", () => {
  const sparse = new Array<undefined>(4);
  sparse[1] = undefined;
  sparse[3] = undefined;
  let calls = 0;
  expect(
    _Array_dedupeBy((x) => {
      calls += 1;
      return x;
    }, sparse),
  ).toEqual([undefined]);
  expect(calls).toBe(2);
  const xs = [1, 2, 3];
  const visited: number[] = [];
  expect(
    _Array_dedupeBy((x) => {
      visited.push(x);
      xs[2] = 1;
      return x;
    }, xs),
  ).toEqual([1, 2]);
  expect(visited).toEqual([1, 2, 1]);
});

test("Dict ops are immutable and prototype-safe", () => {
  fc.assert(
    fc.property(
      fc.array(fc.tuple(fc.string(), fc.integer())),
      fc.string(),
      fc.integer(),
      (es, k, v) => {
        const d = _Dict_fromEntries(es);
        const before = _Dict_entries(d);
        const d2 = _Dict_set(k, v, d);
        expect(_Dict_entries(d)).toEqual(before);
        expect(_Dict_get(k, d2)).toEqual(Some(v));
        const d3 = _Dict_remove(k, d2);
        expect(_Dict_get(k, d3)).toEqual(None);
        expect(_Dict_size(d3)).toBe(_Dict_size(d) - (before.some(([x]) => x === k) ? 1 : 0));
        expect(eq(_Dict_fromEntries(_Dict_entries(d2)), d2)).toBe(true);
      },
    ),
  );
  expect(_Dict_get("__proto__", _Dict_empty)).toEqual(None);
  expect(_Dict_get("constructor", _Dict_set("x", 1, _Dict_empty))).toEqual(None);
});

test("show renders Dicts as plain data, never as variants", () => {
  expect(show(_Dict_empty)).toBe("{}");
  expect(show(_Dict_set("_tag", "x", _Dict_empty))).toBe('{ _tag: "x" }');
});

test("Map/Set treat eq object keys as one key; primitives and identity unchanged", () => {
  fc.assert(
    fc.property(fc.array(fc.tuple(fc.integer(), fc.integer())), (pairs) => {
      const distinct = new Set(pairs.map(([a, b]) => `${a},${b}`)).size;
      expect(_Set_size(_Set_fromArray(pairs.map(([a, b]) => [a, b])))).toBe(distinct);
      const m = pairs.reduce(
        (acc: Map<number[], number>, [a, b], i) => _Map_set([a, b], i, acc),
        new Map(),
      );
      expect(m.size).toBe(distinct);
      for (const [a, b] of pairs) expect(_Map_get([a, b], m)._tag).toBe("Some");
    }),
  );
  expect(_Set_size(_Set_fromArray([1, 1, 2]))).toBe(2);
});

test("compare treats a Dict _tag key as data; eq on Map/Set is structural", () => {
  const tagged: Record<string, string> = _Dict_set("_tag", "z", _Dict_empty);
  const upper: Record<string, string> = _Dict_set("A", "1", _Dict_set("_tag", "a", _Dict_empty));
  // As data "A" comes first and `tagged` lacks it (ADR 0199); a variant-style
  // compare would order the tags "z" and "a" first.
  expect(compare(tagged, upper)).toBe(-1);
  expect(compare(_Dict_set("_tag", "b", tagged), _Dict_set("_tag", "a", tagged))).toBe(1);
  expect(eq(new Map([[[1, 2], "a"]]), new Map([[[1, 2], "a"]]))).toBe(true);
  expect(eq(new Map([[[1, 2], "a"]]), new Map([[[1, 3], "a"]]))).toBe(false);
  expect(eq(new Set([[1], [2]]), new Set([[2], [1]]))).toBe(true);
  expect(eq(new Set([[1]]), new Set([[2]]))).toBe(false);
});

test("Map.fromEntries equals folding Map.set, including eq keys and key order", () => {
  const fold = (es: [unknown, number][]) =>
    es.reduce<Map<unknown, number>>((m, [k, v]) => _Map_set(k, v, m), new Map());
  const key = fc.oneof(
    fc.integer({ min: 0, max: 5 }),
    fc.string({ maxLength: 2 }),
    fc.record({ a: fc.integer({ min: 0, max: 2 }) }),
    fc.tuple(fc.integer({ min: 0, max: 2 }), fc.integer({ min: 0, max: 2 })),
  );
  fc.assert(
    fc.property(fc.array(fc.tuple(key, fc.integer()), { maxLength: 30 }), (es) => {
      const built = _Map_fromEntries(es);
      const folded = fold(es);
      expect<unknown[]>([...built.keys()]).toEqual([...folded.keys()]);
      expect<unknown[]>([...built.values()]).toEqual([...folded.values()]);
    }),
  );
});

type AnyMap = Map<unknown, unknown>;
type AnySet = Set<unknown>;
// ADR 0159: the reference is the copy-on-write native Map that `_Map_set` used
// for every size before the trie: a key resolves by SameValueZero, then by `eq`.
const refKey = (m: AnyMap | AnySet, k: unknown): unknown => {
  if (k === null || typeof k !== "object" || m.has(k)) return k;
  for (const x of m.keys()) if (eq(k, x)) return x;
  return k;
};
const refSet = (m: AnyMap, k: unknown, v: unknown) => new Map(m).set(refKey(m, k), v);
const refDel = (m: AnyMap, k: unknown) => {
  const n = new Map(m);
  n.delete(refKey(m, k));
  return n;
};
const sameEntries = (m: AnyMap, ref: AnyMap) => {
  const a = [...m.entries()];
  const b = [...ref.entries()];
  expect(m.size).toBe(ref.size);
  expect(a.length).toBe(b.length);
  a.forEach(([k, v], i) => {
    expect(Object.is(k, b[i]?.[0]) && Object.is(v, b[i]?.[1])).toBe(true);
  });
};
const bigMap = (n: number) => new Map(Array.from({ length: n }, (_, i) => [i, i] as const));
// "aaB" and "aba" have the same `_hashStr`, so they share a collision node.
const mapKey = fc.oneof(
  fc.integer({ min: -4, max: 600 }),
  fc.constantFrom("a", "b", "aaB", "aba", NaN, -0, 0, null, undefined, true),
  fc.record({ a: fc.integer({ min: 0, max: 3 }) }),
  fc.array(fc.integer({ min: 0, max: 2 }), { maxLength: 2 }),
  fc.integer({ min: 0, max: 2 }).map((n) => new Set([n])),
);
type MapOp = {
  readonly from: number;
  readonly del: boolean;
  readonly k: unknown;
  readonly v: number;
};

// Around both limits of ADR 0159, and a small one.
const size = fc.constantFrom(30, 250, 262, 505, 520);

test("a persistent Map agrees with the copy-on-write Map over branching histories", () => {
  const op = fc.record({
    from: fc.nat(),
    del: fc.boolean(),
    k: mapKey,
    v: fc.integer({ min: 0, max: 3 }),
  });
  fc.assert(
    fc.property(fc.array(op, { maxLength: 40 }), fc.boolean(), size, (ops: MapOp[], built, n) => {
      const mine: AnyMap[] = [built ? _built(bigMap(n)) : bigMap(n)];
      const refs: AnyMap[] = [bigMap(n)];
      for (const o of ops) {
        const i = o.from % mine.length;
        const [m, r] = [mine[i]!, refs[i]!];
        mine.push(o.del ? _Map_delete(o.k, m) : _Map_set(o.k, o.v, m));
        refs.push(o.del ? refDel(r, o.k) : refSet(r, o.k, o.v));
      }
      mine.forEach((m, i) => {
        const r = refs[i]!;
        sameEntries(m, r);
        for (const o of ops) {
          expect(_Map_get(o.k, m)).toEqual(
            r.has(refKey(r, o.k)) ? Some(r.get(refKey(r, o.k))) : None,
          );
        }
        expect(eq(m, r)).toBe(true);
      });
    }),
    { numRuns: 200 },
  );
});

// ADR 0330: with 64 keys, the next object key makes an index of the object keys.
test("a collection that is built from an array compares object keys with eq", () => {
  const key = fc.oneof(
    fc.record({ a: fc.nat(60), b: fc.nat(1) }),
    fc.tuple(fc.nat(60)),
    fc.nat(60),
    fc.nat(60).map((n) => new Set([n])),
    fc.constantFrom<unknown>(NaN, -0, null, undefined, "a"),
  );
  const keys = fc.array(key, { minLength: 0, maxLength: 200, size: "max" });
  const ref = (xs: readonly unknown[]): AnyMap =>
    xs.reduce((m: AnyMap, k, i) => refSet(m, k, i), new Map());
  const has = (xs: readonly unknown[], k: unknown) =>
    xs.some((x) => ref([x]).has(refKey(ref([x]), k)));
  fc.assert(
    fc.property(keys, keys, (xs, ys) => {
      const [rx, ry] = [ref(xs), ref(ys)];
      const [ex, ey] = [[...rx.keys()], [...ry.keys()]];
      const m = _Map_fromEntries(xs.map((k, i): [unknown, unknown] => [k, i]));
      const [sx, sy]: AnySet[] = [_Set_fromArray(xs), _Set_fromArray(ys)];
      expect([...m]).toEqual([...rx]);
      expect([...sx!]).toEqual(ex);
      expect([..._Set_union(sx!, sy!)]).toEqual([...ref([...xs, ...ys]).keys()]);
      expect([..._Set_diff(sx!, sy!)]).toEqual(ex.filter((k) => !has(ey, k)));
      expect([..._Set_intersect(sx!, sy!)]).toEqual(ex.filter((k) => has(ey, k)));
      for (const k of ys.slice(0, 20)) expect(_Set_has(k, sx!)).toBe(has(ex, k));
    }),
    { numRuns: 60 },
  );
});

test("many record keys do not make a build or a read quadratic", () => {
  // `eq` reads `x` of both records, and a hash reads it one time.
  let reads = 0;
  const point = (n: number) => ({
    get x() {
      reads++;
      return n;
    },
  });
  const plain = Array.from({ length: 2000 }, (_, i) => ({ x: i }));
  const s = _Set_fromArray(plain);
  const m = _Map_fromEntries(plain.map((k): [unknown, unknown] => [k, 1]));
  for (const c of [s, m, _Set_diff(s, new Set()), _Set_union(s, new Set())])
    expect("_pKeys" in c).toBe(true);
  expect(_Set_has({ x: 1999 }, s)).toBe(true);
  expect(_Set_has({ x: 2000 }, s)).toBe(false);
  // A getter has no hash, and still equals a record that has one.
  expect(_Set_has(point(3), s)).toBe(true);
  expect(reads).toBeGreaterThan(0);
  expect(_Set_add({ x: 3 }, s)).toBe(s);
  // Host code sees all of it.
  expect(structuredClone(s).size).toBe(2000);
  expect(structuredClone(m).size).toBe(2000);
});

test("an index sees the writes of host code", () => {
  const points = (from: number, to: number) =>
    Array.from({ length: to - from }, (_, i) => ({ x: from + i }));
  const s: AnySet = _Set_fromArray(points(0, 200));
  const has = (x: number) => _Set_has({ x }, s);
  for (let i = 0; i < 20; i++) expect([has(3), has(500)]).toEqual([true, false]);
  s.add({ x: 500 });
  expect([has(3), has(500)]).toEqual([true, true]);
  expect(_Set_add({ x: 500 }, s).size).toBe(201);
  // The same number of keys, but other objects.
  s.clear();
  for (const p of points(0, 201)) s.add(p);
  expect([has(3), has(200)]).toEqual([true, true]);
});

test("an index can be read after a deep freeze", () => {
  const s: AnySet = _Set_fromArray(Array.from({ length: 66 }, (_, x) => ({ x })));
  Object.freeze((s as unknown as { _pKeys: object })._pKeys);
  Object.freeze(s);
  for (let i = 0; i < 20; i++) expect(_Set_has({ x: 65 }, s)).toBe(true);
});

test("a build with different kinds of keys makes its index once", () => {
  // `Object.keys` is one step of a hash.
  const keys = Object.keys;
  let hashes = 0;
  Object.keys = (o: object) => {
    hashes++;
    return keys(o);
  };
  try {
    const s = _Set_fromArray(Array.from({ length: 2000 }, (_, i) => (i % 2 ? i : { x: i })));
    expect(s.size).toBe(2000);
  } finally {
    Object.keys = keys;
  }
  expect(hashes).toBeLessThan(20_000);
});

test("a frozen persistent collection can be read", () => {
  const base: AnyMap = bigMap(600);
  const m = Object.freeze(_Map_set<unknown, unknown>("a", 1, base));
  for (let i = 0; i < 700; i++) expect(_Map_get("a", m)).toEqual(Some(1));
  expect([...m.keys()]).toHaveLength(601);
});

// ADR 0329: after as many reads as entries, a native index answers the reads.
test("a persistent collection reads the same before and after it has its index", () => {
  const f = () => 1;
  const odd = [NaN, -0, "a", null, undefined, true, f, { a: 1 }, [2], new Set([3])];
  let m: AnyMap = bigMap(512);
  let s: AnySet = new Set(m.keys());
  for (const [i, k] of odd.entries()) {
    m = _Map_set(k, i, m);
    s = _Set_add(k, s);
  }
  const keys = [...odd, 0, 5, 511, 512, "b", false, { a: 2 }, [3], new Set([4]), () => 1];
  const reads = () => keys.map((k) => [_Map_get(k, m), _Set_has(k, s)]);
  const first = reads();
  const index = (c: object) => (c as { m?: unknown }).m;
  expect(index(m)).toBeUndefined();
  for (let i = 0; i < 600; i++) reads();
  expect(index(m)).toBeInstanceOf(Map);
  expect(index(s)).toBeInstanceOf(Map);
  expect(reads()).toEqual(first);
  expect(first.filter(([, has]) => has)).toHaveLength(odd.length + 3);
  // A new version does not use the index of the old one.
  const next = _Map_set("b", 7, _Map_delete("a", m));
  expect([_Map_get("a", next), _Map_get("b", next)]).toEqual([None, Some(7)]);
  expect(_Map_get("b", m)).toEqual(None);
});

test("Map.get and Map.getOr tell a stored undefined from a missing key", () => {
  for (const size of [1, 600]) {
    const base: AnyMap = bigMap(size);
    const m: AnyMap = _Map_set("u", undefined, base);
    expect(_Map_get("u", m)).toEqual(Some(undefined));
    expect(_Map_getOr(7, "u", m)).toBeUndefined();
    expect(_Map_get("none", m)).toEqual(None);
    expect(_Map_getOr(7, "none", m)).toBe(7);
  }
});

// ADR 0254: without the kept trie, each write to a large fold result is O(N).
test("a large built Map makes its trie once", () => {
  const kept = (m: object) => (m as { _pTrie?: unknown })._pTrie;
  const base: AnyMap = _built(bigMap(600));
  expect(kept(base)).toBeNull();
  _Map_set("a", 1, base);
  const trie = kept(base);
  expect(trie).toBeInstanceOf(_PMap);
  _Map_delete(0, _Map_set("b", 2, base));
  expect(kept(base)).toBe(trie);
  expect(kept(_built(base))).toBe(trie);
  expect(Object.keys(base)).toEqual([]);
  sameEntries(base, bigMap(600));
  expect(kept(_built(bigMap(8)))).toBeUndefined();
});

test("a persistent Map goes native below half the threshold and renumbers after churn", () => {
  let m: AnyMap = bigMap(600);
  let r: AnyMap = bigMap(600);
  for (let i = 0; i < 800; i++) {
    m = _Map_delete(i, _Map_set(1000 + i, i, m));
    r = refDel(refSet(r, 1000 + i, i), i);
  }
  expect(m).toBeInstanceOf(_PMap);
  expect((m as unknown as { q: number }).q).toBeLessThanOrEqual(2 * m.size + 64);
  sameEntries(m, r);
  for (let i = 1000; i < 1600; i++) m = _Map_delete(i, m);
  for (let i = 1000; i < 1600; i++) r = refDel(r, i);
  expect(m).not.toBeInstanceOf(_PMap);
  sameEntries(m, r);
});

test("a persistent Set agrees with the copy-on-write Set", () => {
  fc.assert(
    fc.property(
      fc.array(fc.tuple(fc.boolean(), mapKey), { maxLength: 60 }),
      fc.boolean(),
      (ops, built) => {
        const start: AnySet = new Set(Array.from({ length: 515 }, (_, i) => i));
        let s: AnySet = built ? _built(start) : start;
        let r: AnySet = new Set(start);
        for (const [del, k] of ops) {
          s = del ? _Set_delete(k, s) : _Set_add(k, s);
          const key = refKey(r, k);
          r = new Set(r);
          if (del) r.delete(key);
          else r.add(key);
        }
        expect(s.size).toBe(r.size);
        const a = [...s];
        const b = [...r];
        a.forEach((x, i) => {
          expect(Object.is(x, b[i])).toBe(true);
        });
        for (const [, k] of ops) expect(_Set_has(k, s)).toBe(r.has(refKey(r, k)));
        expect(eq(s, r)).toBe(true);
      },
    ),
    { numRuns: 200 },
  );
});

test("a persistent Map refuses mutation", () => {
  const m = _Map_set(-1, 0, bigMap(600));
  expect(m).toBeInstanceOf(_PMap);
  expect(_Set_add(-1, new Set(bigMap(600).keys()))).toBeInstanceOf(_PSet);
  expect(() => m.set(1, 1)).toThrow(TypeError);
  expect(show(_Map_set(-1, 0, bigMap(513)))).toBe(show(refSet(bigMap(513), -1, 0)));
});

// A signal that counts its abort listeners.
const countingSignal = () => {
  const live = new Set<unknown>();
  return {
    aborted: false,
    live,
    addEventListener: (_: string, f: unknown) => live.add(f),
    removeEventListener: (_: string, f: unknown) => live.delete(f),
  };
};

test("a settled delay, all or race leaves no listener on a long-lived signal", async () => {
  const signal = countingSignal();
  const run = (t: unknown) => (t as (s: unknown) => Promise<unknown>)(signal);
  await run(_Task_delay(1, 1));
  await run(_Task_all([_Task_delay(1, 1), _Task_of(2)]));
  await run(_Task_all([]));
  await run(_Task_race([_Task_delay(1, 1), _Task_of(2)]));
  expect(signal.live.size).toBe(0);
});
