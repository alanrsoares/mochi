import type { WasmRep } from "./code";

import type { Option } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_range,
  _Option_unwrapOr,
  _Str_codeAt,
  _Str_length,
  _curry,
  concat as _op_concat,
  length,
  map,
} from "@mochi-lang/compiler/runtime";

import { section } from "./binary";
import {
  RI32,
  RRef,
  arrCopy,
  arrLen,
  arrNewDefault,
  arrNewFixed,
  entry,
  flat,
  get,
  indexed,
  nameBytes,
  refCast,
  set,
  sleb,
  strName,
  tee,
  uleb,
  vec,
} from "./code";
const header: number[] = [0, 97, 115, 109, 1, 0, 0, 0];
const strType: number[] = [94, 119, 1];
const ext: number[] = [111];
const refExt: number[] = [100, 111];
const i32: number[] = [127];
const str: WasmRep = RRef(0);
const int: WasmRep = RI32 as WasmRep;
const i32Const: (n: number) => number[] = (n: number) => _op_concat([65], sleb(n));
const unbox: number[] = _op_concat([251, 26], refCast(0));
const box: number[] = [251, 27];
const getUnit: number[] = [251, 13, 0];
const newArr: number[] = arrNewDefault(0);
const copy: number[] = arrCopy(0);
const add: number[] = [106];
const sub: number[] = [107];
const eqz: number[] = [69];
const ne: number[] = [71];
const lt: number[] = [72];
const gt: number[] = [74];
const le: number[] = [76];
const ge: number[] = [78];
const select: number[] = [27];
const loopUntil = (exit: number[], body: number[]): number[] =>
  _op_concat(
    _op_concat(_op_concat(_op_concat([2, 64, 3, 64], exit), [13, 1]), body),
    [12, 0, 11, 11],
  );
const clamp = (x: number[], n: number[]): number[] => {
  const v: number[] = flat([i32Const(0), x, x, i32Const(0), lt, select]);
  return flat([n, v, v, n, gt, select]);
};
const sign = (a: number[], b: number[]): number[] => flat([a, b, gt, a, b, lt, sub]);
const lengthOf: (slot: number) => number[] = (slot: number) => _op_concat(get(slot), arrLen);
const substring: number[] = flat([
  get(0),
  unbox,
  tee(3),
  arrLen,
  set(4),
  clamp(get(1), get(4)),
  set(5),
  clamp(get(2), get(4)),
  set(6),
  get(5),
  get(6),
  get(5),
  get(6),
  le,
  select,
  get(6),
  get(5),
  get(5),
  get(6),
  le,
  select,
  set(6),
  set(5),
  get(6),
  get(5),
  sub,
  newArr,
  tee(7),
  i32Const(0),
  get(3),
  get(5),
  get(6),
  get(5),
  sub,
  copy,
  get(7),
  box,
]);
const concat: number[] = flat([
  get(0),
  unbox,
  tee(2),
  arrLen,
  tee(4),
  get(1),
  unbox,
  tee(3),
  arrLen,
  add,
  newArr,
  tee(5),
  i32Const(0),
  get(2),
  i32Const(0),
  get(4),
  copy,
  get(5),
  get(4),
  get(3),
  i32Const(0),
  lengthOf(3),
  copy,
  get(5),
  box,
]);
const compareUnits: number[] = flat([
  get(0),
  unbox,
  set(2),
  get(1),
  unbox,
  set(3),
  lengthOf(2),
  lengthOf(3),
  lengthOf(2),
  lengthOf(3),
  lt,
  select,
  set(4),
  loopUntil(
    flat([get(5), get(4), ge]),
    flat([
      get(2),
      get(5),
      getUnit,
      tee(6),
      get(3),
      get(5),
      getUnit,
      tee(7),
      ne,
      [4, 64],
      sign(get(6), get(7)),
      [15, 11],
      get(5),
      i32Const(1),
      add,
      set(5),
    ]),
  ),
  sign(lengthOf(2), lengthOf(3)),
]);
const builtins: {
  name: string;
  params: number[][];
  result: number[];
  locals: WasmRep[];
  code: number[];
}[] = [
  {
    name: "length",
    params: [ext],
    result: i32,
    locals: [] as WasmRep[],
    code: flat([get(0), unbox, arrLen]),
  },
  {
    name: "charCodeAt",
    params: [ext, i32],
    result: i32,
    locals: [] as WasmRep[],
    code: flat([get(0), unbox, get(1), getUnit]),
  },
  {
    name: "substring",
    params: [ext, i32, i32],
    result: refExt,
    locals: [str, int, int, int, str],
    code: substring,
  },
  {
    name: "concat",
    params: [ext, ext],
    result: refExt,
    locals: [str, str, int, str],
    code: concat,
  },
  {
    name: "compare",
    params: [ext, ext],
    result: i32,
    locals: [str, str, int, int, int, int],
    code: compareUnits,
  },
  {
    name: "equals",
    params: [ext, ext],
    result: i32,
    locals: [] as WasmRep[],
    code: flat([get(0), get(1), [16, 4], eqz]),
  },
  {
    name: "fromCharCode",
    params: [i32],
    result: refExt,
    locals: [] as WasmRep[],
    code: flat([get(0), arrNewFixed(0, 1), box]),
  },
  {
    name: "test",
    params: [ext],
    result: i32,
    locals: [] as WasmRep[],
    code: _op_concat(get(0), [251, 26, 251, 20, 0]),
  },
];
/**
 * The `wasm:js-string` builtins a module uses, as a wasm module's bytes.
 */
export const portableStrings: () => number[] = () =>
  flat([
    header,
    section(
      1,
      vec([
        strType,
        ...map(
          (f: {
            params: number[][];
            result: number[];
            name: string;
            locals: WasmRep[];
            code: number[];
          }) => _op_concat(_op_concat([96], vec(f.params)), vec([f.result])),
          builtins,
        ),
      ]),
    ),
    section(
      3,
      vec(
        map(
          ([i, ,]: [
            number,
            {
              name: string;
              params: number[][];
              result: number[];
              locals: WasmRep[];
              code: number[];
            },
          ]) => uleb(i + 1),
          indexed(builtins),
        ),
      ),
    ),
    section(
      7,
      vec(
        map(
          ([i, f]: [
            number,
            {
              name: string;
              params: number[][];
              result: number[];
              locals: WasmRep[];
              code: number[];
            },
          ]) => _op_concat(_op_concat(nameBytes(f.name), [0]), uleb(i)),
          indexed(builtins),
        ),
      ),
    ),
    section(
      10,
      vec(
        map(
          (f: {
            locals: WasmRep[];
            code: number[];
            name: string;
            params: number[][];
            result: number[];
          }) => entry(f.locals, f.code),
          builtins,
        ),
      ),
    ),
  ]);
const literal: (s: string) => number[] = (s: string) => {
  const units: number[][] = map(
    (i: number) => i32Const(_Option_unwrapOr(0, _Str_codeAt(i, s))),
    _Array_range(0, _Str_length(s)),
  );
  return flat([refExt, [0], flat(units), arrNewFixed(0, length(units)), box, [11]]);
};
/**
 * The globals (module `'`) for string literals, as a wasm module's bytes.
 * `texts` holds each literal once.
 */
export const portableLiterals: (texts: string[]) => number[] = (texts: string[]) =>
  flat([
    header,
    section(1, vec([strType])),
    section(6, vec(map(literal, texts))),
    section(
      7,
      vec(
        map(
          ([i, s]: [number, string]) => _op_concat(_op_concat(strName(s), [3]), uleb(i)),
          indexed(texts),
        ),
      ),
    ),
  ]);
