/**
 * A function a module that uses strings imports (ADR 0173): its name, its
 * module and field, and its type. `(ref extern)` is 0x64 0x6F.
 */
export type WasmImport = { name: string; module: string; ty: number[] };

import { concat } from "@mochi-lang/compiler/runtime";

const strImports: WasmImport[] = [
  { name: "length", module: "wasm:js-string", ty: [96, 1, 111, 1, 127] },
  { name: "test", module: "wasm:js-string", ty: [96, 1, 111, 1, 127] },
  { name: "charCodeAt", module: "wasm:js-string", ty: [96, 2, 111, 127, 1, 127] },
  { name: "substring", module: "wasm:js-string", ty: [96, 3, 111, 127, 127, 1, 100, 111] },
  { name: "concat", module: "wasm:js-string", ty: [96, 2, 111, 111, 1, 100, 111] },
  { name: "equals", module: "wasm:js-string", ty: [96, 2, 111, 111, 1, 127] },
  { name: "compare", module: "wasm:js-string", ty: [96, 2, 111, 111, 1, 127] },
  { name: "fromCharCode", module: "wasm:js-string", ty: [96, 1, 127, 1, 100, 111] },
];
/**
 * A function that a module imports when an export converts its values
 * (ADR 0180): JS objects and arrays, and numbers and bools as JS values.
 */
const bndImports: WasmImport[] = [
  { name: "objNew", module: "mochi:host", ty: [96, 0, 1, 111] },
  { name: "objSet", module: "mochi:host", ty: [96, 3, 111, 111, 111, 0] },
  { name: "objGet", module: "mochi:host", ty: [96, 2, 111, 111, 1, 111] },
  { name: "arrNew", module: "mochi:host", ty: [96, 0, 1, 111] },
  { name: "arrPush", module: "mochi:host", ty: [96, 2, 111, 111, 0] },
  { name: "arrLen", module: "mochi:host", ty: [96, 1, 111, 1, 127] },
  { name: "arrAt", module: "mochi:host", ty: [96, 2, 111, 127, 1, 111] },
  { name: "boxNum", module: "mochi:host", ty: [96, 1, 124, 1, 111] },
  { name: "unboxNum", module: "mochi:host", ty: [96, 1, 111, 1, 124] },
  { name: "boxBool", module: "mochi:host", ty: [96, 1, 127, 1, 111] },
  { name: "unboxBool", module: "mochi:host", ty: [96, 1, 111, 1, 127] },
];
const showImport: WasmImport = { name: "show", module: "mochi:host", ty: [96, 1, 111, 1, 111] };
const showImports: WasmImport[] = [
  { name: "showNumber", module: "mochi:host", ty: [96, 1, 124, 1, 111] },
  { name: "showString", module: "mochi:host", ty: [96, 1, 111, 1, 111] },
];
/**
 * The runtime's `eq` and `compare` on two JS values, and a JS value as a
 * string, as a template makes it: what a mixed union needs (ADR 0218). Also such a
 * value as a key of a `Set` or a `Map`: the same key, the key to store, its number.
 */
const unionImports: WasmImport[] = [
  { name: "eqAny", module: "mochi:host", ty: [96, 2, 111, 111, 1, 127] },
  { name: "compareAny", module: "mochi:host", ty: [96, 2, 111, 111, 1, 127] },
  { name: "sameKey", module: "mochi:host", ty: [96, 2, 111, 111, 1, 127] },
  { name: "storeKey", module: "mochi:host", ty: [96, 1, 111, 1, 111] },
  { name: "numOrZero", module: "mochi:host", ty: [96, 1, 111, 1, 124] },
  { name: "jsString", module: "mochi:host", ty: [96, 1, 111, 1, 111] },
];
const taskImport: WasmImport = {
  name: "task",
  module: "mochi:host",
  ty: [96, 2, 112, 111, 1, 111],
};
const closureImports: WasmImport[] = [
  { name: "callback", module: "mochi:host", ty: [96, 2, 111, 112, 1, 111] },
  { name: "closureOf", module: "mochi:host", ty: [96, 1, 111, 1, 111] },
  { name: "linkClosure", module: "mochi:host", ty: [96, 2, 111, 111, 0] },
  { name: "callJs", module: "mochi:host", ty: [96, 2, 111, 111, 1, 111] },
  { name: "partialJs", module: "mochi:host", ty: [96, 2, 111, 111, 1, 111] },
  { name: "hostFn", module: "mochi:host", ty: [96, 2, 111, 124, 1, 111] },
];
const unitImport: WasmImport = { name: "unit", module: "mochi:host", ty: [96, 0, 1, 111] };
const nilImport: WasmImport = { name: "isNil", module: "mochi:host", ty: [96, 1, 111, 1, 127] };
const orderImports: WasmImport[] = [
  { name: "keyOrder", module: "mochi:host", ty: [96, 2, 111, 111, 1, 124] },
  { name: "inOrder", module: "mochi:host", ty: [96, 3, 111, 111, 124, 1, 111] },
];
const collImports: WasmImport[] = [
  { name: "setOf", module: "mochi:host", ty: [96, 1, 111, 1, 111] },
  { name: "mapOf", module: "mochi:host", ty: [96, 1, 111, 1, 111] },
];
/**
 * The imports for what a program does: use strings, pass values to JS, hold
 * a mixed union, `show` a struct, await a `Task`, pass a closure, pass a unit
 * inside a value, pass a record with an optional field, pass a record whose build order `show` prints,
 * and hold a `Set` or a `Map` in a mixed union.
 */
export const hostImports: <A>(
  need: {
    strings: boolean;
    values: boolean;
    unions: boolean;
    shows: boolean;
    tasks: boolean;
    closures: boolean;
    units: boolean;
    optional: boolean;
    order: boolean;
    colls: boolean;
  } & A,
) => WasmImport[] = <A>(
  need: {
    strings: boolean;
    values: boolean;
    unions: boolean;
    shows: boolean;
    tasks: boolean;
    closures: boolean;
    units: boolean;
    optional: boolean;
    order: boolean;
    colls: boolean;
  } & A,
) =>
  concat(
    concat(
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  concat(
                    concat(
                      need.strings ? strImports : ([] as WasmImport[]),
                      need.values ? bndImports : ([] as WasmImport[]),
                    ),
                    need.unions ? [showImport] : ([] as WasmImport[]),
                  ),
                  need.shows ? showImports : ([] as WasmImport[]),
                ),
                need.unions ? unionImports : ([] as WasmImport[]),
              ),
              need.tasks ? [taskImport] : ([] as WasmImport[]),
            ),
            need.closures ? closureImports : ([] as WasmImport[]),
          ),
          need.units ? [unitImport] : ([] as WasmImport[]),
        ),
        need.optional ? [nilImport] : ([] as WasmImport[]),
      ),
      need.order ? orderImports : ([] as WasmImport[]),
    ),
    need.colls ? collImports : ([] as WasmImport[]),
  );
