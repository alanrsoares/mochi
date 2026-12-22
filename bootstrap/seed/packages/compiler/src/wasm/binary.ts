/**
 * A function a module that uses strings imports (ADR 0173): its name, its
 * module and field, and its type. `(ref extern)` is 0x64 0x6F.
 */
export type WasmImport = { name: string; module: string; ty: number[] };

import type { _Curry } from "@mochi/compiler/runtime";

import {
  _List_concat,
  _Str_split,
  _curry,
  _list,
  concat,
  length,
  map,
  show,
} from "@mochi/compiler/runtime";

import { nameBytes, uleb, vec } from "./code";
const section$ = (id: number, content: number[]): number[] =>
  concat(concat([id], uleb(length(content))), content);
export const section: _Curry<[id: number, content: number[]], number[]> = _curry(2, section$);

export const strImports = [
  { name: "length", module: "wasm:js-string", ty: [96, 1, 111, 1, 127] },
  { name: "test", module: "wasm:js-string", ty: [96, 1, 111, 1, 127] },
  { name: "charCodeAt", module: "wasm:js-string", ty: [96, 2, 111, 127, 1, 127] },
  { name: "substring", module: "wasm:js-string", ty: [96, 3, 111, 127, 127, 1, 100, 111] },
  { name: "concat", module: "wasm:js-string", ty: [96, 2, 111, 111, 1, 100, 111] },
  { name: "equals", module: "wasm:js-string", ty: [96, 2, 111, 111, 1, 127] },
  { name: "compare", module: "wasm:js-string", ty: [96, 2, 111, 111, 1, 127] },
  { name: "fromCharCode", module: "wasm:js-string", ty: [96, 1, 127, 1, 100, 111] },
];
export const nameSection: (entries: [number, string][]) => number[] = (
  entries: [number, string][],
) => {
  const names: number[] = vec(
    map(
      (e: [number, string]) =>
        (([index, name]: [number, string]) =>
          concat(
            uleb(index),
            nameBytes(
              ((_v) => (_v.length >= 2 ? (([stem]) => `${stem}#${show(index)}`)(_v) : name))(
                _Str_split("#", name),
              ),
            ),
          ))(e),
      entries,
    ),
  );
  return section$(0, concat(concat(concat(nameBytes("name"), [1]), uleb(length(names))), names));
};
