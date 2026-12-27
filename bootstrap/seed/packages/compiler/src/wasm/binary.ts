import type { WasmFnTy, WasmRep } from "./code";
import type { WasmImport } from "./imports";

import type { Option, _Curry } from "@mochi-lang/compiler/runtime";

import {
  None,
  Some,
  _Array_flatMap,
  _List_concat,
  _Map_fromEntries,
  _Map_get,
  _Option_mapOr,
  _Option_unwrapOr,
  _PMap,
  _PSet,
  _P_MIN,
  _Str_split,
  _curry,
  _eqHash,
  _hashStr,
  _keyOf,
  _list,
  _own,
  _pBits,
  _pEmpty,
  _pFind,
  _pFindIn,
  _pFrom,
  _pHash,
  _pIns,
  _pLeaves,
  _pMix,
  _pOrder,
  _pPut,
  _pRead,
  _pSame,
  _pTrieOf,
  _setAdd,
  _tuple,
  concat,
  length,
  map,
  show,
} from "@mochi-lang/compiler/runtime";

import * as Imports from "./imports";
import {
  RF64,
  RStr,
  RRef,
  sleb,
  valType,
  uleb,
  f64Bytes,
  nameBytes,
  vec,
  utf8,
  indexed,
  strName,
  OwnTy,
  TyIndex,
} from "./code";
const section$ = (id: number, content: number[]): number[] =>
  concat(concat([id], uleb(length(content))), content);
/**
 * One section: its id, its size and its content.
 */
export const section: _Curry<[id: number, content: number[]], number[]> = _curry(2, section$);
const nameSection: (entries: [number, string][]) => number[] = (entries: [number, string][]) => {
  const names: number[] = vec(
    map((e: [number, string]) => {
      const [index, name] = e;
      return concat(
        uleb(index),
        nameBytes(
          ((_v) => (_v.length >= 2 ? (([stem]) => `${stem}#${show(index)}`)(_v) : name))(
            _Str_split("#", name),
          ),
        ),
      );
    }, entries),
  );
  return section$(0, concat(concat(concat(nameBytes("name"), [1]), uleb(length(names))), names));
};
const globalType: (rep: WasmRep) => number[] = (rep: WasmRep) => {
  const $match = rep;
  switch ($match._tag) {
    case "RRef": {
      const { base: i } = $match;
      return concat([99], sleb(i));
    }
    default: {
      const r = $match;
      return valType(r);
    }
  }
};
const globalInit: (rep: WasmRep) => number[] = (rep: WasmRep) => {
  const $match = rep;
  switch ($match._tag) {
    case "RF64": {
      return concat([68], f64Bytes(0));
    }
    case "RStr": {
      return [208, 111];
    }
    case "RRef": {
      const { base: i } = $match;
      return concat([208], sleb(i));
    }
    default: {
      return [65, 0];
    }
  }
};
/**
 * A module's bytes. `types` are its struct, array and function types, one
 * recursive group. `strs` are its string literals and `vals` its imported
 * values, which are its first globals, in that order. `fns` are its function
 * definitions, whose indices follow the imported functions. `exports` pairs a
 * name with a function index and `values` with a global's, `start` runs first,
 * and `refs` are the functions that `ref.func` names.
 */
export const encodeModule: <A, B, C, D>(
  m: {
    types: number[][];
    imports: WasmImport[];
    fns: ({ sig: WasmFnTy; body: number[]; name: string } & A)[];
    vals: ({ module: string; name: string; ty: number[] } & B)[];
    strs: string[];
    globals: WasmRep[];
    consts: ({ ty: number[]; init: number[] } & C)[];
    exports: [string, number][];
    values: [string, number][];
    start: Option<number>;
    refs: number[];
  } & D,
) => number[] = <A, B, C, D>(
  m: {
    types: number[][];
    imports: WasmImport[];
    fns: ({ sig: WasmFnTy; body: number[]; name: string } & A)[];
    vals: ({ module: string; name: string; ty: number[] } & B)[];
    strs: string[];
    globals: WasmRep[];
    consts: ({ ty: number[]; init: number[] } & C)[];
    exports: [string, number][];
    values: [string, number][];
    start: Option<number>;
    refs: number[];
  } & D,
) => {
  const structs: number = length(m.types);
  const firstFn: number = length(m.imports);
  const fns = indexed(m.fns);
  const owned: [number, number[]][] = _Array_flatMap(
    (jf: [number, { sig: WasmFnTy; body: number[]; name: string } & A]) => {
      const [j, f] = jf;
      const $match = f.sig;
      switch ($match._tag) {
        case "OwnTy": {
          const { ty } = $match;
          return [_tuple(j, ty)];
        }
        case "TyIndex": {
          return [] as [number, number[]][];
        }
        default: {
          throw new Error("non-exhaustive match");
        }
      }
    },
    fns,
  );
  const ownAt: Map<number, number> = _Map_fromEntries(
    map((oj: [number, [number, number[]]]) => {
      const [o, jt] = oj;
      const [j, ,] = jt;
      return _tuple(j, o);
    }, indexed(owned)),
  );
  const typeOf = _curry(2, (j: number, f) => {
    const $match = f.sig;
    switch ($match._tag) {
      case "TyIndex": {
        const { index: i } = $match;
        return i;
      }
      case "OwnTy": {
        return structs + firstFn + _Option_unwrapOr(0, _Map_get(j, ownAt));
      }
      default: {
        throw new Error("non-exhaustive match");
      }
    }
  });
  return concat(
    concat(
      concat(
        concat(
          concat(
            concat(
              concat(
                concat(
                  concat(
                    [0, 97, 115, 109, 1, 0, 0, 0],
                    section$(
                      1,
                      vec(
                        concat(
                          concat(
                            structs === 0 ? ([] as number[][]) : [concat([78], vec(m.types))],
                            map((im: WasmImport) => im.ty, m.imports),
                          ),
                          map((jt: [number, number[]]) => {
                            const [, ty] = jt;
                            return ty;
                          }, owned),
                        ),
                      ),
                    ),
                  ),
                  firstFn === 0 && length(m.vals) === 0
                    ? ([] as number[])
                    : section$(
                        2,
                        vec(
                          concat(
                            concat(
                              map((im: [number, WasmImport]) => {
                                const [i, x] = im;
                                return concat(
                                  concat(concat(strName(x.module), strName(x.name)), [0]),
                                  uleb(structs + i),
                                );
                              }, indexed(m.imports)),
                              map(
                                (v: string) =>
                                  concat(
                                    concat(
                                      nameBytes("'"),
                                      vec(
                                        map(
                                          (b: number) => [b],
                                          _Option_unwrapOr([] as number[], utf8(v)),
                                        ),
                                      ),
                                    ),
                                    [3, 111, 0],
                                  ),
                                m.strs,
                              ),
                            ),
                            map(
                              (v: { module: string; name: string; ty: number[] } & B) =>
                                concat(
                                  concat(
                                    concat(concat(strName(v.module), strName(v.name)), [3]),
                                    v.ty,
                                  ),
                                  [0],
                                ),
                              m.vals,
                            ),
                          ),
                        ),
                      ),
                ),
                section$(
                  3,
                  vec(
                    map((jf: [number, { sig: WasmFnTy; body: number[]; name: string } & A]) => {
                      const [j, f] = jf;
                      return uleb(typeOf(j, f));
                    }, fns),
                  ),
                ),
              ),
              length(m.globals) + length(m.consts) === 0
                ? ([] as number[])
                : section$(
                    6,
                    vec(
                      concat(
                        map(
                          (rep: WasmRep) =>
                            concat(concat(concat(globalType(rep), [1]), globalInit(rep)), [11]),
                          m.globals,
                        ),
                        map(
                          (c: { ty: number[]; init: number[] } & C) =>
                            concat(concat(concat(c.ty, [0]), c.init), [11]),
                          m.consts,
                        ),
                      ),
                    ),
                  ),
            ),
            section$(
              7,
              vec(
                concat(
                  map((e: [string, number]) => {
                    const [name, index] = e;
                    return concat(concat(nameBytes(name), [0]), uleb(index));
                  }, m.exports),
                  map((e: [string, number]) => {
                    const [name, index] = e;
                    return concat(concat(nameBytes(name), [3]), uleb(index));
                  }, m.values),
                ),
              ),
            ),
          ),
          _Option_mapOr([] as number[], (i: number) => section$(8, uleb(i)), m.start),
        ),
        length(m.refs) === 0
          ? ([] as number[])
          : section$(9, vec([concat([3, 0], vec(map(uleb, m.refs)))])),
      ),
      section$(
        10,
        vec(map((f: { body: number[]; sig: WasmFnTy; name: string } & A) => f.body, m.fns)),
      ),
    ),
    nameSection(
      map((jf: [number, { name: string; sig: WasmFnTy; body: number[] } & A]) => {
        const [j, f] = jf;
        return _tuple(firstFn + j, f.name);
      }, fns),
    ),
  );
};
